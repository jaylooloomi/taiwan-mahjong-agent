// @ts-check
/** 由一個座位看得到的事件，記住這一局的狀態。座位一律換成相對座位：0 自己、1 下家、2 對家、3 上家。 */
import { FIVES, fiveSuit, parseTile, pointedBy } from './tiles.js';
import { neighbours, shanten } from './distance.js';

/** @typedef {import('./tiles.js').Tile} Tile */
/** @typedef {import('./winning.js').Meld} Meld */
/**
 * @typedef {Object} Discard 一張捨牌
 * @property {number} kind @property {boolean} red
 * @property {boolean} dora 打出當時是不是寶牌
 * @property {boolean} fromHand 手切 @property {boolean} declares 立直宣言牌
 * @property {readonly number[]|null} called 之前的吃碰從手裡拿出的兩張牌種
 * @property {readonly number[]} kongs 之前的槓的牌種
 */
/** @typedef {{meld:Meld, tiles:Tile[]}} OpenMeld 明的副露 */
/**
 * @typedef {Object} Player
 * @property {(Discard|null)[]} river null 是空位
 * @property {OpenMeld[]} open @property {number[]} closedKongs
 * @property {Discard|null} lastFromHand @property {Discard|null} declared
 * @property {boolean} reached 喊過立直 @property {boolean} accepted 立直費付了
 */

/** @returns {Player} */
const newPlayer = () => ({ river: [], open: [], closedKongs: [], lastFromHand: null, declared: null, reached: false, accepted: false });

export class HandState {
  /** @param {any} e start_kyoku @param {number} me 自己的絕對座位 */
  constructor(e, me) {
    this.me = me;
    this.round = 27 + 'ESWN'.indexOf(e.bakaze);
    this.kyoku = e.kyoku - 1;
    this.honba = e.honba;
    this.sticks = e.kyotaku;
    this.oya = this.relative(e.oya);
    this.seat = 27 + ((4 - this.oya) % 4);
    /** @type {number[]} */
    this.scores = [0, 1, 2, 3].map((r) => e.scores[(me + r) % 4]);
    this.live = 70;
    this.players = [0, 1, 2, 3].map(newPlayer);
    for (let r = 0; r < this.oya; r++) this.players[r].river.push(null);

    this.hand = new Uint8Array(34);
    this.handReds = 0;
    this.seen = new Uint8Array(34);
    this.seenReds = 0;
    /** @type {Tile[]} */
    this.indicators = [];
    this.dora = new Uint8Array(34);
    /** 自己打過的牌種 */
    this.thrown = new Uint8Array(34);

    /** 給下一張捨牌的附註 @type {readonly number[]|null} */
    this.called = null;
    /** @type {number[]} */
    this.kongs = [];
    /** 別人剛打出或加槓的牌 @type {{tile:Tile, from:number, kakan:boolean}|null} */
    this.offered = null;
    /** 剛摸到的牌（到自己打牌為止） @type {Tile|null} */
    this.drawn = null;
    /** 輪到自己打牌 */
    this.turn = false;

    this.base = 6;
    this.keeps = new Uint8Array(34);
    this.advances = new Uint8Array(34);
    this.waits = new Uint8Array(34);
    this.furiten = false;
    /** 這張可以胡的牌還在決定，過了才算振聽 */
    this.passing = false;

    this.untouched = true;
    this.doubleRiichi = false;
    this.ippatsu = false;
    /** 可以搶槓的加槓：下一個事件才結束一發 */
    this.ippatsuEnding = false;
    this.rinshan = false;
    this.chankan = false;

    this.addIndicator(parseTile(e.dora_marker));
    for (const name of e.tehais[me]) this.take(parseTile(name));
    this.measureWaiting();
  }

  /** @param {number} seat 絕對座位 */
  relative(seat) { return (seat - this.me + 4) % 4; }
  get melds() { const p = this.players[0]; return [...p.open.map((x) => x.meld), ...p.closedKongs.map((kind) => /** @type {Meld} */ ({ type: 'closedKong', kind }))]; }
  get need() { return 4 - this.players[0].open.length - this.players[0].closedKongs.length; }
  get closed() { return !this.players[0].open.length; }

