// @ts-check
/** 每天賺多少收工：今天第一局開始時的寄幣只記一次，重開接著算，換日、換帳號各自重新記。 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAccounts } from '../../scripts/accounts.js';
import { createGoal } from '../../scripts/goal.js';

const base = mkdtempSync(path.join(tmpdir(), 'goal-')), file = path.join(base, 'x', 'goal.json');
test.after(() => rmSync(base, { recursive: true, force: true }));

test('今天第一局的寄幣只記一次；重開接著算；換日重新記；每個帳號各一份', () => {
  let day = '2026-12-26', profile = /** @type {string|null|undefined} */ (undefined);
  const open = () => createGoal({ amount: 2000, site: 'godcome', profile: () => profile, file, today: () => day }), a = open();
  assert.deepEqual([a.begin(5), a.start()], [false, null], '還不知道是哪個帳號：先不記');
  profile = 'C:\\x\\browser-7';
  assert.deepEqual([a.start(), a.begin(368), a.begin(900), a.start(), open().start()], [null, true, false, 368, 368]);
  profile = null;
  assert.deepEqual([a.start(), a.begin(50), open().start()], [null, true, 50]);
  profile = 'C:\\x\\browser-7';
  assert.equal(open().start(), 368);
  day = '2026-12-27';
  assert.deepEqual([a.start(), a.begin(2500), open().start()], [null, true, 2500]);
  writeFileSync(file, '壞');
  assert.equal(open().start(), null);
});

test('設定存在帳號檔裡：沒設是不限，0 是取消', () => {
  const open = () => createAccounts({ base, usual: false }), a = open();
  assert.equal(a.goal(), 0);
  for (const bad of ['2000', -1, 1.5, NaN, null, undefined]) assert.equal(a.setGoal(bad), false, String(bad));
  assert.deepEqual([a.setGoal(2000), open().goal(), a.setGoal(0), open().goal()], [true, 2000, true, 0]);
});
