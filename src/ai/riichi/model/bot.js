// @ts-check
/**
 * 模型打法：公開事件 → 模型輸入 → 每個動作的分數，挑最高的。只吃 Feed 給的公開事件，看不到別家的牌。
 *
 * 跟規則打法不同的地方：decide() 是非同步的（要等模型算完），而且要多給它 match。
 * 模型怎麼跑由外面給（瀏覽器和 Node 不一樣）：engine.run(obs, mask) 回傳 46 個分數。
 */
import { Feed, kindOfPai, possibleActions, toAction } from '../../../core/riichi/mjai.js';
import { payments } from '../../../core/riichi/scoring.js';
import { createEncoder } from './encoder.js';

/** @typedef {{run:(obs:Float32Array, mask:Uint8Array)=>Promise<ArrayLike<number>>}} Engine */
/** @typedef {{action:any, score:number}} Choice action 是 mjai 動作；立直是 { type:'reach' } */

// 46 格動作：0–33 打（或槓）那種牌、34–36 打赤五，其餘依序是
const REACH = 37, CHI = 38, PON = 41, KAN = 42, WIN = 43, ABORT = 44, PASS = 45;

/** 裁判在明槓、加槓後是先打牌（或再加槓）才翻寶牌，模型要的是先翻 @param {any[]} events */
export function orderEvents(events) {
  const out = [];
  for (const e of events) if (e.type === 'dora' && ['dahai', 'kakan'].includes(out.at(-1)?.type)) out.splice(-1, 0, e); else out.push(e);
  return out;
}

/** 牌在 46 格裡的位置；三元牌的順序跟我們的引擎相反（模型是白發中） @param {string} pai */
const tileSlot = (pai) => { const k = kindOfPai(pai); return k > 30 ? 64 - k : k; };

/** 一個 mjai 動作在 46 格裡的位置 @param {any} a */
export function slotOf(a) {
  switch (a.type) {
    case 'dahai': return a.pai.endsWith('r') ? 34 + 'mps'.indexOf(a.pai[1]) : tileSlot(a.pai);
    case 'reach': return REACH;
    case 'chi': return CHI + a.consumed.filter((/** @type {string} */ x) => kindOfPai(x) < kindOfPai(a.pai)).length;
    case 'pon': return PON;
    case 'daiminkan': case 'ankan': case 'kakan': return KAN;
    case 'hora': return WIN;
    case 'ryukyoku': return ABORT;
    case 'none': return PASS;
    default: throw new RangeError(`不認得的動作：${a.type}`);
  }
}
const isKong = (/** @type {any} */ a) => /kan$/.test(a.type);
const kongSlot = (/** @type {any} */ a) => tileSlot(a.pai ?? a.consumed[0]);
const first = (/** @type {Choice[]} */ list) => list.reduce((a, b) => (b.score > a.score ? b : a));

/**
 * 胡了也沒用：這是最後一局，胡下去就結束，而且自己還是第四名。這種時候寧可不胡，等更大的牌。
 * 立直過的不算，因為裏寶牌要胡了才知道。 @param {any} hand @param {any} req @param {any} match
 */
export function pointlessWin(hand, req, match) {
  const win = req.options.find((/** @type {any} */ o) => o.type === 'tsumo' || o.type === 'ron'), p = hand.players[req.seat], { rules } = match;
  if (!win || p.ready.declared || p.seat === hand.dealer) return false; // 莊家胡了通常還有下一局
  if (!(match.roundWind >= rules.rounds || (match.roundWind === rules.rounds - 1 && match.roundHand === 3))) return false;
  const tsumo = win.type === 'tsumo', score = hand.scoreFor(p, tsumo ? p.drawn : req.tile, tsumo ? 'tsumo' : req.kind === 'robKong' ? 'robKong' : 'ron');
  const after = match.points.map((/** @type {number} */ x, /** @type {number} */ s) => x + hand.liveDeltas()[s]);
  for (const pay of payments({ base: score.base, winner: p.seat, loser: tsumo ? null : req.fromSeat, dealer: hand.dealer, honba: hand.honba })) { after[pay.from] -= pay.amount; after[p.seat] += pay.amount; }
  after[p.seat] += hand.deposits * 1000;
  if (rules.extraRound && match.roundWind <= rules.rounds && Math.max(...after) < rules.targetPoints) return false; // 還會延長
  return after.every((x, s) => s === p.seat || x > after[p.seat] || (x === after[p.seat] && (s - match.initialDealer + 4) % 4 < (p.seat - match.initialDealer + 4) % 4));
}

