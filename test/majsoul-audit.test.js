import test from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../scripts/majsoul/audit.js';

function pair(file) {
  const empty = { right: [], opposite: [], left: [] };
  return [
    { file, hand: ['0p'], draw: null, buttons: ['idle'], indicators: ['E'],
      rivers: { ...empty, self: ['*4p'] }, melds: { ...empty, self: ['pong/3/*F','pong/3/F','pong/3/F'] } },
    { hand: [{ code: '0p' }], actions: { phase: 'idle', buttons: [] }, indicators: ['E'],
      rivers: { ...empty, self: [{ code: '4p', riichi: true }] },
      melds: { ...empty, self: [{ type: 'pong', tiles: ['F','F','F'], from: 3, called: 0 }] } },
  ];
}

test('逐格辨識驗收拒絕重複與不足的樣本，分類漏認、多認和錯認', () => {
  const pairs = Array.from({ length: 200 }, (_, i) => pair(i + '.png'));
  assert.throws(() => audit([pairs[0], pairs[0]]), /重複/);
  assert.equal(audit(pairs.slice(1)).meetsRates, false);
  assert.equal(audit(pairs).meetsRates, true);
  const frame = pairs[0][1];
  frame.rivers.self[0].riichi = false;
  assert.equal(audit(pairs).counts.rivers.accuracy, 0.995);
  frame.melds.self = null;
  frame.draw = { code: 'C' };
  frame.hand[0].code = '5p';
  const result = audit(pairs);
  assert.equal(result.meetsRates, false);
  assert.equal(result.counts.melds.missing, 3);
  assert.equal(result.counts.hand.extra, 1);
  assert.equal(result.counts.hand.wrong, 1);
});
