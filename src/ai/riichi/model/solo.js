// @ts-check
/**
 * 單人期望值表：假設沒有別人，自己連摸 T 次，每個時間點的聽牌率、胡牌率、期望得點。
 *
 * 所有中間值都逐步捨入成單精度，相加的順序也固定，不可以為了加速而合併同類項。
 */
import { discardOrder, fiveSuit, pointedBy } from './tiles.js';
import { codeOf, neighbours, shanten } from './distance.js';
import { evaluateWin, tsumoIncome } from './winning.js';
import { URA_ODDS } from './ura-odds.js';

const f32 = Math.fround;

/**
 * @typedef {Object} SoloSetup
 * @property {Uint8Array} counts 暗手
 * @property {number} reds 暗手的赤五，位元 0–2 是萬筒索
 * @property {readonly import('./winning.js').Meld[]} melds
 * @property {Uint8Array} wall 每種牌還沒看到幾張（含赤）
 * @property {number} wallReds 還沒看到的赤五，位元 0–2
 * @property {number} shanten 現在的實際向聽，0 以上
 * @property {boolean} mustDiscard 手上多一張，要先打牌
 * @property {number} draws 還能摸幾次
 * @property {boolean} lastTile 最後一次摸牌是海底
 * @property {boolean} closed 門清
 * @property {boolean} riichi 會立直
 * @property {boolean} firstTurn 第一巡無人動作
 * @property {number} indicators 寶牌指示牌有幾張
 * @property {Uint8Array} dora 每種牌的寶牌倍數
 * @property {number} meldDora 副露和暗槓的寶牌（含赤）
 * @property {number} round @property {number} seat @property {boolean} dealer
 */
/**
 * @typedef {Object} Option 一種打法（不用打牌時 discard 是 −1）
 * @property {number} discard
 * @property {number} order 先丟的順序，會分普通五和赤五
 * @property {boolean} worse 會退向聽
 * @property {number[]} accepts 進張的牌種
 * @property {number} total 進張張數
 * @property {Curve|null} curve 只算進張時是 null
 */
/** @typedef {{ready:Float32Array, win:Float32Array, value:Float32Array}} Curve 每個時間點的聽牌率、胡牌率、期望得點 */

/** 打 k 時打出的是不是赤五：只剩一張而且是赤的才是 @param {Uint8Array} counts 打之前的暗手 @param {number} reds @param {number} k */
function throwsRed(counts, reds, k) {
  const f = fiveSuit(k);
  return f >= 0 && counts[k] === 1 && ((reds >> f) & 1) === 1;
}

/** @param {SoloSetup} o @returns {Option[]} */
export function soloOptions(o) {
  const search = o.shanten <= 3 ? new Search(o) : null, need = 4 - o.melds.length;
  const c = Uint8Array.from(o.counts), near = new Int8Array(34);
  const describe = (/** @type {number} */ discard, /** @type {boolean} */ worse) => {
    const now = shanten(c, need), accepts = [];
    let total = 0;
    neighbours(c, need, 1, near);
    for (let k = 0; k < 34; k++) if (o.wall[k] && near[k] < now) { accepts.push(k); total += o.wall[k]; }
    return { discard, order: discard < 0 ? 0 : discardOrder(discard, throwsRed(o.counts, o.reds, discard)), worse, accepts, total, curve: /** @type {Curve|null} */ (null) };
  };
  if (!o.mustDiscard) {
    const only = describe(-1, false);
    if (search) only.curve = search.result(-1);
    return [only];
  }
  const after = new Int8Array(34), out = [];
  neighbours(c, need, -1, after);
  for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    const worse = after[k] > o.shanten;
    if (worse && search) continue;
    c[k]--;
    const option = describe(k, worse);
    c[k]++;
    if (search) option.curve = search.result(k);
    out.push(option);
  }
  return out;
}

/** 進張比較：a 比 b 好 @param {Option} a @param {Option} b */
export function widerThan(a, b) {
  if (a.worse !== b.worse) return b.worse;
  if (a.total !== b.total) return a.total > b.total;
  return a.order < b.order;
}

/** 一開始的得點、胡牌率、聽牌率依序比；都一樣再比進張 @param {Option} a @param {Option} b */
export function richerThan(a, b) {
  if (a.curve && b.curve) for (const key of /** @type {const} */ (['value', 'win', 'ready'])) {
    const x = a.curve[key][0], y = b.curve[key][0];
    if (x !== y) return x > y;
  }
  return widerThan(a, b);
}

/**
 * 一次搜尋。局面的三條曲線放在同一個 Float32Array：[聽牌率 T 格、胡牌率 T 格、得點 T 格]。
 * 每摸一張有用的牌向聽正好減一，所以同樣的手牌一定摸走同樣的牌，用手牌當記憶的鍵就夠。
 */
