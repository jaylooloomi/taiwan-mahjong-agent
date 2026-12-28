// 前兩名分數接近時改用模擬挑選，實際多幾點？
//
//   node scripts/riichi-lab/bench/search/gap.js calibrate --matches 10 --from 9000 --seed mortal-search-tune --jobs 4
//   node scripts/riichi-lab/bench/search/gap.js run --matches 200 --seed mortal-search-tune --jobs 4 --save 檔案.jsonl
//   node scripts/riichi-lab/bench/search/gap.js show 檔案.jsonl
//   run 加 --setting 門檻/次數/抽樣機率：只驗一個設定（例如 0.219/16/0.26）
//
// 四家都用模型版打。分數差在門檻內的局面照固定機率抽樣，用打法自己的模擬（只看公開資訊）挑一張；
// 選得和模型不同時，換一組獨立的重洗、保留別家真正的手牌、四家都用模型版打完，量兩張實際差幾點。
// 沒抽到的用抽樣機率補回來。一場存一行，用同一個檔案再跑會接著跑。
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { ModelBot } from '../../../../src/ai/riichi/model/bot.js';
import { Match } from '../../../../src/core/riichi/match.js';
import { Rng } from '../../../../src/core/rng.js';
import { paiOf } from '../mjai.js';
import { OURS, makeWall, wallOrderOf } from '../../crosscheck.js';
import { copyMatch, reshuffle } from '../teacher/fork.js';
import { kindOfDecision } from '../teacher/mix.js';
import { closePair, prefersSecond, simulate } from './search-bot.js';
import { loadFast } from './engine.js';

/** 分數差的門檻（觸發約 5%、10%、20%）和每一段抽樣的機率；開跑前定好 */
export const GAPS = JSON.parse(readFileSync(new URL('./gaps.json', import.meta.url), 'utf8'));
export const TIMES = [16, 64];

/** 複製的牌局由四家模型打到這局結束；別家手牌是真的，沒摸的牌重洗 */
export async function modelFinish(match, seat, act, engine, rng) {
  const m = copyMatch(match), { hand } = m, bots = [0, 1, 2, 3].map(() => new ModelBot(engine));
  hand.events = match.hand.events.slice(); // 模型要從這局開頭讀公開事件
  if (rng) reshuffle(hand, rng);
  hand.submit(seat, act);
  while (!hand.result) for (const { seat: s } of hand.pending()) { const req = hand.requestFor(s); if (req) hand.submit(s, await bots[s].decide(null, req, m)); }
  return hand.result;
}

const outcome = (r, seat) => (r.wins.some((w) => w.seat === seat) ? 1 : r.type === 'win' && r.loser === seat ? -1 : 0);

