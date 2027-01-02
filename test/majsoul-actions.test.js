import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { loadPng } from '../platform/png.js';
import { trainActions, readActions } from '../scripts/majsoul/actions.js';

const dir = 'output/majsoul/2027-01-01T16-19-23.852Z/';

test('雀魂操作區：尺寸不同、全黑都不猜測', () => {
  const unknown = readActions({ width: 900, height: 1000 }, {});
  assert.equal(unknown.phase, 'unknown');
  assert.deepEqual(unknown.buttons, []);
  const black = { width: 929, height: 1022, data: new Uint8Array(929 * 1022 * 4) };
  const model = trainActions(() => ({ ...black, data: new Uint8Array(black.data.length).fill(255) }));
  assert.deepEqual(readActions(black, model), unknown);
});

test('雀魂本機保留截圖：決策、聽牌、結算與大廳', { skip: !existsSync(dir) }, () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const load = i => loadPng(dir + files[i]);
  const model = trainActions(load);
  const read = i => readActions(load(i), model);
  for (const [frame, type] of [[123, 'chow'], [1264, 'pong'], [845, 'kong'], [971, 'ready'], [465, 'win']]) {
    assert.deepEqual(read(frame).buttons.map(b => b.type), [type, 'pass'], String(frame));
  }
  assert.deepEqual(read(974).buttons.map(b => b.type), ['cancel']);
  assert.deepEqual(read(0).timer, { seconds: 18, usingReserve: true, reserve: 0 });
  assert.deepEqual(read(142).timer, { seconds: 5, usingReserve: false, reserve: 12 });
  assert.deepEqual(read(126).waitHint, { codes: ['3m', '6m'], noYaku: false, furiten: false });
  assert.deepEqual(read(1625).waitHint, { codes: ['1m'], noYaku: true, furiten: true });
  assert.deepEqual(read(0).toggles, { autoSort: true, autoWin: false, noCall: false, autoDrop: false });
  for (const [frame, phase] of [[37, 'idle'], [0, 'discard'], [887, 'fourKongs'], [485, 'result'], [490, 'scores'], [1659, 'final'], [1668, 'rewards'], [1700, 'lobby']]) {
    assert.equal(read(frame).phase, phase, String(frame));
  }
});
