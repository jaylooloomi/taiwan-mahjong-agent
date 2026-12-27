// @ts-check
/**
 * 模型用的牌種編號：0–8 萬、9–17 筒、18–26 索、27 東 28 南 29 西 30 北 31 白 32 發 33 中。
 * 三元牌的順序和 src/core/tiles.js 不同，所以這裡自己解析牌名。
 */

/** @typedef {{kind:number, red:boolean}} Tile */

const SUITS = 'mps', HONORS = 'ESWNPFC';
export const KINDS = 34;
/** 三門的五 */
export const FIVES = Object.freeze([4, 13, 22]);

/** 第幾門的五；不是五就是 −1 @param {number} k */
export const fiveSuit = (k) => (k < 27 && k % 9 === 4 ? (k - 4) / 9 : -1);
/** 么九牌 @param {number} k */
export const isOutside = (k) => k >= 27 || k % 9 === 0 || k % 9 === 8;

/** @param {string} name 牌名（不可以是 ?） @returns {Tile} */
export function parseTile(name) {
  const honor = name.length === 1 ? HONORS.indexOf(name) : -1;
  if (honor >= 0) return { kind: 27 + honor, red: false };
  const suit = SUITS.indexOf(name[1]), rank = Number(name[0]);
  if (suit < 0 || !(rank >= 1 && rank <= 9)) throw new Error(`看不懂的牌：${name}`);
  return { kind: suit * 9 + rank - 1, red: name[2] === 'r' };
}

/** 指示牌指到的寶牌 @param {number} k */
export function pointedBy(k) {
  if (k < 27) return k % 9 === 8 ? k - 8 : k + 1;
  if (k < 31) return k === 30 ? 27 : k + 1;
  return k === 33 ? 31 : k + 1;
}

/**
 * 先丟的順序：字牌、么九、二八、三七、四六、普通五、赤五；同級編號小的先。數字小的先丟。
 * @param {number} k @param {boolean} red 實際打出的是不是赤五
 */
export function discardOrder(k, red) {
  const level = red ? 6 : k >= 27 ? 0 : 1 + Math.min(k % 9, 8 - (k % 9));
  return level * KINDS + k;
}
