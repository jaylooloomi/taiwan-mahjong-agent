// 讓 majiang-ai 跑快一點：它一半以上的時間在重算同一手牌的向聽數，這裡把算過的記住。
// 向聽數只看各種牌幾張、幾組副露、是不是剛吃碰，所以結果完全相同，打法不變（test/riichi-bench/hybrid.test.js 有比）。
// 不改套件的檔案，只在這個程序裡換掉共用的函式。import 就生效。
import Majiang from '@kobalab/majiang-core';

export const plain = Majiang.Util.xiangting;
const tingpai = Majiang.Util.tingpai, LIMIT = 300000;
let memo = new Map(), size = 0;

/** @param {any} shoupai */
export function xiangting(shoupai) {
  const { m, p, s, z } = shoupai._bingpai;
  let a = 0, b = 0;
  // 每種最多 4 張，用五進位；兩半都在 2^53 以內
  for (let n = 1; n <= 9; n++) { a = a * 25 + m[n] * 5 + p[n]; b = b * 5 + s[n]; }
  for (let n = 1; n <= 7; n++) b = b * 5 + z[n];
  b = (b * 5 + shoupai._fulou.length) * 2 + (shoupai._zimo && shoupai._zimo.length > 2 ? 1 : 0);
  let half = memo.get(a);
  if (!half) memo.set(a, half = new Map());
  let v = half.get(b);
  if (v === undefined) {
    if (size >= LIMIT) { memo = new Map([[a, half = new Map()]]); size = 0; }
    half.set(b, v = plain(shoupai)); size++;
  }
  return v;
}

Majiang.Util.xiangting = xiangting;
Majiang.Util.tingpai = (/** @type {any} */ shoupai, f = xiangting) => tingpai(shoupai, f);
