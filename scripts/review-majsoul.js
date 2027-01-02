import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trainTable, readTable } from './majsoul/table.js';
import { loadPng } from './majsoul/png.js';
import { reviewIssues } from './majsoul/quality.js';

// Re-read exactly the saved PNGs. Never mix isolated frames into a continuous game.
const root = 'output/majsoul-video';
const dirs = process.argv.slice(2);
if (!dirs.length) throw Error('請指定有 review/ 和 table.jsonl 的影片分析目錄');
const model = trainTable();
const metrics = f => ({
  hands: Number(!!f.hand), indicators: Number(!!f.indicators),
  riverTiles: Object.values(f.rivers ?? {}).flat().filter(t => t.code).length,
  riverSlots: Object.values(f.rivers ?? {}).flat().length,
  melds: Number(!!f.melds && Object.values(f.melds).every(Boolean)),
  wall: Number(f.status.remaining != null), points: Number(!!f.status.pointsValid),
  threePlayer: Number(f.status.players === 3), replay: Number(f.actions.phase === 'replay'),
});
const results = [], before = {}, after = {};
for (const dir of dirs) {
  const folder = join(root,dir);
  const original = new Map(readFileSync(join(folder,'table.jsonl'),'utf8').trim().split('\n')
    .map(line => { const f = JSON.parse(line); return [f.file+'.png', f]; }));
  for (const file of readdirSync(join(folder,'review')).filter(f => f.endsWith('.png')).sort()) {
    const old = original.get(file);
    if (!old) throw Error('缺少原始判讀 '+file);
    const img = loadPng(join(folder,'review',file));
    img.video = true;
    const f = readTable(img,model);
    const prev = metrics(old), next = metrics(f);
    for (const k of Object.keys(prev)) {
      before[k] = (before[k] ?? 0) + prev[k];
      after[k] = (after[k] ?? 0) + next[k];
    }
    results.push({ dir, file, ms: old.ms, prev, next, ...f, issues:reviewIssues(f) });
  }
}
const summary = { frames: results.length, before, after };
writeFileSync(join(root,'recheck.json'),JSON.stringify({summary,results},null,2));
console.log(summary);
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const labels = {hands:'手牌', indicators:'寶牌指示牌', melds:'四家副露欄', wall:'剩餘牌數', points:'點數檢核'};
const rows = Object.entries(labels).map(([key,name]) =>
  '<tr><td>'+name+'</td><td>'+before[key]+'</td><td>'+after[key]+'</td></tr>').join('');
const cards = results.map(({dir,file,ms,next:n,actions,hand,indicators},i) => {
  const src = encodeURIComponent(dir)+'/review/'+encodeURIComponent(file);
  const video = encodeURIComponent(dir.split('-')[0])+'.mp4#t='+ms/1000;
  const tags = Object.keys(labels).filter(k=>!n[k]).map(k=>labels[k]);
  tags.push(...results[i].issues);
  const mode = [n.threePlayer?'三麻':'',n.replay?'牌譜':''].join(' ');
  return `<article><a href="${src}"><img loading="lazy" src="${src}"></a>
    <a href="${video}">#${i+1} · ${esc(dir.split('-')[0])} · ${ms/1000}s</a>
    <div>${mode} ${esc(actions.phase)} · 牌河 ${n.riverTiles}/${n.riverSlots}</div>
    <b>${tags.length?'待查 '+tags.join('、'):'欄位齊全'}</b>
    <details><summary>辨識內容</summary><pre>${esc(JSON.stringify({hand,indicators,...results[i]},null,2))}</pre></details></article>`;
}).join('');
writeFileSync(join(root,'recheck.html'),`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<title>雀魂離線複查</title><style>body{font:16px/1.6 system-ui;background:#102428;color:#eee;margin:3%}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(275px,1fr));gap:16px}
article{background:#19363b;padding:12px;min-width:0}img,select{width:100%}a{color:#98eee4}b{color:#ffd18a}
td,th{padding:0 18px;text-align:left}pre{overflow:auto;max-height:420px}select{padding:10px;margin:16px 0}</style>
<h1>雀魂離線複查 · ${results.length} 張</h1>
<p>同批截圖的欄位覆蓋量，含校準樣本。副露欄包含空陣列。三麻與牌譜可重疊。欄位齊全仍需核實牌面。</p>
<table><tr><th>欄位</th><th>原始</th><th>複查</th></tr>${rows}
<tr><td>牌河已讀格／偵測格</td><td>${before.riverTiles}/${before.riverSlots}</td><td>${after.riverTiles}/${after.riverSlots}</td></tr></table>
<select onchange="for(const a of document.querySelectorAll('article'))a.hidden=!a.innerTextForFilter.includes(this.value)">
<option value="">全部截圖</option>${['待查',...Object.values(labels),'牌河','動作','桌面','手牌張數','槓與指示牌數','牌數異常','三麻','牌譜','欄位齊全'].map(t=>'<option>'+t+'</option>').join('')}</select>
<main>${cards}</main><script>for(const a of document.querySelectorAll('article')) a.innerTextForFilter=a.querySelector('b').textContent+' '+a.querySelector('div').textContent.split('·')[0]</script></html>`);
