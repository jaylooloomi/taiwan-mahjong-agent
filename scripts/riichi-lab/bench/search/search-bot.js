// Mortal 前兩名的打牌分數很接近時，兩張都模擬打到這局結束，選平均點數高的；其他決定完全照 Mortal。
// 只看「自己這巡打哪張」：前兩名有立直、槓、胡牌就不管。模擬裡四家都用代打（預設 standard）。
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { ModelBot } from '../../../../src/ai/riichi/model/bot.js';
import { toAction } from '../../../../src/core/riichi/mjai.js';
import { Rng } from '../../../../src/core/rng.js';
import { finish } from '../teacher/fork.js';
import { imagine, publicKey, publicView } from './world.js';

/** 前兩名都是打牌時，回傳兩個選擇和分數差；不是就 null @param {any} hand @param {any} req @param {{action:any, score:number}[]} choices ModelBot.last */
export function closePair(hand, req, choices) {
  if (req.kind !== 'turn' || hand.players[req.seat].ready.declared || choices.length < 2) return null;
  const [a, b] = choices.slice().sort((x, y) => y.score - x.score);
  if (a.action.type !== 'dahai' || b.action.type !== 'dahai') return null;
  return { gap: a.score - b.score, first: toAction(hand, req, a.action), second: toAction(hand, req, b.action) };
}

/** 兩個選擇在同一副想像的牌各打一遍 @returns {{diff:number[], ms:number[], relaxed:number}} diff：第二名 − 第一名，每次差幾點；ms：做完第 n 次時花了多久 */
export function simulate(match, seat, first, second, times, bots) {
  const start = performance.now(), view = publicView(match, seat), key = publicKey(view.obs), diff = [], ms = [];
  let relaxed = 0;
  for (let i = 0; i < times; i++) {
    const got = [first, second].map((act) => {
      const w = imagine(match, seat, view, new Rng(`search/${key}/${i}`));
      relaxed += w.relaxed / 2;
      w.match.hand.submit(seat, act);
      return finish(w.match, bots, seat).deltas[seat];
    });
    diff.push(got[1] - got[0]);
    ms.push(performance.now() - start);
  }
  return { diff, ms, relaxed };
}
/** 平均比較高才換成第二名 */
export const prefersSecond = (diff) => diff.reduce((a, b) => a + b, 0) > 0;

export class SearchBot {
  /** @param {any} engine @param {{gap?:number, times?:number, rollout?:string}} [o] gap 0 = 不模擬，和 ModelBot 完全一樣 */
  constructor(engine, { gap = 0, times = 16, rollout = 'standard' } = {}) {
    this.model = new ModelBot(engine); this.gap = gap; this.times = times;
    this.bots = [0, 1, 2, 3].map(() => createBot(rollout));
    this.stats = { turns: 0, fired: 0, changed: 0, ms: [] };
  }
  reset() { this.model.reset(); }
  async decide(obs, req, match) {
    const action = await this.model.decide(obs, req, match);
    if (req.kind === 'turn' && req.options.length > 1) this.stats.turns++;
    const pair = this.gap > 0 ? closePair(match.hand, req, this.model.last) : null;
    if (!pair || pair.gap >= this.gap) return action;
    const s = simulate(match, req.seat, pair.first, pair.second, this.times, this.bots), change = prefersSecond(s.diff);
    this.stats.fired++; this.stats.changed += Number(change); this.stats.ms.push(s.ms.at(-1));
    return change ? pair.second : action;
  }
}
