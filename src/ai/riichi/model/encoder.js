// @ts-check
/** 公開事件 → 模型輸入。用法：feed() 依序吃事件，要決定時 encode()。 */
import { fiveSuit, parseTile } from './tiles.js';
import { neighbours, shanten } from './distance.js';
import { evaluateWin, tsumoIncome } from './winning.js';
import { HandState, bits } from './hand-state.js';
import { richerThan, soloOptions, widerThan } from './solo.js';

export const ROWS = 1012, COLUMNS = 34, ACTIONS = 46;
const POINTS = 17;

/** @typedef {import('./tiles.js').Tile} Tile */
/** @typedef {import('./hand-state.js').Discard} Discard */
/** @typedef {{actions:readonly any[], riichiCut?:boolean, pickKong?:boolean}} Question 合法動作（mjai）、是不是立直後選宣言牌、是不是選槓輸入 */

/** 依列號填數字的畫布 */
class Grid {
  constructor() { this.data = new Float32Array(ROWS * COLUMNS); }
  /** @param {number} row @param {number} kind @param {number} [x] */
  mark(row, kind, x = 1) { this.data[row * COLUMNS + kind] = x; }
  /** @param {number} row @param {number|boolean} x */
  fill(row, x) { if (x) this.data.fill(Number(x), row * COLUMNS, (row + 1) * COLUMNS); }
  /** 同種牌疊起來 @param {number} row @param {ArrayLike<number>} counts */
  stack(row, counts) { for (let k = 0; k < COLUMNS; k++) for (let i = 0; i < Math.min(4, counts[k]); i++) this.mark(row + i, k); }
  /** 牌疊七列 @param {number} row @param {ArrayLike<number>} counts @param {number} reds */
  pile(row, counts, reds) { this.stack(row, counts); for (let s = 0; s < 3; s++) this.fill(row + 4 + s, (reds >> s) & 1); }
  /** 標牌、赤、寶牌三列 @param {number} row @param {{kind:number, red:boolean, dora:boolean}|null} t */
  tile(row, t) { if (t) { this.mark(row, t.kind); this.fill(row + 1, t.red); this.fill(row + 2, t.dora); } }
}

/** 一堆牌的張數和赤牌 @param {Iterable<Tile>} tiles */
function tally(tiles) {
  const counts = new Uint8Array(34);
  let reds = 0;
  for (const t of tiles) { counts[t.kind]++; if (t.red) reds |= 1 << fiveSuit(t.kind); }
  return { counts, reds };
}

export function createEncoder() {
  let me = 0;
  /** @type {HandState|null} */
  let state = null;
  return {
    /** @param {any} event mjai 事件 */
    feed(event) {
      if (event.type === 'start_game') me = event.id;
      else if (event.type === 'start_kyoku') state = new HandState(event, me);
      else if (state) state.feed(event);
    },
    /** @param {Question} question @returns {{obs:Float32Array, mask:Uint8Array}} */
    encode(question) {
      if (!state) throw new Error('還沒有 start_kyoku');
      const g = new Grid(), can = readActions(question.actions, state, Boolean(question.riichiCut));
      drawTable(g, state);
      drawRivers(g, state);
      drawScene(g, state, can.win);
      g.fill(870, Boolean(question.pickKong));
      drawChoices(g, state, can);
      drawSolo(g, state, can.win);
      return { obs: g.data, mask: question.pickKong ? kongMask(can) : maskOf(can, state) };
    },
  };
}

/** @typedef {ReturnType<typeof readActions>} Choices */

