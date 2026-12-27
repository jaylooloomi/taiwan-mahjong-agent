// 印出成績表：每一份成績和基準檔用同一副牌山成對比較，依每局輸贏排序。
//
//   node scripts/riichi-lab/bench/adapters/mahjong-helper/compare.js <基準.jsonl> <成績.jsonl>…
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { compare, summarize } from '../../stats.js';

const load = (file) => readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(1).map((l) => JSON.parse(l)).sort((a, b) => a.wall - b.wall);
const [base, ...files] = process.argv.slice(2), old = load(base);
const sign = (x, d = 0) => `${x < 0 ? '−' : '+'}${Math.abs(x).toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pair = ([m, se], d = 0) => `${sign(m, d)} ± ${se.toFixed(d)}`;
console.log('| 規則 | 場數 | 每局輸贏 | 差 | 幾個標準誤 | 胡牌％ | 差 | 自摸％ | 差 | 放槍％ | 差 | 副露％ | 立直％ | 平均打點 | 平均名次 | 出錯 | 補的比例 |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const { name, s, d } of [base, ...files].map((f) => { const rows = load(f); return { name: basename(f, '.jsonl'), s: summarize(rows), d: compare(rows, old) }; }).sort((x, y) => y.s.每局輸贏[0] - x.s.每局輸贏[0])) {
  const f = s.出錯, filled = Object.values(f.fill).reduce((a, b) => a + b, 0), same = d.每局輸贏[1] === 0;
  const diff = (k, n) => (same ? '—' : pair(d[k], n));
  console.log(`| ${name} | ${s.matches.toLocaleString('en')} | ${pair(s.每局輸贏)} | ${diff('每局輸贏', 0)} | ${same ? '—' : sign(d.每局輸贏[0] / d.每局輸贏[1], 1)} | ${s.胡牌[0].toFixed(1)} | ${diff('胡牌', 1)} | ${s.自摸[0].toFixed(1)} | ${diff('自摸', 1)} | ${s.放槍[0].toFixed(1)} | ${diff('放槍', 1)} | ${s.副露[0].toFixed(1)} | ${s.立直[0].toFixed(1)} | ${Math.round(s.平均打點[0]).toLocaleString('en')} | ${s.平均名次[0].toFixed(3)} ± ${s.平均名次[1].toFixed(3)} | ${f.illegal + f.timeout + f.crash + f.error} | ${(100 * filled / Math.max(1, f.decisions)).toFixed(1)}% |`);
}
