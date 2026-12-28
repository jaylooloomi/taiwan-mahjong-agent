// 近聽牌的選牌：每種改法跟 mortal 的評分差多少。便宜，只用來篩要不要實際打（near-fork.js、正式比賽）。
//   node scripts/riichi-lab/bench/teacher/near-scan.js 改法.json|- 每幾筆取一筆 檔案…   （檔案是 record.js 存的）
// 落差＝mortal 給它自己選的牌的評分 − 給這個改法選的牌的評分，超過 3 算 3；同一批局面和 standard 成對比較，誤差以一場為單位。
import { fork } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { paiOf } from '../mjai.js';
import { VARIANTS } from './near-fork.js';
import { kindOfDecision } from './mix.js';

if (process.argv[2] === '--scan-worker') {
  const { file, every, offset, variants } = JSON.parse(process.argv[3]), out = [], bots = Object.entries({ standard: {}, ...variants }).map(([n, style]) => [n, createBot('standard', { style }), { ms: 0 }]);
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (!line || i % every !== offset) return;
    const r = JSON.parse(line);
    if (r.req.kind !== 'turn' || !r.q || !/^[1-9ESWNPFC]/.test(r.theirs) || kindOfDecision(r.obs, r.req) !== 'near') return;
    const row = { game: `${file}/${String(r.at).split('/')[0]}`, d: {} };
    for (const [n, b, o] of bots) {
      const t = performance.now(), a = b.decide(r.obs, r.req);
      o.ms += performance.now() - t;
      const q = a.type === 'discard' ? r.q[paiOf(a.tile)] : undefined;
      row.d[n] = q === undefined ? null : Math.min(3, r.q[r.theirs] - q);
    }
    out.push(row);
  });
  process.send({ out, ms: Object.fromEntries(bots.map(([n, , o]) => [n, o.ms / Math.max(1, out.length)])) }, () => process.exit(0));
} else {
  const [from, every, ...files] = process.argv.slice(2), variants = from === '-' ? VARIANTS : JSON.parse(readFileSync(from, 'utf8')), all = [], ms = {}, todo = files.slice();
  const one = (file) => new Promise((ok, bad) => {
    const c = fork(fileURLToPath(import.meta.url), ['--scan-worker', JSON.stringify({ file, every: Number(every), offset: 0, variants })]);
    c.on('message', (m) => { all.push(...m.out); for (const k in m.ms) (ms[k] ??= []).push(m.ms[k]); });
    c.on('exit', (code) => (code ? bad(new Error(`結束 ${code}`)) : ok(undefined)));
  });
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()); }));
  const res = Object.keys(ms).map((n) => {
    const rows = all.filter((r) => r.d[n] !== null && r.d.standard !== null), games = new Map();
    for (const r of rows) games.set(r.game, (games.get(r.game) ?? 0) + r.d[n] - r.d.standard);
    const sum = [...games.values()].reduce((a, b) => a + b, 0), err = Math.sqrt([...games.values()].reduce((a, b) => a + b * b, 0));
    return { n, gap: rows.reduce((a, r) => a + r.d[n], 0) / rows.length, same: rows.filter((r) => r.d[n] < 1e-6).length / rows.length, d: sum / rows.length, err: err / rows.length, moved: rows.filter((r) => r.d[n] !== r.d.standard).length / rows.length, ms: ms[n].reduce((a, b) => a + b, 0) / ms[n].length };
  }).sort((a, b) => a.gap - b.gap);
  console.log(`${all.length} 個局面、${new Set(all.map((r) => r.game)).size} 場`);
  for (const r of res) console.log(`${r.n}\t落差 ${r.gap.toFixed(4)}（和 standard 差 ${(1000 * r.d).toFixed(1)} ± ${(1000 * r.err).toFixed(1)} 千分）\t一樣 ${(100 * r.same).toFixed(1)}%\t改選 ${(100 * r.moved).toFixed(1)}%\t${r.ms.toFixed(0)} 毫秒`);
}
