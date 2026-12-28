// @ts-check
/**
 * 向聽數。
 *
 * 一般型：目標是 need 組面子加一對，還差幾張＝每門各自差的張數相加。所以每門先算好
 * 「湊 m 組面子、有沒有將」各差幾張（10 個數），整手牌再把四份合起來取最小。
 * 每門的結果用到才算，之後一直記住。
 */
import { isOutside } from './tiles.js';

/** @typedef {Uint8Array} Counts 34 種牌各幾張 */

/** 每份 10 個數：[有沒有將 × 5 ＋ 幾組面子] */
const WIDTH = 10, FAR = 40;
const POW5 = Uint32Array.from({ length: 10 }, (_, i) => 5 ** i);
export const OFFSET = [0, 9, 18, 27, 34];
/** 每種牌在第幾門、那一位的權重 */
export const SUIT = Uint8Array.from({ length: 34 }, (_, k) => (k < 27 ? (k / 9) | 0 : 3));
export const WEIGHT = Uint32Array.from({ length: 34 }, (_, k) => POW5[k - OFFSET[SUIT[k]]]);

let pool = new Uint8Array(WIDTH * 4096), used = 0;
/** 編碼 → 在 pool 的第幾份 ＋ 1 */
const suitIndex = new Int32Array(5 ** 9), honorIndex = new Int32Array(5 ** 7);

/** 一門的編碼（五進位） @param {Counts} c @param {number} suit */
export function codeOf(c, suit) {
  let code = 0;
  for (let k = OFFSET[suit]; k < OFFSET[suit + 1]; k++) code += c[k] * WEIGHT[k];
  return code;
}

/** 每格的用法：[順子起點數, 刻子, 將] 對應的張數 */
const STATES = 3 * 3 * WIDTH;

/** @param {number} code @param {boolean} honor @returns {Uint8Array} */
function solve(code, honor) {
  const size = honor ? 7 : 9;
  let now = new Uint8Array(STATES).fill(FAR), next = new Uint8Array(STATES);
  now[0] = 0;
  for (let i = 0; i < size; i++) {
    const have = code % 5, runs = !honor && i < 7 ? 2 : 0;
    code = (code - have) / 5;
    next.fill(FAR);
    for (let s = 0; s < STATES; s++) {
      const cost = now[s];
      if (cost >= FAR) continue;
      const v = s % WIDTH, m = v % 5, pair = v >= 5 ? 1 : 0, older = (s / (3 * WIDTH)) | 0, newer = ((s / WIDTH) | 0) % 3;
      for (let r = 0; r <= runs; r++) for (let t = 0; t < 2; t++) {
        if (m + r + t > 4) break;
        for (let p = 0; p + pair < 2; p++) {
          const tiles = older + newer + r + 3 * t + 2 * p;
          if (tiles > 4) break;
          const to = (newer * 3 + r) * WIDTH + (pair + p) * 5 + m + r + t, sum = cost + Math.max(0, tiles - have);
          if (sum < next[to]) next[to] = sum;
        }
      }
    }
    [now, next] = [next, now];
  }
  return now.subarray(0, WIDTH); // 沒有還沒用完的順子
}

/** 這一門的 10 個數在 pool 的位置 @param {number} suit @param {number} code */
function locate(suit, code) {
  const index = suit === 3 ? honorIndex : suitIndex, had = index[code];
  if (had) return (had - 1) * WIDTH;
  if ((used + 1) * WIDTH > pool.length) { const bigger = new Uint8Array(pool.length * 2); bigger.set(pool); pool = bigger; }
  pool.set(solve(code, suit === 3), used * WIDTH);
  index[code] = ++used;
  return (used - 1) * WIDTH;
}

/** out ＝ a（從 at 起）和 b 合併 @param {Uint8Array} a @param {number} at @param {Uint8Array} b @param {number} bt @param {Uint8Array} out @param {number} need */
function merge(a, at, b, bt, out, need) {
  for (let m = 0; m <= need; m++) {
    let plain = FAR, pair = FAR;
    for (let x = 0; x <= m; x++) {
      const y = m - x, a0 = a[at + x], b0 = b[bt + y];
      if (a0 + b0 < plain) plain = a0 + b0;
      if (a0 + b[bt + y + 5] < pair) pair = a0 + b[bt + y + 5];
      if (a[at + x + 5] + b0 < pair) pair = a[at + x + 5] + b0;
    }
    out[m] = plain; out[m + 5] = pair;
  }
}

