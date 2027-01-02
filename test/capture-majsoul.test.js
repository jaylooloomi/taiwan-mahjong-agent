import test from 'node:test';
import assert from 'node:assert/strict';
import { captureCadence, frame, matches } from '../scripts/capture-majsoul.js';

test('倒數亮起只加拍兩次，消失再出現時重新加拍', () => {
  const interval = captureCadence();
  const img = { width: 929, height: 1022, data: Buffer.alloc(929 * 1022 * 4) };
  assert.equal(interval(img), 1000);
  const start = (663 * 929 + 690) * 4;
  img.data.fill(255, start, start + 60 * 4);
  assert.deepEqual([img, img, img, img].map(interval), [250, 250, 1000, 1000]);
  const action = (674 * 929 + 451) * 4;
  img.data.fill(255, action, action + 2 * 929 * 4);
  assert.equal(interval(img), 1000);
  img.data.fill(0, action, action + 2 * 929 * 4);
  assert.equal(interval(img), 250);
  assert.equal(interval(undefined), 1000);
  assert.equal(interval(img), 250);
  assert.equal(interval({ ...img, height: 900 }), 1000);
});

const game = { hwnd: 1, pid: 2, title: '雀魂麻將 - Google Chrome' };
test('辨識雀魂，排除搜尋頁', () => {
  assert.ok(matches(game));
  assert.ok(!matches({ title: '雀魂 - Google 搜尋 - Google Chrome' }));
});
test('截圖前後都要是同一個遊戲視窗', async () => {
  let current = game, calls = 0;
  const screen = {
    windows: async () => [current],
    captureWindow: async () => {
      if (++calls === 2) current = { ...game, title: '另一頁' };
      return { img: 'image' };
    },
  };
  assert.equal(await frame(screen, game), 'image');
  assert.equal(await frame(screen, game), undefined);
  assert.equal(await frame(screen, game), undefined);
  assert.equal(calls, 2);
  current = { ...game, pid: 42 };
  assert.equal(await frame(screen, game), undefined);
  current = game;
  assert.equal(await frame(screen, game), 'image');
  assert.equal(calls, 3);
});
