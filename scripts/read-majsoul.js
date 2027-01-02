import { readdirSync, openSync, closeSync, writeSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { loadPng } from './majsoul/png.js';
import { writeReport } from './majsoul/report.js';
import { learn, readHand } from './majsoul/read.js';

// 第一場的人工標註。只從本機截圖取樣，不把玩家資料或牌面放進版本庫。
const source = 'output/majsoul/2027-01-01T16-19-23.852Z';
export function train({ supplemental = true } = {}) {
  const model = { hand: [], indicators: [] };
  const samples = [
    ['23-32.954', '3m 4m 5m 9m 5p 6p 2s 5s 6s E W P C', '9p', '5m'],
    ['28-19.187', '1m 7m 8m 2p 3p 4p 2s 3s 5s 6s 7s 8s 9s', '6p', 'E'],
    ['32-06.706', '1m 3m 8m 8m 2p 3p 3s 5s 5s 8s P P F', '1p'],
    ['34-25.617', '3m 3m 0m 7m 8m 8m P P F F', '1p S', '0p'],
    ['35-13.948', '3m 3m 0m 7m 8m 8m P P F F', '1p S E', '7p'],
    ['36-26.485', '3m 4m 0m 8m 8m F F', '1p S E', '0s'],
    ['37-49.014', '4m 0m 6m 8m 8m F F', '1p S E 5p'],
    ['38-39.296', '3m 0m 7m 2p 3p 4p 8p 2s 4s 7s 7s E W', '3m', 'W'],
    ['42-57.137', '2m 6m 6m 7m 9m 2p 4p 0p 1s 2s 3s W P', '3p'],
    ['32-17.770', '1m 3m 8m 8m 2p 3p 3s 5s 5s P P F F', '1p'],
    ['50-30.368', '1m 1m 3m 4m 0m 6m 7m 8m S S', '4s'],
    ['50-44.459', '1m 1m 3m 4m 0m 6m 7m 8m S S', '4s'],
    ['43-11.226', '2m 6m 6m 7m 9m 2p 4p 0p 1s 2s 3s W P', '3p', 'C'],
    ['46-02.638', '6m 6m 6m 7m 9m 1p 2p 4p 0p 1s 2s 2s 3s', '3p 8p N'],
    ['47-15.170', '1m 1m 3m 3m 6m 7m 8m 8m 1p 6p 8p S S', '4s'],
  ];
  for (const [time, hand, indicators, draw] of samples) {
    const img = loadPng(join(source, '2027-01-01T16-' + time + 'Z.png'));
    learn(model, img, hand.split(' '), indicators.split(' '), draw);
  }
  // 第二場只取完整靜止牌面。補足九筒大圖與小尺寸的一萬、二萬、六索。
  if (supplemental) for (const [time, hand, indicator] of [
    ['12-30.259', '4m 7m 8m 8m 9m 4p 4p 9p 9p 5s 7s N C', '6s'],
    ['13-17.736', '4m 6m 6m 7m 8m 8m 9m 4p 4p 9p 9p 5s 7s', '6s'],
    ['23-20.812', '', '1m'],
    ['26-28.662', '', '2m'],
  ]) {
    const path = join('output/majsoul/2027-01-01T18-10-06.433Z', '2027-01-01T18-' + time + 'Z.png');
    if (existsSync(path)) learn(model, loadPng(path), hand ? hand.split(' ') : [], [indicator]);
  }
  return model;
}

if (process.argv[1]?.endsWith('read-majsoul.js')) {
  const dir = process.argv[2] ?? source;
  if (!existsSync(source)) throw new Error('找不到本機標註樣本 ' + source);
  const model = train();
  const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  const tmp = join(dir, 'hands.jsonl.tmp');
  const out = openSync(tmp, 'w');
  const counts = {};
  for (const file of files) {
    const result = readHand(loadPng(join(dir, file)), model);
    const key = result.unknown ?? 'read';
    counts[key] = (counts[key] ?? 0) + 1;
    writeSync(out, JSON.stringify({ file, ...result }) + '\n');
  }
  closeSync(out);
  renameSync(tmp, join(dir, 'hands.jsonl'));
  writeReport(dir);
  console.log(dir, counts);
}
