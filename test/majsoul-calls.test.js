import test from 'node:test';
import assert from 'node:assert/strict';
import { callPlan,postCall } from '../scripts/majsoul/calls.js';
const tiles=s=>s.split(' ').map(code=>({code}));
function frame(type,code,hand) {
  return {hand:tiles(hand),actions:{buttons:[{type},{type:'pass'}]},last:{seat:'left',code},
    status:{seatWind:'W',roundWind:'E',turn:'left'}};
}
test('value honor call, danger and win priority',()=>{
  const f=frame('pong','C','C C 1m 2m 3m 4p 5p 6p 7s 8s 1s N N');
  assert.equal(callPlan(f).type,'pong');
  f.status.riichi={left:true};
  assert.equal(callPlan(f),undefined);
  f.status.riichi={};
  f.actions.buttons.push({type:'win'});
  assert.equal(callPlan(f),undefined);
});
test('single tanyao chow and ambiguous choice rejection',()=>{
  const f=frame('chow','4m','2m 3m 4p 5p 6p 6s 7s 8s 2p 2p 3s 4s E');
  assert.deepEqual(callPlan(f).consume,['2m','3m']);
  f.hand[12]={code:'5m'};
  assert.equal(callPlan(f),undefined);
});
test('exposed and concealed kongs',()=>{
  const f=frame('kong','W','W W W 1m 2m 3m 4p 5p 6p 7s 8s N N');
  assert.equal(callPlan(f).consume.length,3);
  f.draw={code:'W'};
  f.status.turn='self';
  assert.equal(callPlan(f).consume.length,4);
});
test('open discard respects kuikae and reduced hand sizes',()=>{
  const f={status:{turn:'self'},hand:tiles('2m 5m 8s 8s 8s')};
  assert.equal(postCall(f,{type:'chow',tile:'2m',consume:['3m','4m']}).tile,'8s');
  f.hand=tiles('2m 5m 8s 8s');
  assert.equal(postCall(f),undefined);
  f.draw={code:'8s'};
  assert.equal(postCall(f).type,'discard');
});
