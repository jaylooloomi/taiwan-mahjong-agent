#!/usr/bin/env node
// @ts-check
/**
 * 開啟一個網站：開瀏覽器視窗讓使用者自己登入，看到遊戲視窗就交給 scripts/live.js 開始打。
 *
 *   node scripts/open.js                             先開選單，選遊戲和打多大的桌
 *   node scripts/open.js 神來也                      開啟、登入、自動打
 *   node scripts/open.js 神來也 --stakes 100/50      後面可以接 live.js 的選項（--watch 只顯示建議、不點）
 *   node scripts/open.js 明星三缺一                  還沒有轉接層的網站：只開視窗
 *   node scripts/open.js 日麻沙盒                    本機的練習沙盒：自己玩，這支程式開著當伺服器
 *
 * 登入過的帳號會直接進遊戲。存了好幾個帳號時，這個帳號沒有打得起的桌就記下今天沒錢了、關掉視窗，換下一個接著打；當天不會再自動選到它。都換完了就回到選單。
 * 每天賺多少收工是每個帳號各算各的：這個帳號賺夠了也換下一個，今天已經賺夠的跳過。
 * 還沒登入的帳號不會自動換過去；登入過期了（網站跳出「需登入」）就記下來，自動換的跳過，使用者自己開的改開官網讓他登入。
 * 用 Google 登入的帳號例外：瀏覽器的 Google 還登入著時，會自己開入口頁、按「開始遊戲」登入，自動換的也會換過去；Google 要選帳號或輸入密碼時就停下來等使用者。
 * 帳號、密碼只由使用者在瀏覽器裡輸入，這支程式不碰也不記。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openWindow, profileOf } from '../platform/windows/browser.js';
import { Screen } from '../platform/windows/screen.js';
import { SITES } from '../sites/list.js';
import { createAccounts, profileFor } from './accounts.js';
import { blocked, closeAll, closeGame, gaveUp, googleLogin, isMenu, sameProfile, signedIn, startButton, windowGone, windowsOf } from './enter.js';
import { reached } from './goal.js';
import { BROKE, EARNED, openArgs, running, sharedDir } from './live-options.js';
import { openMenu, wantsMenu } from './menu.js';

/** 等使用者登入、進到遊戲最多等多久；多久看一次 */
const PATIENCE = 30 * 60000, EVERY = 1000;
/** 自動換過去的帳號等多久：沒登入過就跳過，不要一直停在那裡 */
const NEXT = 5 * 60000;
/** 打的時候多久看一次遊戲視窗還在不在；使用者關掉了的代號（不是結束代碼） */
const GLANCE = 5000, CLOSED = -1;
const sleep = (/** @type {number} */ ms) => new Promise((r) => { setTimeout(r, ms); });
const here = (/** @type {string} */ f) => fileURLToPath(new URL(f, import.meta.url));
const argv = process.argv.slice(2);
const book = createAccounts();
/** 選單開在哪個瀏覽器：上次那個遊戲、那個帳號的 */
const home = profileFor(book.game(), book.of(book.game()).last());

