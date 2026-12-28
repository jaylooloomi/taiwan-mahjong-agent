// 模擬用的「想像牌局」：別家手牌、牌山、裏寶牌全部從沒看到的牌重新分配，只用看得到的資訊。
// 限制：張數、副露照公開的；立直的人一定聽牌，而且不聽自己打過的牌、也不聽立直後別人打過卻沒胡的牌。
// 沒立直的人就是隨機發，沒有推測他離聽牌多近（已知的簡化）。
import { discardOrder } from '../../../../src/ai/riichi/table.js';
import { waits } from '../../../../src/core/riichi/shape.js';
import { doraIndex } from '../../../../src/core/riichi/wall.js';
import { compareTiles, countsOfIds, kindOf } from '../../../../src/core/tiles.js';
import { copyMatch } from '../teacher/fork.js';

const SEVEN_PAIRS = 0.05, TRIES = 3000;
const SETS = [...Array.from({ length: 34 }, (_, k) => [k, k, k]), ...Array.from({ length: 27 }, (_, k) => k).filter((k) => k % 9 < 7).map((k) => [k, k + 1, k + 2])];
const ways = (c, [a, b, d]) => (a === b ? (c[a] * (c[a] - 1) * (c[a] - 2)) / 6 : c[a] * c[b] * c[d]);

/** 照權重挑一個；全是 0 就回傳 −1 */
function weighted(list, rng) {
  const sum = list.reduce((a, b) => a + b, 0);
  let x = rng.next() * sum;
  if (!sum) return -1;
  for (let i = 0; i < list.length; i++) { x -= list[i]; if (x < 0) return i; }
  return list.findLastIndex((w) => w > 0);
}

/** 從剩下的牌組一手聽牌、不聽 banned 的牌；組不出來回傳 null @param {ArrayLike<number>} left 每種剩幾張 @returns {Uint8Array|null} */
export function tenpaiHand(left, need, banned, rng) {
  for (let t = 0; t < TRIES; t++) {
    const pool = Uint8Array.from(left), hand = new Uint8Array(34), take = (k, n = 1) => { pool[k] -= n; hand[k] += n; };
    const pair = () => { const k = weighted(Array.from(pool, (n) => (n * (n - 1)) / 2), rng); if (k >= 0) take(k, 2); return k; };
    let ok = true;
    if (need === 4 && rng.next() < SEVEN_PAIRS) {
      for (let i = 0; ok && i < 7; i++) { const k = pair(); ok = k >= 0; if (ok) pool[k] = 0; }
    } else {
      for (let i = 0; ok && i < need; i++) { const s = weighted(SETS.map((x) => ways(pool, x)), rng); ok = s >= 0; if (ok) for (const k of SETS[s]) take(k); }
      ok &&= pair() >= 0;
    }
    if (!ok) continue;
    hand[weighted([...hand], rng)]--;
    const w = waits(hand, need);
    if (w.length && !w.some((k) => banned.has(k))) return hand;
  }
  return null;
}

/** 只跟看得到的資訊有關的字串，當模擬的亂數種子 */
export const publicKey = (obs) => JSON.stringify([obs.viewer, obs.dora, obs.wall.drawable, obs.match.points, obs.match.handNumber, obs.seats.map((s) => [s.seat === obs.viewer ? [s.hand, s.drawn] : s.concealedCount, s.melds.map((m) => m.tiles), s.discards.map((d) => d.tile)])]);

/** 整理公開資訊，之後可以抽很多次 @param {any} match 輪到 seat 打牌 */
export function publicView(match, seat) {
  const obs = match.observe(seat), order = discardOrder(obs.seats), me = obs.seats[seat];
  const known = new Set([...obs.dora, ...me.hand, ...(me.drawn === null ? [] : [me.drawn]), ...obs.seats.flatMap((s) => [...s.melds.flatMap((m) => m.tiles), ...s.discards.map((d) => d.tile)])]);
  const others = obs.seats.filter((s) => s.seat !== seat).map((s) => {
    const from = s.ready.declared ? s.discards.findIndex((d) => d.readyDeclared) : s.discards.length - 1, at = order.findIndex((o) => o.seat === s.seat && o.index === from);
    // since：上次打牌（立直的人是宣言）之後別人打過的牌
    return { seat: s.seat, size: s.concealedCount, need: 4 - s.melds.length, riichi: s.ready.declared, own: new Set(s.discards.map((d) => kindOf(d.tile))), since: new Set(at < 0 ? [] : order.slice(at + 1).map((o) => o.kind)) };
  }).sort((a, b) => Number(b.riichi) - Number(a.riichi) || a.seat - b.seat);
  return { obs, others, hidden: Array.from({ length: 136 }, (_, i) => i).filter((id) => !known.has(id)) };
}

/** 抽一副想像的牌局。牌局物件裡看不到的欄位全部蓋掉 @returns {{match:any, relaxed:number}} relaxed：幾個立直的人組不出完全符合的手牌 */
export function imagine(match, seat, view, rng) {
  const m = copyMatch(match), { hand } = m, bag = rng.shuffle(view.hidden.slice()), { head, tail } = hand.wall;
  let relaxed = 0;
  for (const o of view.others) {
    const p = hand.players[o.seat];
    let ids = null;
    if (o.riichi) {
      const left = countsOfIds(bag);
      let want = tenpaiHand(left, o.need, new Set([...o.own, ...o.since]), rng);
      if (!want) { relaxed++; want = tenpaiHand(left, o.need, o.own, rng); }
      if (want) { ids = []; for (let i = bag.length - 1; i >= 0; i--) if (want[kindOf(bag[i])]) { want[kindOf(bag[i])]--; ids.push(...bag.splice(i, 1)); } }
    }
    ids ??= bag.splice(0, o.size);
    if (ids.length !== o.size) throw new Error('發出來的張數不對');
    Object.assign(p, { hand: ids.sort(compareTiles), drawn: null, passedForever: false });
    // 上次打牌之後放過能胡的牌：這一巡振聽
    p.passed = o.since.size > 0 && hand.waitsOf(p).some((k) => o.since.has(k));
    if (o.riichi) p.passedForever = p.passed;
  }
  const dora = new Set(Array.from({ length: hand.doraShown }, (_, n) => doraIndex(n)));
  if (bag.length !== tail - head - dora.size) throw new Error('剩下的牌和牌山對不起來');
  hand.wall.tiles = hand.wall.tiles.map((id, i) => (dora.has(i) ? id : i >= head && i < tail ? bag.pop() : -1));
  hand.seed = ''; hand.events = []; hand.drained = 0;
  return { match: m, relaxed };
}
