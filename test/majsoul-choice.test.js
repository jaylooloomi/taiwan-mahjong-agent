import test from 'node:test';
import assert from 'node:assert/strict';
import { selectChoice } from '../scripts/majsoul/choice.js';
import { makeFaces } from '../scripts/majsoul/faces.js';

const codes=['2m','3m','0m','6m','5m'];
function glyph(i) {
  const data=new Uint8Array(480).fill(220);
  for(let y=2;y<14;y++) for(let x=1;x<9;x++)
    if(x===i+2 || (y===3+i*2)) data.fill(0,(y*10+x)*3,(y*10+x+1)*3);
  return data;
}
const refs=codes.map((code,i)=>[code,glyph(i)]);
const model={faces:makeFaces({hand:refs,indicators:[]})};
const f={hand:codes.map(code=>({code})),last:{seat:'left',code:'4m'}};
const action={type:'chow',tile:'4m',consume:['6m','0m']};
function popup(ids) {
  const data=new Uint8Array(929*1022*4);
  ids.forEach((id,i)=>{
    const start=300+112*Math.floor(i/2)+46*(i%2);
    for(let y=0;y<64;y++) for(let x=0;x<44;x++) {
      const offset=((630+y)*929+start+x)*4;
      const col=Math.max(0,Math.min(9,Math.floor((x-2)/4)));
      const p=(Math.floor(y/4)*10+col)*3;
      data.set(refs[id][1].subarray(p,p+3),offset);
    }
  });
  return {width:929,height:1022,data};
}
test('synthetic multi chow matches only the exact consumed pair including red',()=>{
  const img=popup([0,1,2,3]);
  assert.deepEqual(selectChoice(img,f,action,model),[434,662]);
  assert.equal(selectChoice(img,f,{...action,consume:['5m','6m']},model),null);
});
test('synthetic duplicate, incomplete and illegal choices fail closed',()=>{
  for(const ids of [[2,3,2,3],[2,3],[2,3,0],[0,3,2,3]])
    assert.equal(selectChoice(popup(ids),f,action,model),null);
});
test('synthetic pong distinguishes using and keeping the red five',()=>{
  const before={hand:['0m','5m','5m'].map(code=>({code})),last:{code:'5m',seat:'right'}};
  const pong={type:'pong',tile:'5m',consume:['5m','5m']};
  assert.deepEqual(selectChoice(popup([2,4,4,4]),before,pong,model),[434,662]);
});
test('recorded practice three-way 7s chow', async t=>{
  const {existsSync}=await import('node:fs');
  const dir='output/practice-1798875826285/';
  if(!existsSync(dir+'112.png') || !existsSync(dir+'50.png')) return t.skip();
  const {loadPng}=await import('../scripts/majsoul/png.js');
  const {trainTable,readTable}=await import('../scripts/majsoul/table.js');
  const m=trainTable(), load=i=>({...loadPng(dir+i+'.png'),video:true});
  const before=readTable(load(50),m), popup=load(112);
  for(const [consume,x] of [[['5s','6s'],338],[['6s','8s'],435],[['8s','9s'],532]]) {
    const a={type:'chow',tile:'7s',consume};
    assert.deepEqual(selectChoice(popup,before,a,m),[x,669]);
    assert.equal(selectChoice(load(50),before,a,m),null);
  }
});
test('two-way 3m chow distinguishes the shared 2m', async t=>{
  const {existsSync}=await import('node:fs');
  const dir='output/practice-1798877507285/';
  if(!existsSync(dir+'169.png') || !existsSync(dir+'217.png')) return t.skip();
  const {loadPng}=await import('../scripts/majsoul/png.js');
  const {makeFaces}=await import('../scripts/majsoul/faces.js');
  const {train}=await import('../scripts/read-majsoul.js');
  const m={faces:makeFaces(train())}, img=loadPng(dir+'217.png');
  const before={hand:['1m','2m','4m'].map(code=>({code})),last:{code:'3m',seat:'left'}};
  for(const [consume,x] of [[['1m','2m'],387],[['2m','4m'],483]]) {
    assert.deepEqual(selectChoice(img,before,{type:'chow',tile:'3m',consume},m),[x,669]);
  }
});
