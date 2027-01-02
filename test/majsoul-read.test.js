import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, learn, readHand } from '../scripts/majsoul/read.js';
import { train } from '../scripts/read-majsoul.js';
import { loadPng } from '../platform/png.js';

const broadcast = 'output/majsoul-video/BV1BUwcz4EkU-20270102-050736-529155/review/';
const replay = 'output/majsoul-video/BV1pv411C7rq-20270102-050736-504845/review/';
test('影片浮水印、牌譜粉紅底與逐張翻開的槓寶牌', {
  skip: !existsSync(broadcast) || !existsSync(replay) || !existsSync('output/majsoul/2027-01-01T16-19-23.852Z'),
}, () => {
  const model = train();
  const read = file => readHand({ ...loadPng(file), video: true }, model);
  assert.deepEqual(read(broadcast+'0000222000ms.png').indicators, ['8s']);
  const hand = read(replay+'0000098000ms.png');
  assert.deepEqual(hand.indicators, ['C','4s']);
  assert.deepEqual(hand.hand.map(t => t.code), '1p 1p 1p 2p 2p 2p 6p W W W'.split(' '));
  assert.deepEqual(read(replay+'0000116000ms.png').indicators, ['C','4s','7s','7p','1m']);
});

test('赤五與重複寶牌分開計算，風牌與三元牌循環', () => {
  assert.deepEqual(describe('0s', ['4s', '4s']), { code: '0s', red: true, dora: 2, total: 3 });
  for (const [code, indicator] of [['E', 'N'], ['P', 'C'], ['F', 'P'], ['C', 'F'], ['1m', '9m'], ['6p', '0p']]) {
    assert.equal(describe(code, [indicator]).total, 1);
  }
  assert.equal(describe('5m', ['5m']).total, 0);
  assert.deepEqual(readHand({ width: 1600, height: 900 }, {}), { unknown: 'layout' });
});

const dir = 'output/majsoul/2027-01-01T16-19-23.852Z/';
test('移除全部指示牌範本後，僅用手牌辨識指示牌並排除牌背', { skip: !existsSync(dir) }, () => {
  const { hand } = train({ supplemental: false });
  const model = { hand, indicators: [] };
  const load = time => loadPng(dir + '2027-01-01T16-' + time + 'Z.png');
  for (const [time, codes] of [
    ['28-19.187', ['6p']], ['37-55.068', ['1p', 'S', 'E', '5p']],
    ['38-39.296', ['3m']], ['42-57.137', ['3p']], ['50-45.453', ['4s']],
  ]) assert.deepEqual(readHand(load(time), model).indicators, codes, time);
  assert.equal(readHand(load('23-32.954'), model).unknown, 'indicator');
  assert.throws(() => learn(model, load('32-17.770'), [], ['1p', 'S']), /牌背/);
});
test('本機牌局保留樣本，吃碰、摸牌、赤五、槓寶牌與動畫', { skip: !existsSync(dir) }, () => {
  const model = train();
  const read = time => readHand(loadPng(dir + '2027-01-01T16-' + time + 'Z.png'), model);
  const a = read('26-18.260');
  assert.equal(a.hand.map(t => t.code).join(' '), '3m 4m 4m 5m 5m 2s 2s 4s 5s 6s');
  assert.deepEqual(a.draw, { code: '1p', red: false, dora: 1, total: 1 });
  assert.equal(read('34-26.630').draw.code, '0p');
  assert.equal(read('36-28.497').draw.code, '0s');
  assert.deepEqual(read('37-55.068').indicators, ['1p', 'S', 'E', '5p']);
  assert.equal(read('50-45.453').hand[4].code, '0m');
  assert.equal(read('31-54.616').unknown, 'moving');
  assert.ok(read('52-05.101').unknown);
});

const goldVideo = 'output/majsoul-video/BV1BUwcz4EkU-20270102-050736-529155/review/';
const silverVideo = 'output/majsoul-video/BV1d9UNBhEWN-20270102-050736-530597/review/';
test('video red five, highlighted bamboo, translucent draw and obscured draw', {
  skip: ![dir, goldVideo+'0000073500ms.png',goldVideo+'0000164000ms.png',goldVideo+'0000228000ms.png',
    goldVideo+'0000104500ms.png',goldVideo+'0000173500ms.png',silverVideo+'0000106000ms.png'].every(existsSync),
}, () => {
  const model = train();
  const read = path => readHand(Object.assign(loadPng(path), {video:true}),model);
  assert.equal(read(goldVideo+'0000104500ms.png').hand[2].red,true);
  assert.equal(read(goldVideo+'0000173500ms.png').hand[1].code,'0m');
  assert.equal(read(goldVideo+'0000228000ms.png').hand[7].code,'9s');
  assert.equal(read(silverVideo+'0000106000ms.png').draw.code,'4m');
  assert.equal(read(goldVideo+'0000073500ms.png').unknown,'moving');
});
