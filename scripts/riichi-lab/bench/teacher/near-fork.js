// 近聽牌的選牌：同一個局面，每種改法各選一張，都實際打到這一局結束，比每一種多贏幾點。
//
//   node scripts/riichi-lab/bench/teacher/near-fork.js run --matches 40 --seed near-a --jobs 4 --times 8 --out output/near/a [--variants 檔案.json] [--model 1]
//   node scripts/riichi-lab/bench/teacher/near-fork.js show output/near/a-*.jsonl
//
// 四家都用 standard 打。每次「近聽牌」的決定（分類見 mix.js），問每個改法（standard 改參數）和模型版會打哪張；
// 有人選得不一樣，就把還沒摸的牌重洗 times 次，每一種選擇用同一副重洗的牌各打一遍，之後大家都照 standard 打。
// 所以量的是「只改這一次決定，差幾點」；乘上每局出現幾次，就是每局大約差幾點。這裡看得到全部的牌，只用來量結果。
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { ModelBot } from '../../../../src/ai/riichi/model/bot.js';
import { Match } from '../../../../src/core/riichi/match.js';
import { isRedFive } from '../../../../src/core/riichi/tiles.js';
import { Rng } from '../../../../src/core/rng.js';
import { kindOf } from '../../../../src/core/tiles.js';
import { OURS, makeWall, wallOrderOf } from '../../crosscheck.js';
import { loadEngine } from '../model-engine.js';
import { copyMatch, finish, reshuffle } from './fork.js';
import { kindOfDecision } from './mix.js';

/** 要比的改法：名稱 → 參數。空的就是現在的 standard */
export const VARIANTS = {
  'swap 0': { swap: 0 }, 'swap 0.5': { swap: 0.5 }, 'swap 2': { swap: 2 }, 'swap 3': { swap: 3 }, 'swapDeep 2': { swapDeep: 2 }, 'swapDeep 2 swap 2': { swap: 2, swapDeep: 2 },
  'callDeep 0': { callDeep: 0 }, 'callDeep 2': { callDeep: 2 }, '吃碰 ×0.5': { ponRate: 0.6, chowRate: 0.22 }, '吃碰 ×1.5': { ponRate: 1.8, chowRate: 0.68 },
  '榮和 ×0.7': { ronRiichi: 0.32, ronSilent: 0.49 }, '榮和 ×1.3': { ronRiichi: 0.58, ronSilent: 0.91 }, 'rival 0.008': { rival: 0.008 }, 'rival 0.03': { rival: 0.03, rivalMax: 0.35 },
  'tenpaiEnd 0': { tenpaiEnd: 0 }, 'tenpaiEnd 3000': { tenpaiEnd: 3000 }, 'winExtra 0': { winExtra: 0 }, 'winExtra 4000': { winExtra: 4000 }, 'danger 0.5': { danger: 0.5 }, 'danger 1.4': { danger: 1.4 }, 'push 0': { push: 0 }, 'push 1': { push: 1 },
};
const key = (/** @type {any} */ a) => (a.type === 'discard' ? `${kindOf(a.tile)}${isRedFive(a.tile) ? 'r' : ''}${a.ready ? '!' : ''}` : a.type);

/** 打一場 @param {{seed:string, times:number, variants:Record<string,any>, engine:any}} o */
export async function playNear({ seed, times, variants, engine }) {
  const bots = [0, 1, 2, 3].map(() => createBot('standard')), others = Object.entries(variants).map(([name, style]) => ({ name, bot: createBot('standard', { style }) })), out = [];
  const match = new Match({ rules: OURS, seed, startingDealer: 0 });
  let hands = 0, near = 0;
  while (!match.over) {
    const hand = match.startHand({ wallOrder: wallOrderOf(makeWall(new Rng(`${seed}/wall-${match.handNumber + 1}`), null)) }), models = engine ? [0, 1, 2, 3].map(() => new ModelBot(engine)) : [];
    let n = 0;
    hands++;
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const obs = match.observe(seat), bot = bots[seat], calm = req.kind === 'turn' && req.options.length > 1 && kindOfDecision(obs, req) === 'near';
      if (!calm) { hand.submit(seat, bot.decide(obs, req)); continue; }
      near++;
      bot.trace = { table: null, rows: [], calls: [], stay: null };
      const action = bot.decide(obs, req), rows = bot.trace.rows;
      bot.trace = null;
      const picks = { standard: action };
      for (const o of others) picks[o.name] = o.bot.decide(obs, req);
      if (engine) picks['模型版'] = await models[seat].decide(null, req, match);
      const arms = new Map(Object.values(picks).filter((a) => a.type === 'discard').map((a) => [key(a), a]));
      if (arms.size > 1 && action.type === 'discard') {
        const at = `${seed}/${match.handNumber}/${seat}/${n++}`, real = Object.fromEntries([...arms].map(([k]) => [k, []])), end = Object.fromEntries([...arms].map(([k]) => [k, [0, 0]]));
        for (let i = 0; i < times; i++) for (const [k, act] of arms) {
          const m = copyMatch(match);
          reshuffle(m.hand, new Rng(`${at}/${i}`));
          m.hand.submit(seat, act.ready ? { type: 'discard', tile: act.tile, ready: true } : { type: 'discard', tile: act.tile });
          const r = finish(m, bots, seat);
          real[k].push(r.deltas[seat]);
          if (r.wins.some((w) => w.seat === seat)) end[k][0]++; else if (r.type === 'win' && r.loser === seat) end[k][1]++;
        }
        out.push({ at, picks: Object.fromEntries(Object.entries(picks).map(([k, a]) => [k, key(a)])), real, end, ev: rows.slice(0, 8).map((r) => [r.kind, r.shanten, Math.round(r.ev), Math.round(r.worth)]), obs, req });
      }
      hand.submit(seat, action);
    }
    match.finishHand();
    if (match.handNumber > 200) throw new Error('這一場打不完');
  }
  return { out, hands, near };
}

