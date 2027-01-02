import { TableTracker } from './track.js';
import { hint, name } from './format.js';

// 每次出牌或反應都須連續兩張畫面相符，按鈕消失立即清除上一個提示。
export class Observer {
  constructor() {
    this.tracker = new TableTracker();
    this.previous = null;
  }

  observe(f) {
    this.confirmedFrame = null;
    // 立直選牌會壓暗手牌。只沿用緊接已確認立直選項的同一手，任何桌況變化都作廢。
    const pending = this.readyHand;
    this.readyHand = null;
    const s0 = f.status;
    const readyKey = () => JSON.stringify([s0.roundWind,s0.handNumber,s0.honba,s0.seatWind,
      s0.remaining,s0.points,s0.deposits,f.indicators,f.rivers,f.melds]);
    if (pending && f.actions.phase === 'readyDiscard' && f.actions.buttons.some(b=>b.type==='cancel') &&
        f.unknown === 'moving' && s0.turn === 'self' && pending.key === readyKey()) {
      f = { ...f, unknown:undefined, hand:pending.hand, draw:pending.draw, afterCall:false };
      this.readyHand = pending;
    }
    // 吃碰或榮和的倒三角會閃爍。只有相同操作、輪次與牌河末張才能沿用上一張指標。
    const prior = this.claim;
    this.claim = null;
    if (['claim', 'win', 'kong'].includes(f.actions.phase) && f.rivers && !f.draw) {
      const s = f.status;
      const key = JSON.stringify([s.roundWind, s.handNumber, s.honba, s.remaining, s.turn,
        f.actions.phase, f.actions.buttons, f.hand, f.indicators, f.melds, f.rivers]);
      if (!f.last && prior?.key === key && prior.last.seat === s.turn) {
        f = { ...f, last: prior.last };
      }
      if (f.last && f.rivers[f.last.seat].at(-1)?.code === f.last.code) this.claim = { key, last: f.last };
    }
    const { status, actions, hand, draw, indicators, last } = f;
    this.confirmed = false;
    this.decision = { reason: actions.phase };
    if (['replay','away','lobby','scores','result','fourKongs','final','rewards'].includes(actions.phase)) {
      this.tracker = new TableTracker();
      this.previous = null;
      return actions.phase === 'away' ? '離開狀態，請自行返回對局' : '等待下一局';
    }
    this.decision = this.tracker.step(f);
    const { suggestion, reason, verifiedRivers } = this.decision;
    if (!suggestion) {
      this.previous = null;
      if (reason === 'layout') return '視窗尺寸不符，請還原 929 × 1022';
      if (reason === 'idle') return '等待出牌';
      return '請自行操作，未確認牌桌（' + reason + '）';
    }
    const key = JSON.stringify([this.tracker.key, status.remaining, actions.phase, actions.buttons,
      hand, draw, indicators, verifiedRivers, f.melds, last, suggestion]);
    const confirmed = this.previous === key;
    this.previous = key;
    if (!confirmed) return '確認畫面中';
    this.confirmed = true;
    this.confirmedFrame = f;
    if (actions.phase === 'turn' && suggestion.ready && draw && status.turn === 'self' &&
        actions.buttons.some(b=>b.type==='ready')) this.readyHand = { key:readyKey(), hand, draw };
    const tile = t => name(t.code) + '◆'.repeat(t.dora);
    const detail = draw ? '摸入 ' + tile(draw) : last ? '棄牌 ' + name(last.code) : '';
    return [name(status.roundWind) + status.handNumber + '局', '餘' + status.remaining,
      detail, '建議 ' + hint(suggestion)].filter(Boolean).join('  ');
  }
}
