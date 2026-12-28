// @ts-check
/**
 * 每天賺多少就收工：記住今天第一局開始時有多少寄幣，之後跟它比。
 * 每個遊戲的每個瀏覽器設定檔（就是帳號）各記一份，放在使用者自己的資料夾：重開程式、換 worktree 都接著算，換日（早上 5 點）重新記。只記數字，不記帳號。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { profileDir } from '../platform/windows/browser.js';
import { dayOf } from './accounts.js';

export const GOAL_FILE = path.join(path.dirname(profileDir()), 'goal.json');

/**
 * @param {{amount:number, site:string, profile:() => string|null|undefined, file?:string, today?:() => string}} o  profile：現在這個視窗的設定檔；null 是平常用的瀏覽器，undefined 是還不知道
 * @returns {import('../src/live/controller.js').Goal}
 */
export function createGoal({ amount, site, profile, file = GOAL_FILE, today = dayOf }) {
  /** @type {{day:string, start:Record<string, number>}} */
  let saved = { day: '', start: {} };
  try {
    const { day, start } = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof day === 'string' && start && typeof start === 'object') saved = { day, start: Object.fromEntries(Object.entries(start).filter(([, n]) => typeof n === 'number' && n >= 0)) };
  } catch { /* 第一次用，或檔案壞了：重新記 */ }
  const key = () => { const p = profile(); return p === undefined ? null : `${site}/${p == null ? 'usual' : path.win32.basename(p)}`; };
  const start = () => { const k = key(); return k == null || saved.day !== today() ? null : saved.start[k] ?? null; };
  return {
    amount, start,
    begin(coins) {
      const k = key();
      if (k == null || start() != null) return false;
      saved = { day: today(), start: { ...(saved.day === today() ? saved.start : {}), [k]: coins } };
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(saved));
      renameSync(`${file}.tmp`, file);
      return true;
    },
  };
}
