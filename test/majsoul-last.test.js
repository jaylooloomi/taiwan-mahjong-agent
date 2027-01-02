import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { loadPng } from '../platform/png.js';
import { readLast, trainLast } from '../scripts/majsoul/last.js';
import { readRivers, trainRivers } from '../scripts/majsoul/rivers.js';

const dir = 'output/majsoul/2027-01-01T16-19-23.852Z/';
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
