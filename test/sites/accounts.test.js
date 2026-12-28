// @ts-check
/** 帳號：每個用自己的瀏覽器設定檔，只記名稱；沒錢了照順序換；登入完才自動進遊戲；平常用的瀏覽器絕不關。 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { USUAL, createAccounts, dayOf, profileFor } from '../../scripts/accounts.js';
import { STUCK, blocked, closeAll, closeGame, gaveUp, isMenu, sameProfile, signedIn, windowGone, windowsOf } from '../../scripts/enter.js';
import { SITES } from '../../sites/list.js';

const base = mkdtempSync(path.join(tmpdir(), 'accounts-')), file = path.join(base, 'open-mahjong', 'accounts.json');
test.after(() => rmSync(base, { recursive: true, force: true }));

test('存得住、讀得回；第一個帳號沿用原本的設定檔；檔案裡只有名稱', () => {
  const a = createAccounts({ base, usual: false }).of('godcome');
  assert.deepEqual([a.all(), a.last()], [[{ id: '1', name: '帳號 1' }], '1']);
  a.add('二號'); a.add('三號'); a.rename('1', '本尊'); a.use('3');
  const b = createAccounts({ base, usual: false }).of('godcome');
  assert.deepEqual([b.all().map((x) => x.name), b.last()], [['本尊', '二號', '三號'], '3']);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { last: 'godcome', gone: [], games: { godcome: { last: '3', next: 4, list: [{ id: '1', name: '本尊' }, { id: '2', name: '二號' }, { id: '3', name: '三號' }] } } });
  assert.equal(profileFor('godcome', '1', base), path.join(base, 'open-mahjong', 'browser'));
  assert.equal(profileFor('godcome', '2', base), path.join(base, 'open-mahjong', 'browser-2'));
  assert.equal(profileFor('godcome', USUAL, base), null);
  for (const bad of ['', '  ', '一二三四五六七八九十一二三', '二號', 'a\u0000', 5]) assert.ok('error' in b.add(bad), String(bad));
  for (let i = 4; i <= 8; i++) assert.ok(!('error' in b.add(`${i}`)));
  assert.ok('error' in b.add('第九'), '最多八個');
});

test('帳號跟著遊戲：清單、上次用誰、設定檔都分開', () => {
  rmSync(file, { force: true });
  const book = createAccounts({ base, usual: false });
  assert.equal(book.game(), 'godcome');
  book.of('godcome').add('甲'); book.of('majsoul').add('甲'); book.of('majsoul').add('乙'); book.of('majsoul').use('3');
  const again = createAccounts({ base, usual: false });
  assert.deepEqual([again.game(), ...['godcome', 'majsoul', 'mingxing'].map((g) => [again.of(g).all().length, again.of(g).last(), again.of(g).after('1')])], ['majsoul', [2, '1', ['2']], [3, '3', ['2', '3']], [1, '1', []]]);
  const dirs = ['godcome', 'majsoul', 'mingxing'].flatMap((g) => ['1', '2'].map((id) => profileFor(g, id, base)));
  assert.equal(new Set(dirs).size, dirs.length);
});

test('今天打到沒錢的不再自動選；隔天恢復；全部都沒錢就照舊', () => {
  rmSync(file, { force: true });
  let day = '2026-12-25';
  const open = () => createAccounts({ base, usual: false, today: () => day }).of('godcome'), a = open();
  a.add('二'); a.add('三'); a.use('1'); a.runOut('1');
  assert.deepEqual([open().last(), open().after('2'), open().isOut('1')], ['2', ['3'], true], '重開程式也記得');
  a.runOut('2'); a.runOut('3');
  assert.deepEqual([open().last(), open().after('3')], ['1', []]);
  day = '2026-12-26';
  assert.deepEqual([open().last(), open().after('1'), open().isOut('1')], ['1', ['2', '3'], false]);
  a.runOut(USUAL);
});

test('刪掉帳號：登入資料下次開程式才清，編號不再用；可以刪到一個都不剩', () => {
  rmSync(file, { force: true });
  const open = () => createAccounts({ base, usual: false }).of('godcome'), a = open(), dir = (/** @type {string} */ id) => profileFor('godcome', id, base) ?? '';
  a.add('二'); a.use('2');
  for (const id of ['1', '2']) mkdirSync(path.join(dir(id), 'Default'), { recursive: true });
  assert.deepEqual(a.remove('2'), { id: '2' });
  assert.ok(existsSync(dir('2')), '選單可能就開在裡面，先不動');
  assert.deepEqual([a.last(), 'error' in a.remove('9')], ['1', true]);
  const b = open();
  assert.deepEqual([existsSync(dir('2')), existsSync(dir('1'))], [false, true], '只清刪掉的那個');
  assert.equal(/** @type {any} */ (b.add('新')).id, '3', '不會拿到舊帳號的登入狀態');
  b.remove('3');
  assert.deepEqual(b.remove('1'), { id: '1' });
  assert.deepEqual([open().all(), open().last()], [[], '4'], '真的空了');
  open().use('4');
  assert.deepEqual([open().all(), open().last(), existsSync(dir('1'))], [[{ id: '4', name: '帳號 1' }], '4', false]);
  mkdirSync(dir('1'));
  writeFileSync(file, JSON.stringify({ games: {}, gone: [{ site: '../x', id: '1' }, { site: 'godcome', id: '../..' }, null] }));
  open();
  assert.ok(existsSync(dir('1')) && existsSync(base), '亂寫的不會刪到別的資料夾');
});

