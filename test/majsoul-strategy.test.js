import test from 'node:test';
import assert from 'node:assert/strict';
import { strategy } from '../scripts/majsoul/strategy.js';

const tile=code=>({code});
const make=(hand,draw)=>({
  hand:hand.split(' ').map(tile),draw:tile(draw),status:{turn:'self'},
  actions:{phase:'discard',buttons:[]}
});
test('declare then choose the legal tenpai discard',()=>{
  const f=make('1m 2m 3m 1s 2s 3s 1p 2p 3p E E 4s 5s','C');
  f.actions={phase:'turn',buttons:[{type:'ready'},{type:'pass'}]};
  assert.deepEqual(strategy(f),{type:'ready',tile:'C'});
  f.actions={phase:'readyDiscard',buttons:[{type:'cancel'}]};
  assert.deepEqual(strategy(f),{type:'discard',tile:'C'});
  f.actions={phase:'discard',buttons:[]};
  f.status.riichi={self:true};
  f.draw=tile('0s');
  assert.equal(strategy(f).tile,'0s');
});
test('open hand can discard but cannot declare',()=>{
  const f=make('1m 2m 3m 1s 2s 3s E E 4s 5s','C');
  assert.equal(strategy(f).tile,'C');
  f.actions.buttons=[{type:'ready'}];
  assert.equal(strategy(f),undefined);
});
test('fold against riichi by matching a red discard to normal five',()=>{
  const f=make('1m 4m 7m 9m 1p 4p 7p 2s 5s 9s E W P','C');
  f.rivers={right:[{code:'0s',riichi:true}]};
  assert.equal(strategy(f).tile,'5s');
});
test('avoid red when both fives lead to the same wait',()=>{
  const f=make('1m 2m 3m 1p 2p 3p E E 4s 5s 6s 7p 8p','0s');
  f.actions.buttons=[{type:'ready'}];
  assert.equal(strategy(f).tile,'5s');
});
