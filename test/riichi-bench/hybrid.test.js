// @ts-nocheck
/** H2：牌照 mortal 打，要不要立直由 standard 決定。前半用自己的打法當老師，不用裝 Mortal */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import Majiang from '@kobalab/majiang-core';
import { createBot } from '../../src/ai/riichi/bots.js';
import { Rng } from '../../src/core/rng.js';
import { EXT, createAgent, entrant } from '../../scripts/riichi-lab/bench/entrants.js';
import { plain, xiangting } from '../../scripts/riichi-lab/bench/fast-majiang.js';
import { playMatch } from '../../scripts/riichi-lab/bench/play.js';
import { HybridBot, wantsRiichi } from '../../scripts/riichi-lab/bench/teacher/hybrid.js';

const CLEAN = { illegal: 0, timeout: 0, crash: 0, error: 0, fill: {} };
const skip = ['s42-inference.pth', 'mortal/libriichi.so', 'venv/bin/python'].every((f) => existsSync(join(EXT, 'mortal', f))) ? false : '沒有裝 Mortal';
const text = (a) => `${a.type} ${a.tile ?? ''} ${a.kind ?? ''} ${a.base ?? ''} ${a.tiles ?? ''} ${!!a.ready}`;
const canReady = (req) => req.options.some((o) => o.ready);
const others = () => [1, 2, 3].map(() => createBot('basic'));
/** 打幾場；每次決定都叫 see(obs, req, match, action) */
const play = (me, seed, games, see) => {
  for (let i = 0; i < games; i++) playMatch({ agents: [{ reset: () => me.reset?.(), decide(obs, req, match) { const a = me.decide(obs, req, match); see(obs, req, match, a); return a; } }, ...others()], seed: `${seed}/${i}` });
};

test('單問一張的結果和 standard 平常的決定相同', () => {
  const bot = createBot('standard'), probe = createBot('standard'), n = { true: 0, false: 0 };
  play(bot, 'h2-same', 8, (obs, req, match, a) => {
    if (a.type !== 'discard' || !req.options.some((o) => o.ready && o.tile === a.tile)) return;
    assert.equal(wantsRiichi(probe, obs, req, a.tile), !!a.ready);
    n[!!a.ready]++;
  });
  assert.ok(n.true > 10 && n.false > 0, JSON.stringify(n));
});

test('只改要不要立直：打哪張、槓、吃碰、自摸都照老師', () => {
  const seen = { asked: 0, plain: 0 }, basic = createBot('basic');
  let theirs;
  for (const force of [true, false]) {
    // 老師一律立直，或一律默聽：兩個方向都會被改
    const teacher = { faults: {}, reset() {}, took: 0, takeBackReach() { this.took++; }, decide(obs, req) {
      const a = basic.decide(obs, req), same = a.type === 'discard' && req.options.find((o) => !!o.ready === force && o.tile === a.tile);
      return (theirs = same || a);
    } };
    const me = new HybridBot(teacher);
    play(me, 'h2-force', 25, (obs, req, match, a) => {
      assert.ok(req.options.includes(a));
      if (!canReady(req)) { assert.equal(a, theirs); seen.plain++; return; }
      assert.equal(a.type, theirs.type); assert.equal(a.tile, theirs.tile); seen.asked++;
    });
    assert.equal(teacher.took, me.count.toSilent);
    assert.ok(force ? me.count.toSilent > 0 && !me.count.toRiichi : me.count.toRiichi > 0 && !me.count.toSilent, JSON.stringify(me.count));
  }
  assert.ok(seen.asked > 20 && seen.plain > 1000);
});

/** 改掉立直之後，老師的程序狀態要和「從頭就照實際牌局餵」的另一個程序一樣：每一次決定都比 */
async function inSync(name, seed, games) {
  const me = createAgent(entrant(`hybrid:${name}`)), fresh = createAgent(entrant(name)), raw = me.teacher.decide.bind(me.teacher);
  let mine, compared = 0;
  me.teacher.decide = (...x) => (mine = raw(...x));
  const wrap = { reset() { me.reset(); fresh.reset(); }, decide(obs, req, match) {
    const a = me.decide(obs, req, match), b = fresh.decide(obs, req, match);
    assert.equal(text(mine), text(b)); compared++;
    if (b.ready && !a.ready) fresh.reset(); // 對照組不收回，下一次直接從這一局的真實事件重新建立
    return a;
  } };
  try {
    for (let i = 0; i < games; i++) playMatch({ agents: [wrap, ...others()], seed: `${seed}/${i}` });
    assert.deepEqual(me.faults, CLEAN); assert.deepEqual(fresh.faults, CLEAN);
    return { ...me.count, compared };
  } finally { await me.close(); await fresh.close(); }
}

test('兩段式立直改成默聽後，外部程序的狀態仍然正確（basic 走介面，一定立直）', async () => {
  const n = await inSync('own:basic', 'h2-sync', 12);
  assert.ok(n.toSilent > 0 && n.compared > 1000, JSON.stringify(n));
});

test('真的 Mortal：兩個方向都改過，狀態仍然正確、沒有出錯', { skip }, async () => {
  const n = await inSync('mortal', 'h2-mortal', 8);
  assert.ok(n.toRiichi > 0 && n.toSilent > 0 && n.compared > 1000, JSON.stringify(n));
});

test('不能亂收回立直', async () => {
  const bot = createAgent(entrant('own:basic'));
  assert.throws(() => bot.takeBackReach());
  await bot.close();
});

test('majiang-ai 的向聽數記住之後結果相同', () => {
  assert.equal(Majiang.Util.xiangting, xiangting);
  const deck = ['m', 'p', 's'].flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n)).concat([1, 2, 3, 4, 5, 6, 7].map((n) => `z${n}`)).flatMap((p) => [p, p, p, p]), rng = new Rng('xiangting'), seen = new Set();
  for (let i = 0; i < 4000; i++) {
    // 只用一部分牌種，才會常出現接近胡牌的手牌；一半有副露、一部分剛吃碰完
    const from = rng.int(100), tiles = rng.shuffle(deck.slice(from, from + 20 + rng.int(17))), open = rng.int(3), n = 13 - 3 * open + rng.int(2);
    const hand = new Majiang.Shoupai(tiles.slice(0, n));
    for (let k = 0; k < open; k++) hand._fulou.push('z111-');
    if (rng.int(4) === 0) hand._zimo = 'm12-3';
    const want = plain(hand);
    assert.equal(xiangting(hand), want); assert.equal(xiangting(hand), want);
    seen.add(want);
  }
  assert.ok(seen.has(-1) && seen.has(0) && seen.size >= 5, [...seen].join());
});
