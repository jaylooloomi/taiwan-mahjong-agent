// @ts-check
/** 胡牌：役、符、點數。寶牌和立直這類情況役由呼叫的人加。 */
import { isOutside } from './tiles.js';
import { codeOf } from './distance.js';

/** @typedef {{type:'run'|'triplet'|'kong'|'closedKong', kind:number}} Meld 副露或暗槓；順子的 kind 是最小的一張 */
/** @typedef {{yakuman:number, han:number, fu:number}} Win han 只含牌型役 */
/**
 * @typedef {Object} WinSetup
 * @property {Uint8Array} counts 暗手，含胡的那張
 * @property {readonly Meld[]} melds
 * @property {number} tile 胡哪一種牌
 * @property {boolean} tsumo
 * @property {number} round 場風的牌種
 * @property {number} seat 自風的牌種
 */

/** 面子編號：順子是起點 0–33，刻子是 34＋牌種 */
const TRIPLET = 34;
/** @typedef {{pair:number, sets:number[]}} Split 一門的一種拆法；沒有將是 −1，牌種從 0 起 */

/** 每門編碼 → 所有拆法 @type {[Map<number, Split[]>, Map<number, Split[]>]} */
const splits = [new Map(), new Map()];

/** @param {number} code @param {boolean} honor @returns {Split[]} */
function splitsOf(code, honor) {
  const memo = splits[honor ? 1 : 0], had = memo.get(code);
  if (had) return had;
  const c = new Uint8Array(12);
  for (let i = 0, x = code; x; i++) { c[i] = x % 5; x = (x - c[i]) / 5; }
  /** @type {Split[]} */
  const out = [], sets = /** @type {number[]} */ ([]);
  const walk = (/** @type {number} */ i, /** @type {number} */ pair) => {
    while (i < 9 && !c[i]) i++;
    if (i === 9) { out.push({ pair, sets: sets.slice() }); return; }
    if (c[i] >= 3) { c[i] -= 3; sets.push(TRIPLET + i); walk(i, pair); sets.pop(); c[i] += 3; }
    if (pair < 0 && c[i] >= 2) { c[i] -= 2; walk(i, i); c[i] += 2; }
    if (!honor && i < 7 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push(i);
      walk(i, pair);
      sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  walk(0, -1);
  memo.set(code, out);
  return out;
}

const GREEN = new Set([19, 20, 21, 23, 25, 32]);

/** 只看有哪些牌的役 @param {WinSetup} o */
function tileFacts(o) {
  let suits = 0, honors = false, outside = true, simple = true, terminals = true, green = true;
  const look = (/** @type {number} */ k) => {
    if (k < 27) suits |= 1 << ((k / 9) | 0); else { honors = true; terminals = false; }
    if (isOutside(k)) simple = false; else { outside = false; terminals = false; }
    if (!GREEN.has(k)) green = false;
  };
  for (let k = 0; k < 34; k++) if (o.counts[k]) look(k);
  for (const m of o.melds) { look(m.kind); if (m.type === 'run') { look(m.kind + 1); look(m.kind + 2); } }
  const oneSuit = suits === 1 || suits === 2 || suits === 4;
  return { suits, honors, outside, simple, terminals, green, oneSuit };
}

/** a 比 b 好 @param {Win} a @param {Win|null} b */
const better = (a, b) => !b || a.yakuman > b.yakuman || (a.yakuman === b.yakuman && (a.han > b.han || (a.han === b.han && a.fu > b.fu)));

/** 最好的算法；不是胡牌型就是 null（沒有役時 han 是 0） @param {WinSetup} o @returns {Win|null} */
export function evaluateWin(o) {
  const { counts, melds } = o, closed = melds.every((m) => m.type === 'closedKong'), facts = tileFacts(o);
  /** @type {Win|null} */
  let best = null;
  const offer = (/** @type {Win} */ w) => { if (w.han >= 5) w.fu = 0; if (better(w, best)) best = w; };
  const colour = facts.oneSuit ? (facts.honors ? (closed ? 3 : 2) : closed ? 6 : 5) : 0;

  if (!melds.length) {
    let pairs = 0, edge = 0;
    for (let k = 0; k < 34; k++) { if (counts[k] === 2) pairs++; if (counts[k] && isOutside(k)) edge++; }
    if (edge === 13 && facts.outside) return { yakuman: 1, han: 0, fu: 0 };
    if (pairs === 7) {
      if (!facts.suits) offer({ yakuman: 1, han: 0, fu: 0 });
      else offer({ yakuman: 0, han: 2 + (facts.simple ? 1 : 0) + (facts.outside ? 2 : 0) + colour, fu: 25 });
    }
  }

  const parts = [0, 1, 2, 3].map((s) => splitsOf(codeOf(counts, s), s === 3));
  const need = 4 - melds.length;
  /** @type {number[]} */
  const sets = [];
  const combine = (/** @type {number} */ s, /** @type {number} */ pair) => {
    if (s === 4) { if (pair >= 0 && sets.length === need) offer(judge(o, sets, pair, closed, facts, colour)); return; }
    for (const p of parts[s]) {
      if (p.pair >= 0 && pair >= 0) continue;
      const size = sets.length;
      for (const x of p.sets) sets.push(x + s * 9);
      combine(s + 1, p.pair >= 0 ? p.pair + s * 9 : pair);
      sets.length = size;
    }
  };
  combine(0, -1);
  return best;
}

/**
 * 一種拆法的役和符。
 * @param {WinSetup} o @param {readonly number[]} sets 暗手的面子 @param {number} pair @param {boolean} closed
 * @param {ReturnType<typeof tileFacts>} facts @param {number} colour 染手的翻數 @returns {Win}
 */
function judge(o, sets, pair, closed, facts, colour) {
  const { melds, tile, tsumo, round, seat } = o;
  const runs = /** @type {number[]} */ ([]);
  let triplets = 0, runKinds = 0, hidden = 0, kongs = 0, han = 0, fu = 20, dragons = 0, winds = 0, allEdge = isOutside(pair);
  /** 刻子和槓子的牌種，用位元記 */
  const tripletSuits = [0, 0, 0], runSuits = [0, 0, 0];
  const addRun = (/** @type {number} */ k) => { runSuits[(k / 9) | 0] |= 1 << (k % 9); runKinds++; if (k % 9 !== 0 && k % 9 !== 6) allEdge = false; };
  const addTriplet = (/** @type {number} */ k, /** @type {boolean} */ secret, /** @type {boolean} */ kong) => {
    triplets++;
    if (secret) hidden++;
    if (kong) kongs++;
    fu += (secret ? 4 : 2) * (kong ? 4 : 1) * (isOutside(k) ? 2 : 1);
    if (k < 27) tripletSuits[(k / 9) | 0] |= 1 << (k % 9);
    else if (k >= 31) { dragons++; han++; } else { winds++; if (k === round) han++; if (k === seat) han++; }
    if (!isOutside(k)) allEdge = false;
  };

  let onRun = false, twoSided = false, narrow = pair === tile;
  for (const x of sets) {
    if (x >= TRIPLET) continue;
    runs.push(x); addRun(x);
    const at = tile - x;
    if (at < 0 || at > 2) continue;
    onRun = true;
    if (at === 1 || (at === 2 && x % 9 === 0) || (at === 0 && x % 9 === 6)) narrow = true; else twoSided = true;
  }
  let openedByRon = false;
  for (const x of sets) {
    if (x < TRIPLET) continue;
    const exposed = !tsumo && !onRun && x - TRIPLET === tile;
    if (exposed) openedByRon = true;
    addTriplet(x - TRIPLET, !exposed, false);
  }
  for (const m of melds) {
    if (m.type === 'run') addRun(m.kind);
    else addTriplet(m.kind, m.type === 'closedKong', m.type !== 'triplet');
  }

  let yakuman = 0;
  if (hidden === 4) yakuman++;
  if (dragons === 3) yakuman++;
  if (winds === 4 || (winds === 3 && pair >= 27 && pair < 31)) yakuman++;
  if (!facts.suits) yakuman++;
  if (facts.terminals) yakuman++;
  if (facts.green) yakuman++;
  if (kongs === 4) yakuman++;
  if (!melds.length && facts.oneSuit && !facts.honors && nineGates(o.counts)) yakuman++;
  if (yakuman) return { yakuman, han: 0, fu: 0 };

  const pairFu = (pair >= 31 ? 2 : 0) + (pair === round ? 2 : 0) + (pair === seat ? 2 : 0);
  const pinfu = closed && runs.length === 4 && pairFu === 0 && twoSided;
  if (pinfu) han++;
  if (facts.simple) han++;
  if (closed) {
    runs.sort((a, b) => a - b);
    let same = 0;
    for (let i = 1; i < runs.length; i++) if (runs[i] === runs[i - 1]) { same++; i++; }
    han += same === 2 ? 3 : same;
  }
  if (runSuits[0] & runSuits[1] & runSuits[2]) han += closed ? 2 : 1;
  else if (tripletSuits[0] & tripletSuits[1] & tripletSuits[2]) han += 2;
  if (runSuits.some((b) => (b & 0b1001001) === 0b1001001)) han += closed ? 2 : 1;
  if (triplets === 4) han += 2;
  if (hidden === 3) han += 2;
  if (kongs === 3) han += 2;
  if (facts.outside) han += 2;
  else if (allEdge && runKinds) han += (facts.honors ? 1 : 2) + (closed ? 1 : 0);
  if (dragons === 2 && pair >= 31) han += 2;
  han += colour;

  fu += pairFu;
  if (fu === 20) fu = !closed ? 30 : (pinfu ? 20 : 30) + (tsumo ? 0 : 10);
  else {
    if (tsumo) fu += 2; else if (closed) fu += 10;
    if (narrow && !openedByRon) fu += 2;
    fu = Math.ceil(fu / 10) * 10;
  }
  return { yakuman: 0, han, fu };
}

/** 九蓮寶燈（已知是清一色、沒有副露） @param {Uint8Array} c */
function nineGates(c) {
  let start = 0;
  while (start < 27 && !(c[start] + c[start + 1] + c[start + 2])) start += 9;
  for (let r = 0; r < 9; r++) if (c[start + r] < (r === 0 || r === 8 ? 3 : 1)) return false;
  return true;
}

const roundUp = (/** @type {number} */ n) => Math.ceil(n / 100) * 100;

/** 自摸的總收入 @param {number} han 所有翻數 @param {number} fu @param {number} yakuman @param {boolean} dealer */
export function tsumoIncome(han, fu, yakuman, dealer) {
  let base;
  if (yakuman) base = 8000 * yakuman;
  else if (han >= 13) base = 8000;
  else if (han >= 11) base = 6000;
  else if (han >= 8) base = 4000;
  else if (han >= 6) base = 3000;
  else if (han >= 5) base = 2000;
  else base = Math.min(2000, fu * 2 ** (han + 2));
  return dealer ? 3 * roundUp(base * 2) : roundUp(base * 2) + 2 * roundUp(base);
}
