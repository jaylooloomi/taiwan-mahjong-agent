import { LABELS } from '../../src/core/tiles.js';
import { shanten, waits } from '../../src/core/riichi/shape.js';

const kind = code => LABELS.indexOf(code?.replace(/^0/, '5'));
const seats = ['right','opposite','left'];

// Only the threatening player's own river gives permanent genbutsu.
// Suji and exhausted honors are lower-risk estimates, never guaranteed safe.
function risk(k, river, visible) {
  if (river.has(k)) return 0;
  if (k >= 27) return visible[k] >= 3 ? 1 : visible[k] >= 2 ? 4 : 7;
  const rank = k % 9;
  const suji = (rank < 3 || river.has(k-3)) && (rank > 5 || river.has(k+3));
  return (suji ? 3 : 9) + Math.min(rank,8-rank);
}

export function strategy(f) {
  const {status,actions,hand,draw} = f;
  if (!draw || status.turn !== 'self' || status.unknown || ![1,4,7,10,13].includes(hand?.length)) return;
  const choosing = actions.phase === 'readyDiscard';
  const ready = actions.buttons.some(b=>b.type==='ready');
  if (!choosing && !ready && actions.buttons.length) return;
  const need = (hand.length-1)/3;
  const tiles = [...hand,draw], counts = new Uint8Array(34);
  const kinds = tiles.map(t=>kind(t?.code));
  if (kinds.some(k=>k<0 || k>=34 || ++counts[k]>4)) return;
  const own = f.rivers?.self ?? [];
  if (!choosing && (status.riichi?.self || own.some(t=>t?.riichi)))
    return {type:'discard',tile:draw.code};
  if (ready || choosing) {
    const melds = f.melds?.self ?? [];
    if (melds.length !== 4-need || melds.some(m=>m?.kong!=='concealed')) return;
  }
  const threats = seats.filter(s=>status.riichi?.[s] || f.rivers?.[s]?.some(t=>t?.riichi))
    .map(s=>new Set((f.rivers?.[s] ?? []).map(t=>kind(t?.code))));
  const visible = counts.slice();
  for (const line of Object.values(f.rivers ?? {}))
    for (const t of line ?? []) if (t?.code) visible[kind(t.code)]++;
  for (const groups of Object.values(f.melds ?? {}))
    for (const m of groups ?? []) for (const code of m?.tiles ?? [])
      if (kind(code)>=0) visible[kind(code)]++;
  const discarded = new Set(own.map(t=>kind(t?.code)));
  let best = Infinity, tile;
  for (const [i,k] of kinds.entries()) {
    counts[k]--;
    const distance = shanten(counts,need);
    const waiting = distance === 0 ? waits(counts,need) : [];
    counts[k]++;
    if ((ready || choosing) && !waiting.length) continue;
    const danger = threats.reduce((sum,r)=>sum+risk(k,r,visible),0);
    const live = waiting.reduce((n,w)=>n+Math.max(0,4-visible[w]),0);
    const furiten = waiting.some(w=>w===k || discarded.has(w));
    const bonus = tiles[i].total ?? (Number(tiles[i].code.startsWith('0')) + (tiles[i].dora ?? 0));
    // Fold more strongly when far from tenpai. Keep red fives over normal fives.
    let score = distance*100 + danger*(distance>0 ? 15 : 6) + bonus*14
      + (counts[k]-1)*5 - live*3 + (furiten ? 32 : 0);
    if (k<27) for (let delta of [-2,-1,1,2])
      if (Math.floor((k+delta)/9)===Math.floor(k/9)) score+=counts[k+delta]*(3-Math.abs(delta));
    if (score<best) { best=score; tile=tiles[i].code; }
  }
  if (tile) return {type:ready && !choosing ? 'ready' : 'discard',tile};
}
