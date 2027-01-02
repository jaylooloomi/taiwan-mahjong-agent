import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './majsoul/audit.js';
import { frames, source, trainTable, readTable } from './majsoul/table.js';
import { loadPng } from './majsoul/png.js';

const dir = process.argv[2];
if (!dir) throw Error('請指定含 labels.jsonl 的獨立牌局目錄');
const known = new Set([source, 'output/majsoul/2027-01-01T18-10-06.433Z',
  'output/majsoul/2027-01-01T18-52-12.584Z', 'output/majsoul/2027-01-01T19-43-56.794Z'].filter(existsSync).flatMap(frames));
const regression = process.argv.includes('--regression');
const files = new Set(frames(dir));
const labels = readFileSync(join(dir, 'labels.jsonl'), 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
for (const { file } of labels) {
  if (!files.has(file) || (!regression && known.has(file))) throw Error('缺少原圖或屬於校正牌局 ' + file);
}
const model = trainTable();
function* pairs() {
  for (const label of labels) yield [label, readTable(loadPng(join(dir, label.file)), model)];
}
const result = audit(pairs());
result.regression = regression;
writeFileSync(join(dir, regression ? 'regression.json' : 'audit.json'), JSON.stringify(result, null, 2));
console.log(result.frames, result.counts, '符合數值門檻', result.meetsRates, '需查明', result.errors.length);
if (!result.meetsRates) process.exitCode = 1;
