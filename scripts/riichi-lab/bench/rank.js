// 從 data/ 的成績檔重算 docs/riichi-experiments.md 的表格（印出 Markdown，貼進文件）。
//   node scripts/riichi-lab/bench/rank.js
// 差異都是同一副牌山成對比較；一桌沒有基準的牌山不算。
import { existsSync, readFileSync } from 'node:fs';
import { compare, faultsOf, summarize } from './stats.js';

const BASE = { final: 'standard-B-final', prelim: 'standard-B-prelim', valid2: 'valid2-standard-B', valid3: 'valid3-standard-B' };
// [名稱, 類型, 檔名（B 是對手）, 哪一批牌山]
const LIST = [
  ['mortal', '外部模型', 'mortal-B-final', 'final'], ['近聽牌選牌換成 mortal', '拆解實驗', 'mix-near-B', 'final'],
  ['D（B＋C）', '自己的規則', 'r3-d-B', 'final'], ['B：換牌算到 2 向聽', '自己的規則', 'r3-b-B', 'final'],
  ['威脅攻守換成 mortal', '拆解實驗', 'mix-threat-B', 'final'], ['A：換牌算到 1 向聽', '自己的規則', 'r3-a-B', 'final'],
  ['離聽牌遠的選牌換成 mortal', '拆解實驗', 'mix-far-B', 'final'], ['C：對沒立直的人少退', '自己的規則', 'r3-c-B', 'final'],
  ['`standard`', '現在的打法', 'standard-B-final', 'final'], ['留牌分數', '自己的規則', 'keep-B', 'final'],
  ['叫牌換成 mortal', '拆解實驗', 'mix-call-B', 'final'], ['立直換成 mortal', '拆解實驗', 'mix-riichi-B', 'final'],
  ['alphajong', '外部規則', 'alphajong-B-prelim', 'prelim'], ['majiang', '外部規則', 'majiang-B-prelim', 'prelim'],
  ['akagi', '外部模型', 'akagi-B-prelim', 'prelim'], ['mahjong-helper', '外部規則', 'mahjong-helper-B-prelim', 'prelim'],
  ['`standard`（初選牌山）', '現在的打法', 'standard-B-prelim', 'prelim'], ['mortal（初選牌山）', '外部模型', 'mortal-B-prelim', 'prelim'],
  ['`standard`（驗收牌山）', '現在的打法', 'valid2-standard-B', 'valid2'], ['D（驗收牌山）', '自己的規則', 'valid2-d-B', 'valid2'],
  ['`standard` 舊版（A 的驗收牌山）', '舊的打法', 'valid3-standard-B', 'valid3'], ['A＝現在的 `standard`（驗收牌山）', '現在的打法', 'valid3-a-B', 'valid3'],
];
const file = (name, foe) => new URL(`data/${name.replace('B', foe)}.jsonl`, import.meta.url);
const load = (url) => readFileSync(url, 'utf8').trim().split('\n').slice(1).map((l) => JSON.parse(l));
const put = (v, d = 0) => `${v < 0 && Number(v.toFixed(d)) ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const pm = ([v, e], d = 0, sign = false) => `${sign && Number(v.toFixed(d)) > 0 ? '+' : ''}${put(v, d)} ± ${e.toFixed(d)}`;

const all = {};
for (const foe of ['majiang', 'basic']) {
  const rows = [];
  for (const [name, , f, set] of LIST) {
    const url = file(f, foe);
    if (!existsSync(url)) continue;
    const mine = load(url), base = load(file(BASE[set], foe)), walls = new Set(mine.map((r) => r.wall)), same = base.filter((r) => walls.has(r.wall));
    const s = summarize(mine), c = f === BASE[set] ? null : compare(mine, same);
    (all[name] ??= {})[foe] = c?.每局輸贏 ?? [0, 0];
    rows.push([s.每局輸贏[0], set, `| ${name} | ${(mine.length * 4).toLocaleString('en')} | ${pm(s.每局輸贏)} | ${c ? pm(c.每局輸贏, 0, true) : '基準'} | ${put(s.胡牌[0], 1)} | ${c ? pm(c.胡牌, 1, true) : '—'} | ${put(s.自摸[0], 1)} | ${put(s.放槍[0], 1)} | ${c ? pm(c.放槍, 1, true) : '—'} | ${Math.round(s.平均打點[0]).toLocaleString('en')} | ${s.平均名次[0].toFixed(3)} | ${s.每次毫秒.toFixed(0)} | ${faultsOf(mine).badRate ? `${(faultsOf(mine).badRate * 100).toFixed(4)}%` : 0} |`]);
  }
  for (const set of ['final', 'prelim', 'valid2', 'valid3']) {
    const part = rows.filter((r) => r[1] === set).sort((a, b) => b[0] - a[0]);
    if (part.length) console.log(`\n### 對 ${foe} ×3（牌山種子 ${{ final: 'final', prelim: 'prelim', valid2: 'keep-valid2', valid3: 'keep-valid3' }[set]}）\n\n| 方案 | 場數 | 每局輸贏 | 和 \`standard\` 差異 | 胡牌％ | 差異 | 自摸％ | 放槍％ | 差異 | 平均打點 | 平均名次 | 每次毫秒 | 出錯 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n${part.map((r) => r[2]).join('\n')}`);
  }
}
console.log('\n### 兩桌平均\n\n| 方案 | 類型 | 平均差 | 對 majiang | 對 basic |\n|---|---|---:|---:|---:|');
const both = LIST.map(([name, type]) => { const m = all[name]?.majiang, b = all[name]?.basic; return { name, type, m, b, v: m && b ? [(m[0] + b[0]) / 2, Math.hypot(m[1], b[1]) / 2] : null }; });
for (const r of both.filter((x) => !x.name.includes('牌山')).sort((x, y) => (y.v ?? y.b)[0] - (x.v ?? x.b)[0])) console.log(`| ${r.name} | ${r.type} | ${r.v ? pm(r.v, 0, true) : '只有一桌'} | ${r.m ? pm(r.m, 0, true) : '—'} | ${r.b ? pm(r.b, 0, true) : '—'} |`);
