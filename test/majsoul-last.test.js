import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { loadPng } from '../platform/png.js';
import { locateLast, readLast, trainLast } from '../scripts/majsoul/last.js';
import { trainTable } from '../scripts/majsoul/table.js';
import { readRivers, trainRivers } from '../scripts/majsoul/rivers.js';

const dir = 'output/majsoul/2027-01-01T16-19-23.852Z/';
const prompts = [
  [91,'left',9,'8m'], [101,'right',8,'0p'], [167,'left',2,'2m'],
  [500,'left',14,'6s'], [807,'opposite',13,'8m'],
];
const practice = i => 'output/practice-'+(i<150?'1798876086195':'1798876216244')+'/'+i+'.png';
const late = 'output/practice-1798877726558/';
test('上家第三列九萬和鄰近索子綠色花紋的區分', {
  skip: !existsSync(dir) || ![0,8,50,59].every(i=>existsSync(late+i+'.png')),
}, () => {
  const model=trainTable();
  const read = (i,seat) => {
    const img={...loadPng(late+i+'.png'),video:true};
    return locateLast(img,readRivers(img,model.rivers,model.faces),model.last,seat);
  };
  assert.deepEqual(read(0,'left'),{seat:'left',index:12,code:'9m'});
  assert.equal(read(8),null);
  assert.equal(read(59),null);
});
test('人機吃碰槓提示辨識淡色箭頭與赤五筒', {skip: !prompts.every(([i])=>existsSync(practice(i)))}, () => {
  const model=trainTable();
  for(const [i,seat,index,code] of prompts) {
    const img={...loadPng(practice(i)),video:true};
    const rivers=readRivers(img,model.rivers,model.faces);
    assert.deepEqual(locateLast(img,rivers,model.last,seat),{seat,index,code},String(i));
  }
});
test('無可見指標時不從牌河長度猜測出牌家', () => {
  assert.equal(readLast({ width: 929, height: 1022, data: new Uint8Array(929 * 1022 * 4) },
    { left: [{ code: 'E' }] }), null);
});
test('雀魂反應時機，辨識來自三家的牌，立直和加槓時不沿用先前棄牌', { skip: !existsSync(dir) }, () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(dir + files[i]);
  const model = trainLast(load), rivers = trainRivers(load);
  const read = i => {
    const img = load(i);
    return readLast(img, readRivers(img, rivers), model);
  };
  for (const [frame, seat, code] of [
    [23, 'left', '7p'], [113, 'opposite', '2s'], [124, 'left', '6s'], [143, 'opposite', '5m'],
    [242, 'left', '3s'], [263, 'right', '3m'], [300, 'left', '3p'], [466, 'right', '1s'],
    [566, 'left', '4s'], [732, 'right', 'P'], [747, 'left', '4m'], [787, 'left', '3m'],
    [841, 'left', '4m'], [1264, 'left', '6m'], [1472, 'left', '7p'], [1514, 'left', '2m'], [1591, 'left', '6m'],
  ]) assert.deepEqual(read(frame), { seat, code }, String(frame));
  for (const i of [331, 844, 971]) assert.equal(read(i), null);
});