async function worker() {
  const a = JSON.parse(process.argv[3]), engine = Number(a.model) ? await loadEngine() : null, variants = a.variants ? JSON.parse(readFileSync(a.variants, 'utf8')) : VARIANTS;
  writeFileSync(a.out, '');
  process.on('message', async (wall) => {
    if (wall === null) { process.disconnect(); process.exit(0); }
    const { out, hands, near } = await playNear({ seed: `${a.seed}/${wall}`, times: Number(a.times), variants, engine });
    appendFileSync(a.out, `${[...out, { wall, hands, near }].map((r) => JSON.stringify(r)).join('\n')}\n`);
    process.send('done');
  });
  process.send('ready');
}

async function run(args) {
  const arg = { matches: '8', from: '0', seed: 'near-smoke', jobs: '4', times: '8', model: '1', variants: '', out: 'output/near/smoke' };
  for (let i = 0; i < args.length; i += 2) arg[args[i].slice(2)] = args[i + 1];
  mkdirSync(dirname(arg.out), { recursive: true });
  const todo = Array.from({ length: Number(arg.matches) }, (_, i) => Number(arg.from) + i);
  await Promise.all(Array.from({ length: Number(arg.jobs) }, (_, i) => new Promise((ok, bad) => {
    const child = fork(fileURLToPath(import.meta.url), ['--near-worker', JSON.stringify({ ...arg, out: `${arg.out}-${i}.jsonl` })]);
    child.on('message', () => child.send(todo.length ? todo.shift() : null));
    child.on('exit', (code) => (code ? bad(new Error(`子程序結束 ${code}`)) : ok(undefined)));
  })));
}

/** 每種改法：跟 standard 選得不一樣的次數、那幾次平均差幾點、換成每家每局差幾點。誤差以一場為單位 */
export function summary(rows) {
  const games = new Map(), of = (w) => games.get(w) ?? games.set(w, { hands: 0, sum: {} }).get(w), G = {};
  for (const r of rows) if (r.hands) of(String(r.wall)).hands = r.hands * 4;
  for (const r of rows) {
    if (!r.picks) continue;
    const g = of(r.at.split('/').at(-4)), mean = (k) => r.real[k].reduce((a, b) => a + b, 0) / r.real[k].length, base = mean(r.picks.standard), n = r.real[r.picks.standard].length;
    for (const [name, k] of Object.entries(r.picks)) {
      if (k === r.picks.standard || !r.real[k]) continue;
      const s = (G[name] ??= { n: 0, win: 0, deal: 0 }), d = mean(k) - base;
      s.n++; s.win += (r.end[k][0] - r.end[r.picks.standard][0]) / n; s.deal += (r.end[k][1] - r.end[r.picks.standard][1]) / n;
      g.sum[name] = (g.sum[name] ?? 0) + d;
    }
  }
  const list = [...games.values()].filter((g) => g.hands), hands = list.reduce((a, g) => a + g.hands, 0);
  return Object.entries(G).map(([name, s]) => {
    const total = list.reduce((a, g) => a + (g.sum[name] ?? 0), 0), rate = total / hands;
    const err = Math.sqrt(list.reduce((a, g) => a + ((g.sum[name] ?? 0) - rate * g.hands) ** 2, 0) * (list.length / Math.max(1, list.length - 1))) / hands;
    return { name, n: s.n, 每局幾次: s.n / hands, 每次差: total / s.n, 每局差: rate, 誤差: err, 胡: (100 * s.win) / hands, 槍: (100 * s.deal) / hands };
  }).sort((a, b) => b.每局差 - a.每局差);
}

if (process.argv[2] === '--near-worker') await worker();
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'run') await run(process.argv.slice(3));
  else {
    const rows = process.argv.slice(3).flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    console.log(`${rows.filter((r) => r.hands).length} 場、${rows.filter((r) => r.picks).length} 個局面`);
    for (const s of summary(rows)) console.log(`${s.name}\t不同 ${s.n} 次（每局 ${s.每局幾次.toFixed(2)}）\t每次 ${s.每次差.toFixed(0)}\t每局 ${s.每局差.toFixed(1)} ± ${s.誤差.toFixed(1)}\t胡 ${s.胡.toFixed(2)}\t槍 ${s.槍.toFixed(2)}`);
  }
}
