import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,verified,practice} from '../scripts/majsoul/autoplay.js';

const tile=code=>({code,total:code==='C'?1:0});
const f={
  status:{turn:'self'},actions:{buttons:[]},
  hand:'3m 5m 7m 9m 1p 4p 5p 8p 9p 7s E W C'.split(' ').map(tile),
  draw:tile('7p'),rivers:{self:[]}
};
test('practice guard rejects blank table',()=>{
  assert.equal(practice({data:new Uint8Array(929*1022*4)}),false);
});
test('closed strategy checks turn, protects dora and prefers a win',()=>{
  assert.equal(plan({...f,status:{turn:'left'}}),undefined);
  assert.equal(plan({...f,draw:null}),undefined);
  assert.notEqual(plan(f).tile,'C');
  assert.equal(plan({...f,actions:{buttons:[{type:'pass'},{type:'win'}]}}).type,'win');
});
test('wrong discard and unchanged state fail verification',()=>{
  const a={type:'discard',tile:'1p'};
  assert.equal(verified(f,f,a),false);
  assert.equal(verified(f,{...f,rivers:{self:[tile('7s')]}},a),false);
  assert.equal(verified(f,{...f,rivers:{self:[tile('1p')]}},a),true);
});
test('pass can advance immediately to draw',()=>{
  assert.equal(verified({...f,draw:null},{...f,clock:true},{type:'pass'}),true);
});
test('conflicting river overrides matching concealed tiles',()=>{
  const after={...f,draw:null,status:{turn:'right'},
    hand:[...f.hand.filter(t=>t.code!=='1p'),f.draw],rivers:{self:[tile('7s')]}};
  const action={type:'discard',tile:'1p'};
  assert.equal(verified(f,after,action),false);
  assert.equal(verified(f,{...after,rivers:{self:[{}]}},action),true);
});
test('call requires the actual consumed tiles and supports an eleven tile discard',()=>{
  const before={...f,draw:null,hand:'C C 1m 2m 3m 4p 5p 6p 7s 8s 1s N N'.split(' ').map(tile),
    actions:{buttons:[{type:'pong'},{type:'pass'}]},last:{seat:'left',code:'C'},
    status:{seatWind:'W',roundWind:'E',turn:'left'}};
  const a=plan(before);
  assert.equal(a.type,'pong');
  const after={...f,draw:null,afterCall:true,hand:before.hand.slice(2)};
  assert.equal(verified(before,after,a),true);
  assert.equal(verified(before,{...after,hand:before.hand.slice(1,-1)},a),false);
  const d=plan(after,a);
  assert.equal(d.type,'discard');
  assert.equal(verified(after,{...after,rivers:{self:[tile(d.tile)]}},d),true);
});
test('declaration locks discard and requires a confirmation phase',()=>{
  const a={type:'ready',tile:'1p'};
  const next={...f,actions:{phase:'readyDiscard',buttons:[{type:'cancel'}]}};
  assert.equal(verified(f,f,a),false);
  assert.equal(verified(f,next,a),true);
  assert.deepEqual(plan(next,a),{type:'discard',tile:'1p'});
});
test('win button and score transition from recorded game',async t=>{
  const {existsSync}=await import('node:fs');
  const {source,frames}=await import('../scripts/majsoul/table.js');
  if(!existsSync(source)) return t.skip();
  const {loadPng}=await import('../scripts/majsoul/png.js');
  const {trainActions,readActions}=await import('../scripts/majsoul/actions.js');
  const files=frames(source), load=i=>loadPng(source+'/'+files[i]);
  const model=trainActions(load);
  const at=i=>({...f,actions:readActions(load(i),model)});
  const a=plan(at(465));
  assert.equal(a.type,'win');
  assert.equal(verified(at(465),at(485),a),true);
});
test('a fresh draw offering riichi verifies a pass on another player’s discard',()=>{
  const after={clock:true,status:{turn:'self'},draw:tile('6m'),actions:{buttons:[{type:'ready'},{type:'pass'}]}};
  assert.equal(verified({status:{turn:'left'}},after,{type:'pass'}),true);
  assert.equal(verified(after,after,{type:'pass'}),false);
});