const codes = new Uint32Array(4), first = new Uint8Array(WIDTH), second = new Uint8Array(WIDTH);

/** 向聽數，−1 是胡牌型 @param {Counts} c @param {number} need 還要幾組面子 */
export function shanten(c, need) {
  for (let s = 0; s < 4; s++) codes[s] = codeOf(c, s);
  const p0 = locate(0, codes[0]), p1 = locate(1, codes[1]), p2 = locate(2, codes[2]), p3 = locate(3, codes[3]);
  merge(pool, p0, pool, p1, first, need);
  merge(pool, p2, pool, p3, second, need);
  const best = closing(second, 0, first, need) - 1;
  return need === 4 ? Math.min(best, specialShanten(c)) : best;
}

/** 湊滿 need 組加一對的最少張數 @param {Uint8Array} a @param {number} at @param {Uint8Array} b @param {number} need */
function closing(a, at, b, need) {
  let best = FAR;
  for (let m = 0; m <= need; m++) {
    const x = a[at + m] + b[need - m + 5], y = a[at + m + 5] + b[need - m];
    if (x < best) best = x;
    if (y < best) best = y;
  }
  return best;
}

/** 七對子和國士比較小的向聽 @param {Counts} c */
export function specialShanten(c) {
  let kinds = 0, pairs = 0, edge = 0, edgePair = 0;
  for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    kinds++;
    if (c[k] > 1) pairs++;
    if (isOutside(k)) { edge++; if (c[k] > 1) edgePair = 1; }
  }
  return Math.min(6 - pairs + Math.max(0, 7 - kinds), 13 - edge - edgePair);
}

const rest = [0, 1, 2, 3].map(() => new Uint8Array(WIDTH)), left = new Uint8Array(WIDTH), right = new Uint8Array(WIDTH);

/**
 * 每種牌加一張或減一張之後的向聽（一次算完，比逐張重算快很多）。
 * @param {Counts} c @param {number} need @param {1|-1} step 加還是減
 * @param {Int8Array} out 34 格；不能加（已有四張）或不能減（沒有）的是 99
 */
export function neighbours(c, need, step, out) {
  const c0 = codeOf(c, 0), c1 = codeOf(c, 1), c2 = codeOf(c, 2), c3 = codeOf(c, 3);
  codes[0] = c0; codes[1] = c1; codes[2] = c2; codes[3] = c3;
  const p0 = locate(0, c0), p1 = locate(1, c1), p2 = locate(2, c2), p3 = locate(3, c3);
  merge(pool, p0, pool, p1, left, need);
  merge(pool, p2, pool, p3, right, need);
  merge(pool, p1, right, 0, rest[0], need);
  merge(pool, p0, right, 0, rest[1], need);
  merge(pool, p3, left, 0, rest[2], need);
  merge(pool, p2, left, 0, rest[3], need);
  let kinds = 0, pairs = 0, edge = 0, edgePairs = 0;
  if (need === 4) for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    kinds++;
    if (c[k] > 1) pairs++;
    if (isOutside(k)) { edge++; if (c[k] > 1) edgePairs++; }
  }
  for (let k = 0; k < 34; k++) {
    const n = c[k];
    if (step > 0 ? n >= 4 : n === 0) { out[k] = 99; continue; }
    const s = SUIT[k], at = locate(s, codes[s] + step * WEIGHT[k]);
    let best = closing(pool, at, rest[s], need) - 1;
    if (need === 4) {
      // 只有「有沒有」和「有沒有兩張」會變
      const dk = n === (step > 0 ? 0 : 1) ? step : 0, dp = n === (step > 0 ? 1 : 2) ? step : 0;
      const seven = 6 - pairs - dp + Math.max(0, 7 - kinds - dk);
      if (seven < best) best = seven;
      const out9 = isOutside(k), orphans = 13 - edge - (out9 ? dk : 0) - (edgePairs + (out9 ? dp : 0) > 0 ? 1 : 0);
      if (orphans < best) best = orphans;
    }
    out[k] = best;
  }
}