test('檔案壞了、id 亂寫：不會變成別的資料夾', () => {
  mkdirSync(path.dirname(file), { recursive: true });
  for (const text of ['壞', '{}', '{"last":"../x","games":{"../x":{"list":[]},"godcome":{"last":"../x","list":[{"id":"../x","name":"壞"}]}}}']) {
    writeFileSync(file, text);
    const a = createAccounts({ base, usual: false }).of('godcome');
    assert.deepEqual([a.all().map((x) => x.id), a.last()], [['1'], '1'], text);
  }
});

test('沒錢了換誰：從現在的往下繞一圈，不含自己和平常的瀏覽器', () => {
  rmSync(file, { force: true });
  const a = createAccounts({ base, usual: true }).of('godcome');
  a.add('二'); a.add('三');
  assert.deepEqual([a.after('1'), a.after('2'), a.after('3'), a.after(USUAL)], [['2', '3'], ['3', '1'], ['1', '2'], []]);
});

test('登入完才進遊戲：還沒登入時的官網不算，試太多次就停', () => {
  const home = `${SITES[0].home} - 台灣No.1線上麻將遊戲 - Google Chrome`, google = '登入 - Google 帳戶 - Google Chrome', step = signedIn(SITES[0].home);
  assert.deepEqual([['www.gamesofa.com - Google Chrome'], [home], ['新分頁 - Google Chrome'], [home]].map(step), [false, false, false, false], '「需登入」轉到登入頁');
  assert.deepEqual([[google], [home], [home]].map(step), [false, true, false], '只進一次');
  assert.deepEqual([[home, google], [home]].map(step), [false, true], '登入另外跳一個視窗');
  assert.deepEqual([[google], [home], [google], [home]].map(step), [false, true, false, false]);
  assert.equal(signedIn(undefined)([google]), false);
});

test('要先登入的不自動換過去；進得了遊戲就恢復；重開也記得', () => {
  rmSync(file, { force: true });
  const open = () => createAccounts({ base, usual: false, today: () => '2026-12-25' }).of('godcome'), a = open();
  a.add('二'); a.add('三'); a.use('1'); a.setLogin('2', true);
  assert.deepEqual([open().after('1'), open().needsLogin('2'), open().needsLogin('1')], [['3'], true, false]);
  a.runOut('1');
  assert.equal(open().last(), '3', '沒錢了先挑不用登入的');
  a.runOut('3');
  assert.deepEqual([open().last(), open().after('1')], ['2', []], '只剩要登入的：使用者自己開時才輪到它');
  a.setLogin('2', false);
  assert.deepEqual([open().after('1'), readFileSync(file, 'utf8').includes('login')], [['2'], false]);
  a.setLogin(USUAL, true);
});