/** 把合法動作整理成好用的樣子 @param {readonly any[]} actions @param {HandState} s @param {boolean} cut */
function readActions(actions, s, cut) {
  const can = { discards: /** @type {Tile[]} */ ([]), riichi: false, chi: [false, false, false], pon: false, openKong: false, closedKongs: /** @type {number[]} */ ([]), addedKongs: /** @type {number[]} */ ([]), win: false, abort: false };
  for (const a of actions) {
    if (a.type === 'dahai') can.discards.push(parseTile(a.pai));
    else if (a.type === 'reach') can.riichi = !cut;
    else if (a.type === 'chi') { const k = parseTile(a.pai).kind; can.chi[/** @type {string[]} */ (a.consumed).filter((x) => parseTile(x).kind < k).length] = true; }
    else if (a.type === 'pon') can.pon = true;
    else if (a.type === 'daiminkan') can.openKong = true;
    else if (a.type === 'ankan') can.closedKongs.push(parseTile(a.consumed[0]).kind);
    else if (a.type === 'kakan') can.addedKongs.push(parseTile(a.pai).kind);
    else if (a.type === 'hora') can.win = true;
    else if (a.type === 'ryukyoku') can.abort = true;
  }
  /** 有別人的牌可以吃、碰、明槓或胡 */
  const claim = !s.turn && s.offered && (can.chi.includes(true) || can.pon || can.openKong || can.win) ? s.offered.tile : null;
  return { ...can, claim };
}

/** @param {Choices} can @param {HandState} s */
function maskOf(can, s) {
  const mask = new Uint8Array(ACTIONS);
  for (const t of can.discards) mask[t.red ? 34 + fiveSuit(t.kind) : t.kind] = 1;
  const flags = [can.riichi, ...can.chi, can.pon, can.openKong || can.closedKongs.length > 0 || can.addedKongs.length > 0, can.win, can.abort, can.claim !== null];
  flags.forEach((yes, i) => { if (yes) mask[37 + i] = 1; });
  return mask;
}

/** @param {Choices} can */
function kongMask(can) {
  const mask = new Uint8Array(ACTIONS);
  for (const k of [...can.closedKongs, ...can.addedKongs]) mask[k] = 1;
  if (can.openKong && can.claim) mask[can.claim.kind] = 1;
  return mask;
}

/** 0–34：自己與局況 @param {Grid} g @param {HandState} s */
function drawTable(g, s) {
  g.pile(0, s.hand, s.handReds);
  const ratio = (/** @type {number} */ x) => Math.min(1, Math.max(0, x));
  s.scores.forEach((x, r) => { g.fill(7 + 2 * r, ratio(x / 100000)); g.fill(8 + 2 * r, ratio(x / 30000)); });
  g.fill(15 + s.rank, 1);
  g.fill(19 + s.kyoku, 1);
  g.fill(23, ratio(s.honba / 10));
  g.fill(24, ratio(s.sticks / 10));
  g.mark(25, s.round);
  g.mark(26, s.seat);
  g.fill(27, ((s.round > 27 ? 4 : 0) + s.kyoku) / 7);
  const { counts, reds } = tally(s.indicators);
  g.pile(28, counts, reds);
}

/** 35–716：四家的牌河 @param {Grid} g @param {HandState} s */
function drawRivers(g, s) {
  const longest = Math.max(...s.players.map((p) => p.river.length));
  s.players.forEach(({ river }, r) => {
    const start = r ? 132 + (r - 1) * 195 : 35, width = r ? 8 : 4;
    for (let i = 0; i < 6 && i < river.length; i++) drawDiscard(g, start + i * width, river[i], r > 0);
    for (let i = 0; i < 18 && i < river.length; i++) drawDiscard(g, start + (6 + i) * width, river[river.length - 1 - i], r > 0);
    const recent = start + 24 * width;
    river.forEach((d, i) => {
      if (!d) return;
      const x = Math.exp(-0.2 * (longest - 1 - i));
      g.mark(recent, d.kind, x);
      if (r && d.fromHand) g.mark(recent + 1, d.kind, x);
      if (r && d.declares) g.mark(recent + 2, d.kind, x);
    });
  });
}

/** @param {Grid} g @param {number} row @param {Discard|null} d @param {boolean} full 別家的格子比較多列 */
function drawDiscard(g, row, d, full) {
  if (!d) return;
  if (full) { if (d.called) { g.mark(row, d.called[0]); g.mark(row + 1, d.called[1]); } row += 2; }
  for (const k of d.kongs) g.mark(row, k);
  g.tile(row + 1, d);
  if (full) { g.fill(row + 4, d.fromHand); g.fill(row + 5, d.declares); }
}

