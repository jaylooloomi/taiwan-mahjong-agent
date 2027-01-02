import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { makeFaces } from '../scripts/majsoul/faces.js';
import { readHand } from '../scripts/majsoul/read.js';
import { train } from '../scripts/read-majsoul.js';
import { loadPng } from '../scripts/majsoul/png.js';

const samples=[
  ['1798877145031/0','5s'],['1798874872384/64','4m'],
  ['1798876216244/769','9s',1],['1798874006267/221','7s'],
  ['1798875826285/50','2m'],['1798875301579/40','S']
];
const path=file=>'output/practice-'+file+'.png';
test('practice indicators including the second slot use shared tile features',
  {skip:!samples.every(([file])=>existsSync(path(file)))},()=>{
    const hand=train(), faces=makeFaces(hand);
    for(const [file,code,i=0] of samples) {
      const img={...loadPng(path(file)),video:true};
      assert.equal(readHand(img,hand,faces).indicators?.[i],code,file);
    }
  });
