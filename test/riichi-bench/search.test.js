// @ts-nocheck
/** 分數接近時用模擬挑選：只看公開資訊、模擬的牌局合理、關掉時和模型版（以及外部 mortal）每一步相同 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { EXT, createAgent, entrant } from '../../scripts/riichi-lab/bench/entrants.js';
import { loadFast } from '../../scripts/riichi-lab/bench/search/engine.js';
import { modelFinish, summary } from '../../scripts/riichi-lab/bench/search/gap.js';
import { SearchBot, closePair, simulate } from '../../scripts/riichi-lab/bench/search/search-bot.js';
import { imagine, publicView } from '../../scripts/riichi-lab/bench/search/world.js';
import { OURS } from '../../scripts/riichi-lab/crosscheck.js';
import { createBot } from '../../src/ai/riichi/bots.js';
import { ModelBot } from '../../src/ai/riichi/model/bot.js';
import { Match } from '../../src/core/riichi/match.js';
import { Rng } from '../../src/core/rng.js';
import { kindOf } from '../../src/core/tiles.js';

const noMortal = ['s42-inference.pth', 'mortal/libriichi.so', 'venv/bin/python'].every((f) => existsSync(join(EXT, 'mortal', f))) ? false : '沒有裝 Mortal';
const text = (a) => `${a.type} ${a.tile ?? ''} ${a.base ?? ''} ${a.kind ?? ''} ${a.tiles ?? ''} ${a.ready ?? ''}`;
/** 打幾局，每次自己這巡（能選的時候）呼叫 see */
async function walk(seed, hands, decide, see = () => {}) {
  const match = new Match({ rules: OURS, seed, startingDealer: 0 });
  for (let n = 0; n < hands && !match.over; n++) {
    const hand = match.startHand();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const action = await decide(match, seat, req);
      if (req.kind === 'turn' && req.options.length > 1) await see(match, seat, req, action);
      hand.submit(seat, action);
    }
    match.finishHand();
  }
}
const standard = createBot('standard'), play = (match, seat, req) => standard.decide(match.observe(seat), req);
const see = (m) => JSON.stringify([m.hand.wall, m.hand.players, m.hand.phase, m.hand.events.length, m.scores]);

/** 把 seat 看不到的東西全部換掉，問完再換回來 */
async function withOtherHidden(match, seat, ask) {
  const { hand } = match, { hidden } = publicView(match, seat), mixed = new Rng(`換牌/${hidden}`).shuffle(hidden.slice()), swap = new Map(hidden.map((id, i) => [id, mixed[i]])), to = (id) => swap.get(id) ?? id;
  const old = { tiles: hand.wall.tiles, seed: hand.seed, events: hand.events, players: hand.players.map((p) => ({ hand: p.hand, drawn: p.drawn, passed: p.passed, passedForever: p.passedForever })) };
  hand.wall.tiles = old.tiles.map(to); hand.seed = '別的種子';
  hand.events = old.events.map((e) => (e.type === 'draw' && e.seat !== seat ? { ...e, tile: to(e.tile) } : e.type === 'deal' && e.seat !== seat ? { ...e, data: { tiles: e.data.tiles.map(to), order: e.data.order.map(to) } } : e));
  for (const p of hand.players) if (p.seat !== seat) Object.assign(p, { hand: p.hand.map(to), passed: !p.passed, passedForever: !p.passedForever });
  try { return await ask(); } finally { hand.wall.tiles = old.tiles; hand.seed = old.seed; hand.events = old.events; hand.players.forEach((p, i) => Object.assign(p, old.players[i])); }
}

test('想像的牌局：張數、寶牌、自己的牌都對；立直的人聽牌、不聽打過的牌；原本的牌局沒動到', async () => {
  let riichi = 0, spots = 0, relaxed = 0;
  await walk('world', 14, play, (match, seat) => {
    if (spots > 1500) return;
    const before = see(match), view = publicView(match, seat), w = imagine(match, seat, view, new Rng(`w/${spots++}`)), a = match.hand, b = w.match.hand;
    relaxed += w.relaxed;
    assert.equal(see(match), before);
    assert.deepEqual(b.players[seat], a.players[seat]);
    assert.deepEqual(b.doraIndicators, a.doraIndicators);
    assert.equal(b.events.length, 0);
    const ids = [...b.wall.tiles.slice(b.wall.head, b.wall.tail), ...b.players.flatMap((p) => [...p.hand, ...(p.drawn === null ? [] : [p.drawn]), ...p.melds.flatMap((m) => m.tiles), ...p.discards.filter((d) => !d.claimed).map((d) => d.tile)])];
    assert.deepEqual(ids.sort((x, y) => x - y), Array.from({ length: 136 }, (_, i) => i));
    for (const o of view.others) {
      const p = b.players[o.seat], waits = b.waitsOf(p);
      assert.equal(p.hand.length, a.players[o.seat].hand.length);
      assert.deepEqual(p.discards, a.players[o.seat].discards);
      if (!o.riichi) { assert.equal(p.passed, waits.some((k) => o.since.has(k))); continue; }
      riichi++;
      assert.ok(waits.length > 0);
      assert.ok(!waits.some((k) => p.discards.some((d) => kindOf(d.tile) === k)));
      if (!w.relaxed) assert.ok(!b.furiten(p));
    }
  });
  assert.ok(riichi > 50, `立直的局面太少：${riichi}`);
  assert.ok(relaxed <= riichi * 0.02, `放寬太多次：${relaxed}/${riichi}`);
});

