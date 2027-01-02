// @ts-check
/**
 * 規則包：每一種麻將一包，各自有規則、牌局、電腦打法。
 *
 *   src/core/、src/ai/ 直接放的檔案    每一種麻將都能用（牌、亂數、向聽、介面）
 *   src/core/<包>/、src/ai/<包>/       只屬於那一種麻將
 *
 * 包跟包之間不互相引用（test/architecture.test.js 會檢查），所以改日本麻將不會動到台灣麻將。
 * 加一種麻將：寫好那兩個資料夾，在這裡登記一筆；其餘程式只照介面用，不必知道是哪一種。
 */
import { TAIWAN } from './taiwan/pack.js';
import { BOT_KINDS as RIICHI_BOTS, BOT_STYLE_NAMES as RIICHI_STYLES, createBot as createRiichiBot } from '../ai/riichi/bots.js';
import { RiichiAuditor } from '../core/riichi/auditor.js';
import { Match as RiichiMatch } from '../core/riichi/match.js';
import { createRules as createRiichiRules } from '../core/riichi/rules.js';
import { buildWall as buildRiichiWall } from '../core/riichi/wall.js';
/**
 * @typedef {Object} GamePack
 * @property {string} id
 * @property {string} name
 * @property {(overrides?: any) => any} createRules       合併並檢查規則
 * @property {(options: any) => any} createMatch          一將（一場）；介面見 core/taiwan/match.js 的 Match
 * @property {(kind: string, options: any) => any} createBot
 * @property {readonly string[]} botKinds                 有哪幾種電腦打法
 * @property {Readonly<Record<string, string>>} botStyles 工具列可以選的打法 → 顯示的名字
 * @property {readonly {base:number, perTai:number}[]} stakes  回大廳可以選的底台；沒有就給空的
 * @property {Record<string, any>} diceIntro              第二局起擲骰開場的時間覆寫；沒有就給空的
 * @property {(script: any) => number[]} buildWall        依指定的牌排牌牆
 * @property {() => any} createAuditor                   每一步檢查牌數、點數
 * @property {ReplayPack|null} replay                     影片劇本與重播；沒有就給 null
 *
 * @typedef {Object} ReplayPack
 * @property {Record<string, any>} scripts
 * @property {(id: string) => any} scriptById
 * @property {(script: any) => any} matchOptions
 * @property {(script: any) => any[]} steps
 * @property {(script: any) => Array<[number, number]>} coveredSpans
 * @property {(script: any) => import('../core/taiwan/script.js').ScriptGuide} createGuide
 * @property {(script: any) => import('../runtime/taiwan/replay.js').ReplayModel} createModel
 * @property {(options: any) => import('../runtime/taiwan/replay.js').ReplayPlayer} createPlayer */

/** @type {Readonly<Record<string, Readonly<GamePack>>>} */
export const PACKS = Object.freeze({
  taiwan: TAIWAN,
  // 日本麻將：無畫面模擬走這裡；有畫面的沙盒是獨立的一頁（src/browser/riichi/）
  riichi: Object.freeze({
    id: 'riichi', name: '日本麻將', createRules: createRiichiRules, createMatch: (/** @type {any} */ options) => new RiichiMatch(options),
    createBot: createRiichiBot, botKinds: RIICHI_BOTS, botStyles: RIICHI_STYLES, stakes: Object.freeze([]), diceIntro: Object.freeze({}), buildWall: buildRiichiWall,
    createAuditor: () => new RiichiAuditor(), replay: null,
  }),
});

export { DEFAULT_GAME } from './setup.js';

/** @param {string} id */
export function packOf(id) {
  if (!Object.hasOwn(PACKS, id)) throw new RangeError(`沒有這種麻將：${id}（有 ${Object.keys(PACKS).join('、')}）`);
  return PACKS[id];
}