  /** @param {Tile} t */
  see(t) { this.seen[t.kind]++; if (t.red) this.seenReds |= 1 << fiveSuit(t.kind); }
  /** 拿進自己手裡 @param {Tile} t */
  take(t) { this.see(t); this.hand[t.kind]++; if (t.red) this.handReds |= 1 << fiveSuit(t.kind); }
  /** 從自己手裡拿出去 @param {Tile} t */
  give(t) { this.hand[t.kind]--; if (t.red) this.handReds &= ~(1 << fiveSuit(t.kind)); }
  /** @param {Tile} t */
  addIndicator(t) { this.see(t); this.indicators.push(t); this.dora[pointedBy(t.kind)]++; }

  /** 等摸牌時：基準向聽、聽的牌、振聽 */
  measureWaiting() {
    if (this.players[0].accepted) return;
    this.base = Math.max(0, shanten(this.hand, this.need));
    this.waits.fill(0);
    this.furiten = false;
    this.passing = false;
    if (this.base) return;
    const near = new Int8Array(34);
    neighbours(this.hand, this.need, 1, near);
    for (let k = 0; k < 34; k++) {
      if (near[k] !== -1) continue;
      if (this.thrown[k]) this.furiten = true;
      if (this.seen[k] < 4) this.waits[k] = 1;
    }
  }

  /** 要打牌時：打哪些不退、哪些前進 */
  measureDiscards() {
    if (this.players[0].accepted) return;
    const near = new Int8Array(34);
    neighbours(this.hand, this.need, -1, near);
    for (let k = 0; k < 34; k++) { this.keeps[k] = near[k] === this.base ? 1 : 0; this.advances[k] = near[k] < this.base ? 1 : 0; }
  }

  /** @param {any} e */
  feed(e) {
    if (this.passing) { this.furiten = true; this.passing = false; }
    if (this.ippatsuEnding) { this.ippatsu = false; this.ippatsuEnding = false; }
    this.chankan = false;
    const who = e.actor === undefined ? -1 : this.relative(e.actor);
    switch (e.type) {
      case 'tsumo': this.onDraw(who, e); break;
      case 'dahai': this.onDiscard(who, e); break;
      case 'chi': case 'pon': case 'daiminkan': this.onCall(who, e); break;
      case 'kakan': this.onAddedKong(who, e); break;
      case 'ankan': this.onClosedKong(who, e); break;
      case 'dora': this.addIndicator(parseTile(e.dora_marker)); break;
      case 'reach':
        this.players[who].reached = true;
        if (who === 0) this.doubleRiichi = this.untouched;
        break;
      case 'reach_accepted':
        this.players[who].accepted = true;
        this.scores[who] -= 1000;
        this.sticks++;
        if (who === 0) this.ippatsu = true;
        break;
      default: break;
    }
  }

  /** @param {number} who @param {any} e */
  onDraw(who, e) {
    this.live--;
    this.offered = null;
    if (who) return;
    this.drawn = parseTile(e.pai);
    this.turn = true;
    this.take(this.drawn);
    this.measureDiscards();
  }

  /** @param {number} who @param {any} e */
  onDiscard(who, e) {
    const tile = parseTile(e.pai), p = this.players[who];
    /** @type {Discard} */
    const d = { ...tile, dora: this.dora[tile.kind] > 0, fromHand: !e.tsumogiri, declares: p.reached && !p.accepted, called: this.called, kongs: this.kongs };
    this.called = null;
    this.kongs = [];
    p.river.push(d);
    if (d.fromHand) p.lastFromHand = d;
    if (d.declares) p.declared = d;
    if (who) { this.see(tile); this.offer(tile, who, false); return; }
    this.give(tile);
    this.thrown[tile.kind] = 1;
    this.turn = false;
    this.drawn = null;
    this.offered = null;
    this.untouched = false;
    this.ippatsu = false;
    this.rinshan = false;
    if (p.accepted) { if (this.waits[tile.kind]) this.furiten = true; } else this.measureWaiting();
  }

