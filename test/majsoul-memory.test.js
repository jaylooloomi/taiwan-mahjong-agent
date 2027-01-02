import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeMemory } from '../scripts/majsoul/memory.js';

function frame(codes,honba=0) {
  return {status:{roundWind:'E',handNumber:1,honba,turn:'left'},
    actions:{phase:'claim',buttons:['pong']},melds:{left:[]},
    rivers:{left:codes.map(code=>({code}))}};
}
test('only stable older tiles survive occlusion within one hand',()=>{
  const m=new PracticeMemory();
  for(let i=0;i<2;i++) m.observe(frame(['E','S']));
  const f=frame([null,null]);
  m.observe(f);
  assert.deepEqual(f.rivers.left.map(t=>t.code),['E',null]);
  const next=frame([null,'S'],1);
  m.observe(next);
  assert.equal(next.rivers.left[0].code,null);
});
test('claim marker requires the same offer and matching river end',()=>{
  const m=new PracticeMemory();
  const f=frame(['E']);
  f.last={seat:'left',code:'E'};
  m.observe(f);
  const same=frame(['E']);
  m.observe(same);
  assert.deepEqual(same.last,f.last);
  const changed=frame(['N']);
  m.observe(changed);
  assert.equal(changed.last,undefined);
});
