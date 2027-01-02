import test from 'node:test';
import assert from 'node:assert/strict';
import {standardPlan} from '../scripts/majsoul/standard.js';
const frame=()=>({
  hand:'6m 2p 2p 6p 1s 2s 3s 4s 4s 6s 9s N P'.split(' ').map(code=>({code})),
  draw:{code:'8s'}, indicators:['S'], status:{turn:'self',roundWind:'E',handNumber:1,seatWind:'S'},
  actions:{phase:'unknown',buttons:[]},rivers:{self:[],left:[{code:null}]}
});
test('Standard practice opening discards honor, labels uncertainty',()=>{
  const f=frame();
  const a=standardPlan(f);
  assert.equal(a.type,'discard');
  assert.ok(['N','P'].includes(a.tile));
  for(const field of ['rivers','points','wall']) assert.ok(a.estimates.includes(field));
  assert.equal(f.rivers.left[0].code,null);
});
test('Standard refuses mismatched hand and missing claim source',()=>{
  const f=frame();
  f.draw=null;
  assert.equal(standardPlan(f).reason,'last');
  f.draw={code:'8s'};
  f.hand.pop();
  assert.equal(standardPlan(f).reason,'handSize');
});
test('Standard prioritizes offered win',()=>{
  const f=frame();
  f.actions.buttons=[{type:'win'},{type:'pass'}];
  assert.equal(standardPlan(f).type,'win');
});
