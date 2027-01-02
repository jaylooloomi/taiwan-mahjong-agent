import { LABELS, NAMES } from '../../src/core/tiles.js';

export const positions = ['自家','下家','對家','上家'];
export const name = c => c === 'back' ? '伏牌' : c ? (c.startsWith('0') ? '赤' : '') + NAMES[LABELS.indexOf(c.replace(/^0/, '5'))] : '？';
export const verbs = { discard:'打', pass:'跳過', chow:'吃', pong:'碰', kong:'槓', addedKong:'加槓', concealedKong:'暗槓', tsumo:'自摸', ron:'榮和', abort:'九種九牌' };
export const hint = a => a ? (a.ready ? '立直 ' : '') + verbs[a.type] + (a.tile ? name(a.tile) : a.base != null ? name(LABELS[a.base]) + '起' : a.kind != null ? name(LABELS[a.kind]) : '') : '';
