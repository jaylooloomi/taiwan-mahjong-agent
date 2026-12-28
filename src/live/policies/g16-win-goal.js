// @ts-check
/** G16：今天賺夠了：這一將打完就收工，不選桌、不按再玩一局、玩大局。先按「返回」回大廳，那裡看得到最後一局結算後的寄幣；其實沒賺夠就會繼續打。 */
import { litButton } from '../table-state.js';

export const id = 'G16', title = '今天賺夠了就收工', stage = 'intent';

/** @type {import('./index.js').IntentPolicy} */
export function apply(intent, view, _memory, { earned }) {
  if (!earned || !['again', 'bigger', 'pickTable'].includes(intent.type)) return intent;
  if (intent.type !== 'pickTable' && litButton(view.state, 'back')) return { type: 'back' };
  return { type: 'wait', reason: '今天賺夠了：不進下一桌' };
}
