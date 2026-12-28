// 混合打法的對照表和判定；標準在開跑前寫在 notes/mortal-hybrid.md，這裡照著算。
//   node scripts/riichi-lab/bench/teacher/hybrid-report.js tune          挑選
//   node scripts/riichi-lab/bench/teacher/hybrid-report.js valid h1|h2   驗收
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { METRICS, compare, faultsOf, ratio, seOf, summarize } from '../stats.js';

export const FOES = ['majiang', 'basic'];
const WALLS = { tune: 300, valid: 1200 }, NAMES = { mortal: '原版 Mortal', h1: 'H1 可立直的那一巡給 standard', h2: 'H2 只有要不要立直給 standard' };
const load = (who, foe, step) => {
  const url = new URL(`../data/hybrid-${who}-${foe}-${step}.jsonl`, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8').trim().split('\n').slice(1).map((l) => JSON.parse(l)).sort((a, b) => a.wall - b.wall) : [];
};
const num = (v, d) => `${v < 0 && Number(v.toFixed(d)) ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const pm = ([v, e], d, sign = false) => `${sign && Number(v.toFixed(d)) > 0 ? '+' : ''}${num(v, d)} ± ${e.toFixed(d)}`;

/** 兩桌平均的差：先把同一編號牌山的兩桌差平均，再以牌山為單位算誤差 @param {{mine:any[], base:any[]}[]} tables */
export function average(tables, metric) {
  const walls = tables.map((t) => { const has = new Set(t.base.map((r) => r.wall)); return new Set(t.mine.map((r) => r.wall).filter((w) => has.has(w))); });
  const both = [...walls[0]].filter((w) => walls.every((s) => s.has(w))), pick = (rows) => { const by = new Map(rows.map((r) => [r.wall, r])); return both.map((w) => by.get(w)); };
  const each = tables.map((t) => { const x = ratio(pick(t.mine), METRICS[metric]), y = ratio(pick(t.base), METRICS[metric]); return { m: x.m - y.m, parts: x.parts.map((v, i) => v - y.parts[i]) }; });
  return [each.reduce((a, x) => a + x.m, 0) / each.length, seOf(both.map((_, i) => each.reduce((a, x) => a + x.parts[i], 0) / each.length))];
}

/** 事先寫好的五條驗收標準 */
export function judge(tables) {
  const ev = average(tables, '每局輸贏'), rank = average(tables, '平均名次'), diffs = tables.map((t) => compare(t.mine, t.base));
  const bad = (rows) => { const f = faultsOf(rows); return { n: f.illegal + f.timeout + f.crash + f.error, decisions: f.decisions }; }, sum = (k) => tables.map((t) => bad(t[k])).reduce((a, b) => ({ n: a.n + b.n, decisions: a.decisions + b.decisions }));
  const mine = sum('mine'), base = sum('base');
  return {
    ev, rank,
    a: ev[0] > 2 * ev[1], b: diffs.every((d) => d.每局輸贏[0] >= 0), c: rank[0] <= 0,
    d: diffs.every((d) => d.放槍[0] <= 2 * d.放槍[1]), e: mine.n <= base.n && mine.n < 0.001 * mine.decisions,
  };
}

const COLS = [['每局輸贏', 0], ['平均名次', 3], ['胡牌', 1], ['自摸', 1], ['放槍', 2], ['平均打點', 0], ['立直', 1]];
function main() {
  const [step = 'tune', only] = process.argv.slice(2), who = step === 'tune' ? ['h1', 'h2'] : [only ?? 'h2'], base = Object.fromEntries(FOES.map((f) => [f, load('mortal', f, step)]));
  let full = true;
  for (const foe of FOES) {
    const rows = ['mortal', ...who].map((w) => ({ w, rows: load(w, foe, step) })).filter((x) => x.rows.length);
    console.log(`\n### 對 ${foe} ×3\n\n| 方案 | 場數 | ${COLS.map(([k]) => `${k}${/胡牌|自摸|放槍|立直/.test(k) ? '％' : ''}`).join(' | ')} | 出錯 |\n|---|---:|${COLS.map(() => '---:|').join('')}---:|`);
    for (const { w, rows: r, s } of rows.map((x) => ({ ...x, s: summarize(x.rows) })).sort((x, y) => y.s.每局輸贏[0] - x.s.每局輸贏[0])) {
      const c = w === 'mortal' ? null : compare(r, base[foe]), f = s.出錯;
      console.log(`| ${NAMES[w]} | ${s.matches.toLocaleString('en')} | ${COLS.map(([k, d]) => `${pm(s[k], d)}${c ? `（${pm(c[k], d, true)}）` : ''}`).join(' | ')} | ${f.illegal + f.timeout + f.crash + f.error} |`);
    }
  }
  console.log('\n### 兩桌平均的差（和原版 Mortal）\n');
  for (const w of who) {
    const tables = FOES.map((f) => ({ mine: load(w, f, step), base: base[f] }));
    for (const t of tables) if (t.mine.length !== WALLS[step] || t.base.length !== WALLS[step]) full = false;
    if (tables.some((t) => !t.mine.length || !t.base.length)) { console.log(`${w}：還沒有成績`); continue; }
    const j = judge(tables);
    console.log(`${w}：每局輸贏 ${pm(j.ev, 1, true)}、平均名次 ${pm(j.rank, 4, true)}${step === 'valid' ? `；a ${j.a} b ${j.b} c ${j.c} d ${j.d} e ${j.e} → ${full ? (j.a && j.b && j.c && j.d && j.e ? '通過' : '沒通過') : '未完成'}` : ''}`);
  }
  if (!full) console.log('\n**未完成**：還沒打滿，不能下結論。');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