/** 哪些帳號確定還登入著：上次進遊戲的那個瀏覽器還開著。關掉過就不確定了（網站的登入會跟著消失） @returns {Promise<string[]>} */
async function signedNow() {
  const eyes = new Screen(), known = new Map(), on = [];
  try {
    for (const s of SITES) for (const a of book.of(s.id).all()) {
      const pid = book.of(s.id).pid(a.id), at = profileFor(s.id, a.id);
      if (pid && at && (await windowsOf(eyes, at, known)).some((w) => w.pid === pid)) on.push(`${s.id}/${a.id}`);
    }
  } finally { eyes.close(); }
  return on;
}
/** 沒說要開哪個：開選單等使用者選。reply 告訴選單那一頁接著去哪 */
async function ask() {
  const menu = await openMenu({ sites: SITES, extra: argv, accounts: book, signed: await signedNow().catch(() => []) });
  if ('error' in menu) return menu;
  openWindow(menu.url, home);
  console.log('已開啟選單：請選遊戲和模式，再按開始');
  const picked = await Promise.race([menu.chosen, menu.left]);
  if (!picked) { menu.close(); return { error: '選單關掉很久了，先結束' }; }
  return { ...picked.plan, reply: picked.reply };
}
const plan = wantsMenu(argv) ? await ask() : openArgs(argv, SITES);
if ('error' in plan) { console.error(plan.error); process.exit(1); }
/** 帳號跟著遊戲：每個遊戲各有一份，沒指定就用上次那個 */
const { site, args } = plan, name = site.names[0], accounts = book.of(site.id), account = 'account' in plan && plan.account ? plan.account : accounts.last(), profile = profileFor(site.id, account);
/** 開遊戲的頁面（code：選單頁照自己的語言說的是哪一句）：選單就開在這個帳號的瀏覽器時用同一個視窗，不再多開一個；不是就開在這個帳號的瀏覽器 @param {string|null} go @param {string} text @param {string} code */
async function show(go, text, code) {
  const same = 'reply' in plan && (site.url.startsWith('http://127.0.0.1') || sameProfile(profile, home));
  if (go && !same) openWindow(go, profile);
  if ('reply' in plan) await plan.reply({ go: same ? go : null, text: go && !same ? `已經在「${accounts.all().find((a) => a.id === account)?.name}」的視窗開啟 ${name}` : text, code: go && !same ? 'opened' : code, who: accounts.all().find((a) => a.id === account)?.name });
  console.log(text);
}

// 本機的沙盒要先有伺服器
const answers = async () => Boolean((await fetch(site.url).catch(() => null))?.ok);
/** @type {import('node:child_process').ChildProcess|null} */
let server = null;
if (site.url.startsWith('http://127.0.0.1') && !await answers()) {
  server = spawn(process.execPath, [here('serve.js'), '--port', new URL(site.url).port], { stdio: 'ignore' });
  process.on('exit', () => server?.kill());
  for (let i = 0; i < 50 && !await answers(); i++) await sleep(200);
  if (!await answers()) { console.error(`打不開 ${site.url}：可能有舊版的沙盒伺服器還佔著，先把它關掉再試一次`); process.exit(1); }
}

if (site.solo || !existsSync(here(`../sites/${site.id}/index.js`))) {
  if (site.url.startsWith('http://127.0.0.1')) {
    await show(site.url, `已開啟 ${name}，自己玩就好`, 'opened');
    // 伺服器是自己開的就留著，網頁才能重新整理；結束這支程式就一起關掉
    if (server) await new Promise((done) => server?.once('exit', done));
    process.exit(0);
  }
  accounts.use(account);
  await show(site.url, `已開啟 ${name}，請登入。這個網站還沒有做認牌，只能開視窗、不會幫你打`, 'opened');
  process.exit(0);
}