test('標題一直停在遊戲網址就是沒登入；載入慢、正在登入、進了遊戲都不算', () => {
  const { play, home } = SITES[0], url = 'gamesofa.com/mj/html5_pc/?openGame=5 - Google Chrome', at = blocked(play, home);
  assert.deepEqual([at([url], 0), at([url], STUCK - 1), at([url], STUCK)], [false, false, true]);
  assert.equal(at(['神來也麻將 - Google Chrome'], STUCK + 1), false);
  assert.equal(at([url], STUCK + 2), false, '離開過就重新算');
  const busy = blocked(play, home);
  for (const other of [`${home} - Google Chrome`, '登入 - Google 帳戶 - Google Chrome']) { busy([url, other], 0); assert.equal(busy([url, other], STUCK * 2), false, other); }
  assert.equal(blocked(undefined, undefined)([url], STUCK), false);
});

test('換過去的帳號進了遊戲才記成上次用的', () => {
  const code = readFileSync(new URL('../../scripts/open.js', import.meta.url), 'utf8');
  assert.match(code, /accounts\.entered\(now, await browserOf\(now\)\); if \(!first\) accounts\.use\(now\);/);
  assert.match(code, /if \(!first\) return 'login';/);
  assert.match(code, /openWindow\(site\.play \?\? site\.url, profileFor\(site\.id, now\)\);/, '第一個帳號去官網登入，不影響後面換的');
});

/** 假的視窗：stuck 的關不掉 @param {{hwnd:number, pid:number, line:string, stuck?:boolean}[]} list */
function fake(list) {
  let open = [...list];
  /** @type {number[]} */
  const killed = [];
  return {
    killed, left: () => open.map((w) => w.hwnd),
    screen: {
      windows: async () => open.map(({ hwnd, pid, title = '' }) => ({ hwnd, pid, title })),
      argsOf: async (/** @type {number} */ h) => open.find((w) => w.hwnd === h)?.line ?? '',
      closeWindow: async (/** @type {number} */ h) => { open = open.filter((w) => w.hwnd !== h || w.stuck); },
    },
    o: { sleep: async () => {}, kill: (/** @type {number} */ pid) => { killed.push(pid); open = open.filter((w) => w.pid !== pid); } },
  };
}

test('只認得選單自己的視窗', () => {
  const page = readFileSync(new URL('../../scripts/menu.html', import.meta.url), 'utf8'), title = page.match(/<title>([^<]+)</)?.[1] ?? '';
  assert.equal(title, 'TAIWAN MAHJONG AGENT');
  assert.ok(!/document\.title/.test(page), '換語言不改視窗標題');
  assert.ok(isMenu(`${title} - Google Chrome`));
  for (const t of ['神來也麻將 - Google Chrome', 'TAIWAN MAHJONG AGENT - 搜尋 - Google Chrome', 'TAIWAN MAHJONG AGENT：只看畫面，就能替你打麻將 - Google Chrome', '127.0.0.1 - Google Chrome']) assert.ok(!isMenu(t), t);
});

test('換帳號時只關那個帳號的視窗；關不掉才結束程序；平常的瀏覽器一律不關', async () => {
  const one = 'C:\\x\\browser', line = (/** @type {string} */ dir) => `"chrome.exe" --user-data-dir=${dir} --no-first-run`;
  const all = () => [{ hwnd: 1, pid: 10, line: '"chrome.exe"' }, { hwnd: 2, pid: 20, line: line(one) }, { hwnd: 3, pid: 30, line: line(`${one}-2`), stuck: true }, { hwnd: 4, pid: 40, line: '' }];
  const a = fake(all());
  assert.deepEqual((await windowsOf(a.screen, one)).map((w) => w.hwnd), [2], '「browser」不會把「browser-2」算進來');
  assert.equal(await closeAll(a.screen, one, a.o), true);
  assert.deepEqual([a.left(), a.killed], [[1, 3, 4], []]);
  assert.equal(await closeAll(a.screen, `${one}-2`, a.o), true);
  assert.deepEqual([a.left(), a.killed], [[1, 4], [30]]);
  assert.equal(await closeAll(a.screen, null, a.o), false);
  assert.deepEqual(a.left(), [1, 4]);
  assert.deepEqual([sameProfile('C:\\A', 'C:\\A\\'), sameProfile(null, null), sameProfile(null, 'C:\\A')], [true, true, false]);
});

