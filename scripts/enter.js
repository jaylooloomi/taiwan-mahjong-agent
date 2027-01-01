// @ts-check
/** 開遊戲到接手之間：登入完自動進遊戲；沒錢了關掉這個帳號的視窗。只看視窗標題，不碰登入的內容。 */
import path from 'node:path';
import { profileOf } from '../platform/windows/browser.js';

/** @typedef {import('../platform/windows/screen.js').Win} Win */

/** 視窗標題後面瀏覽器自己加的字 */
const TAIL = / - (Google Chrome|Microsoft.? Edge)$/;
/** 登入用的頁面（Google、Facebook、LINE、Apple） */
const SIGN_IN = /google (帳戶|帳號|accounts?)|facebook|\bline\b|apple|sign in|log ?in|登入/i;
/** 登入完替使用者進遊戲最多幾次：一直進不去就不要再開新視窗 */
const TRIES = 3;
/** 連續幾次看不到遊戲視窗才算關掉了 */
const GONE = 3;
/** 等登入時連續幾次看不到視窗才算使用者不登入了 */
const LEFT = 5;

/** 看過登入頁、現在回到官網了：就是登入完了。回傳的函式每次給現在的視窗標題，true 是該進遊戲了 @param {string|undefined} home 官網標題的開頭 */
export function signedIn(home) {
  let away = false, n = 0;
  return (/** @type {string[]} */ titles) => {
    if (!home) return false;
    const own = titles.map((t) => t.replace(TAIL, '')), back = own.some((t) => t.startsWith(home));
    if (own.some((t) => !t.startsWith(home) && SIGN_IN.test(t))) { away = true; return false; }
    if (!away || !back || n >= TRIES) return false;
    away = false; n++;
    return true;
  };
}

/** 自動登入：按一次等多久、最多按幾次；整個最多等多久 */
const PRESS = 8000, PRESSES = 3, LIMIT = 60000;
/**
 * 用 Google 自動登入走到哪了。回傳的函式每次給那個帳號現在的視窗標題和時間：
 * 'press' 在入口頁，該按「開始遊戲」；'in' 回到官網，登入好了；'ask' Google 要使用者自己選帳號、輸入密碼；'fail' 太久沒成功。'in'、'ask'、'fail' 之後就不用再問了。
 * @param {{title:string}} google @param {string|undefined} home 官網標題的開頭
 */
export function googleLogin(google, home) {
  /** @type {number|null} */
  let since = null;
  let at = -Infinity, n = 0;
  return (/** @type {string[]} */ titles, /** @type {number} */ now) => {
    const own = titles.map((t) => t.replace(TAIL, '')).filter((t) => !isMenu(t));
    if (own.some((t) => t.startsWith(google.title))) since ??= now;
    if (n && home && own.some((t) => t.startsWith(home))) return 'in';
    if (own.some((t) => SIGN_IN.test(t))) return 'ask';
    if (since != null && now - since >= LIMIT) return 'fail';
    if (!own.some((t) => t.startsWith(google.title)) || n >= PRESSES || now - at < PRESS) return null;
    // 剛開好的那一頁先等它畫完
    if (at === -Infinity) { at = now - PRESS + 2000; return null; }
    at = now; n++;
    return 'press';
  };
}
/** 入口頁的「開始遊戲」鈕在哪（整頁最長的一條亮黃色是它的上緣）；找不到回 null，不亂點 @param {{width:number, height:number, data:Uint8Array|Uint8ClampedArray}} img @returns {{x:number, y:number}|null} */
export function startButton({ width, height, data }) {
  let best = { n: 0, x: 0, y: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0, n = 0; x <= width; x++) {
      const i = (y * width + x) * 4;
      if (x < width && data[i] > 245 && data[i + 1] > 240 && data[i + 2] > 30 && data[i + 2] < 150) { n++; continue; }
      if (n > best.n) best = { n, x: x - n, y };
      n = 0;
    }
  }
  // 太短的是別的圖；鈕的寬大約是高的三倍
  return best.n < width * 0.15 ? null : { x: Math.round(best.x + best.n / 2), y: Math.round(best.y + best.n * 0.15) };
}

/** 標題一直停在遊戲網址多久，就當作沒登入：網站跳出「需登入」的對話框擋著，網頁載不完，Chrome 就拿網址當標題。留一點時間給網路慢的時候 */
export const STUCK = 15000;
/**
 * 沒登入、被對話框擋住了沒。回傳的函式每次給現在的視窗標題和時間，true 是擋住了。
 * 同時開著官網或登入頁不算：使用者可能正在登入。
 * @param {string|undefined} play 直接進遊戲的網址 @param {string|undefined} home 官網標題的開頭
 */