/** 能不能自己登入：用 Google 登入的帳號 @param {string|null} id */
const canLogin = (id) => Boolean(id && site.google && accounts.google(id));
/** 登入還在嗎：上次進遊戲的那個瀏覽器還開著。都關掉了登入就沒了，直接去登入，不用先撞到「需登入」 @param {string} id */
const stillIn = async (id) => { const pid = accounts.pid(id); return pid != null && !accounts.needsLogin(id) && pid === await browserOf(id); };
/** 這個帳號從哪一頁開始 @param {string} id */
const pageOf = async (id) => (canLogin(id) && !await stillIn(id) ? /** @type {{url:string}} */ (site.google).url : accounts.needsLogin(id) ? site.url : site.play ?? site.url);
const screen = new Screen(), find = () => screen.pickWindow(site.title), page = await pageOf(account);
const pid = running(sharedDir(site.id)), local = site.url.startsWith('http://127.0.0.1');
const nameOf = (/** @type {string} */ id) => accounts.all().find((a) => a.id === id)?.name;
/** 開著的遊戲視窗，和它是不是別的帳號的（沒經過選單就沒有指定帳號，開著哪個就接哪個） */
async function look() {
  const hwnd = await find(), at = hwnd && !local ? profileOf(await screen.argsOf(hwnd)) : null;
  return { hwnd, at, other: Boolean(hwnd) && !local && 'reply' in plan && !sameProfile(at, profile) };
}
let open = await look();
if (pid == null && !local) accounts.use(account);
if (pid != null) await show(open.hwnd ? null : page, `已經有一支在顧 ${name}（程序 ${pid}），會照它原本的模式接著打。要換模式或帳號，先執行 node scripts/live.js --site ${site.id} --stop 再重開`, 'busy');
else if (open.other) {
  // 不能接手別的帳號：等使用者關掉
  const text = `另一個帳號的 ${name} 還開著，請先關掉那個視窗，關掉後會自動打開你選的帳號`;
  if ('reply' in plan) await plan.reply({ go: null, text, code: 'other' });
  console.log(text);
  for (const until = Date.now() + PATIENCE; open.other && Date.now() < until; open = await look()) await sleep(EVERY);
  if (open.other) { console.error('一直沒關掉，先結束'); process.exit(1); }
  if (!open.hwnd) openWindow(page, profile);
} else if (open.hwnd) await show(null, `${name} 的遊戲視窗已經開著，直接接手`, 'ready');
else await show(page, `已開啟 ${name}：登入過會直接進遊戲；還沒登入就先登入，之後會自動進遊戲、開始打`, 'opened');
screen.close();
if (pid != null) process.exit(0);

// 中斷交給 live.js 處理：它會等不是輪到自己時才結束
let halted = false;
process.on('SIGINT', () => { if (halted) process.exit(1); halted = true; });

/**
 * 等遊戲畫面出現；使用者登入完就替他進遊戲。發現沒登入：自動換過去的（first 是 false）回 'login'，不等了；使用者自己開的改開官網，繼續等他登入；使用者把視窗都關掉了回 'closed'
 * @param {string|null} at 哪個帳號的瀏覽器 @param {boolean} first @returns {Promise<'game'|'login'|'closed'|'late'>}
 */