  /** 別人打出或加槓的牌 @param {Tile} tile @param {number} from @param {boolean} kakan */
  offer(tile, from, kakan) {
    this.offered = { tile, from, kakan };
    if (this.waits[tile.kind] && !this.furiten) { this.passing = true; this.chankan = kakan; }
  }

  /** 吃、碰、明槓 @param {number} who @param {any} e */
  onCall(who, e) {
    const tile = parseTile(e.pai), used = /** @type {string[]} */ (e.consumed).map(parseTile), kinds = used.map((t) => t.kind), p = this.players[who];
    const type = e.type === 'chi' ? 'run' : e.type === 'pon' ? 'triplet' : 'kong';
    p.open.push({ meld: { type, kind: Math.min(tile.kind, ...kinds) }, tiles: [tile, ...used] });
    if (type === 'kong') this.kongs.push(tile.kind); else this.called = kinds.sort((a, b) => a - b);
    if (type !== 'run') for (let r = (this.relative(e.target) + 1) % 4; r !== who; r = (r + 1) % 4) this.players[r].river.push(null);
    this.offered = null;
    if (who) { used.forEach((t) => this.see(t)); this.untouched = false; this.ippatsu = false; return; }
    used.forEach((t) => this.give(t));
    if (type === 'kong') { this.rinshan = true; this.measureWaiting(); return; }
    this.turn = true;
    this.drawn = null;
    this.base = Math.max(0, shanten(this.hand, this.need));
    this.measureDiscards();
  }

  /** @param {number} who @param {any} e */
  onAddedKong(who, e) {
    const tile = parseTile(e.pai), pon = this.players[who].open.find((x) => x.meld.type === 'triplet' && x.meld.kind === tile.kind);
    if (pon) { pon.meld = { type: 'kong', kind: tile.kind }; pon.tiles.push(tile); }
    this.kongs.push(tile.kind);
    if (who) {
      this.see(tile);
      this.offer(tile, who, true);
      if (this.chankan) this.ippatsuEnding = true; else this.ippatsu = false;
      return;
    }
    this.give(tile);
    this.afterOwnKong();
  }

  /** @param {number} who @param {any} e */
  onClosedKong(who, e) {
    const used = /** @type {string[]} */ (e.consumed).map(parseTile), kind = used[0].kind;
    this.players[who].closedKongs.push(kind);
    this.kongs.push(kind);
    this.untouched = false;
    this.ippatsu = false;
    this.offered = null;
    if (who) { used.forEach((t) => this.see(t)); return; }
    used.forEach((t) => this.give(t));
    if (fiveSuit(kind) >= 0) this.handReds &= ~(1 << fiveSuit(kind));
    this.afterOwnKong();
  }

  afterOwnKong() {
    this.rinshan = true;
    this.turn = false;
    this.drawn = null;
    this.measureWaiting();
  }

  /** 名次 0–3：同分時絕對座位小的在前 */
  get rank() {
    const mine = this.scores[0];
    let rank = 0;
    for (let r = 1; r < 4; r++) if (this.scores[r] > mine || (this.scores[r] === mine && (this.me + r) % 4 < this.me)) rank++;
    return rank;
  }

  /** 副露和暗槓的寶牌（含赤） @param {number} who */
  meldDora(who) {
    const p = this.players[who];
    let n = 0;
    for (const x of p.open) for (const t of x.tiles) n += this.dora[t.kind] + (t.red ? 1 : 0);
    for (const k of p.closedKongs) n += 4 * this.dora[k] + (FIVES.includes(k) ? 1 : 0);
    return n;
  }

  /** 手牌的寶牌（含赤） */
  handDora() {
    let n = bits(this.handReds);
    for (let k = 0; k < 34; k++) n += this.hand[k] * this.dora[k];
    return n;
  }
}

/** 三個位元裡有幾個 1 @param {number} mask */
export const bits = (mask) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
