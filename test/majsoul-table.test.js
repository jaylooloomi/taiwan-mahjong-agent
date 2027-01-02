import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadPng } from '../scripts/majsoul/png.js';
import { loadPng as generic } from '../platform/png.js';
import { trainTable, readTable, frames, source } from '../scripts/majsoul/table.js';
import { TableTracker, checkTiles } from '../scripts/majsoul/track.js';
import { inferGroup } from '../scripts/majsoul/faces.js';
import { Observer } from '../scripts/majsoul/observer.js';

const second = 'output/majsoul/2027-01-01T18-10-06.433Z';
const third = 'output/majsoul/2027-01-01T18-52-12.584Z';
const fourth = 'output/majsoul/2027-01-01T19-43-56.794Z';
test('第四場捨牌動畫保留指示牌，吃碰依輪次燈排除其他座位的綠光', {
  skip: ![source, second, fourth].every(path => existsSync(path)),
}, () => {
  const files = frames(fourth), model = trainTable();
  const read = i => readTable(loadPng(join(fourth, files[i])), model);
  for (const [i, code] of [[64,'6p'],[992,'F']]) {
    const f = read(i);
    assert.equal(f.unknown, 'moving');
    assert.equal(f.visibleSlots.filter(Boolean).length, 12);
    assert.equal(f.visibleSlots[i === 64 ? 5 : 6], null);
    assert.equal(f.draw.code, i === 64 ? '1m' : '5s');
    assert.deepEqual(f.indicators, [code]);
    assert.equal(new TableTracker().step(f).suggestion, undefined);
  }
  assert.equal(read(551).draw.code, 'W');
  assert.equal(read(636).draw, null);
  for (const [i, seat, code] of [[460,'left','5s'], [840,'opposite','2s']]) {
    const f = read(i);
    assert.equal(f.last.seat, seat);
    assert.equal(f.last.code, code);
  }
});
test('下家一萬和二筒的取樣偏移，吃牌後二筒離開牌河', {
  skip: ![source, second, third].every(path => existsSync(path)),
}, () => {
  const files = frames(third), model = trainTable();
  const read = i => readTable(loadPng(join(third, files[i])), model);
  assert.deepEqual(read(55).rivers.right.map(t => t.code), ['1m', '2p']);
  assert.deepEqual(read(68).rivers.right.map(t => t.code), ['1m']);
  assert.deepEqual(read(68).melds.opposite[0].tiles, ['2p','3p','4p']);
  const observer = new Observer();
  for (const i of [40,68,96]) {
    observer.observe(read(i));
    observer.observe(read(i+1));
    assert.ok(observer.confirmed);
  }
});
test('第二場藍色高亮、北風、離開視窗、榮和指標閃爍', { skip: !existsSync(second) || !existsSync(source) }, () => {
  const files = frames(second), model = trainTable();
  const read = i => readTable(loadPng(join(second, files[i])), model);
  assert.equal(read(131).hand[11].code, 'N');
  assert.equal(read(1304).draw.code, 'N');
  assert.deepEqual(read(347).melds.left[0].tiles, ['8p','8p','8p']);
  assert.equal(read(421).rivers.left.length, 14);
  const r = read(485);
  assert.deepEqual(r.rivers.left.map(t=>t.code), ['W','9s']);
  assert.equal(r.rivers.opposite[0].code, '9s');
  assert.equal(read(650).actions.phase, 'away');
  const ready = new TableTracker().step(read(1056)).suggestion;
  assert.equal(ready.ready, true);
  assert.ok(['3p','6p'].includes(ready.tile));
  const obs = new Observer();
  const win = read(1097), blink = read(1098);
  assert.equal(blink.last, null);
  obs.observe(win);
  obs.observe(blink);
  assert.equal(obs.decision.suggestion.type, 'ron');
  assert.ok(obs.confirmed);
  obs.observe(read(650));
  obs.observe(blink);
  assert.equal(obs.confirmed, false);
});

test('有缺牌、重複赤五、四張普通五都不能交給打法', () => {
  assert.equal(checkTiles(['5p','0p','5p','5p']), null);
  assert.equal(checkTiles(['5p','5p','5p','5p']), 'copies:5p');
  assert.equal(checkTiles(['0p','0p']), 'copies:0p');
  assert.equal(checkTiles(['E', null]), 'unknownTile');
  assert.equal(checkTiles(Array(5).fill('P')), 'copies:P');
});

test('雀魂本機回放，四家副露來源、加槓時序與合法選擇', { skip: !existsSync(source) }, () => {
  const files = frames(source), model = trainTable();
  const img = i => loadPng(join(source, files[i]));
  const read = i => readTable(img(i), model);
  assert.deepEqual(img(43), generic(join(source,files[43])));
  const f = read(812);
  assert.deepEqual(f.melds.self[0], { type:'chow', called:0, from:3, tiles:['4s','3s','5s'] });
  assert.deepEqual(f.melds.self[1], { type:'pong', called:2, from:1, tiles:['P','P','P'] });
  assert.equal(f.melds.right[1].kong, 'added');
  assert.equal(f.melds.opposite[1].from, 0);
  assert.equal(f.melds.left[0].kong, 'exposed');
  assert.equal(read(1131).melds.opposite.length, 4);
  assert.equal(read(1131).rivers.opposite[9].code, '6m');
  assert.deepEqual(inferGroup(img(181),0,0,model.faces), read(181).melds.self[0]);
  const t = new TableTracker();
  assert.ok(t.step(read(23)).suggestion);
  assert.equal(t.step(read(28)).suggestion.type, 'discard');
  assert.equal(t.tracker.taken[3][0].tile, '7p');
  assert.equal(t.step(read(263)).suggestion.type, 'ron');
  assert.equal(t.step(read(332)).suggestion.ready, true);
  assert.deepEqual(t.tracker.taken[3], []);
  assert.ok(t.step(read(845)).suggestion);
  assert.ok(t.step(read(848)).suggestion);
  assert.ok(t.step(read(848)).suggestion);
  assert.equal(new TableTracker().step(read(848)).reason, 'indicatorCount');
  assert.equal(t.step(read(1700)).reason, 'table');
  const obs = new Observer();
  assert.equal(obs.observe(read(0)), '確認畫面中');
  assert.match(obs.observe(read(1)), /建議 打/);
  assert.doesNotMatch(obs.observe(read(1700)), /建議/);
  assert.equal(obs.observe(read(1)), '確認畫面中');
});
