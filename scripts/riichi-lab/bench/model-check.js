// 內建的模型打法，和外部的 mortal 在同一個局面各選一次，看有沒有不同。照 mortal 的選擇往下打。
//   node scripts/riichi-lab/bench/model-check.js 場數 種子 [把 mortal 的選擇存到哪個檔案]
import { writeFileSync } from 'node:fs';
import { createBot } from '../../../src/ai/riichi/bots.js';
import { Match } from '../../../src/core/riichi/match.js';
import { OURS } from '../crosscheck.js';
import { createAgent, entrant } from './entrants.js';
import { createModelBot } from './model-engine.js';
import { ModelBot } from '../../../src/ai/riichi/model/bot.js';

const [games = '2', seed = 'model-check', save] = process.argv.slice(2), text = (a) => `${a.type}${a.ready ? '立直' : ''}${a.tile ?? a.kind ?? ''}${a.tiles ?? ''}`;
const theirs = createAgent(entrant('mortal')), { engine } = await createModelBot(), n = { 決定: 0, 不同: 0, 出錯: 0 }, kinds = {}, times = [], picks = [];
for (let g = 0; g < Number(games); g++) {
  const match = new Match({ rules: OURS, seed: `${seed}/${g}`, startingDealer: 0 }), me = g % 4, others = createBot(g % 2 ? 'aggressive' : 'standard');
  theirs.reset(); let mine = new ModelBot(engine);
  while (!match.over) {
    const hand = match.startHand();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat); if (!req) continue;
      const obs = match.observe(seat);
      if (seat !== me) { hand.submit(seat, others.decide(obs, req)); continue; }
      const a = theirs.decide(obs, req, match), at = performance.now(); let b = null;
      try { b = await mine.decide(obs, req, match); } catch (e) { n.出錯++; console.log(e.stack.slice(0, 300)); }
      times.push(performance.now() - at); n.決定++; picks.push(text(a));
      const kind = a.ready ? '立直' : a.type; kinds[kind] = (kinds[kind] ?? 0) + 1;
      if (!b || text(a) !== text(b)) { n.不同++; console.log(`${seed}/${g} 第 ${match.handNumber} 局 ${req.kind}：mortal ${text(a)}，內建 ${b && text(b)}`); mine = new ModelBot(engine); }
      hand.submit(seat, a);
    }
    match.finishHand();
  }
}
times.sort((x, y) => x - y);
console.log(JSON.stringify({ seed, ...n, kinds, faults: theirs.faults, 毫秒: { 中位: Math.round(times[times.length >> 1]), p99: Math.round(times[Math.floor(times.length * 0.99)]), 最慢: Math.round(times.at(-1)) } }));
if (save) writeFileSync(save, `${JSON.stringify({ seed, games: Number(games), picks })}\n`);
await theirs.close?.();
