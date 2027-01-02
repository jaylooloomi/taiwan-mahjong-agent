import { box } from './rivers.js';

const seats = ['self', 'right', 'opposite', 'left'];
function bounds(seat, river) {
  const i = river.length - 1;
  const shift = river.slice(i - i % 6, i).some(t => t.riichi) ? (seat === 0 ? 10 : 9) : 0;
  const [x,y,w,h] = box(seat, i, river[i].riichi, shift);
  return [x + 240, y + 365, w, h];
}

// 牌被吃碰後不再留在牌河，另取決策畫面補充最後一張牌的樣本。
function face(img, [x,y,w,h]) {
  const patch = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const p = ((y + j) * img.width + x + i) * 4;
    patch.push(img.data[p], img.data[p+1], img.data[p+2]);
  }
  return Uint8Array.from(patch);
}
export function trainLast(load) {
  return [[21,3,2,'7p'], [241,3,13,'3s'], [262,1,13,'3m'], [299,3,1,'3p'],
    [565,3,4,'4s'], [786,3,13,'3m'], [840,3,16,'4m'], [1260,3,4,'6m']].map(([frame,seat,n,code]) => {
    const rect = bounds(seat, Array(n).fill({ riichi:false }));
    return { seat, code, pixels: face(load(frame), rect) };
  });
}

function identify(img, rect, seat, model) {
  const input = face(img, rect);
  const hits = [];
  for (const s of model) {
    if (seat !== s.seat || s.pixels.length !== input.length) continue;
    let error = 0;
    for (let i = 0; i < input.length; i++) error += Math.abs(input[i] - s.pixels[i]);
    if (error / input.length < 12) hits.push(s.code);
  }
  return hits.length === 1 ? hits[0] : null;
}

// 出牌指標在牌面上方閃爍。綠光外框和倒三角的亮度會交替變化。
function marker(img, [x,y,w,h]) {
  let glow = 0, arrow = 0;
  for (let j = -16; j < h + 20; j++) for (let i = -11; i < w + 11; i++) {
    const p = ((y + j) * img.width + x + i) * 4;
    const r = img.data[p], g = img.data[p + 1], b = img.data[p + 2];
    if (j >= -16 && j < -4 && Math.abs(i - w / 2) <= 8) {
      if (g > 230 && g > b + 14 && g >= r - 2 && r > 135) arrow++;
    } else if (j >= 0 && (i < 0 || i >= w || j > h + 4) && g > 168 && g > r + 10 && g > b + 9) glow++;
  }
  return { arrow, glow };
}

export function locateLast(img, rivers, model = [], reactingTo = null) {
  if (img.width !== 929 || img.height !== 1022) return null;
  const candidates = [];
  for (const [i,seat] of seats.entries()) {
    // 反應按鈕和輪次燈同時存在時，排除其他座位牌河旁的綠色特效。
    if (reactingTo && seat !== reactingTo) continue;
    let tiles = rivers[seat];
    if (!tiles?.length || tiles.length > 18) continue;
    while (tiles.length > 1 && !tiles.at(-1).code && !identify(img, bounds(i, tiles), i, model)) tiles = tiles.slice(0, -1);
    const rect = bounds(i, tiles);
    const {arrow, glow} = marker(img, rect);
    const code = tiles.at(-1).code ?? identify(img, rect, i, model);
    if (arrow >= 20 || glow >= (reactingTo ? 30 : 60) || (arrow >= 10 && glow >= 20)) candidates.push({ seat, code, index: tiles.length - 1 });
  }
  return candidates.length === 1 && candidates[0].code ? candidates[0] : null;
}

export function readLast(img, rivers, model = []) {
  const last = locateLast(img, rivers, model);
  return last && { seat: last.seat, code: last.code };
}