async function arrive(at, first) {
  const eyes = new Screen(), back = signedIn(site.home), quit = gaveUp(), known = new Map();
  let shut = blocked(site.play, site.home), auto = at && site.google && canLogin(now) ? googleLogin(site.google, site.home) : null;
  let tried = false;
  try {
    for (const until = Date.now() + (first ? PATIENCE : NEXT); Date.now() < until && !halted; await sleep(EVERY)) {
      if (await eyes.pickWindow(site.title)) return 'game';
      if (!site.play) continue;
      const wins = await windowsOf(eyes, at, known), titles = wins.map((w) => w.title);
      if (at && quit(titles)) return 'closed';
      // 在 Google 入口頁出現過：記下來，下次自己登入
      if (now && site.google && titles.some((t) => t.startsWith(/** @type {{title:string}} */ (site.google).title))) accounts.setGoogle(now);
      const step = auto?.(titles, Date.now()) ?? null;
      if (step === 'press') {
        const w = wins.find((x) => x.title.startsWith(/** @type {{title:string}} */ (site.google).title)), spot = w && startButton((await eyes.captureWindow(w.hwnd)).img);
        if (w && spot) { console.log('自動登入：按「開始遊戲」'); await eyes.click(w.hwnd, spot.x, spot.y, w.title.slice(0, 6)).catch(() => {}); }
      }
      if (step === 'in') { auto = null; console.log('自動登入好了，進遊戲'); openWindow(site.play, at); continue; }
      if (step === 'ask' || step === 'fail') {
        auto = null;
        console.log(step === 'ask' ? 'Google 要你自己選帳號或輸入密碼，請在視窗裡登入' : '自動登入沒有成功，請自己登入');
        if (now) accounts.setLogin(now, true);
        if (!first) return 'login';
      }
      if (back(titles)) { console.log('登入好了，進遊戲'); openWindow(site.play, at); }
      if (!shut(titles, Date.now())) continue;
      if (now) accounts.setLogin(now, true);
      if (auto && !tried && site.google) {
        tried = true;
        console.log('登入不在了：用 Google 自動登入');
        await closeAll(eyes, at, { sleep });
        openWindow(site.google.url, at);
        auto = googleLogin(site.google, site.home);
        shut = blocked(site.play, site.home);
        continue;
      }
      if (!first) return 'login';
      // 對話框擋著的視窗沒有用了：關掉（平常用的瀏覽器不關），改開官網
      console.log('這個帳號還沒登入（或登入過期了）：改開官網，請登入；登入後沒有自動進遊戲，就按一次「開始遊戲」');
      await closeAll(eyes, at, { sleep });
      openWindow(site.url, at);
      shut = () => false;
    }
    return 'late';
  } finally { eyes.close(); }
}
/** 這個帳號的瀏覽器是哪個程序 @param {string} id */
async function browserOf(id) { const at = profileFor(site.id, id), eyes = new Screen(); try { return at ? (await windowsOf(eyes, at))[0]?.pid : undefined; } catch { return undefined; } finally { eyes.close(); } }
/** @param {string} file @param {string[]} more @param {(kill:() => void) => void} [started] @returns {Promise<number>} */
const run = (file, more, started) => new Promise((done) => { const child = spawn(process.execPath, [here(file), ...more], { stdio: 'inherit' }); child.on('exit', (code) => done(code ?? 1)); started?.(() => child.kill()); });
/** 沒有遊戲可以打了，不要讓使用者面對空空的桌面：回首頁，可以新增帳號或改玩別的 @param {string} why */
async function goHome(why) {
  console.log(`${why}，回到選單`);
  process.exit(await run('open.js', wantsMenu(argv) ? argv : []));
}
/** 按過「開始」的選單不能再按：新的開好了就收掉舊的 */
async function dropOldMenu() {
  const eyes = new Screen(), known = new Map(), menus = async () => (await windowsOf(eyes, home, known)).filter((w) => isMenu(w.title)).map((w) => w.hwnd);
  try {
    const old = await menus(), all = async () => (await eyes.windows()).filter((w) => isMenu(w.title) && !old.includes(w.hwnd));
    for (let i = 0; old.length && i < 20; i++) {
      await sleep(1000);
      if ((await all()).length) { for (const h of old) await eyes.closeWindow(h); return; }
    }
  } finally { eyes.close(); }
}
/** 打到結束；使用者自己把遊戲視窗關掉就停下來（CLOSED） @param {string[]} more */
async function play(more) {
  const eyes = new Screen(), gone = windowGone(() => eyes.windows(), () => eyes.pickWindow(site.title));
  // 先記住是哪個視窗：一開始打就馬上關掉的也要認得出來
  await gone().catch(() => false);
  let over = false, closed = false, kill = () => {};
  const code = run('live.js', [...args, ...more], (k) => { kill = k; }).finally(() => { over = true; });
  while (!over) {
    await Promise.race([code, sleep(GLANCE)]);
    if (!over && !halted && await gone().catch(() => false)) { closed = true; kill(); break; }
  }
  const last = await code;
  eyes.close();
  return closed ? CLOSED : last;
}