export class ModelBot {
  /** @param {Engine} engine */
  constructor(engine) { this.engine = engine; this.reset(); /** @type {Choice[]} 上一次決定時，每個動作的分數 */ this.last = []; }

  /** 新的一場；換了場次自己也會發現 */
  reset() { /** @type {Feed|null} */ this.feed = null; this.encoder = createEncoder(); }

  /** @private @param {any[]} events */
  tell(events) { for (const e of orderEvents(events)) this.encoder.feed(e); }

  /** @private @param {any} req @param {any} match */
  catchUp(req, match) {
    if (this.feed?.seat !== req.seat) this.reset();
    this.feed ??= new Feed(req.seat);
    this.tell(this.feed.take(match));
  }

  /**
   * 每個動作各幾分。同一格有好幾種做法時（赤五要不要拿去吃、摸切還是手切），留 mjai 清單裡的第一種；打牌優先摸切。
   * @private @param {any[]} actions @param {{riichiCut?:boolean, pickKong?:boolean}} [o] @returns {Promise<Choice[]>}
   */
  async rate(actions, o = {}) {
    const { obs, mask } = this.encoder.encode({ actions, riichiCut: !!o.riichiCut, pickKong: !!o.pickKong }), q = await this.engine.run(obs, mask);
    /** @type {Map<number, any>} */
    const slots = new Map();
    for (const a of actions) {
      if (o.pickKong && !isKong(a)) continue;
      const at = o.pickKong ? kongSlot(a) : slotOf(a);
      if (!slots.has(at) || (a.type === 'dahai' && a.tsumogiri)) slots.set(at, a);
    }
    return [...slots].map(([at, action]) => ({ action, score: q[at] }));
  }

  /** 選了槓、又不只一種可以槓時，再問一次要槓哪一種 @private @param {any[]} actions @param {any} chosen */
  async whichKong(actions, chosen) {
    const kongs = actions.filter(isKong);
    return kongs.length > 1 ? first(await this.rate(actions, { pickKong: true })).action : chosen;
  }

  /** @param {any} obs 用不到，只是跟其他打法同一個用法 @param {any} req @param {any} match @returns {Promise<any>} */
  async decide(obs, req, match) {
    void obs;
    const { hand } = match;
    this.catchUp(req, match);
    const actions = possibleActions(hand, req);
    this.last = await this.rate(actions);
    let { action } = first(this.last);
    if (action.type === 'hora' && pointlessWin(hand, req, match)) action = first(this.last.filter((c) => c.action.type !== 'hora')).action;
    if (isKong(action)) action = await this.whichKong(actions, action);
    const riichi = action.type === 'reach';
    if (riichi) {
      this.tell([{ type: 'reach', actor: req.seat }]);
      /** @type {Feed} */ (this.feed).markReach();
      const cuts = action.candidates.map((/** @type {any} */ c) => ({ type: 'dahai', actor: req.seat, ...c }));
      action = first(await this.rate(cuts, { riichiCut: true })).action;
    }
    const mine = toAction(hand, req, action, riichi);
    if (!mine) throw new Error(`模型的動作對不到合法動作：${JSON.stringify(action)}`);
    return mine;
  }

  /**
   * 給人看的建議：會怎麼做、每個選擇幾分（高的在前）。另外開一份來算，不影響自己正在打的這一場。
   * @param {any} req @param {any} match @returns {Promise<{model:true, action:any, choices:Choice[]}>}
   */
  async suggest(req, match) {
    const probe = new ModelBot(this.engine), action = await probe.decide(null, req, match);
    return { model: true, action, choices: probe.last.slice().sort((a, b) => b.score - a.score) };
  }
}

/** 執行元件一次只能算一題；好幾家同時要決定時排隊 @param {Engine} engine @returns {Engine} */
export function oneAtATime(engine) {
  /** @type {Promise<any>} */
  let tail = Promise.resolve();
  return { run(obs, mask) { const mine = tail.then(() => engine.run(obs, mask)); tail = mine.catch(() => {}); return mine; } };
}
