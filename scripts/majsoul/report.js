import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LABELS, NAMES } from '../../src/core/tiles.js';
import { doraOf } from '../../src/core/riichi/tiles.js';

const kind = code => LABELS.indexOf(code.replace(/^0/, '5'));
const name = code => (code.startsWith('0') ? '赤' : '') + NAMES[kind(code)];
const show = t => name(t.code) + (t.dora ? '◆'.repeat(t.dora) : '');
const reason = { moving: '手牌不完整', indicator: '無法確認指示牌', tile: '牌面不明', table: '未見指示牌', layout: '尺寸不符' };

export function writeReport(dir) {
  const rows = ['截圖,狀態,指示牌,寶牌,手牌,摸牌,手牌與摸牌寶牌合計（含赤五）'];
  for (const line of readFileSync(join(dir, 'hands.jsonl'), 'utf8').split('\n')) {
    if (!line) continue;
    const { file, unknown, indicators, hand, draw } = JSON.parse(line);
    const safe = '"' + file.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
    if (unknown) rows.push([safe, reason[unknown], '', '', '', '', ''].join(','));
    else rows.push([safe, '已辨識', indicators.map(name).join(' '),
      indicators.map(i => NAMES[doraOf(kind(i))]).join(' '), hand.map(show).join(' '),
      draw ? show(draw) : '', hand.reduce((n, t) => n + t.total, draw?.total ?? 0)].join(','));
  }
  writeFileSync(join(dir, 'hands.csv'), '\uFEFF' + rows.join('\r\n'));
}
