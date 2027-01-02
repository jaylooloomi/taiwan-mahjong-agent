import { standardPlan } from './standard.js';
import { plan } from './autoplay.js';

// Only record completed calls, after checking which tiles left the hand.
export function rememberCall(before,a) {
  const from=['self','right','opposite','left'].indexOf(before.last?.seat);
  if(!['chow','pong','kong'].includes(a.type) || !a.consume?.length) return;
  const groups=before.melds.self;
  if(!Array.isArray(groups) || groups.some(m=>!m?.tiles) || groups.length*3+before.hand.length!==13) return;
  if(a.consume.length===4) {
    return [...groups,{type:'kong',kong:'concealed',tiles:['back',a.tile,a.tile,'back'],called:null,from:null}];
  }
  if(a.consume.length===1) {
    const i=groups.findIndex(m=>m.type==='pong' && m.tiles[0].replace(/^0/,'5')===a.tile);
    if(i<0) return;
    return groups.map((m,j)=>j!==i?m:{...m,type:'kong',kong:'added',tiles:[...m.tiles,...a.consume]});
  }
  if(from<1) return;
  const called=3-from, tiles=a.consume.slice();
  tiles.splice(called,0,a.tile);
  return [...groups,{type:a.type,tiles,called,from,...(a.type==='kong'?{kong:'exposed'}:{})}];
}

export function choose(f,prior,bot=standardPlan) {
  const has=type=>f.actions.buttons.some(b=>b.type===type);
  if(has('win')) return {type:'win',source:'win-button'};
  if(f.actions.phase==='readyDiscard') {
    if(prior?.type==='ready') return {type:'discard',tile:prior.tile,source:prior.source};
    return;
  }
  if(!has('pass') && (f.status.turn!=='self' || (!f.draw && !f.afterCall) ||
    f.status.riichi?.self || f.actions.buttons.length)) return;
  if(f.status.unknown) return;
  const result=bot(f);
  if(result?.type) {
    if(result.type==='discard') {
      if(!has('pass') && [...f.hand,f.draw].some(t=>t?.code===result.tile))
        return {...result,source:'standard'};
    } else if(has(result.type)) return {...result,source:'standard'};
  }
  const fallback=plan(f,prior);
  if(fallback) return {...fallback,source:'fallback',reason:result?.reason??'unavailable action'};
}

export function nextRound(before,f) {
  const {roundWind,handNumber,honba,unknown}=f.status;
  if(!before || unknown || !roundWind || !handNumber || honba==null ||
     f.hand?.length!==13 || f.rivers.self.length || !f.indicators?.length) return false;
  const [wind,n,h]=before.split(',');
  const delta=('ESWN'.indexOf(roundWind)-'ESWN'.indexOf(wind))*4+handNumber-Number(n);
  return (delta===1 && (honba===0 || honba===Number(h)+1)) ||
    (delta===0 && honba===Number(h)+1);
}