/** 717–869：場面 @param {Grid} g @param {HandState} s @param {boolean} canWin */
function drawScene(g, s, canWin) {
  g.fill(717, s.live / 69);
  s.players.forEach((p, r) => {
    g.fill(718 + r, Math.min(1, (s.meldDora(r) + (r ? 0 : s.handDora())) / 12));
    const river = tally(/** @type {Discard[]} */ (p.river.filter(Boolean)));
    g.pile(723 + 7 * r, river.counts, river.reds);
    p.open.forEach((x, i) => { const m = tally(x.tiles), at = 751 + 20 * r + 5 * i; g.stack(at, m.counts); g.fill(at + 4, m.reds > 0); });
    for (const k of p.closedKongs) g.mark(831 + r, k);
    if (!r) return;
    g.tile(836 + 3 * (r - 1), p.lastFromHand);
    g.tile(845 + 3 * (r - 1), p.declared);
    g.fill(853 + r, p.reached);
    g.fill(856 + r, p.accepted);
  });
  let hidden = s.indicators.length * 4 + 3 - bits(s.seenReds);
  for (let k = 0; k < 34; k++) {
    hidden -= s.seen[k] * s.dora[k];
    g.mark(835, k, s.seen[k] / 4);
    g.mark(860, k, s.waits[k]);
  }
  g.fill(722, Math.min(23, hidden) / 23);
  g.fill(861, s.furiten || (s.passing && !canWin));
  g.fill(862 + Math.min(6, s.base), 1);
  g.fill(869, s.players[0].accepted);
}

/** 871–888：可以做的事 @param {Grid} g @param {HandState} s @param {Choices} can */
function drawChoices(g, s, can) {
  if (can.claim) g.tile(871, { ...can.claim, dora: s.dora[can.claim.kind] > 0 });
  if (s.turn) {
    for (const t of can.discards) g.mark(874, t.kind);
    for (let k = 0; k < 34; k++) { g.mark(875, k, s.keeps[k]); g.mark(876, k, s.advances[k]); }
    for (const k of sureTenpai(s, can)) g.mark(877, k);
    g.fill(878, s.players[0].reached);
  }
  g.fill(879, can.riichi);
  can.chi.forEach((yes, i) => g.fill(880 + i, yes));
  g.fill(883, can.pon);
  g.fill(884, can.openKong);
  for (const k of can.closedKongs) g.mark(885, k);
  for (const k of can.addedKongs) g.mark(886, k);
  g.fill(887, can.win);
  g.fill(888, can.abort);
}

/** 打掉後聽牌、沒有振聽，而且不靠情況役也能榮和的牌種 @param {HandState} s @param {Choices} can @returns {number[]} */
function sureTenpai(s, can) {
  const own = s.players[0];
  if (!s.live || s.base > 1 || (s.base === 1 && !s.advances.includes(1))) return [];
  if (s.drawn ? s.waits[s.drawn.kind] : shanten(s.hand, s.need) < 0) return [];
  if (own.accepted) return s.drawn && !s.furiten ? [s.drawn.kind] : [];
  const good = s.base ? s.advances : s.keeps, legal = new Set(can.discards.map((t) => t.kind));
  const c = Uint8Array.from(s.hand), melds = s.melds, near = new Int8Array(34), out = [];
  for (let k = 0; k < 34; k++) {
    if (!good[k] || !c[k] || !(own.reached || legal.has(k))) continue;
    c[k]--;
    neighbours(c, s.need, 1, near);
    const wins = [];
    for (let w = 0; w < 34; w++) if (w !== k && near[w] === -1) wins.push(w);
    if (!wins.some((w) => s.thrown[w]) && wins.some((w) => {
      if (s.seen[w] >= 4) return false;
      c[w]++;
      const v = evaluateWin({ counts: c, melds, tile: w, tsumo: false, round: s.round, seat: s.seat });
      c[w]--;
      return v !== null && (v.yakuman > 0 || v.han > 0);
    })) out.push(k);
    c[k]++;
  }
  return out;
}

