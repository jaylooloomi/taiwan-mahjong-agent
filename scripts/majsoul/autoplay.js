import { strategy } from './strategy.js';
import { callPlan, postCall } from './calls.js';

// Binary text signature of ????, excluding the moving wall.
const badge = Buffer.from('AAAAAAAAAAAAAAAAAAAAAAAAAABCAAAAAAAAZgAMIAAwANb+H3AAMID//BkwADAAe6wZcAA4AP6sGdgAeADfLB2IAcwA8wwMDAOEAZ74DwYHBgMyOAQDHgMOCgAAABwADMIAAAAAAAAA','base64');
export function practice(img) {
  let error = 0;
  for (let i=0;i<56*15;i++) {
    const p = ((387+Math.floor(i/56))*929+81+i%56)*4;
    error += Number(img.data[p]>145) ^ ((badge[i>>3]>>(i%8))&1);
  }
  return error < 65;
}

export function timer(img) {
  let white = 0;
  for(let y=670;y<713;y++) for(let x=690;x<794;x++) {
    const p=(y*929+x)*4;
    if(img.data[p]>185 && img.data[p+1]>185 && img.data[p+2]>185) white++;
  }
  return white>200;
}

export function plan(f,prior) {
  const has=type=>f.actions.buttons.some(b=>b.type===type);
  if(has('win')) return {type:'win'};
  if(f.actions.phase==='readyDiscard') {
    if(prior?.type==='ready') return {type:'discard',tile:prior.tile};
    return strategy(f);
  }
  if(has('ready')) {
    const choice=strategy(f);
    if(choice?.type==='ready') return choice;
  }
  if(has('pass')) return callPlan(f,true) ?? {type:'pass'};
  if(f.actions.buttons.length || f.status.turn!=='self') return;
  if(f.afterCall) return postCall(f,prior);
  if(!f.draw) return;
  if(f.status.riichi?.self) return;
  return strategy(f) ?? postCall(f);
}

export function verified(before,after,a) {
  const {phase,buttons}=after.actions;
  if(a.type==='win') return ['result','scores','final'].includes(phase);
  if(a.type==='ready') return phase==='readyDiscard';
  if(a.type==='pass') return (!buttons.length && (!after.clock ||
    (after.status.turn==='self' && !!after.draw))) ||
    (before.status?.turn!=='self' && !before.draw && after.status.turn==='self' &&
      !!after.draw && buttons.some(b=>b.type==='ready'));
  if(a.type!=='discard') {
    if(!after.hand || !before.hand || !a.consume?.length) return false;
    const held=[...before.hand,before.draw].filter(Boolean).map(t=>t.code);
    for(const code of a.consume) {
      const i=held.indexOf(code);
      if(i<0) return false;
      held.splice(i,1);
    }
    return (a.type==='kong' ? !!after.draw : !!after.afterCall) &&
      held.sort().join()===after.hand.map(t=>t.code).sort().join();
  }
  const n=before.rivers.self.length;
  if(after.rivers.self[n]?.code) return after.rivers.self[n].code===a.tile;
  const expected=[...before.hand,before.draw].filter(Boolean).map(t=>t.code);
  const i=expected.indexOf(a.tile);
  if(i<0) return false;
  expected.splice(i,1);
  return !after.draw && !!after.status.turn && after.status.turn!=='self' &&
    after.hand?.length===expected.length &&
    after.hand.map(t=>t?.code).sort().join()===expected.sort().join();
}
