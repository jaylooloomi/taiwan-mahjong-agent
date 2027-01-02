import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {choose,nextRound} from '../scripts/majsoul/practice.js';
import {loadPng} from '../scripts/majsoul/png.js';
import {readTable,trainTable,source} from '../scripts/majsoul/table.js';
import {verified} from '../scripts/majsoul/autoplay.js';

test('only consecutive rounds and repeats start with a fresh closed hand',()=>{
  const f={status:{roundWind:'S',handNumber:1,honba:0},hand:Array(13),rivers:{self:[]},indicators:['C']};
  assert.ok(nextRound('E,4,0',f));
  assert.ok(!nextRound('E,2,0',f));
  f.status.honba=1;
  assert.ok(nextRound('S,1,0',f));
  f.rivers.self.push({code:'W'});
  assert.ok(!nextRound('S,1,0',f));
});

test('actual Standard chow, dimmed kuikae and live post-call discard',t=>{
  const files=['1798875826285/50','1798876011872/64','1798876086195/6','1798875301579/40'].map(x=>'output/practice-'+x+'.png');
  if(![source,...files].every(p=>existsSync(p))) return t.skip();
  const model=trainTable();
  const [before,after,river,raised]=files.map(p=>readTable({...loadPng(p),video:true},model));
  assert.equal(before.status.seatWind,'S');
  const a=choose(before);
  assert.equal(a.source,'standard');
  assert.deepEqual(a.consume,['5s','6s']);
  assert.ok(verified(before,after,a));
  const d=choose(after,a);
  assert.equal(d.source,'standard');
  assert.equal(d.tile,'2s');
  assert.ok(verified(after,river,d));
  assert.equal(raised.hand[0].code,'8m');
});

test('confirmed north pong preserves call direction and consumed tiles',async()=>{
  const {rememberCall}=await import('../scripts/majsoul/practice.js');
  const f={hand:Array(13),last:{seat:'right'},melds:{self:[]}};
  assert.deepEqual(rememberCall(f,{type:'pong',tile:'N',consume:['N','N']}),
    [{type:'pong',tiles:['N','N','N'],called:2,from:1}]);
  assert.equal(rememberCall(f,{type:'discard',tile:'N'}),undefined);
});
