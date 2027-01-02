import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { readRivers, trainRivers, matchUpright } from '../scripts/majsoul/rivers.js';
import { loadPng } from '../platform/png.js';

const root = 'output/majsoul/2027-01-01T16-19-23.852Z/';
const review = 'output/majsoul-video/BV1d9UNBhEWN-20270102-050736-530597/';
const clip = review + 'review/0000106000ms.png';
test('壓縮影片左家第二列的一索', {
  skip: !existsSync(root) || !existsSync(review + 'summary.json') || !existsSync(clip),
}, () => {
  const files = readdirSync(root).filter(f => f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const img = loadPng(clip);
  img.video = true;
  assert.deepEqual(readRivers(img, model).left[6], { code: '1s', riichi: false });
});
const secondRoot = 'output/majsoul/2027-01-01T18-10-06.433Z/';
const fourthRoot = 'output/majsoul/2027-01-01T19-43-56.794Z/';
test('第四場六局相鄰影格的河長、赤五與立直', { skip: !existsSync(root) || !existsSync(fourthRoot) }, () => {
  const files = dir => readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const first = files(root), fourth = files(fourthRoot);
  const model = trainRivers(i => loadPng(root + first[i]));
  for (const [i, lengths] of [[279,[11,12,12,12]], [487,[8,8,8,8]], [636,[3,5,3,4]],
    [910,[10,10,9,10]], [1216,[11,11,11,13]], [1497,[10,9,10,12]]]) {
    const rivers = readRivers(loadPng(fourthRoot + fourth[i]), model);
    assert.deepEqual(Object.values(rivers).map(line => line.length), lengths);
    assert.ok(Object.values(rivers).flat().every(t => t.code));
    if (i === 487) assert.deepEqual(rivers.self[7], { code: '4s', riichi: true });
    if (i === 910) assert.equal(rivers.opposite[3].code, '0s');
  }
});
test('第二場不同影格，四家牌河與七索立直', { skip: !existsSync(root) || !existsSync(secondRoot) }, () => {
  const loader = dir => {
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    return i => loadPng(dir + files[i]);
  };
  const model = trainRivers(loader(root)), load = loader(secondRoot);
  const result = readRivers(load(935), model);
  assert.deepEqual(Object.values(result).map(line => line.map(t => t.code).join(' ')), [
    'P 4m E 8s 2p 9m 9p C', 'P N W W S 1p 1s 6m',
    '1s 3m 8p W S 3m 6s 8m E', '3m 2p 7s 2m S P 1p N 3p',
  ]);
  assert.deepEqual(readRivers(load(1080), model).self[3], { code: '7s', riichi: true });
});
test('尺寸不符不辨識牌河', () => {
  assert.deepEqual(readRivers({ width: 1000 }, []), { self: [], right: [], opposite: [], left: [] });
});
test('實際牌河，含不同列橫牌與赤五', { skip: !existsSync(root) }, () => {
  const files = readdirSync(root).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(root + files[i]);
  const model = trainRivers(load);
  const read = i => readRivers(load(i), model);
  const first = read(225);
  assert.deepEqual(first.opposite[10], { code: '7s', riichi: true });
  assert.deepEqual(first.left.map(t => t.code), 'P 5s W 1s 1p 6s 8s 9s F 5p 9p'.split(' '));
  const second = read(450);
  assert.deepEqual(second.self[2], { code: '9s', riichi: true });
  assert.deepEqual(second.self.slice(3).map(t => t.code), ['S', '5m', '3m']);
  assert.deepEqual(second.right.map(t => t.code), '1p 8s N C S 8m 2m 6s'.split(' '));
  const third = read(810);
  assert.equal(third.self[6].code, '0p');
  assert.equal(third.self[10].code, '0s');
  assert.deepEqual(read(1080).self[2], { code: '3m', riichi: true });
  assert.deepEqual(read(1701), { self: [], right: [], opposite: [], left: [] });
});

test('跨家比對，排除同方位樣本，低信心保留未知', { skip: !existsSync(root) }, () => {
  const files = readdirSync(root).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(root + files[i]);
  const model = trainRivers(load);
  const samples = model[0].shared;
  assert.equal(new Set(samples.map(s => s.code)).size, 37);
  const recognized = new Set();
  for (const sample of samples) {
    if (sample.seat < 0) continue;
    const other = samples.filter(t => t.seat !== sample.seat);
    const r = matchUpright(other, sample.pixels);
    if (r.code) {
      assert.equal(r.code, sample.code);
      recognized.add(sample.seat);
    }
  }
  assert.equal(recognized.size, 4);

  // 本場左右家沒有立直，以橫放的白板測兩個方向的外框判斷。
  const img = load(0);
  for (const [x, y, w, h] of [[347, 435, 22, 24], [564, 522, 24, 25]]) {
    for (let j = -2; j < h + 2; j++) for (let i = -6; i < w+6; i++) {
      const p = ((y + j) * img.width + x + i) * 4;
      img.data.fill(i < 0 || i >= w || j < 0 || j >= h ? 40 : 222, p, p+3);
    }
  }
  const { left, right } = readRivers(img, model);
  assert.deepEqual(left[0], { code: 'P', riichi: true });
  assert.deepEqual(right[0], { code: 'P', riichi: true });
});

const goldRiver = 'output/majsoul-video/BV1BUwcz4EkU-20270102-050736-529155/review/';
test('compressed riichi tiles shift their own row, then reset', {
  skip: !existsSync(root) || !['0000182000','0000185000'].every(t=>existsSync(goldRiver+t+'ms.png')),
}, () => {
  const files = readdirSync(root).filter(f => f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const img = loadPng(goldRiver+'0000182000ms.png');
  img.video = true;
  const { self, opposite } = readRivers(img,model);
  assert.deepEqual(self[8], {code:'3m',riichi:true});
  assert.deepEqual(self.slice(9,13).map(t=>t.code), ['C','7m','7m','4s']);
  assert.deepEqual(opposite[10], {code:'2s',riichi:true});
  assert.deepEqual(opposite[11], {code:'3p',riichi:false});
});

test('low resolution seven and nine of characters remain distinct', {
  skip: !existsSync(root) || !existsSync(goldRiver+'0000267000ms.png') ||
    !existsSync(goldRiver+'0000185000ms.png')
}, () => {
  const files = readdirSync(root).filter(f => f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const read = t => readRivers(Object.assign(loadPng(goldRiver+t+'ms.png'), {video:true}), model);
  assert.equal(read('0000267000').self[0].code,'7m');
  assert.equal(read('0000185000').left[5].code,'9m');
});
const practice = 'output/practice-1798874006267/245.png';
test('practice self river includes second and seventh man without losing third man', {
  skip: !existsSync(root) || !existsSync(practice) || !existsSync('output/practice-1798874006267/221.png'),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const img = loadPng(practice);
  img.video = true;
  assert.deepEqual(readRivers(img,model).self.map(t=>t.code),
    '1m 6p 9s P 3s 2m 6s 4s P 8p 2p 5p 3m 7m 9p C 3s 9m'.split(' '));
});
const practiceFrames = ['1798875026605/93','1798874742372/151','1798874742372/169',
  '1798874742372/211','1798875026605/79'].map(f=>'output/practice-'+f+'.png');
test('practice distinguishes 8m, 3m and sideways riichi 7m', {
  skip: !existsSync(root) || !practiceFrames.every(f=>existsSync(f)),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const river = i => readRivers({...loadPng(practiceFrames[i]),video:true},model).self;
  assert.equal(river(0)[0].code,'8m');
  assert.equal(river(1)[4].code,'3m');
  assert.deepEqual(river(2)[10],{code:'7m',riichi:true});
  assert.equal(river(3)[13].code,'8m');
});

const practice3 = 'output/practice-1798875301579/';
const practice6 = 'output/practice-1798877186817/';
const practice7 = 'output/practice-1798877507285/';
const numeralFrames = 'output/practice-1798878049411/';
const readyFrames = 'output/practice-1798878155628/';
const winFrames='output/practice-1798878293550/';
test('normal five circles and red riichi tile at two win prompts', {
  skip: !existsSync(root) || ![77,171,351,463].every(i=>existsSync(winFrames+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const read = i => readRivers({...loadPng(winFrames+i+'.png'),video:true},model);
  assert.equal(read(77).self[1].code,'5p');
  assert.equal(read(171).right.at(-1).code,'0m');
  const win=read(463);
  assert.deepEqual(win.self[7],{code:'0m',riichi:true});
  assert.deepEqual(win.self.slice(8).map(t=>t.code),'9s 4m 6p E 1p 3p 3p'.split(' '));
  assert.equal(win.left.at(-1).code,'S');
});
test('river arrows, hover and sideways 3s remain readable across riichi', {
  skip: !existsSync(root) || ![33,102,108].every(i=>existsSync(numeralFrames+i+'.png')) ||
    ![4,11,20].every(i=>existsSync(readyFrames+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const read = path => readRivers({...loadPng(path+'.png'),video:true},model);
  assert.equal(read(numeralFrames+33).left[0].code,'S');
  assert.equal(read(numeralFrames+102).left[4].code,'6p');
  const hover=read(numeralFrames+108);
  assert.equal(hover.self[1].code,'E');
  assert.equal(hover.right[3].code,'E');
  const ready=read(readyFrames+20);
  assert.equal(ready.self.length,8);
  assert.deepEqual(ready.self[7],{code:'3s',riichi:true});
  assert.equal(ready.right[7].code,'6m');
  assert.equal(ready.left[7].code,'2s');
});
test('practice river distinguishes 二 三 五 六 八 by numeral strokes', {
  skip: !existsSync(root) || ![75,123,180].every(i=>existsSync(numeralFrames+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  for(const i of [75,123,180]) {
    const rivers=readRivers({...loadPng(numeralFrames+i+'.png'),video:true},model);
    for(const [seat,codes] of Object.entries({
      self:'P E N 9s W 5m E',right:'F 2m F E 1s C 6p',
      opposite:'4m P 8m 6m 9m 3p 5m',left:'S 2s 1p 3m 6p 9s 8s',
    })) assert.deepEqual(rivers[seat].map(t=>t.code),codes.split(' ').slice(0,i===75?4:7),i+' '+seat);
  }
});
test('practice reads opposite 2m at row end and 6s under the discard arrow', {
  skip: !existsSync(root) || ![135,158,169,217].every(i=>existsSync(practice7+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const frame = i => readRivers({...loadPng(practice7+i+'.png'),video:true},model);
  assert.equal(frame(135).opposite[5].code,'2m');
  const rivers=frame(169);
  for(const [seat,codes] of Object.entries({
    self:'W C N F 8s E S S 2s 7s',
    right:'9s N F 8s 1m 2p 6s 3s 3p 5s',
    opposite:'F 4m 1s E 1s 2m 7p 9m 1s',
    left:'W 5p 3s S 7p N 9m E 6s 3m',
  })) assert.deepEqual(rivers[seat].map(t=>t.code),codes.split(' '),seat);
});
test('practice reads opposite 2m from first row through third-row discards', {
  skip: !existsSync(root) || ![35,78,221].every(i=>existsSync(practice6+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const frame = i => readRivers({...loadPng(practice6+i+'.png'),video:true},model);
  assert.deepEqual(frame(35).opposite.map(t=>t.code), ['F','2m']);
  const rivers=frame(221);
  for(const [seat,codes] of Object.entries({
    self:'N C S 4s 3m 3s 9p W 7s C W 1p 2s 1p',
    right:'F 8s S 2p N W 1m E P 1m C 7s 2s',
    opposite:'F 2m P F 9m S C 1p 9m P 9p 7s',
    left:'S W N 2s E 8p F E 9p 4p 2p 4m',
  })) assert.deepEqual(rivers[seat].map(t=>t.code),codes.split(' '),seat);
});
test('practice river reads the visible discards even after an opponent claims 9p', {
  skip: !existsSync(root) || ![213,233,43].every(i=>existsSync(practice3+i+'.png')),
}, () => {
  const files = readdirSync(root).filter(f=>f.endsWith('.png')).sort();
  const model = trainRivers(i => loadPng(root + files[i]));
  const line = i => readRivers({...loadPng(practice3+i+'.png'),video:true},model).self.map(t=>t.code);
  assert.deepEqual(line(43),['6m','6p','8m']);
  assert.deepEqual(line(233),'6m 6p 8m N P 1m F 9p F 8p 9s 7p 3p 6s 2s'.split(' '));
});