/** 打一場 @param {{seed:string, engine:any, measure:number, gaps?:any, times?:number[], only?:boolean}} o only：只記分數差，不模擬 */
export async function playGap({ seed, engine, measure, gaps = GAPS, times = TIMES, only = false }) {
  const match = new Match({ rules: OURS, seed, startingDealer: 0 }), models = [0, 1, 2, 3].map(() => new ModelBot(engine)), subs = [0, 1, 2, 3].map(() => createBot('standard')), out = { hands: 0, turns: 0, fired: gaps.map(() => 0), spots: [], all: [] };
  while (!match.over) {
    const hand = match.startHand({ wallOrder: wallOrderOf(makeWall(new Rng(`${seed}/wall-${match.handNumber + 1}`), null)) });
    out.hands++;
    let n = 0;
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const action = await models[seat].decide(null, req, match);
      if (req.kind === 'turn' && req.options.length > 1) {
        out.turns++;
        const pair = closePair(hand, req, models[seat].last), band = pair ? gaps.findIndex((g) => pair.gap < g.gap) : -1;
        if (only) out.all.push(pair ? pair.gap : null);
        else if (band >= 0) {
          out.fired[band]++;
          const at = `${seed}/${match.handNumber}/${seat}/${n++}`;
          if (new Rng(`${at}/抽樣`).next() < gaps[band].rate) {
            const s = simulate(match, seat, pair.first, pair.second, times.at(-1), subs), change = times.map((t) => prefersSecond(s.diff.slice(0, t)));
            const spot = { at: `${match.handNumber}/${seat}/${hand.players[seat].discards.length + 1}`, band, gap: +pair.gap.toFixed(5), kind: kindOfDecision(match.observe(seat), req), pick: [paiOf(pair.first.tile), paiOf(pair.second.tile)], diff: s.diff, ms: times.map((t) => Math.round(s.ms[t - 1])), relaxed: s.relaxed, change, real: null };
            if (change.includes(true)) {
              const start = performance.now(), pairs = await Promise.all(Array.from({ length: measure }, (_, i) => Promise.all([pair.first, pair.second].map((act) => modelFinish(match, seat, act, engine, new Rng(`${at}/量/${i}`))))));
              const sum = (f) => pairs.reduce((a, [x, y]) => a + f(y) - f(x), 0);
              Object.assign(spot, { real: pairs.map(([x, y]) => y.deltas[seat] - x.deltas[seat]), win: sum((r) => Number(outcome(r, seat) > 0)), deal: sum((r) => Number(outcome(r, seat) < 0)), measureMs: Math.round(performance.now() - start) });
            }
            out.spots.push(spot);
          }
        }
      }
      hand.submit(seat, action);
    }
    match.finishHand();
    if (match.handNumber > 200) throw new Error('這一場打不完');
  }
  return out;
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** 比值和誤差，以一場為單位 */
function ratio(rows, f, g) {
  const G = rows.reduce((a, r) => a + g(r), 0), m = G ? rows.reduce((a, r) => a + f(r), 0) / G : 0, n = rows.length;
  return [m, G && n > 1 ? Math.sqrt((rows.reduce((a, r) => a + (f(r) - m * g(r)) ** 2, 0) * n) / (n - 1)) / G : 0];
}
/** 六個設定（三種門檻 × 兩種次數）各自的成績 */
export function summary(rows, gaps = GAPS, times = TIMES) {
  const hands = (r) => 4 * r.hands, out = [];
  for (let g = 0; g < gaps.length; g++) for (let t = 0; t < times.length; t++) {
    const inside = (r) => r.spots.filter((s) => s.band <= g), changed = (r) => inside(r).filter((s) => s.change[t]), add = (list, f) => list.reduce((a, s) => a + f(s) / gaps[s.band].rate, 0);
    const ms = rows.flatMap(inside).map((s) => s.ms[t]).sort((a, b) => a - b), n = rows.flatMap(changed).length;
    out.push({
      gap: gaps[g].gap, times: times[t], n: ms.length, changed: n,
      觸發: (100 * rows.reduce((a, r) => a + r.fired.slice(0, g + 1).reduce((x, y) => x + y, 0), 0)) / rows.reduce((a, r) => a + r.turns, 0),
      改變: ratio(rows, (r) => 100 * add(changed(r), () => 1), (r) => add(inside(r), () => 1)),
      每次改變差: ratio(rows, (r) => add(changed(r), (s) => mean(s.real)), (r) => add(changed(r), () => 1)),
      每個局面差: ratio(rows, (r) => add(changed(r), (s) => mean(s.real)), (r) => add(inside(r), () => 1)),
      每局差: ratio(rows, (r) => add(changed(r), (s) => mean(s.real)), hands),
      胡: ratio(rows, (r) => add(changed(r), (s) => (100 * s.win) / s.real.length), hands), 槍: ratio(rows, (r) => add(changed(r), (s) => (100 * s.deal) / s.real.length), hands),
      毫秒: { 中位: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], 最慢: ms.at(-1), 超過5秒: (100 * ms.filter((x) => x > 5000).length) / ms.length },
    });
  }
  return out;
}

async function worker() {
  const a = JSON.parse(process.argv[3]), engine = await loadFast();
  process.on('message', async (wall) => {
    if (wall === null) { process.disconnect(); process.exit(0); }
    const { all, ...row } = await playGap({ seed: `${a.seed}/${wall}`, engine, measure: Number(a.measure), gaps: a.gaps, times: a.times, only: a.only });
    process.send({ wall, ...row, ...(a.only ? { all } : {}) });
  });
  process.send('ready');
}