export class Search {
  /** @param {SoloSetup} o */
  constructor(o) {
    this.o = o;
    this.T = o.draws;
    this.need = 4 - o.melds.length;
    this.c = Uint8Array.from(o.counts);
    this.reds = o.reds;
    this.wall = Uint8Array.from(o.wall);
    this.wallReds = o.wallReds;
    /** 一開始的牌數，整個搜尋固定 */
    this.size = o.wall.reduce((a, b) => a + b, 0);
    this.drawn = 0;
    this.routine = o.riichi ? 2 : o.closed ? 1 : 0;
    /** @type {Map<number, Map<number, Float32Array>>} */
    this.waiting = new Map();
    /** @type {Map<number, Map<number, Float32Array>>} */
    this.choosing = new Map();
    /** @type {Float32Array[]} 有用的牌共 n 張：連續 j 次沒摸到的機率 */
    this.miss = [];
    /** @type {Float32Array[]} [n × 5 ＋ c]：[i × T ＋ j] 從 i 開始正好在 j 摸到 */
    this.hit = [];
  }

  /** 打掉 k（−1 是不用打）之後的曲線，已經限制範圍 @param {number} k @returns {Curve} */
  result(k) {
    const { T } = this, { shanten: s } = this.o, had = this.reds;
    if (k >= 0) this.drop(k);
    const v = this.wait(s);
    if (k >= 0) { this.c[k]++; this.reds = had; }
    const rate = (/** @type {number} */ x) => Math.min(1, Math.max(0, x));
    return {
      ready: s === 0 ? new Float32Array(T).fill(1) : v.slice(0, T).map(rate),
      win: v.slice(T, 2 * T).map(rate),
      value: v.slice(2 * T).map((x) => Math.max(0, x)),
    };
  }

  /** 打一張 @param {number} k */
  drop(k) {
    if (throwsRed(this.c, this.reds, k)) this.reds &= ~(1 << fiveSuit(k));
    this.c[k]--;
  }

  /** 查記憶 @param {Map<number, Map<number, Float32Array>>} memo @param {() => Float32Array} make */
  remember(memo, make) {
    const { c } = this, a = codeOf(c, 0) * 1953125 + codeOf(c, 1), b = (codeOf(c, 2) * 78125 + codeOf(c, 3)) * 8 + this.reds;
    let inner = memo.get(a);
    if (!inner) memo.set(a, inner = new Map());
    let v = inner.get(b);
    if (!v) inner.set(b, v = make());
    return v;
  }

  /** @param {number} n */
  missTable(n) {
    if (this.miss[n]) return this.miss[n];
    const { T, size } = this, b = new Float32Array(T), last = Math.min(T - 1, size - n);
    b[0] = 1;
    for (let j = 0; j < last; j++) b[j + 1] = f32(f32(b[j] * (size - n - j)) / (size - j));
    return (this.miss[n] = b);
  }

  /** @param {number} n 有用的牌共幾張 @param {number} c 這種牌幾張 */
  hitTable(n, c) {
    const at = n * 5 + c;
    if (this.hit[at]) return this.hit[at];
    const { T, size } = this, b = this.missTable(n), p = new Float32Array(T * T);
    for (let i = 0; i < T; i++) for (let j = i; j < T; j++) if (b[i] && b[j]) p[i * T + j] = f32(f32(f32(c / (size - j)) * b[j]) / b[i]);
    return (this.hit[at] = p);
  }

  /** 等摸牌的局面 @param {number} s 向聽 @returns {Float32Array} */
  wait(s) { return this.remember(this.waiting, () => this.computeWait(s)); }

  /** @param {number} s */
  computeWait(s) {
    const { T, c, wall, need, drawn } = this, near = new Int8Array(34), out = new Float32Array(3 * T);
    neighbours(c, need, 1, near);
    let n = 0;
    for (let k = 0; k < 34; k++) if (wall[k]) { if (near[k] < s) n += wall[k]; else near[k] = 99; } else near[k] = 99;
    for (let k = 0; k < 34; k++) {
      if (near[k] === 99) continue;
      const f = fiveSuit(k), red = f >= 0 && (this.wallReds >> f) & 1 ? 1 : 0, plain = wall[k] - red;
      const win = s === 0 ? this.winOf(k) : null;
      if (s === 0 && !win) continue;
      for (let r = 0; r <= red; r++) {
        const left = r ? 1 : plain;
        if (!left) continue;
        const p = this.hitTable(n, left);
        c[k]++; wall[k]--; this.drawn++;
        if (r) { this.reds |= 1 << f; this.wallReds &= ~(1 << f); }
        if (win) this.addWins(out, p, this.incomes(win), drawn);
        else this.addNext(out, p, this.remember(this.choosing, () => this.choose(s - 1)), s, drawn);
        if (r) { this.reds &= ~(1 << f); this.wallReds |= 1 << f; }
        c[k]--; wall[k]++; this.drawn--;
      }
    }
    return out;
  }