/** 現在的實際向聽 @param {HandState} s */
function actualShanten(s) {
  if (!s.turn) return s.base;
  if (s.base) return s.base - (s.drawn && s.advances.includes(1) ? 1 : 0);
  if (s.drawn) return s.waits[s.drawn.kind] ? -1 : 0;
  return shanten(s.hand, s.need);
}

/** 889–1011：單人期望值 @param {Grid} g @param {HandState} s @param {boolean} canWin */
function drawSolo(g, s, canWin) {
  const value = (/** @type {number} */ x) => { g.fill(889, Math.min(1, x / 100000)); g.fill(890, Math.min(1, x / 30000)); };
  const from = !s.turn && s.offered ? s.offered.from : 0, live = from ? s.live - (4 - from) : s.live;
  const now = actualShanten(s), draws = Math.floor(live / 4);
  if (s.live < 4 || now < 0 || draws < 1) { if (canWin) value(currentIncome(s)); return; }

  const wall = s.seen.map((n) => 4 - n), counts = Uint8Array.from(s.hand);
  // 立直後摸到不能胡的牌：先打掉，當作等摸牌
  const forced = s.turn && s.players[0].accepted && s.drawn ? s.drawn : null;
  let reds = s.handReds;
  if (forced) { counts[forced.kind]--; if (forced.red) reds &= ~(1 << fiveSuit(forced.kind)); }
  const options = soloOptions({
    counts, reds, melds: s.melds, wall, wallReds: 7 & ~s.seenReds, shanten: now, mustDiscard: s.turn && !forced,
    draws, lastTile: live % 4 === 0, closed: s.closed, riichi: s.closed && s.scores[0] >= 1000, firstTurn: s.untouched,
    indicators: s.indicators.length, dora: s.dora, meldDora: s.meldDora(0), round: s.round, seat: s.seat, dealer: s.oya === 0,
  });
  if (forced) options[0].discard = forced.kind;

  const best = options.reduce((a, b) => (richerThan(b, a) ? b : a)), top = best.curve ? best.curve.value[0] : 0;
  value(top);
  if (s.turn) {
    for (const x of options) for (const k of x.accepts) g.mark((x.worse ? 925 : 891) + x.discard, k);
    g.mark(959, options.reduce((a, b) => (widerThan(b, a) ? b : a)).discard);
  } else for (const k of options[0].accepts) g.mark(960, k);

  if (!best.curve || !(best.curve.ready[0] > 0)) return;
  const scale = top < 1 ? 0 : Math.fround(1 / top);
  for (const { discard, curve } of options) {
    if (!curve) continue;
    const put = (/** @type {number} */ row, /** @type {number} */ x) => { if (discard < 0) g.fill(row, x); else g.mark(row, discard, x); };
    for (let i = 0; i < Math.min(POINTS, draws) && curve.ready[i] > 0; i++) {
      put(961 + i, curve.ready[i]);
      put(978 + i, curve.win[i]);
      put(995 + i, Math.min(1, curve.value[i] * scale));
    }
  }
}

/** 現在胡的點數，一律用自摸的總收入公式 @param {HandState} s */
function currentIncome(s) {
  const own = s.players[0], tsumo = s.turn, tile = tsumo ? s.drawn : s.offered && s.offered.tile, dealer = s.oya === 0;
  if (!tile) return 0;
  if (tsumo && s.untouched) return tsumoIncome(0, 0, 1, dealer);
  const counts = Uint8Array.from(s.hand);
  if (!tsumo) counts[tile.kind]++;
  const w = evaluateWin({ counts, melds: s.melds, tile: tile.kind, tsumo, round: s.round, seat: s.seat });
  if (!w) return 0;
  let han = w.han + s.handDora() + s.meldDora(0);
  if (!tsumo) han += s.dora[tile.kind] + (tile.red ? 1 : 0);
  if (own.accepted) han += 1 + (s.doubleRiichi ? 1 : 0) + (s.ippatsu ? 1 : 0);
  if (tsumo) han += (s.closed ? 1 : 0) + (s.rinshan || !s.live ? 1 : 0);
  else han += (s.live ? 0 : 1) + (s.chankan ? 1 : 0);
  return tsumoIncome(han, w.fu, w.yakuman, dealer);
}
