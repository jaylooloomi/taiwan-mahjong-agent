import { createBot } from '../../src/ai/riichi/bots.js';
import { RiichiTracker, labelOfId } from '../../src/assist/riichi/tracker.js';
import { claimRequest, turnRequest, swapKinds } from '../../src/assist/riichi/legal.js';
import { LABELS } from '../../src/core/tiles.js';

export const seats = ['self', 'right', 'opposite', 'left'];
const wind = c => ['E','S','W','N'].indexOf(c);
const kind = c => LABELS.indexOf(c.replace(/^0/, '5'));
const codes = ts => ts.map(t => t.code);
const signature = m => [m.type, m.tiles.join('/'), m.called, m.from].join(':');
const isKong = m => m.type === 'kong';

// 暗槓兩端蓋牌。四人赤牌規則中五的四枚包含一枚赤五。
export function countedMeld(m) {
  if (m.kong !== 'concealed') return m.tiles;
  const [a,b,c,d] = m.tiles;
  if (!isKong(m) || m.tiles.length !== 4 || a !== 'back' || d !== 'back' ||
      !b || !c || kind(b) < 0 || kind(b) !== kind(c) || m.called != null || m.from != null ||
      (b.startsWith('0') && c.startsWith('0'))) return [null];
  const code = b.replace(/^0/, '5');
  return [code,code,code,code.replace(/^5/, '0')];
}

// 牌河只計桌面還看得到的牌，被吃碰的那一張已經移到副露。
export function checkTiles(tiles) {
  const counts = new Map();
  for (const code of tiles) {
    if (!code || kind(code) < 0 || kind(code) >= 34) return 'unknownTile';
    const n = (counts.get(code) ?? 0) + 1;
    if (n > (code.startsWith('0') ? 1 : code.startsWith('5') ? 3 : 4)) return 'copies:' + code;
    counts.set(code, n);
  }
  return null;
}

export function legal(tracker, frame, claim) {
  const obs = tracker.observation();
  const lit = Object.fromEntries(frame.actions.buttons.map(b => [b.type, true]));
  if (claim) {
    const last = obs.lastDiscard;
    if (!last || labelOfId(last.tile) !== frame.last.code) return null;
    return claimRequest(obs, last.seat, last.tile, lit);
  }
  const banned = new Set();
  if (frame.afterCall) {
    const m = frame.melds.self.at(-1);
    if (!m || isKong(m)) return null;
    const k = kind(m.tiles[m.called]);
    for (const value of m.type === 'pong' ? [k] : swapKinds(k, Math.min(...m.tiles.map(kind)))) banned.add(value);
  }
  const choosingReady = frame.actions.phase === 'readyDiscard';
  if (choosingReady) lit.ready = true;
  const req = turnRequest(obs, lit, banned);
  if (choosingReady) {
    // 打法需要每張候選牌的普通捨牌選項才能評估牌效。
    const allowed = new Set(req.options.filter(o => o.ready).map(o => o.tile));
    req.options = req.options.filter(o => allowed.has(o.tile));
  }
  if (frame.status.riichi.self) {
    req.options = req.options.filter(o => o.type !== 'discard' || o.tile === obs.seats[0].drawn);
  }
  return req;
}

export class TableTracker {
  constructor() {
    this.tracker = new RiichiTracker();
    this.bot = createBot('standard');
    this.key = null;
    this.cache = new Map();
  }

