// @ts-check
/** 用 Google 自動登入：在入口頁按「開始遊戲」，回到官網就是登入好了；Google 要使用者自己來時停手。 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAccounts } from '../../scripts/accounts.js';
import { googleLogin, startButton } from '../../scripts/enter.js';

const GOOGLE = { title: '神來也16張麻將' }, HOME = '麻將│神來也16張麻將';
const page = ['神來也16張麻將 - 讓你三秒成賭神 - Google Chrome'], home = [`${HOME} - 台灣No.1線上麻將遊戲 - Google Chrome`], menu = ['TAIWAN MAHJONG AGENT - Google Chrome'];
const go = () => googleLogin(GOOGLE, HOME);

test('入口頁畫完才按；回到官網就是登入好了', () => {
  const a = go();
  assert.deepEqual([a(menu, 0), a(page, 1000), a(page, 2000), a(page, 3000), a(page, 4000), a(home, 5000)], [null, null, null, 'press', null, 'in']);
});

test('還沒按過就在官網：不算登入好了；按了沒反應再按，最多三次，太久就放棄', () => {
  const a = go();
  assert.equal(a(home, 0), null);
  const said = Array.from({ length: 70 }, (_, i) => a(page, 1000 * (i + 1)));
  assert.equal(said.filter((s) => s === 'press').length, 3);
  assert.equal(said.find((s) => s && s !== 'press'), 'fail');
});

test('Google 要選帳號或輸入密碼：停手讓使用者來', () => {
  const a = go();
  a(page, 0); a(page, 3000);
  assert.equal(a(['登入 - Google 帳戶 - Google Chrome'], 4000), 'ask');
});

test('找得到亮黃色上緣的大鈕；沒有就不點', () => {
  const width = 1000, height = 600, img = { width, height, data: new Uint8Array(width * height * 4).fill(150) };
  assert.equal(startButton(img), null);
  for (let y = 300; y < 308; y++) for (let x = 600; x < 860; x++) img.data.set([254, 250, 82, 255], (y * width + x) * 4);
  for (let x = 100; x < 200; x++) img.data.set([254, 250, 82, 255], (50 * width + x) * 4);
  assert.deepEqual(startButton(img), { x: 730, y: 339 });
});

test('用 Google 登入的帳號會記住；要登入時也換得過去，別的照樣跳過', (t) => {
  const base = mkdtempSync(path.join(tmpdir(), 'google-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const open = () => createAccounts({ base, usual: false }).of('godcome'), a = open();
  a.add('二'); a.add('三'); a.setLogin('2', true); a.setLogin('3', true); a.setGoogle('3');
  assert.deepEqual([open().google('3'), open().google('2'), open().after('1')], [true, false, ['3']]);
});

test('舊版程式存檔把記號洗掉也還記得，已經開著的程式也讀得到；刪掉帳號就一起忘記', (t) => {
  const base = mkdtempSync(path.join(tmpdir(), 'google-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const open = () => createAccounts({ base, usual: false }).of('godcome'), a = open();
  a.add('二');
  const running = open();
  a.setGoogle('2');
  assert.equal(running.google('2'), true, '先開著的程式');
  // running 手上的帳號清單沒有記號，存檔就像舊版程式那樣洗掉
  running.rename('1', '一');
  assert.deepEqual([open().google('2'), open().google('1')], [true, false]);
  open().remove('2');
  assert.equal(open().google('2'), false);
});
