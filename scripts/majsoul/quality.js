import { checkTiles, countedMeld, seats } from './track.js';

// Single-frame checks only. Do not fill holes from unrelated review images.
export function reviewIssues(f) {
  const issues = [];
  const groups = seats.map(s => f.melds?.[s]);
  const lines = seats.map(s => f.rivers?.[s]);
  if (lines.some(line => !line || line.some(tile => !tile.code))) issues.push('牌河');
  if (f.actions.phase === 'unknown') issues.push('動作');
  if (f.status.unknown === 'table') issues.push('桌面');
  if (f.status.players === 3) return issues;
  if (f.hand && groups[0] && f.hand.length + 3*groups[0].length !== 13 + Number(!!f.afterCall))
    issues.push('手牌張數');
  const melds = groups.filter(Boolean).flat();
  if (groups.every(Boolean) && f.indicators &&
      f.indicators.length !== 1 + melds.filter(m => m.type === 'kong').length)
    issues.push('槓與指示牌數');
  const visible = [...(f.hand ?? []).map(t=>t.code), f.draw?.code, ...(f.indicators ?? []),
    ...lines.filter(Boolean).flat().map(t=>t.code)].filter(Boolean);
  const error = checkTiles([...visible, ...melds.flatMap(countedMeld)]);
  if (error) issues.push('牌數異常 ' + error);
  return issues;
}