async function run(args, only) {
  const arg = { matches: '10', from: '0', seed: 'mortal-search-tune', jobs: '4', measure: '16', save: '', setting: '' };
  for (let i = 0; i < args.length; i += 2) arg[args[i].slice(2)] = args[i + 1];
  const [gap, times, rate] = arg.setting.split('/').map(Number), head = { seed: arg.seed, measure: Number(arg.measure), gaps: arg.setting ? [{ gap, rate }] : GAPS, times: arg.setting ? [times] : TIMES }, rows = new Map();
  if (arg.save && existsSync(arg.save)) {
    const [first, ...lines] = readFileSync(arg.save, 'utf8').split('\n').filter(Boolean);
    if (first !== JSON.stringify(head)) throw new Error(`${arg.save} 是別的設定：${first}`);
    for (const l of lines) { const r = JSON.parse(l); rows.set(r.wall, r); }
  } else if (arg.save) writeFileSync(arg.save, `${JSON.stringify(head)}\n`);
  const todo = Array.from({ length: Number(arg.matches) }, (_, i) => Number(arg.from) + i).filter((w) => !rows.has(w)), start = Date.now();
  let bad = 0;
  await Promise.all(Array.from({ length: Math.min(todo.length, Number(arg.jobs)) }, () => new Promise((ok) => {
    const child = fork(fileURLToPath(import.meta.url), ['--gap-worker', JSON.stringify({ ...arg, ...head, only })]);
    child.on('message', (m) => {
      if (m !== 'ready') { rows.set(m.wall, m); if (arg.save) appendFileSync(arg.save, `${JSON.stringify(m)}\n`); }
      child.send(todo.length ? todo.shift() : null);
    });
    child.on('exit', (code) => { if (code) bad++; ok(undefined); });
  })));
  if (bad) process.exitCode = 1;
  console.log(`${rows.size} 場，${Math.round((Date.now() - start) / 1000)} 秒${bad ? `，${bad} 個子程序中途結束` : ''}`);
  return { rows: [...rows.values()], head };
}

function show(rows, { gaps, times = TIMES }) {
  const f = ([m, e], d = 1) => `${m.toFixed(d)} ± ${e.toFixed(d)}`;
  console.log(`${rows.length} 場、${rows.reduce((a, r) => a + r.hands, 0)} 局、${rows.reduce((a, r) => a + r.turns, 0)} 次自己這巡、抽樣 ${rows.reduce((a, r) => a + r.spots.length, 0)} 個局面`);
  for (const s of summary(rows, gaps, times).sort((a, b) => b.每局差[0] - a.每局差[0])) console.log(`門檻 ${s.gap}、${s.times} 次｜樣本 ${s.n}（改變 ${s.changed}）｜觸發 ${s.觸發.toFixed(1)}%｜改變 ${f(s.改變)}%｜每次改變 ${f(s.每次改變差, 0)}｜每個局面 ${f(s.每個局面差, 0)}｜每局 ${f(s.每局差)}（${(s.每局差[0] / (s.每局差[1] || 1)).toFixed(2)} 倍）｜胡 ${f(s.胡, 2)}｜槍 ${f(s.槍, 2)}｜毫秒 ${JSON.stringify(s.毫秒)}`);
}

if (process.argv[2] === '--gap-worker') await worker();
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , mode, ...rest] = process.argv;
  if (mode === 'show') { const [head, ...lines] = readFileSync(rest[0], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); show(lines, head); }
  else {
    const { rows, head } = await run(rest, mode === 'calibrate');
    if (mode === 'calibrate') {
      const all = rows.flatMap((r) => r.all), gaps = all.filter((x) => x !== null).sort((a, b) => a - b);
      console.log(`自己這巡 ${all.length} 次，前兩名都是打牌 ${gaps.length} 次；每場 ${(all.length / rows.length).toFixed(0)} 次、${(rows.reduce((a, r) => a + r.hands, 0) / rows.length).toFixed(1)} 局`);
      for (const p of [0.05, 0.1, 0.2]) console.log(`${p * 100}% → ${gaps[Math.floor(all.length * p)]}`);
    } else show(rows, head);
  }
}
