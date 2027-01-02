import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadPng } from './png.js';
import { train } from '../read-majsoul.js';
import { readHand } from './read.js';
import { trainRivers, readRivers } from './rivers.js';
import { trainActions, readActions } from './actions.js';
import { trainMelds, readMelds } from './melds.js';
import { trainStatus, readStatus } from './status.js';
import { locateLast, trainLast } from './last.js';
import { makeFaces } from './faces.js';

export const source = 'output/majsoul/2027-01-01T16-19-23.852Z';
export const frames = dir => readdirSync(dir).filter(f => f.endsWith('.png')).sort();

export function trainTable() {
  const files = frames(source);
  if (files.length !== 1733 || files[0] !== '2027-01-01T16-23-32.954Z.png') throw Error('首場標註截圖不完整，無法依序取樣');
  const load = i => loadPng(join(source, files[i]));
  const hand = train();
  return {
    hand, faces: makeFaces(hand), last: trainLast(load), rivers: trainRivers(load), melds: trainMelds(load),
    status: trainStatus(load), actions: trainActions(load),
  };
}

export function readTable(img, model) {
  const status = readStatus(img, model.status), actions = readActions(img, model.actions);
  if (status.unknown && !img.video) return { status, actions };
  const rivers = readRivers(img, model.rivers, model.faces);
  const reactingTo = ['claim','kong','win'].includes(actions.phase) && status.turn !== 'self' ? status.turn : null;
  const last = locateLast(img, rivers, model.last, reactingTo);
  if (last) {
    // 最後一張的綠色外框偶爾會延伸到下一格。只去掉指標後方的空白候選。
    const line = rivers[last.seat];
    line.length = last.index + 1;
    line[last.index].code = last.code;
  }
  return {
    status, actions, last, ...readHand(img, model.hand, model.faces),
    rivers, melds: readMelds(img, model.melds, model.faces),
  };
}
