// 模型輸入：條件一樣時先丟普通五、後丟赤五。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEncoder } from '../../../src/ai/riichi/model/encoder.js';
import { Search, richerThan, soloOptions, widerThan } from '../../../src/ai/riichi/model/solo.js';

const M5 = 4, P5 = 13, S5 = 22;
/**
 * 白發中各三張、一二索，加上三門各一張五：打哪張五都是一向聽，其他都會退。
 * @param {number} reds 哪幾張五是赤的 @param {number[]} left 三門的五各還剩幾張 @param {number} draws
 */
function setup(reds, left, draws) {
  const counts = new Uint8Array(34), wall = new Uint8Array(34).fill(1);
  for (const k of [31, 32, 33]) { counts[k] = 3; wall[k] = 0; }
  for (const k of [18, 19, M5, P5, S5]) counts[k] = 1;
  [M5, P5, S5].forEach((k, i) => { wall[k] = left[i]; });
  return { counts, reds, melds: [], wall, wallReds: 0, shanten: 1, mustDiscard: true, draws, lastTile: false, closed: true, riichi: true, firstTurn: false, indicators: 1, dora: new Uint8Array(34), meldDora: 0, round: 27, seat: 28, dealer: false };
}

/** [哪幾張是赤的, 應該先丟] */
const table = [[0b000, M5], [0b001, P5], [0b010, M5], [0b011, S5], [0b101, P5], [0b111, M5]];
test('同分時先丟普通五：單人試算', () => { for (const [reds, want] of table) {
  // 最外層：只剩一次摸牌，得點、胡牌率、聽牌率、進張張數都一樣
  const options = soloOptions(setup(reds, [1, 1, 1], 1));
  assert.deepEqual(options.map((x) => x.discard), [M5, P5, S5]);
  assert.equal(new Set(options.map((x) => x.total)).size, 1);
  for (const better of [widerThan, richerThan]) assert.equal(options.reduce((a, b) => (better(b, a) ? b : a)).discard, want, `${better.name} ${reds}`);

  // 搜尋中：最後一個時間點得點都是 0；三種打法的聽牌率不同，看得出選了誰
  const T = 3, o = setup(reds, [3, 2, 1], T);
  const ready = [M5, P5, S5].map((k) => { const s = new Search(o); s.drop(k); return s.wait(1)[T - 1]; });
  assert.equal(new Set(ready).size, 3);
  assert.equal(new Search(o).choose(1)[T - 1], ready[[M5, P5, S5].indexOf(want)], `choose ${reds}`);
} });

const hide = Array(13).fill('?');
test('同分時先丟普通五：從事件到第 959 列', () => { for (const [man, pin, want] of /** @type {const} */ ([['5m', '5p', M5], ['5mr', '5p', P5], ['5m', '5pr', M5]])) {
  const e = createEncoder(), hand = ['P', 'P', 'P', 'F', 'F', 'F', 'C', 'C', 'C', '1s', '2s', man, pin];
  [{ type: 'start_game', id: 0 }, { type: 'start_kyoku', bakaze: 'E', dora_marker: '9m', kyoku: 1, honba: 0, kyotaku: 0, oya: 0, scores: [25000, 25000, 25000, 25000], tehais: [hand, hide, hide, hide] }, { type: 'tsumo', actor: 0, pai: '5s' }].forEach((x) => e.feed(x));
  const { obs } = e.encode({ actions: [...hand, '5s'].map((pai) => ({ type: 'dahai', actor: 0, pai, tsumogiri: false })) });
  assert.deepEqual([...obs.subarray(959 * 34, 960 * 34)].flatMap((x, k) => (x ? [k] : [])), [want], `第 959 列 ${man} ${pin}`);
} });
