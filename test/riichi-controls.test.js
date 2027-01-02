import test from 'node:test';
import assert from 'node:assert/strict';
import {preferences,shortcut} from '../src/browser/riichi/controls.js';

test('riichi preferences whitelist booleans and omit full autoplay',()=>{
  assert.deepEqual(preferences({autoPlay:true,autoDrop:'true',autoWin:true,noCall:false}),
    {autoSort:true,autoWin:true,noCall:false,autoDrop:false});
});
test('keyboard actions require a visible button or available variant',()=>{
  const ask={mode:'main',buttons:[{id:'pass'},{id:'ron'}]};
  assert.equal(shortcut('p',ask),null);
  assert.deepEqual(shortcut('W',ask),{type:'press',id:'ron'});
  assert.deepEqual(shortcut('Escape',ask),{type:'press',id:'pass'});
  const choice={...ask,mode:'variants',variants:[{},{}]};
  assert.deepEqual(shortcut('Escape',choice),{type:'press',id:'back'});
  assert.deepEqual(shortcut('2',choice),{type:'choose',n:1});
  assert.equal(shortcut('3',choice),null);
  assert.equal(shortcut('W',choice),null);
  assert.equal(shortcut('r',null),null);
});
