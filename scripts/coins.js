// @ts-check
/**
 * 每個帳號上次看到的寄幣：打的時候記，選單拿來顯示。
 * 用瀏覽器設定檔的名稱分（就是帳號），放在使用者自己的資料夾，重開程式、換 worktree 都看得到。只記數字，不記帳號。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { profileDir } from '../platform/windows/browser.js';

export const coinsFile = (/** @type {string|undefined} */ base = undefined) => path.join(path.dirname(profileDir(base)), 'coins.json');
/** 哪個遊戲的哪個瀏覽器設定檔；null 是平常用的瀏覽器 @param {string} site @param {string|null} profile */
export const keyOf = (site, profile) => `${site}/${profile == null ? 'usual' : path.win32.basename(profile)}`;

/** 檔案裡全部的；第一次用、檔案壞了就是空的 @param {string} [file] @returns {Record<string, number>} */
export function readCoins(file = coinsFile()) {
  try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(file, 'utf8'))).filter(([, n]) => Number.isInteger(n) && Number(n) >= 0)); } catch { return {}; }
}

/** 記寄幣：跟上次記的一樣就不寫；還不知道是哪個帳號（undefined）、還沒讀到寄幣（null）也不記 @param {string} site @param {string} [file] */
export function createCoins(site, file = coinsFile()) {
  let last = '';
  return (/** @type {string|null|undefined} */ profile, /** @type {number|null} */ coins) => {
    if (profile === undefined || coins == null) return;
    const key = keyOf(site, profile), now = `${key} ${coins}`;
    if (now === last) return;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify({ ...readCoins(file), [key]: coins }));
    renameSync(`${file}.tmp`, file);
    last = now;
  };
}
