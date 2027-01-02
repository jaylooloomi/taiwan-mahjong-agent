import { LABELS } from '../../src/core/tiles.js';
import { shanten } from '../../src/core/riichi/shape.js';

const kind = code => LABELS.indexOf(code?.replace(/^0/,'5'));
const simple = k => k>=0 && k<27 && k%9!==0 && k%9!==8;
const value = (code,s) => ['C','F','P',s.roundWind,s.seatWind].includes(code);
function counts(tiles) {
  const c=new Uint8Array(34);
  for(const t of tiles) {
    const k=kind(t?.code);
    if(k<0 || k>=34 || ++c[k]>4) return;
  }
  return c;
}

// Kuikae forbids both the claimed kind and the alternative end of a run.
function blocked(a) {
  if(!a) return [];
  const k=kind(a.tile), result=[k];
  if(a.type==='chow') {
    const [l,r]=a.consume.map(kind).sort((x,y)=>x-y);
    const other=k===l-1?r+1:l-1;
    if(r===l+1 && Math.floor(other/9)===Math.floor(k/9)) result.push(other);
  }
  return result;
}

function bestDiscard(tiles,avoid,simplesOnly=false) {
  const c=counts(tiles), need=(tiles.length-2)/3;
  if(!c || !Number.isInteger(need) || need<0 || need>3) return;
  let best;
  for(const t of tiles) {
    const k=kind(t.code);
    if(avoid.includes(k)) continue;
    c[k]--;
    const distance=shanten(c,need);
    const cost=distance*100 + (t.total??0)*10 + c[k]*5 + Number(simple(k));
    if((!simplesOnly || c.every((n,j)=>!n || simple(j))) && (!best || cost<best.cost))
      best={distance,cost,tile:t.code};
    c[k]++;
  }
  return best;
}

export function postCall(f,prior) {
  if(!f.hand || f.status.turn!=='self') return;
  const tiles=f.draw?[...f.hand,f.draw]:f.hand;
  const forbidden=f.draw?[]:blocked(prior);
  const best=bestDiscard(tiles,forbidden,prior?.simplesOnly && !f.draw);
  if(best) return {type:'discard',tile:best.tile};
}

export function callPlan(f,allowChoices=false) {
  const {status:s,hand,actions,last,draw}=f;
  const has=type=>actions.buttons.some(b=>b.type===type);
  if(!hand || ![4,7,10,13].includes(hand.length) || has('win') || has('ready') ||
    Object.values(s.riichi??{}).some(Boolean)) return;
  const need=(hand.length-1)/3;
  const tiles=draw?[...hand,draw]:hand;
  const c=counts(tiles);
  if(!c) return;
  const melds=f.melds?.self??[];
  const matching=k=>tiles.filter(t=>kind(t.code)===k).map(t=>t.code);
  if(draw) {
    if(!has('kong') || s.turn!=='self') return;
    const candidates=Array.from(c.keys()).filter(k=>c[k]===4 ||
      (c[k]===1 && melds.some(m=>m.type==='pong' && kind(m.tiles[0])===k)));
    if(candidates.length!==1) return;
    const [k]=candidates;
    if(c[k]===4 && k<27 && ![0,8].includes(k%9)) return;
    return {type:'kong',tile:LABELS[k],consume:matching(k)};
  }
  if(!last?.code || last.seat==='self' || last.seat!==s.turn) return;
  const tile=last.code, k=kind(tile);
  if(k<0 || k>=34 || c[k]===4) return;
  const hasYaku=melds.some(m=>m.type!=='chow' && m.tiles.some(t=>value(t,s)));
  const simplesOnly=!hasYaku && !value(tile,s);
  if(simplesOnly && (!simple(k) || melds.length!==4-need ||
    melds.some(m=>m.tiles.some(t=>!simple(kind(t)))))) return;
  if(has('kong') && c[k]===3 && k>=27) return {type:'kong',tile,consume:matching(k)};
  const options=[];
  if(has('pong') && c[k]===2) options.push({type:'pong',tile,consume:matching(k)});
  if(allowChoices && has('pong') && c[k]===3) {
    const same=matching(k);
    for(let i=0;i<3;i++) options.push({type:'pong',tile,consume:same.filter((_,j)=>i!==j)});
  }
  if(has('chow') && last.seat==='left' && k<27) {
    const choices=[];
    for(let start=k-2;start<=k;start++) {
      const pair=[start,start+1,start+2].filter(j=>j!==k);
      if(pair.every(j=>Math.floor(j/9)===Math.floor(k/9) && c[j]))
        for(const a of matching(pair[0])) for(const b of matching(pair[1])) choices.push([a,b]);
    }
    const unique=[...new Map(choices.map(pair=>[pair.join(),pair])).values()];
    if(allowChoices || unique.length===1) for(const consume of unique) options.push({type:'chow',tile,consume});
  }
  const before=shanten(c,need);
  for(const action of options) {
    if(simplesOnly && action.consume.some(t=>!simple(kind(t)))) continue;
    const rest=hand.slice();
    for(const code of action.consume) rest.splice(rest.findIndex(t=>t.code===code),1);
    const best=bestDiscard(rest,blocked(action),simplesOnly);
    if(best && (best.distance<before || (value(tile,s) && best.distance===before)))
      return {...action,discard:best.tile,simplesOnly};
  }
}
