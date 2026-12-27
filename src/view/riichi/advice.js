// @ts-check
import { isRedPai, kindOfPai } from '../../core/riichi/mjai.js';
/** 打牌建議要顯示的文字：純計算，不碰網頁。 */
import { isRedFive } from '../../core/riichi/tiles.js';
import { kindOf } from '../../core/tiles.js';

const DIGITS = '一二三四五六七八九', SUITS = ['萬', '筒', '索'], HONORS = '東南西北中發白', CLASS = ['m', 'p', 's'];
/** 牌種的中文名 @param {number} k */
export const nameOfKind = (k) => (k < 27 ? DIGITS[k % 9] + SUITS[(k / 9) | 0] : HONORS[k - 27]);
/** @param {number} id */
export const nameOfTile = (id) => (isRedFive(id) ? '赤' : '') + nameOfKind(kindOf(id));

/** 離聽牌幾步 @param {number} s */
const stepsText = (s) => (s <= 0 ? '聽牌' : `${s} 向聽`);
const percent = (/** @type {number} */ r) => (r <= 0 ? '安全' : r < 0.001 ? '<0.1%' : `${(r * 100).toFixed(1)}%`);
const NAMES = /** @type {Record<string, string>} */ ({ tsumo: '自摸', ron: '和', abort: '流局（九種九牌）', pass: '跳過', pong: '碰', kong: '槓', concealedKong: '暗槓', addedKong: '加槓' });

/** @param {any} a */
function actionText(a) {
  if (a.type === 'discard') return `${a.ready ? '立直，' : ''}打 ${nameOfTile(a.tile)}`;
  if (a.type === 'chow') return `吃（用 ${a.tiles.map(nameOfTile).join('、')}）`;
  return NAMES[a.type] + (a.kind === undefined ? '' : ` ${nameOfKind(a.kind)}`);
}

/** mjai 牌名 → 顯示的牌名、花色 @param {string} pai */
const tileOfPai = (pai) => ({ name: (isRedPai(pai) ? '赤' : '') + nameOfKind(kindOfPai(pai)), suit: kindOfPai(pai) < 27 ? pai[1] : 'z' });
const MODEL_NAMES = /** @type {Record<string, string>} */ ({ hora: '和', ryukyoku: '流局（九種九牌）', none: '跳過', pon: '碰', daiminkan: '槓', reach: '立直' });
/** @param {any} a @returns {{name:string, suit:string}} */
function modelAction(a) {
  if (a.type === 'dahai') return tileOfPai(a.pai);
  if (a.type === 'chi') return { name: `吃（用 ${a.consumed.map((/** @type {string} */ p) => tileOfPai(p).name).join('、')}）`, suit: '' };
  if (a.type === 'ankan' || a.type === 'kakan') return { name: `${a.type === 'ankan' ? '暗槓' : '加槓'} ${tileOfPai(a.pai ?? a.consumed[0]).name.replace('赤', '')}`, suit: '' };
  return { name: MODEL_NAMES[a.type], suit: '' };
}

/** 模型版：只有每個選擇的分數，說不出理由 @param {{action:any, choices:{action:any, score:number}[]}} a */
const modelView = (a) => ({
  title: actionText(a.action), note: '模型版只有分數，沒有理由', head: ['選擇', '分數', '', ''],
  rows: a.choices.map((c, i) => ({ ...modelAction(c.action), score: c.score.toFixed(2), rate: '', risky: false, shape: '', detail: '', best: i === 0 })),
});

/**
 * @typedef {{name:string, suit:string, score:string, rate:string, risky:boolean, shape:string, detail:string, best:boolean}} Row
 * @param {any} a  規則打法的 Advice，或模型版的 { model: true, action, choices }
 * @returns {{title:string, note:string, head:string[], rows:Row[]}}
 */
export function adviceView(a) {
  if (a.model) return modelView(a);
  const score = (/** @type {number} */ v) => String(Math.round(v) + 0), call = a.action.type === 'pass' ? null : a.calls.find((c) => c.action === a.action);
  if (a.calls.length) {
    const rows = a.calls.map((c) => ({ name: actionText(c.action), suit: '', score: score(c.score), rate: '', risky: false, shape: stepsText(c.shanten), detail: `之後打 ${nameOfTile(c.discard)}`, best: c === call, sort: c.score }));
    if (a.stay !== null) rows.push({ name: '跳過', suit: '', score: score(a.stay), rate: '', risky: false, shape: '', detail: '不吃不碰，繼續摸牌', best: !call, sort: a.stay });
    rows.sort((x, y) => Number(y.best) - Number(x.best) || y.sort - x.sort);
    return { title: actionText(a.action) + (call ? `，再打 ${nameOfTile(call.discard)}` : ''), note: call ? '' : '吃碰之後沒有比較好', head: ['選擇', '評分', '', '之後'], rows: rows.map(({ sort, ...r }) => (void sort, r)) };
  }
  const [top] = a.rows;
  const note = a.action.type === 'pass' ? '吃碰沒有更接近聽牌，或沒有役' : !top ? '' : a.riichi && top.rate <= 0 ? '有人立直：這張安全' : a.riichi ? `有人立直：放槍率 ${percent(top.rate)}` : top.shanten > 2 ? '離聽牌還遠，評分只是粗估' : '';
  return {
    title: actionText(a.action), note, head: ['打', '評分', '放槍', '之後'],
    rows: a.rows.map((r, i) => ({
      name: nameOfTile(r.tile), suit: r.kind < 27 ? CLASS[(r.kind / 9) | 0] : 'z', score: score(r.score), rate: percent(r.rate), risky: r.rate >= 0.05,
      shape: r.shanten <= 0 ? `聽 ${r.count} 張` : `${r.shanten} 向聽・${r.count} 張`, detail: `${r.shanten <= 0 ? '聽' : '有用的牌：'}${r.kinds.map(nameOfKind).join('、') || '沒有'}`, best: i === 0,
    })),
  };
}