test('收工：選單開好才關遊戲，選單留著登入才在；關不掉也不結束程序；選單沒出現才整個關', async () => {
  const one = 'C:\\x\\browser', w = (/** @type {number} */ hwnd, /** @type {string} */ title, stuck = false) => ({ hwnd, pid: 20, title, stuck, line: `"chrome.exe" --user-data-dir=${one} --no-first-run` });
  const menu = w(3, 'TAIWAN MAHJONG AGENT - Google Chrome');
  const a = fake([w(2, '神來也麻將'), menu]);
  assert.equal(await closeGame(a.screen, one, a.o), true);
  assert.deepEqual([a.left(), a.killed], [[3], []]);
  const b = fake([w(2, '神來也麻將', true), menu]);
  assert.equal(await closeGame(b.screen, one, b.o), false);
  assert.deepEqual([b.left(), b.killed], [[2, 3], []]);
  const c = fake([w(2, '神來也麻將')]);
  assert.equal(await closeGame(c.screen, one, c.o), true);
  assert.deepEqual(c.left(), []);
  assert.equal(await closeGame(c.screen, null, c.o), false);
});

test('記得上次進遊戲的是哪個瀏覽器；變成要登入就忘掉', (t) => {
  const base = mkdtempSync(path.join(tmpdir(), 'acc-')), of = () => createAccounts({ base, usual: false }).of('godcome');
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const a = of();
  a.setLogin('1', true); a.entered('1', 1234);
  assert.deepEqual([of().pid('1'), of().needsLogin('1'), of().pid('9')], [1234, false, null]);
  a.setLogin('1', true);
  assert.deepEqual([of().pid('1'), of().needsLogin('1')], [null, true]);
});

test('等登入時把視窗都關掉：連續幾次看不到才算，選單不算', () => {
  const quit = gaveUp(), menu = 'TAIWAN MAHJONG AGENT - Google Chrome', times = (/** @type {number} */ n, /** @type {string[]} */ t) => Array.from({ length: n }, () => quit(t)).at(-1);
  assert.equal(times(20, []), false, '視窗還沒開出來');
  assert.equal(quit(['神來也 - Google Chrome']), false);
  assert.equal(times(4, []), false, '改開官網會空一下');
  assert.equal(quit(['Google 帳戶 - Google Chrome']), false);
  assert.equal(times(4, [menu]), false);
  assert.equal(quit([menu]), true);
  assert.match(readFileSync(new URL('../../scripts/open.js', import.meta.url), 'utf8'), /if \(found === 'closed'\) \{[\s\S]*?await goHome\(/);
});

test('使用者關掉遊戲視窗才算關了；切分頁、縮小、關了又重開都不算', async () => {
  let list = [{ hwnd: 7, pid: 1, title: '神來也麻將' }], found = 0;
  const gone = windowGone(async () => list, async () => found), look = async () => [await gone(), await gone(), await gone(), await gone()];
  list = [];
  assert.deepEqual(await look(), [false, false, false, false], '還沒看過遊戲視窗');
  list = [{ hwnd: 7, pid: 1, title: '別的分頁' }]; found = 7; await gone(); found = 0;
  assert.deepEqual(await look(), [false, false, false, false], '切到別的分頁');
  list = [];
  assert.deepEqual([await gone(), await gone()], [false, false]);
  found = 8; assert.equal(await gone(), false, '重開了新視窗'); found = 0;
  assert.deepEqual(await look(), [false, false, true, true]);
});

test('早上 5 點才換日：半夜還沒補幣，不能把新的一天也記成沒錢', () => {
  const at = (/** @type {number[]} */ ...a) => dayOf(new Date(2026, 11, ...a));
  assert.deepEqual([at(25, 22, 30), at(26, 0, 10), at(26, 4, 59), at(26, 5, 0), at(26, 23, 59)], ['2026-12-25', '2026-12-25', '2026-12-25', '2026-12-26', '2026-12-26']);
  assert.equal(dayOf(new Date(2027, 0, 1, 3)), '2026-12-31');
});
