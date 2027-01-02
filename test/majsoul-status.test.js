import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync } from 'node:fs';
import { loadPng } from '../platform/png.js';
import { trainStatus, readStatus, readScore } from '../scripts/majsoul/status.js';

test('場況不接受其他尺寸', () => {
  assert.deepEqual(readStatus({ width: 900, height: 600 }), { unknown: 'layout' });
});

const dir = 'output/majsoul/2027-01-01T16-19-23.852Z/';
const next = 'output/majsoul/2027-01-01T18-10-06.433Z/';
const fourth = 'output/majsoul/2027-01-01T19-43-56.794Z/';
test('場風與局數分開辨識，南一南二不會套成東場', { skip: !existsSync(dir) || !existsSync(fourth) }, () => {
  const files = path => readdirSync(path).filter(f => f.endsWith('.png')).sort();
  const first = files(dir), game = files(fourth);
  const model = trainStatus(i => loadPng(dir + first[i]));
  for (const [i, wind, number] of [[41,'E',1],[555,'E',3],[1017,'S',1],[1340,'S',2]]) {
    const s = readStatus(loadPng(fourth + game[i]), model);
    assert.deepEqual([s.roundWind, s.handNumber], [wind, number]);
  }
});
test('僅以首場字形核對另一場的分數和側家立直', { skip: !existsSync(dir) || !existsSync(next) }, () => {
  const loader = path => {
    const files = readdirSync(path).filter(f => f.endsWith('.png')).sort();
    return i => loadPng(path + files[i]);
  };
  const model = trainStatus(loader(dir)), load = loader(next);
  for (const [i, expected] of [
    [485, [23400, 23400, 23400, 29800]],
    [790, [22300, 21300, 28700, 27700]],
    [1080, [21300, 21300, 25500, 30900]],
    [1130, [23600, 21300, 25500, 29600]],
    [1290, [23600, 20300, 25500, 29600]],
  ]) {
    const status = readStatus(load(i), model);
    assert.deepEqual(Object.values(status.points), expected);
    assert.equal(status.pointsValid, true);
    assert.equal(status.riichi.right, i === 1290);
  }
  const covered = load(485);
  for (let y = 484; y < 514; y++) covered.data.fill(0, (y * 929 + 416) * 4, (y * 929 + 432) * 4);
  assert.equal(readStatus(covered, model).pointsValid, false);
});
test('四家點數、立直棒、餘牌、東一到東四與連莊', { skip: !existsSync(dir) }, () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(dir + files[i]);
  const model = trainStatus(load);
  const read = i => readStatus(load(i), model);
  const first = read(235);
  assert.deepEqual(first.winds, { self: 'S', right: 'W', opposite: 'N', left: 'E' });
  assert.equal(first.riichi.opposite, true);
  assert.equal(first.deposits, 1);
  assert.equal(first.turn, 'right');
  assert.equal(first.remaining, 24);
  assert.deepEqual(first.points, { self: 25000, right: 25000, opposite: 24000, left: 25000 });
  assert.equal(read(870).remaining, 4);
  const second = read(1020);
  assert.equal(second.handNumber, 2);
  assert.equal(second.honba, 2);
  assert.equal(second.riichi.self, true);
  assert.equal(second.pointsValid, true);
  assert.equal(read(1210).seatWind, 'N');
  const last = read(1610);
  assert.equal(last.seatWind, 'W');
  assert.equal(last.points.left, 30200);
  assert.equal(last.pointsValid, true);
  assert.equal(read(1700).unknown, 'table');

  // 交換兩局同一位置的字元，組成整串樣本中從未出現的 25900。
  const img = load(1010), other = load(235);
  for (let y = 522; y <= 531; y++) {
    const p = (y * img.width + 453) * 4;
    img.data.set(other.data.subarray(p, p + 32), p);
  }
  assert.equal(readScore(img, 0, model.glyphs), 25900);
  assert.equal(readStatus(img, model).points.self, 25900);
  assert.equal(readStatus(img, model).pointsValid, false);
  assert.deepEqual([1, 2, 3].map(i => readScore(img, i, model.glyphs)), [20100, 24000, 25000]);
});
test('輪次燈、側立直棒、餘 70 與非法的 71', { skip: !existsSync(dir) }, () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(dir + files[i]);
  const model = trainStatus(load);
  const read = img => readStatus(img, model);
  for (const [i, turn] of [[0,'self'], [55,'opposite'], [32,'right'], [36,'left'], [84,null]]) {
    assert.equal(read(load(i)).turn, turn);
  }
  for (const [x, seat] of [[396, 'left'], [532, 'right']]) {
    const img = load(50), ready = load(400);
    for (let y = 361; y < 379; y++) {
      const p = (y * 929 + 56) * 4;
      img.data.set(ready.data.subarray(p, p + 56), p);
    }
    for (let y = 475; y <= 519; y++) {
      img.data.set([255,255,255,255], (y * 929 + x)*4);
    }
    assert.equal(read(img).riichi[seat], null);
    img.data.set([255,0,0,255], (497 * 929 + x)*4);
    assert.equal(read(img).riichi[seat], true);
  }
  const seven = load(60);
  for (const [i, expected] of [[50,70], [45,null]]) {
    const img = load(i);
    for (let y = 502; y < 513; y++) {
      const p = (y * 929 + 473) * 4;
      img.data.set(seven.data.subarray(p, p + 40), p - 44);
    }
    assert.equal(read(img).remaining, expected);
  }
});

