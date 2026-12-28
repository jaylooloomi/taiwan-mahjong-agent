// @ts-check
/** 每個帳號上次的寄幣：選單要顯示；重開讀得回，帳號各記各的。 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAccounts, profileFor } from '../../scripts/accounts.js';
import { coinsFile, createCoins, readCoins } from '../../scripts/coins.js';

test('寄幣照帳號記，選單讀得到；不知道是誰、還沒讀到就不記；檔案壞了當作沒有', (t) => {
  const base = mkdtempSync(path.join(tmpdir(), 'coins-')), file = coinsFile(base), save = createCoins('godcome', file);
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const one = profileFor('godcome', '1', base), two = profileFor('godcome', '2', base), own = () => createAccounts({ base, usual: false }).of('godcome');
  save(undefined, 5); save(one, null);
  assert.deepEqual([readCoins(file), own().coins('1')], [{}, null]);
  save(one, 3407); save(two, 0); save(one, 5736);
  createCoins('mingxing', file)(profileFor('mingxing', '1', base), 9);
  assert.deepEqual([own().coins('1'), own().coins('2'), own().coins('3')], [5736, 0, null], '0 也要顯示');
  writeFileSync(file, '壞');
  assert.deepEqual(readCoins(file), {});
});

test('live.js 打的時候定時記，結束前再記一次', () => {
  const code = readFileSync(new URL('../../scripts/live.js', import.meta.url), 'utf8');
  assert.match(code, /saveCoins\(profile, controller\.memory\.purse\)/);
  assert.match(code, /await controller\.run\([^\n]+\nkeepCoins\(\);/);
});
