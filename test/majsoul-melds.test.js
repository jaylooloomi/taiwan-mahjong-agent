import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { frames, source } from '../scripts/majsoul/table.js';
import { trainMelds, readMelds } from '../scripts/majsoul/melds.js';
import { makeFaces } from '../scripts/majsoul/faces.js';
import { train } from '../scripts/read-majsoul.js';
import { loadPng } from '../scripts/majsoul/png.js';

const dir = 'output/majsoul/2027-01-01T18-10-06.433Z/';
const video = 'output/majsoul-video/BV1pv411C7rq-20270102-050736-504845/';
test('影片紅色高亮與三組暗槓，暗槓無鳴牌來源', {
  skip: !existsSync(source) || !existsSync(video + 'summary.json'),
}, () => {
  const files = frames(source);
  const model = trainMelds(i => loadPng(source + '/' + files[i]));
  const read = ms => readMelds({
    ...loadPng(video + 'review/' + String(ms).padStart(10, '0') + 'ms.png'), video: true,
  }, model);
  assert.deepEqual(read(86000).right[0].tiles, ['8p','8p','8p']);
  assert.deepEqual(read(86000).self.map(m => m.tiles[1]), ['F']);
  assert.deepEqual(read(116000).self, ['F','2p','1p'].map(tile => ({
    type: 'kong', kong: 'concealed', called: null, from: null, tiles: ['back',tile,tile,'back'],
  })));
});
const fourth = 'output/majsoul/2027-01-01T19-43-56.794Z/';
test('第四場六局副露，赤五筒、無副露及連碰三組', { skip: !existsSync(source) || !existsSync(fourth) }, () => {
  const files = frames(source), samples = frames(fourth);
  const model = trainMelds(i => loadPng(source + '/' + files[i]));
  const faces = makeFaces(train());
  const read = i => readMelds(loadPng(fourth + samples[i]), model, faces);
  assert.deepEqual(read(275).left[0].tiles, ['5p','0p','5p']);
  assert.deepEqual(read(490), { self: [], right: [], opposite: [], left: [] });
  assert.deepEqual(read(630).right.map(m => m.from), [3,2]);
  assert.deepEqual(read(923).opposite[0].tiles, ['2m','2m','2m']);
  assert.deepEqual(read(1210).left[1].tiles, ['5m','3m','4m']);
  assert.deepEqual(read(1520).left.map(m => m.tiles[m.called]), ['8m','4p','S']);
});

test('第二場四家副露、橫牌來源與碰後另一組大明槓', { skip: !existsSync(source) || !existsSync(dir) }, () => {
  const files = frames(source);
  const model = trainMelds(i => loadPng(source + '/' + files[i]));
  const faces = makeFaces(train());
  const read = time => readMelds(loadPng(dir + '2027-01-01T18-' + time + 'Z.png'), model, faces);
  assert.deepEqual(read('16-45.482').left, [
    { type: 'pong', tiles: ['8p','8p','8p'], called: 2, from: 0 },
    { type: 'kong', tiles: ['E','E','E','E'], called: 0, from: 2, kong: 'exposed' },
  ]);
  const chows = read('25-06.098');
  assert.deepEqual(chows.right[0].tiles, ['4s','5s','6s']);
  assert.deepEqual(chows.opposite[0].tiles, ['8s','7s','9s']);
  const pongs = read('27-52.234');
  assert.equal(pongs.opposite[0].from, 0);
  assert.deepEqual(pongs.left[0].tiles, ['3m','3m','3m']);
  assert.deepEqual(read('29-38.601').self[0].tiles, ['1p','2p','3p']);
});

const silver = 'output/majsoul-video/BV1d9UNBhEWN-20270102-050736-530597/review/';
test('video exposed kong occupies four slots and red chow retains its red five', {
  skip: ![source,silver+'0000255500ms.png',silver+'0000172000ms.png'].every(existsSync)
}, () => {
  const files = frames(source);
  const model = trainMelds(i => loadPng(source + '/' + files[i]));
  const read = ms => readMelds(Object.assign(loadPng(silver+ms+'ms.png'),{video:true}), model);
  assert.deepEqual(read('0000255500').opposite, [
    {type:'kong',kong:'exposed',tiles:Array(4).fill('8p'),called:0,from:1}
  ]);
  assert.deepEqual(read('0000172000').self[0].tiles,['0s','3s','4s']);
});

const practiceRoot='output/practice-1798876216244/';
test('practice calls distinguish settled north pong from sliding animation and read opposite concealed kong',{
  skip: !existsSync(source) || ![3,55,86,235,239,241,744,780,812].every(n=>existsSync(practiceRoot+n+'.png')),
},()=>{
  const files=frames(source), model=trainMelds(i=>loadPng(source+'/'+files[i]));
  const faces=makeFaces(train());
  const read=n=>readMelds({...loadPng(practiceRoot+n+'.png'),video:true},model,faces);
  assert.deepEqual(read(3).self[0].tiles,['7s','5s','6s']);
  assert.deepEqual(read(3).opposite.map(m=>m.tiles),[['7p','6p','8p']]);
  assert.equal(read(86).opposite[1].type,'pong');
  assert.equal(read(235).self,null);
  assert.deepEqual(read(241).self,[{type:'pong',from:1,called:2,tiles:['N','N','N']}]);
  assert.deepEqual(read(241).right[0].tiles,['8s','6s','7s']);
  assert.equal(read(744).opposite.length,1);
  assert.deepEqual(read(812).opposite[1],{
    type:'kong',kong:'concealed',tiles:['back','E','E','back'],called:null,from:null,
  });
});

const doubleCall='output/practice-1798877391533/0.png';
test('practice chow after north-facing six character pong retains both sources',{
  skip:!existsSync(source) || !existsSync(doubleCall),
},()=>{
  const files=frames(source), model=trainMelds(i=>loadPng(source+'/'+files[i]));
  const img={...loadPng(doubleCall),video:true};
  assert.deepEqual(readMelds(img,model,makeFaces(train())).self,[
    {type:'chow',from:3,called:0,tiles:['4p','3p','5p']},
    {type:'pong',from:2,called:1,tiles:['6m','6m','6m']},
  ]);
});

const lowChow='output/practice-1798877726558/0.png';
test('practice low character chow identifies the sideways three from left',{
  skip:!existsSync(source) || !existsSync(lowChow),
},()=>{
  const files=frames(source), model=trainMelds(i=>loadPng(source+'/'+files[i]));
  const img={...loadPng(lowChow),video:true};
  assert.deepEqual(readMelds(img,model,makeFaces(train())).self,[
    {type:'chow',from:3,called:0,tiles:['3m','1m','2m']},
  ]);
});

const winPractice='output/practice-1798878293550/';
test('practice win retains left chow and both right calls',{
  skip:!existsSync(source) || !existsSync(winPractice+'171.png') || !existsSync(winPractice+'77.png'),
},()=>{
  const files=frames(source), model=trainMelds(i=>loadPng(source+'/'+files[i])), faces=makeFaces(train());
  const read=n=>readMelds({...loadPng(winPractice+n+'.png'),video:true},model,faces);
  const early=read(77), win=read(171);
  assert.deepEqual(early.left,[{type:'chow',from:2,called:0,tiles:['8s','6s','7s']}]);
  assert.deepEqual(win.left,early.left);
  assert.deepEqual(win.right,[
    {type:'chow',from:0,called:0,tiles:['3s','1s','2s']},
    {type:'chow',from:0,called:0,tiles:['4m','5m','6m']},
  ]);
});