const clips = 'output/majsoul-video/BV1yVDjBLEv7-20270102-050816-778317/review/';
const sanma = 'output/majsoul-video/BV1pv411C7rq-20270102-050736-504845/review/';
test('video score totals are checked separately for three and four seats', {
  skip: ![dir,clips+'0000046500ms.png',sanma+'0000038000ms.png',sanma+'0000086000ms.png',
    sanma+'0000047000ms.png',clips+'0000036000ms.png'].every(existsSync)
}, () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const model = trainStatus(i => loadPng(dir+files[i]));
  const read = path => readStatus(Object.assign(loadPng(path),{video:true}), model);
  const four = read(clips+'0000046500ms.png');
  assert.equal(four.pointsValid,true);
  assert.deepEqual(four.points,{self:13000,right:25000,opposite:34300,left:27700});
  const three = read(sanma+'0000038000ms.png');
  assert.equal(three.unknown,'threePlayer');
  assert.equal(three.pointsValid,true);
  assert.deepEqual(three.points,{self:12400,right:50800,opposite:41800});
  const ready = read(sanma+'0000086000ms.png');
  assert.equal(ready.deposits,1);
  assert.equal(ready.points.self,11400);
  assert.equal(ready.pointsValid,true);
});

const wallFolder = 'output/practice-1798877186817/';
test('practice wall distinguishes 60s from 50s on held-out frames',
  {skip: !existsSync(dir) || [5,20,35].some(i => !existsSync(wallFolder+i+'.png'))}, () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    const model = trainStatus(i => loadPng(dir+files[i]));
    for (const [frame, remaining] of [[20,64],[35,60]]) {
      assert.equal(readStatus({...loadPng(wallFolder+frame+'.png'),video:true},model).remaining,remaining);
    }
  });

const practiceWall = [[23,65],[63,55],[105,45],[135,38],[137,37],[149,35],[169,31]];
const otherWallFolder = 'output/practice-1798877507285/';
test('normalized practice wall reads ones and tens independently across games',
  {skip: !existsSync(dir) || !existsSync(wallFolder+'104.png') ||
    practiceWall.some(([i]) => !existsSync(otherWallFolder+i+'.png'))}, () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    const model = trainStatus(i => loadPng(dir+files[i]));
    for (const [frame, remaining] of practiceWall) {
      assert.equal(readStatus({...loadPng(otherWallFolder+frame+'.png'),video:true},model).remaining,remaining);
    }
  });

const endWallFolder = 'output/practice-1798877726558/';
test('normalized wall distinguishes leading zero from six down to exhaustion',
  {skip: !existsSync(dir) || [37,39,48,50,59].some(i => !existsSync(endWallFolder+i+'.png'))}, () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    const model = trainStatus(i => loadPng(dir+files[i]));
    for (const [frame, remaining] of [[39,7],[48,4],[50,3],[59,0]]) {
      assert.equal(readStatus({...loadPng(endWallFolder+frame+'.png'),video:true},model).remaining,remaining);
    }
  });

const practiceFrames = [
  ['1798874006267/135',[24000,24000,28000,24000]],
  ['1798874570981/92',[25000,25000,25000,24000]],
  ['1798875301579/233',[25000,25000,24000,25000]],
  ['1798876216244/53',[25000,24000,25000,25000]],
  ['1798876216244/188',[23500,25500,23500,26500]],
  ['1798876216244/382',[22200,27800,23500,26500]],
  ['1798876216244/790',[21200,26800,25500,25500]],
  ['1798876216244/807',[21200,25800,25500,25500]],
  ['1798877843354/0',[24000,24000,24000,28000]],
];
test('practice scores read all four directions and account for deposits on held-out frames',
  {skip: !existsSync(dir) || practiceFrames.some(([file])=>!existsSync('output/practice-'+file+'.png'))},()=>{
    const files=readdirSync(dir).filter(f=>f.endsWith('.png')).sort();
    const model=trainStatus(i=>loadPng(dir+files[i]));
    for(const [file,expected] of practiceFrames) {
      const status=readStatus({...loadPng('output/practice-'+file+'.png'),video:true},model);
      assert.deepEqual(Object.values(status.points),expected,file);
      assert.equal(status.pointsValid,true,file);
    }
  });