// 接手的視窗可能是別的帳號的（沒經過選單）：照視窗用的設定檔認
let now = open.hwnd && !local ? accounts.all().find((a) => sameProfile(profileFor(site.id, a.id), open.at))?.id ?? null : account;
/** 沒錢了要不要關掉、換帳號：平常用的瀏覽器不替使用者關 */
const rotate = now != null && profileFor(site.id, now) != null && !local && !args.includes('--watch') && !args.includes('--once');
/** 每天賺多少就收工（選單上設的）；指令列另外寫的優先 */
const goal = site.modes && book.goal() && !args.includes('--goal') ? ['--goal', String(book.goal())] : [];
const amount = Number(args[args.indexOf('--goal') + 1 || args.length] ?? book.goal()) || 0;
/** 這次輪過的 @type {Set<string|null>} */
const done = new Set();
/** 接著換誰：還沒輪過、今天還沒賺夠的 */
const nextOf = () => accounts.after(/** @type {string} */ (now)).find((id) => !done.has(id) && !(site.modes && reached({ amount, site: site.id, profile: profileFor(site.id, id) })));
for (let first = true; ; first = false) {
  done.add(now);
  const found = await arrive(now ? profileFor(site.id, now) : open.at, first);
  if (halted) process.exit(0);
  if (found === 'closed') {
    if ('reply' in plan) void dropOldMenu().catch(() => {});
    await goHome('登入的視窗關掉了');
  }
  if (found === 'game') {
    // 進得了遊戲才算用過這個帳號：換過去卻沒登入的，不會變成下次開的那個
    if (now && !local) { accounts.entered(now, await browserOf(now)); if (!first) accounts.use(now); }
    // 選單已經沒用了（伺服器關了，重新整理會連不上）：順手關掉。使用者換到別的分頁就不會是這個標題
    if (first && 'reply' in plan) { const eyes = new Screen(); try { for (const w of await windowsOf(eyes, home)) if (isMenu(w.title)) await eyes.closeWindow(w.hwnd).catch(() => {}); } finally { eyes.close(); } }
    console.log(`看到遊戲視窗，開始${now && !local ? `（${nameOf(now)}）` : ''}`);
    const code = await play([...goal, ...(rotate ? ['--until-broke'] : [])]);
    if (code === CLOSED) await goHome('遊戲視窗關掉了');
    const earned = code === EARNED;
    if (earned && !(rotate && nextOf())) {
      // 收工：不換帳號，回選單；選單開好了才關遊戲，登入才留得住。平常用的瀏覽器不替使用者關
      console.log('今天賺夠了，也沒有別的帳號可以換，收工。還要打就把選單上的「每個帳號賺多少收工」改大，或改成 0（不限）');
      const eyes = new Screen();
      if (rotate) void closeGame(eyes, profileFor(site.id, now), { sleep }).catch(() => false).then((ok) => { if (!ok) console.error('遊戲視窗關不掉，請自己關'); eyes.close(); });
      await goHome('遊戲打完了');
    }
    if ((code !== BROKE && !earned) || !now) process.exit(code);
    if (!earned) accounts.runOut(now);
    console.log(`「${nameOf(now)}」今天${earned ? '賺夠' : '沒錢'}了，關掉它的視窗`);
  } else if (found === 'login') console.log(`「${now && nameOf(now)}」需要登入，先跳過；要用它就從選單選它、登入一次`);
  else if (first || !rotate) { console.error(`等不到遊戲畫面，先結束；登入後再執行一次就好`); process.exit(1); } else console.log(`「${now && nameOf(now)}」等了 ${NEXT / 60000} 分鐘沒有進遊戲（可能還沒登入），跳過`);
  // 同時只能開一個帳號的遊戲視窗，不然不知道該看哪一個
  const eyes = new Screen(), shut = now != null && await closeAll(eyes, profileFor(site.id, now), { sleep });
  eyes.close();
  if (!shut) { console.error('上一個帳號的視窗關不掉，先結束'); process.exit(1); }
  if (halted) process.exit(0);
  const next = nextOf();
  if (!next) {
    await goHome('沒有別的帳號可以換了');
    break;
  }
  now = next;
  console.log(`換「${nameOf(now)}」接著打`);
  // 登入還在就直接進遊戲；不在了、用 Google 登入的先去登入
  openWindow(await pageOf(now), profileFor(site.id, now));
}