  step(frame) {
    const { status: s, hand, draw, indicators, actions, melds, rivers, last, afterCall } = frame;
    const stop = reason => ({ reason });
    if (s.unknown || frame.unknown) return stop(s.unknown || frame.unknown);
    if (s.honba == null || wind(s.seatWind) < 0 || !s.pointsValid || s.remaining == null) return stop('status');
    const key = [s.roundWind, s.handNumber, s.honba, s.seatWind].join('/');
    if (key !== this.key) {
      this.tracker.reset();
      this.cache.clear();
      this.pendingWall = null;
      this.previousLines = [[], [], [], []];
      this.key = key;
    }
    const ms = seats.map(name => melds[name]);
    if (ms.some(v => !v)) return stop('meld');
    if (hand.length + 3 * ms[0].length !== 13 + Number(!!afterCall)) return stop('handSize');
    const all = ms.flat();
    const kongs = all.filter(isKong).length;
    // 加槓後先摸嶺上牌，打出後才翻指示牌。須從上一個有效畫面確認原來是碰。
    const pending = draw && s.turn === 'self' && this.tracker.now.dora?.length === indicators.length &&
      ms[0].some((m,i) => m.kong === 'added' && (this.tracker.melds[0][i]?.type === 'pong' || this.pendingWall === s.remaining));
    if (kongs + 1 !== indicators.length && !(pending && kongs === indicators.length)) return stop('indicatorCount');
    const lines = seats.map(name => rivers[name]);
    const hasExtra = !!draw || !!afterCall;
    const claim = actions.phase === 'claim' || (['win','kong'].includes(actions.phase) && !hasExtra);
    const turn = ['turn','discard','readyDiscard'].includes(actions.phase) || (['win','kong'].includes(actions.phase) && hasExtra);
    const diff = 70 - s.remaining - lines.flat().length - kongs;
    if (diff < 0 || diff > 1 || (claim && diff !== 0) || (turn && diff !== 1)) return stop('wall');
    const old = this.tracker;
    // 只有牌河末張能被吃碰槓。已經被下一張固定位置的棄牌，不能被手部動畫或高亮覆寫。
    const resolved = lines.map((line, i) => line.map((t, j) => {
      const before = old.rivers[i][j];
      if (j >= old.rivers[i].length - 1) {
        // 新棄牌遮到前一張時，僅在原末張連續確認、同家副露未變且新增一張時補讀。
        if (!t.code && j === old.rivers[i].length - 1 && line.length === j+2 &&
            line[j+1].code && before && before === this.previousLines[i][j] &&
            ms.every((groups,k) => groups.length === old.melds[k].length &&
              groups.every((m,n) => signature(m) === signature(old.melds[k][n]))) &&
            line.slice(0,j).every((v,n) => v.code === old.rivers[i][n])) return before;
        return t.code;
      }
      return before === this.previousLines[i][j] ? before : t.code ?? before;
    }));
    const mine = codes(hand), drawn = draw?.code ?? null;
    const problem = checkTiles([...mine, ...(drawn ? [drawn] : []), ...indicators, ...all.flatMap(countedMeld), ...resolved.flat()]);
    if (problem) return stop(problem);
    const side = lines.map(line => line.findIndex(t => t.riichi));
    const ready = seats.map((name,i) => s.riichi[name] === true || side[i] !== -1);
    if (ready.filter(Boolean).length > s.deposits) return stop('riichi');
    if (ms.some((v,i) => v.length < old.melds[i].length || v.some((m,j) => {
      const prev = old.melds[i][j];
      return prev && signature(m) !== signature(prev) && !(prev.type === 'pong' && m.kong === 'added' && m.tiles[0] === prev.tiles[0]);
    }))) return stop('meldChanged');
    const from = last ? seats.indexOf(last.seat) : null;
    if (claim && (!last || from <= 0 || (s.turn && s.turn !== last.seat))) return stop('last');
    if (turn && (!hasExtra || s.turn && s.turn !== 'self')) return stop('turn');
    this.pendingWall = pending ? s.remaining : null;
    this.previousLines = old.rivers.map(v => [...v]);
    old.update({
      hand: mine, drawn, melds: ms, rivers: resolved, side: side.map(i => i < 0 ? null : i), ready,
      last: from, dora: indicators, points: seats.map(name => s.points[name]), honba: s.honba,
      deposits: s.deposits, wall: s.remaining, roundWind: wind(s.roundWind),
      roundHand: s.handNumber - 1, seatWind: wind(s.seatWind),
    });
    if (!claim && !turn) return stop(actions.phase);
    if (claim && (hasExtra || actions.buttons.some(b => b.type === 'chow') && from !== 3)) return stop('claim');
    const req = legal(old, frame, claim);
    if (!req?.options.length || claim && req.options.every(o => o.type === 'pass')) return stop('legal');
    const id = JSON.stringify([actions.phase, s.remaining, mine, drawn, resolved, req.options, ready, indicators, ms]);
    if (!this.cache.has(id)) {
      const answer = this.bot.decide({ ...old.observation(), request: req }, req);
      const action = { ...answer };
      if (actions.phase === 'readyDiscard') action.ready = true;
      if (action.tile != null) action.tile = labelOfId(action.tile);
      this.cache.set(id, action);
    }
    return { suggestion: this.cache.get(id), verifiedRivers: resolved };
  }
}
