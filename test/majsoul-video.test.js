import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { videoFrames } from '../scripts/majsoul/video.js';

function header(ms, present) {
  const h = Buffer.alloc(12);
  h.writeUInt32LE(ms);
  h.writeUInt32LE(Number(present), 4);
  h.writeFloatLE(.75, 8);
  return h;
}

test('影片資料跨管線區塊，保留時間、轉場和桌面位置', async () => {
  const bytes = Buffer.concat([header(0,false), header(500,true),
    Buffer.alloc(929*523*4, 43), header(1000,false)]);
  const frames = [];
  const input = Readable.from([bytes.subarray(0,5), bytes.subarray(5,91), bytes.subarray(91)]);
  for await (const frame of videoFrames(input)) frames.push(frame);
  assert.deepEqual(frames.map(f => f.ms), [0,500,1000]);
  assert.ok(!frames[0].img && !frames[2].img);
  const { img, file, score } = frames[1];
  assert.equal(file, '0000000500ms');
  assert.equal(score, .75);
  assert.equal(img.data.length, 929*1022*4);
  assert.equal(img.data[294*929*4-1], 0);
  assert.equal(img.data[294*929*4], 43);
  assert.equal(img.data[817*929*4-1], 43);
  assert.equal(img.data[817*929*4], 0);
});

test('解碼中斷時拒絕不完整的影格', async () => {
  for (const bytes of [header(0,true),header(1,false).subarray(0,6)]) {
    await assert.rejects(videoFrames(Readable.from([bytes])).next(), /不完整/);
  }
});

import { existsSync } from 'node:fs';
import { countedMeld } from '../scripts/majsoul/track.js';
import { trainTable, readTable, source } from '../scripts/majsoul/table.js';
import { loadPng } from '../scripts/majsoul/png.js';

test('concealed kong counts four tiles without treating backs as extra kinds', () => {
  const k = { type:'kong', kong:'concealed', tiles:['back','5m','0m','back'], called:null, from:null };
  assert.deepEqual(countedMeld(k), ['5m','5m','5m','0m']);
  assert.deepEqual(countedMeld({...k, tiles:['back','5m','6m','back']}), [null]);
});

const gold = 'output/majsoul-video/BV1BUwcz4EkU-20270102-050736-529155/review/';
const replay = 'output/majsoul-video/BV1pv411C7rq-20270102-050736-504845/review/0000038000ms.png';
test('video distinguishes buttons, deposits and three-player replay', {
  skip: ![source,replay,...['0000169500','0000106000','0000141500'].map(t=>gold+t+'ms.png')].every(existsSync)
}, () => {
  const model = trainTable();
  const read = path => readTable(Object.assign(loadPng(path), {video:true}), model);
  const {status} = read(gold+'0000169500ms.png');
  assert.equal(status.remaining,26);
  assert.equal(status.deposits,2);
  assert.equal(read(gold+'0000106000ms.png').actions.phase,'claim');
  assert.equal(read(gold+'0000141500ms.png').actions.phase,'unknown');
  const f = read(replay);
  assert.equal(f.status.players,3);
  assert.equal(f.actions.phase,'replay');
});

import { reviewIssues } from '../scripts/majsoul/quality.js';
test('video review flags duplicate red fives, incomplete rivers and kong counts', () => {
  const f = {
    status:{}, actions:{phase:'idle'}, indicators:['0s'],
    melds:{self:[],left:[],right:[],opposite:[{type:'kong',tiles:Array(4).fill('8p')}]},
    rivers:{self:[{code:'0s'}],left:[],right:[],opposite:[]}
  };
  assert.equal(reviewIssues(f).length,2);
  f.indicators=['1m','2m'];
  assert.deepEqual(reviewIssues(f),[]);
  f.rivers.right.push({code:null});
  assert.equal(reviewIssues(f).length,1);
});

import { readFileSync } from 'node:fs';
import { Observer } from '../scripts/majsoul/observer.js';

const continuous = 'output/majsoul-video/BV1d9UNBhEWN-20270102-143425-948788/table.jsonl';
test('confirmed ready hand is scoped to one turn and an obscured previous discard can support ron', {
  skip: !existsSync(continuous)
}, () => {
  const rows = readFileSync(continuous,'utf8').trim().split('\n').map(JSON.parse);
  const at = ms => rows.find(f => f.ms===ms);
  const o = new Observer();
  for (const ms of [127000,127250,127500,127750]) o.observe(at(ms));
  assert.equal(o.confirmed,true);
  assert.equal(o.decision.suggestion.tile,'5s');
  const f = at(127750);
  o.observe({...f,status:{...f.status,remaining:35}});
  assert.equal(o.confirmed,false);
  o.observe(f);
  assert.equal(o.decision.reason,'moving');
  const win = new Observer();
  for (const ms of [138500,138750,139000,139250,139500]) win.observe(at(ms));
  assert.equal(win.confirmed,true);
  assert.equal(win.decision.suggestion.type,'ron');
  const once = new Observer();
  once.observe(at(138750));
  once.observe(at(139250));
  assert.equal(once.decision.reason,'unknownTile');
});

import { normalizeTable, suggestionPoint } from '../scripts/majsoul/viewport.js';
test('game rectangle and red-five discard locations', () => {
  const rect = [134,121,1652,929];
  const img = {width:1920,height:1050,data:Buffer.alloc(1920*1050*4,77)};
  assert.throws(()=>normalizeTable(img,[134,122,1652,929]));
  const out = normalizeTable(img,rect);
  assert.equal(out.data[(816*929+928)*4],77);
  assert.equal(out.data[817*929*4],0);
  const f = {status:{},actions:{phase:'turn',buttons:[{type:'ready',x:488,y:691}]},
    hand:[{code:'0m'},{code:'5m'}],draw:{code:'5m'}};
  const move = {type:'discard',tile:'0m',ready:true};
  assert.deepEqual(suggestionPoint(f,move),[488,691]);
  f.actions.phase='readyDiscard';
  assert.deepEqual(suggestionPoint(f,move),[130,772]);
  assert.deepEqual(suggestionPoint(f,{...move,tile:'5m'}),[236,772]);
  assert.equal(suggestionPoint(f,{...move,tile:'1m'}),null);
});