test('看不到的牌全部換掉，分數和決定都一樣', async () => {
  const engine = await loadFast(), models = [0, 1, 2, 3].map(() => new ModelBot(engine));
  let fired = 0, seen = 0, changed = 0;
  await walk('hidden', 2, (match, seat, req) => models[seat].decide(null, req, match), async (match, seat, req) => {
    const pair = closePair(match.hand, req, models[seat].last);
    if (!pair || pair.gap >= 0.5 || seen++ % 2) return;
    // 代打大多用比較快的 basic；每六個局面用一次 standard
    const rollout = fired % 6 ? 'basic' : 'standard', bots = [0, 1, 2, 3].map(() => createBot(rollout)), make = () => new SearchBot(engine, { gap: 0.5, times: 2, rollout }), a = make(), b = make(), x = await a.decide(null, req, match), diff = simulate(match, seat, pair.first, pair.second, 2, bots).diff;
    const y = await withOtherHidden(match, seat, async () => { assert.deepEqual(simulate(match, seat, pair.first, pair.second, 2, bots).diff, diff); return b.decide(null, req, match); });
    assert.equal(text(y), text(x));
    assert.equal(a.stats.fired, 1);
    fired++; changed += a.stats.changed;
  });
  assert.ok(fired >= 8 && changed > 0 && changed < fired, `局面 ${fired}、改變 ${changed}`);
});

test('關掉模擬：每一步和外部 mortal 相同', { skip: noMortal }, async () => {
  const engine = await loadFast(), mortal = createAgent(entrant('mortal')), off = new SearchBot(engine);
  let n = 0;
  try {
    mortal.reset();
    await walk('off', 3, async (match, seat, req) => {
      if (seat) return play(match, seat, req);
      const a = mortal.decide(null, req, match), b = await off.decide(null, req, match);
      assert.equal(text(b), text(a)); n++;
      return b;
    });
    assert.ok(n > 40 && off.stats.fired === 0);
  } finally { await mortal.close(); }
});

test('量結果：不重洗、照原本的選擇接著打，和真正打完的結果相同', async () => {
  const engine = await loadFast(), models = [0, 1, 2, 3].map(() => new ModelBot(engine)), match = new Match({ rules: OURS, seed: 'finish', startingDealer: 0 }), hand = match.startHand(), later = [];
  while (!hand.result) for (const { seat } of hand.pending()) {
    const req = hand.requestFor(seat);
    if (!req) continue;
    const action = await models[seat].decide(null, req, match);
    if (req.kind === 'turn' && hand.players[seat].discards.length % 8 === 1) later.push((await modelFinish(match, seat, action, engine, null)).deltas);
    hand.submit(seat, action);
  }
  assert.ok(later.length >= 3);
  for (const d of later) assert.deepEqual(d, hand.result.deltas);
});

test('統計：沒抽到的用抽樣機率補回來', () => {
  const spot = (band, change, real) => ({ band, change, real, win: 0, deal: 0, ms: [1, 2] }), gaps = [{ gap: 1, rate: 0.5 }, { gap: 2, rate: 0.25 }];
  const rows = [{ hands: 10, turns: 100, fired: [4, 8], spots: [spot(0, [true, false], [100, 300]), spot(1, [true, true], [-40, -40]), spot(1, [false, false], null)] }], s = summary(rows, gaps);
  const at = (gap, times) => s.find((x) => x.gap === gap && x.times === times);
  assert.equal(at(1, 16).每局差[0], (200 / 0.5) / 40);
  assert.equal(at(2, 16).每局差[0], (200 / 0.5 - 40 / 0.25) / 40);
  assert.equal(at(2, 64).每局差[0], (-40 / 0.25) / 40);
  assert.equal(at(2, 16).觸發, 12);
  assert.equal(at(2, 16).改變[0], (100 * 6) / 10);
});
