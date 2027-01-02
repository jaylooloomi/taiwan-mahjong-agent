import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {trainTable,readTable} from '../scripts/majsoul/table.js';
import {loadPng} from '../scripts/majsoul/png.js';
import {choose} from '../scripts/majsoul/practice.js';

const frames=[3,14,22,38,53,67,74,171,227,241,248,263,278,294,300,315,329,342,348,463];
const path=i=>'output/practice-1798878293550/'+i+'.png';
test('two practice hands reach both wins with visible rivers and no fallback',
  {skip:!frames.every(i=>existsSync(path(i)))},()=>{
    const model=trainTable();
    let prior;
    for(const i of frames) {
      const f=readTable({...loadPng(path(i)),video:true},model);
      assert.equal(f.status.handNumber,i<=171?1:2,String(i));
      assert.deepEqual(f.indicators,['P'],String(i));
      assert.ok(Object.values(f.rivers).flat().every(t=>t?.code),String(i));
      const a=choose(f,prior);
      if(i===171 || i===463) {
        assert.equal(a?.type,'win');
        assert.equal(f.last?.code,i===171?'0m':'S');
      } else {
        assert.equal(a?.source,'standard',String(i));
        assert.deepEqual(a.estimates??[],[],String(i));
      }
      prior=a;
    }
  });