export function blocked(play, home) {
  // Chrome 顯示網址時會省略 https:// 和 www.
  const bare = play?.replace(/^https?:\/\//, ''), urls = bare ? [bare, bare.replace(/^www\./, '')] : [];
  /** @type {number|null} */
  let since = null;
  return (/** @type {string[]} */ titles, /** @type {number} */ now) => {
    const own = titles.map((t) => t.replace(TAIL, '')), at = own.map((t) => urls.some((u) => t.startsWith(u)));
    if (!at.includes(true) || own.some((t, i) => !at[i] && ((home && t.startsWith(home)) || SIGN_IN.test(t)))) { since = null; return false; }
    return now - (since ??= now) >= STUCK;
  };
}

/**
 * 等登入時，使用者把那個帳號的視窗都關掉了沒：看過視窗、之後連續 LEFT 次都沒有才算（改開官網時會空一下）。選單不算。
 * 回傳的函式每次給那個帳號現在的視窗標題
 */
export function gaveUp() {
  let seen = false, n = 0;
  return (/** @type {string[]} */ titles) => {
    if (titles.some((t) => !isMenu(t))) { seen = true; n = 0; return false; }
    return seen && ++n >= LEFT;
  };
}
/** 選單的視窗標題（三種語言） */
export const isMenu = (/** @type {string} */ title) => title.replace(TAIL, '') === 'TAIWAN MAHJONG AGENT';

/** 同一個設定檔嗎（Windows 的路徑不分大小寫） @param {string|null} a @param {string|null} b */
export const sameProfile = (a, b) => (a == null || b == null ? a === b : path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase());

/**
 * 遊戲視窗被關掉了沒：每次呼叫看一次，連續 GONE 次都沒有才算。只是切到別的分頁、縮到最小，視窗還在，不算；關了又重開會改看新的。
 * @param {() => Promise<Win[]>} windows @param {() => Promise<number>} find 找遊戲視窗，沒有回 0
 */
export function windowGone(windows, find) {
  let hwnd = 0, n = 0;
  return async () => {
    const now = await find();
    if (now) { hwnd = now; n = 0; return false; }
    if (!hwnd || (await windows()).some((w) => w.hwnd === hwnd)) { n = 0; return false; }
    return ++n >= GONE;
  };
}

/** 這個設定檔開著的視窗 @param {Pick<import('../platform/windows/screen.js').Screen, 'windows'|'argsOf'>} screen @param {string|null} profile @param {Map<number, string>} [known] 查過的程序，不重複查 */
export async function windowsOf(screen, profile, known = new Map()) {
  /** @type {Win[]} */
  const mine = [];
  for (const w of await screen.windows()) {
    if (!known.has(w.pid)) known.set(w.pid, await screen.argsOf(w.hwnd).catch(() => ''));
    const line = known.get(w.pid);
    if (line && sameProfile(profileOf(line), profile)) mine.push(w);
  }
  return mine;
}

/**
 * 收工：等選單在同一個瀏覽器開好，再關掉其他視窗。網站的登入在瀏覽器整個關掉時就沒了，留著選單，下次選它就不用重新登入。
 * 關不掉的不結束程序（選單也在裡面）；選單一直沒出現才整個關掉。
 * @param {Pick<import('../platform/windows/screen.js').Screen, 'windows'|'argsOf'|'closeWindow'>} screen @param {string|null} profile @param {{sleep:(ms:number) => Promise<unknown>, kill?:(pid:number) => void, wait?:number, tries?:number}} o @returns {Promise<boolean>}
 */
export async function closeGame(screen, profile, { sleep, kill, wait = 20, tries = 10 }) {
  if (profile == null) return false;
  const known = new Map(), look = () => windowsOf(screen, profile, known);
  let all = await look();
  for (let i = 0; i < wait && !all.some((w) => isMenu(w.title)); i++) { await sleep(1000); all = await look(); }
  if (!all.some((w) => isMenu(w.title))) return closeAll(screen, profile, { sleep, kill, tries });
  const old = new Set(all.filter((w) => !isMenu(w.title)).map((w) => w.hwnd));
  for (const hwnd of old) await screen.closeWindow(hwnd).catch(() => {});
  const left = async () => (await look()).some((w) => old.has(w.hwnd));
  for (let i = 0; i < tries && await left(); i++) await sleep(1000);
  return !await left();
}

/**
 * 關掉遊戲專用瀏覽器的視窗。先照一般方式關（登入狀態會存好），一直關不掉（跳出「要離開嗎」）才結束那個程序。平常用的瀏覽器一律不關。
 * @param {Pick<import('../platform/windows/screen.js').Screen, 'windows'|'argsOf'|'closeWindow'>} screen @param {string|null} profile @param {{sleep:(ms:number) => Promise<unknown>, kill?:(pid:number) => void, tries?:number}} o @returns {Promise<boolean>}
 */
export async function closeAll(screen, profile, { sleep, kill = (pid) => process.kill(pid), tries = 10 }) {
  if (profile == null) return false;
  const known = new Map();
  let left = await windowsOf(screen, profile, known);
  for (const w of left) await screen.closeWindow(w.hwnd).catch(() => {});
  for (let i = 0; i < tries && left.length; i++) { await sleep(1000); left = await windowsOf(screen, profile, known); }
  for (const pid of new Set(left.map((w) => w.pid))) try { kill(pid); } catch { /* 剛好自己關掉了 */ }
  if (left.length) { await sleep(1000); left = await windowsOf(screen, profile, known); }
  return !left.length;
}
