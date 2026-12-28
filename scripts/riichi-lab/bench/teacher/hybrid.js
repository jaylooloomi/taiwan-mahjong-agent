// 混合打法 H2：牌都照 mortal 打，只有「要不要立直」由我們的 standard 決定。比賽名稱 hybrid。
// 和 mix:call+threat+near+far（H1）不同：H1 把可以立直的那一巡整個交給 standard，打哪張也是；這裡打哪張仍照 mortal。
//
// 一律先問 mortal。它要立直，或它打的那張可以宣告立直卻選默聽時，才問 standard：打「那一張」，立直和默聽哪個分數高。
// 槓、自摸、打別張、吃碰都不過問。只看得到的資訊。
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { kindOf } from '../../../../src/core/tiles.js';

/**
 * standard 打這一張時要不要立直。用的是它平常排序時的同一個算法（rank），只是取指定的那一張；
 * 同種的牌只留這一張（不然 rank 會先打沒有赤的），其他牌照舊，門檻才會和平常一樣。
 */
export function wantsRiichi(bot, obs, req, tile) {
  const k = kindOf(tile), t = bot.read(obs, req.seat);
  const allowed = req.options.filter((o) => o.type === 'discard' && !o.ready && (o.tile === tile || kindOf(o.tile) !== k)).map((o) => o.tile);
  const ready = new Set(req.options.filter((o) => o.ready).map((o) => kindOf(o.tile)));
  return bot.rank(t, { counts: t.counts, ids: t.ids, melds: t.me.melds, need: t.need }, allowed, ready).find((o) => o.tile === tile).riichi;
}

export class HybridBot {
  /** @param {any} teacher ExternalBot */
  constructor(teacher) { this.teacher = teacher; this.own = createBot('standard'); /** 問過 standard 幾次、改了幾次 */ this.count = { asked: 0, toRiichi: 0, toSilent: 0 }; }
  get faults() { return this.teacher.faults; }
  set faults(x) { this.teacher.faults = x; }
  reset() { this.teacher.reset(); }
  decide(obs, req, match) {
    const action = this.teacher.decide(obs, req, match);
    const ready = action.type === 'discard' && req.options.find((o) => o.ready && o.tile === action.tile);
    if (!ready) return action;
    this.count.asked++;
    const want = wantsRiichi(this.own, obs, req, action.tile);
    if (want === !!action.ready) return action;
    if (want) { this.count.toRiichi++; return ready; } // 引擎的立直事件之後會照常送給 mortal
    this.count.toSilent++;
    this.teacher.takeBackReach();
    return req.options.find((o) => o.type === 'discard' && !o.ready && o.tile === action.tile);
  }
  close() { return this.teacher.close(); }
}
