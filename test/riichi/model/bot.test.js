// @ts-check
/** 模型打法：跟外部 mortal 選的一樣、排隊、給建議不影響自己、沙盒的牌局流程用得起來 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadEngine } from '../../../scripts/riichi-lab/bench/model-engine.js';
import { OURS } from '../../../scripts/riichi-lab/crosscheck.js';
import { createBot } from '../../../src/ai/riichi/bots.js';
import { ModelBot, oneAtATime, orderEvents, pointlessWin, slotOf } from '../../../src/ai/riichi/model/bot.js';
import { Match } from '../../../src/core/riichi/match.js';
import { buildWall } from '../../../src/core/riichi/wall.js';
import { RiichiTable } from '../../../src/runtime/riichi/table.js';
import { adviceView } from '../../../src/view/riichi/advice.js';
import { FakeClock } from '../../runtime/fake-clock.js';

const text = (/** @type {any} */ a) => `${a.type}${a.ready ? '立直' : ''}${a.tile ?? a.kind ?? ''}${a.tiles ?? ''}`;

test('46 格的位置：三元牌是白發中，赤五另外一格', () => {
  const cut = (/** @type {string} */ pai) => slotOf({ type: 'dahai', pai });
  assert.deepEqual(['1m', '9s', 'E', 'P', 'F', 'C', '5mr', '5pr', '5sr'].map(cut), [0, 26, 27, 31, 32, 33, 34, 35, 36]);
  assert.deepEqual([['3m', '4m'], ['1m', '3m'], ['0', '1']].slice(0, 2).map((consumed) => slotOf({ type: 'chi', pai: '2m', consumed })), [38, 39]);
  assert.equal(slotOf({ type: 'chi', pai: '9m', consumed: ['7m', '8m'] }), 40);
});

test('明槓、加槓之後翻的寶牌排到打牌（或再加槓）前面', () => {
  assert.deepEqual(orderEvents([{ type: 'kakan' }, { type: 'dora' }]).map((e) => e.type), ['dora', 'kakan']);
  assert.deepEqual(orderEvents([{ type: 'dahai' }, { type: 'dora' }, { type: 'tsumo' }]).map((e) => e.type), ['dora', 'dahai', 'tsumo']);
});

test('一次只算一題，前一題出錯不影響下一題', async () => {
  let busy = 0, n = 0;
  const engine = oneAtATime({ async run() { assert.equal(busy++, 0); await null; await null; busy--; if (!n++) throw new Error('壞了'); return [n]; } });
  const [a, b] = await Promise.allSettled([engine.run(new Float32Array(0), new Uint8Array(0)), engine.run(new Float32Array(0), new Uint8Array(0))]);
  assert.equal(a.status, 'rejected');
  assert.deepEqual(/** @type {any} */ (b).value, [2]);
});

test('真的模型：和外部 mortal 選的一樣；中途才坐下、給建議也一樣', async () => {
  const { seed, picks } = JSON.parse(readFileSync(new URL('./mortal-picks.json', import.meta.url), 'utf8')), engine = await loadEngine();
  const match = new Match({ rules: OURS, seed: `${seed}/0`, startingDealer: 0 }), bot = new ModelBot(engine), others = createBot('standard');
  let n = 0;
  while (!match.over && n < 60) {
    const hand = match.startHand();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      if (seat) { hand.submit(seat, others.decide(match.observe(seat), req)); continue; }
      if (n % 20 === 5) { const s = await bot.suggest(req, match); assert.equal(text(s.action), picks[n]); assert.ok(s.choices.every((c, i) => !i || c.score <= s.choices[i - 1].score)); assert.ok(adviceView(s).rows.length); }
      const act = await bot.decide(null, req, match);
      assert.equal(text(act), picks[n], `第 ${n} 次決定`);
      n++; hand.submit(seat, act);
    }
    match.finishHand();
  }
  assert.ok(n >= 60);
});

test('沙盒：四家都是模型打法也走得動；等你決定時打開代打，算到一半不能再自己打', async () => {
  // 假的模型：永遠給前面的格子高分
  const engine = oneAtATime({ async run(obs, mask) { return Array.from(mask, (ok, i) => (ok ? -i : -Infinity)); } });
  const clock = new FakeClock(), errors = /** @type {any[]} */ ([]);
  const table = new RiichiTable({ clock, bots: [0, 1, 2, 3].map(() => new ModelBot(engine)), options: { timer: false, advice: true }, onError: (e) => errors.push(e) });
  void table.play({ seed: 'm', startingDealer: 0, wallOrders: [buildWall({ dora: 'N', hands: ['147m 258p 3691123s'], draws: '9m' })] });
  const until = async (/** @type {() => any} */ ok) => { for (let i = 0; i < 20000 && !ok(); i++) { for (let k = 0; k < 6; k++) await Promise.resolve(); if (errors.length) throw errors[0]; clock.advance(50); } assert.ok(ok()); };
  await until(() => table.ask && table.frame().advice);
  const { advice, ask } = table.frame();
  assert.equal(advice.model, true);
  assert.equal(advice.action.type, 'discard');
  table.set({ autoPlay: true, speed: 50 });
  assert.equal(table.discard([...ask.selectable][0]), false);
  await until(() => (table.match?.handNumber ?? 0) >= 3);
  table.stop();
});

test('最後一局胡了還是第四名：不胡；能前進、立直過、還會延長，都照胡', () => {
  const hand = { dealer: 3, honba: 0, deposits: 0, players: [0, 1, 2, 3].map((seat) => ({ seat, ready: { declared: false } })), liveDeltas: () => [0, 0, 0, 0], scoreFor: () => ({ base: 500 }) };
  const req = { seat: 0, kind: 'claim', fromSeat: 1, tile: 0, options: [{ type: 'ron' }, { type: 'pass' }] };
  const match = (/** @type {number[]} */ points, o = {}) => ({ rules: OURS, roundWind: 1, roundHand: 3, initialDealer: 0, points, ...o });
  assert.equal(pointlessWin(hand, req, match([5000, 40000, 30000, 25000])), true);
  assert.equal(pointlessWin(hand, req, match([24000, 40000, 11000, 25000])), false);
  assert.equal(pointlessWin(hand, req, match([5000, 40000, 30000, 25000], { roundHand: 2 })), false);
  assert.equal(pointlessWin(hand, req, match([18000, 29000, 28000, 25000])), false);
  hand.players[0].ready.declared = true;
  assert.equal(pointlessWin(hand, req, match([5000, 40000, 30000, 25000])), false);
});
