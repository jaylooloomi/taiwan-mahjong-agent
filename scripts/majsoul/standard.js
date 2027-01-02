import {createBot} from '../../src/ai/riichi/bots.js';
import {RiichiTracker,labelOfId} from '../../src/assist/riichi/tracker.js';
import {chowBoxes} from '../../src/assist/riichi/legal.js';
import {LABELS} from '../../src/core/tiles.js';
import {legal,seats,countedMeld,checkTiles} from './track.js';

const bot=createBot('standard');
const wind=c=>['E','S','W','N'].indexOf(c);
const kind=c=>LABELS.indexOf(c.replace(/^0/,'5'));

// Build a fresh partial public observation. Holes in a river preserve order but
// never contribute invented safe tiles. The strict observer stays unchanged.
export function standardPlan(f) {
  const {status:s,actions,draw,hand,indicators,last,afterCall}=f;
  if(s?.unknown || !hand || !indicators?.length || wind(s.roundWind)<0 || !s.handNumber) return {reason:'incomplete'};
  const claim=!draw && !afterCall;
  const from=claim ? seats.indexOf(last?.seat) : null;
  if(claim && (!last?.code || from<1 || s.turn!==last.seat ||
    f.rivers?.[last.seat]?.at(-1)?.code!==last.code ||
    (actions.buttons.some(b=>b.type==='chow') && from!==3))) return {reason:'last'};
  if(!claim && s.turn!=='self') return {reason:'turn'};
  const estimates=new Set();
  const melds=seats.map(name=>{
    const groups=f.melds?.[name];
    const valid=(groups??[]).filter(m=>m?.tiles && m.type && countedMeld(m).every(Boolean));
    if(groups?.length!==valid.length) estimates.add('melds');
    return valid;
  });
  if(hand.length+3*melds[0].length!==13+Number(!!afterCall)) return {reason:'handSize'};
  const mine=hand.map(t=>t?.code), drawn=draw?.code??null;
  const visible=[...mine,...(drawn?[drawn]:[]),...indicators,...melds.flat().flatMap(countedMeld)];
  if(checkTiles(visible)) return {reason:'tiles'};
  const lines=seats.map(name=>f.rivers?.[name]??[]);
  const rivers=lines.map(line=>line.map(t=>{
    if(!t?.code || checkTiles([...visible,t.code])) {estimates.add('rivers');return '?';}
    visible.push(t.code);return t.code;
  }));
  if(claim && rivers[from].at(-1)!==last.code) return {reason:'lastCopies'};
  const side=lines.map(line=>line.findIndex(t=>t?.riichi));
  const ready=seats.map((name,i)=>!!s.riichi?.[name] || side[i]>=0);
  let seatWind=wind(s.seatWind);
  if(seatWind<0) {
    estimates.add('seatWind');
    const i=seats.findIndex(name=>wind(s.winds?.[name])>=0);
    seatWind=i<0?0:(wind(s.winds[seats[i]])+4-i)%4;
  }
  const expectedWall=Math.max(0,70-rivers.flat().length-melds.flat().filter(m=>m.type==='kong').length-Number(!claim));
  const wall=s.remaining!=null && Math.abs(s.remaining-expectedWall)<=1?s.remaining:expectedWall;
  if(wall!==s.remaining) estimates.add('wall');
  if(!s.pointsValid) estimates.add('points');
  if(s.honba==null || s.deposits==null) estimates.add('counters');
  const tracker=new RiichiTracker();
  tracker.update({hand:mine,drawn,melds,rivers,side:side.map(i=>i<0?null:i),ready,last:from,
    dora:indicators,points:s.pointsValid?seats.map(n=>s.points[n]):null,honba:s.honba??0,
    deposits:s.deposits??ready.filter(Boolean).length,wall,roundWind:wind(s.roundWind),
    roundHand:s.handNumber-1,seatWind});
  const req=legal(tracker,{...f,status:{...s,riichi:{self:ready[0]}},melds:{self:melds[0]}},claim);
  if(!req?.options.length) return {reason:'legal'};
  const obs=tracker.observation();
  const a=bot.decide({...obs,request:req},req);
  const result={estimates:[...estimates]};
  if(a.type==='ron'||a.type==='tsumo') return {...result,type:'win'};
  if(a.type==='pass') return {...result,type:'pass'};
  if(a.type==='discard') {
    if(!a.ready && actions.buttons.some(b=>b.type==='pass')) return {...result,type:'pass'};
    return {...result,type:a.ready && actions.phase!=='readyDiscard'?'ready':'discard',tile:labelOfId(a.tile)};
  }
  const tile=claim?last.code:LABELS[a.kind];
  if(a.type==='chow') {
    const choices=chowBoxes(req.options,req.tile,obs.seats[0].hand);
    const index=choices.findIndex(c=>c.base===a.base);
    if(index<0) return {reason:'choice'};
    return {...result,type:'chow',tile,consume:choices[index].tiles.map(labelOfId),index,choices:choices.length};
  }
  if(!['pong','kong','addedKong','concealedKong'].includes(a.type)) return {reason:'unsupported'};
  const consume=[...mine,...(drawn?[drawn]:[])].filter(c=>kind(c)===kind(tile));
  if(a.type==='pong' && consume.length!==2) return {reason:'choice'};
  return {...result,type:a.type==='pong'?'pong':'kong',tile,consume};
}