  /** 時間點只需要從 from 起：摸到這裡至少已經過了那麼多次 @param {Float32Array} out @param {Float32Array} p @param {Float32Array} next @param {number} s @param {number} from */
  addNext(out, p, next, s, from) {
    const { T } = this;
    for (let i = from; i < T; i++) {
      let ready = out[i], win = out[T + i], value = out[2 * T + i];
      const row = i * T;
      for (let j = i; j < T - 1; j++) {
        const q = p[row + j];
        if (s > 1) ready = f32(ready + f32(q * next[j + 1]));
        win = f32(win + f32(q * next[T + j + 1]));
        value = f32(value + f32(q * next[2 * T + j + 1]));
      }
      if (s === 1) for (let j = i; j < T; j++) ready = f32(ready + p[row + j]);
      out[i] = ready; out[T + i] = win; out[2 * T + i] = value;
    }
  }

  /** @param {Float32Array} out @param {Float32Array} p @param {Float32Array} income [多出幾翻] @param {number} from */
  addWins(out, p, income, from) {
    const { T, o } = this, doubled = o.riichi && o.firstTurn && o.mustDiscard, instant = o.riichi ? 1 : 0;
    for (let i = from; i < T; i++) {
      let win = out[T + i], value = out[2 * T + i];
      const row = i * T, base = doubled && i === 0 ? 1 : 0;
      for (let j = i; j < T; j++) {
        const q = p[row + j], x = base + (j === i ? instant : 0) + (o.lastTile && j === T - 1 ? 1 : 0);
        win = f32(win + q);
        value = f32(value + f32(q * income[x]));
      }
      out[T + i] = win; out[2 * T + i] = value;
    }
  }

  /** 要打牌的局面：每個時間點挑一種打法 @param {number} s @returns {Float32Array} */
  choose(s) {
    const { T, c, reds, drawn } = this, near = new Int8Array(34), list = [];
    neighbours(c, this.need, -1, near);
    for (let k = 0; k < 34; k++) {
      if (near[k] !== s) continue;
      const order = discardOrder(k, throwsRed(c, reds, k));
      this.drop(k);
      list.push({ order, v: this.wait(s) });
      c[k]++; this.reds = reds;
    }
    if (list.length === 1) return list[0].v;
    list.sort((a, b) => a.order - b.order);
    const out = new Float32Array(3 * T);
    for (let i = drawn; i < T; i++) {
      let best = list[0].v, top = Math.trunc(best[2 * T + i]);
      for (let x = 1; x < list.length; x++) { const v = Math.trunc(list[x].v[2 * T + i]); if (v > top) { top = v; best = list[x].v; } }
      out[i] = best[i]; out[T + i] = best[T + i]; out[2 * T + i] = best[2 * T + i];
    }
    return out;
  }

  /** 摸 k 胡的役；沒有任何役是 null @param {number} k */
  winOf(k) {
    const { o, c } = this;
    c[k]++;
    const w = evaluateWin({ counts: c, melds: o.melds, tile: k, tsumo: true, round: o.round, seat: o.seat });
    c[k]--;
    return w && (w.yakuman || w.han + this.routine) ? w : null;
  }

  /** 現在這手 14 張胡牌的得點：[多出 0–3 翻] @param {import('./winning.js').Win} w */
  incomes(w) {
    const { o, c } = this, out = new Float32Array(4);
    if (w.yakuman) return out.fill(tsumoIncome(0, 0, w.yakuman, o.dealer));
    let han = w.han + this.routine + o.meldDora + (this.reds & 1) + ((this.reds >> 1) & 1) + (this.reds >> 2);
    for (let k = 0; k < 34; k++) han += c[k] * o.dora[k];
    const odds = o.riichi ? this.uraOdds() : null;
    for (let x = 0; x < 4; x++) {
      if (!odds) { out[x] = tsumoIncome(han + x, w.fu, 0, o.dealer); continue; }
      let sum = 0;
      for (let m = 0; m < odds.length; m++) if (odds[m]) sum = f32(sum + f32(tsumoIncome(han + x + m, w.fu, 0, o.dealer) * f32(odds[m])));
      out[x] = sum;
    }
    return out;
  }

  /** 裏寶牌中 0、1、2… 張的機率 */
  uraOdds() {
    const { o, c, wall } = this;
    if (o.indicators > 1) return URA_ODDS[o.indicators - 2];
    const ways = [0, 0, 0, 0, 0], total = this.size - this.drawn;
    for (let k = 0; k < 34; k++) ways[c[pointedBy(k)]] += wall[k];
    return ways.map((n) => n / total);
  }
}
