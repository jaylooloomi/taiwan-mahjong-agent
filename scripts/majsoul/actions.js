// 雀魂繁中網頁版的操作區。只描述當下可見控制項，不送出操作。
import { existsSync } from 'node:fs';
import { loadPng } from './png.js';
const patches = {
  skip: [588, 668, 77, 40], action: [447, 661, 80, 52],
  cancel: [679, 681, 49, 46], time: [690, 663, 74, 54],
  bank: [765, 679, 64, 37], hints: [385, 618, 165, 84], single: [403, 618, 113, 84], furiten: [438, 605, 42, 15],
  banner: [443, 303, 52, 40], result: [806, 666, 85, 75],
  scores: [354, 402, 146, 37], abort: [366, 467, 192, 60],
  lobby: [574, 437, 194, 50], rewards: [270, 387, 240, 70],
  final: [802, 749, 119, 50], confirm: [824, 760, 61, 32],
  waiting: [773, 766, 115, 34], help: [821, 313, 31, 32],
};

function sample(img, key, dx = 0) {
  const [x, y, w, h] = patches[key];
  const out = [];
  const timer = key === 'time' || key === 'bank';
  for (let j = y; j < y + h; j += 2) {
    for (let i = x + dx; i < x + dx + w; i += 2) {
      const p = (j * img.width + i) * 4;
      const r = img.data[p], g = img.data[p + 1], b = img.data[p + 2];
      if (timer) out.push(r > 172 && g > 127 ? (b > 169 ? 255 : 128) : 0);
      else out.push(r, g, b);
    }
  }
  return Uint8Array.from(out);
}

export function trainActions(load) {
  const groups = {
    skip: [[21, 'pass']], action: [[21, 'chow'], [112, 'pong'], [262, 'win'], [331, 'ready'], [844, 'kong']],
    cancel: [[334, 'cancel']], hints: [[79, '3m 6m'], [830, '8m F'], [1504, '1m S']], single: [[1623, '1m']], furiten: [[1623, true]], help: [[21, 'table']],
    result: [[271, 'result']], scores: [[278, 'scores'], [1401, 'scores']],
    banner: [[1661, 'final']], final: [[1660, 'final']], rewards: [[1667, 'rewards']],
    lobby: [[1696, 'lobby']], abort: [[886, 'fourKongs']],
    confirm: [[271, 'continue']], waiting: [[1401, 'waiting']],
    time: [24, 23, 22, 21, 27, 500, 499, 284].map((i, n) => [i, n + 1]),
    bank: [262, 731, 241, 210, 178, 27, 21, 648, 590, 920, 1470, 284]
      .map((i, n) => [i, [6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 19, 20][n]]),
  };
  for (let i = 0; i < 20; i++) groups.time.push([1169 + i, i - 20]);
  groups.time.push([334, 1]);
  const model = {};
  for (const [key, list] of Object.entries(groups)) {
    model[key] = list.map(([i, label]) => [label, sample(load(i), key)]);
  }
  const video = { ...model, action: [...model.action], skip: [...model.skip], cancel: [...model.cancel] };
  for (const [folder, refs] of [
    ['BV1BUwcz4EkU-20270102-050736-529155', [[3500,'win'],[104500,'chow'],[106000,'chow'],[144000,'cancel']]],
    ['BV1d9UNBhEWN-20270102-050736-530597', [[125000,'ready'],[199000,'pong']]],
  ]) for (const [ms, label] of refs) {
    const path = 'output/majsoul-video/'+folder+'/review/'+String(ms).padStart(10,'0')+'ms.png';
    if (!existsSync(path)) continue;
    const img = loadPng(path);
    if (label === 'cancel') video.cancel.push([true,sample(img,'cancel')]);
    else {
      video.action.push([label,sample(img,'action')]);
      video.skip.push(['pass',sample(img,'skip')]);
    }
  }
  model.video = video;
  return model;
}

function match(img, model, key, threshold, dx = 0) {
  const pixels = sample(img, key, dx);
  let found = null, best = threshold * pixels.length;
  for (const [label, ref] of model[key]) {
    let error = 0;
    for (let i = 0; i < pixels.length && error < best; i++) error += Math.abs(pixels[i] - ref[i]);
    if (error < best) { best = error; found = label; }
  }
  return found;
}

function toggles(img) {
  const state = {};
  for (const [i, key] of ['autoSort', 'autoWin', 'noCall', 'autoDrop'].entries()) {
    let green = 0, grey = 0;
    for (let y = 547 + i * 31; y < 569 + i * 31; y++) for (let x = 10; x <= 31; x++) {
      const p = (y * img.width + x) * 4;
      const [r, g, b] = img.data.subarray(p, p + 3);
      if (g > 140 && g > b + 36 && g > r + 36) green++;
      if (b > 135 && b > r + 20 && b > g) grey++;
    }
    state[key] = green > 25 ? true : grey > 25 ? false : null;
  }
  return state;
}

export function readActions(img, model) {
  if (img.video && model.video) model = model.video;
  const result = { phase: 'unknown', buttons: [], timer: null, toggles: null };
  if (img.width !== 929 || img.height !== 1022) return result;
  const find = (key, limit, dx) => match(img, model, key, limit, dx);
  const add = (type, x, y) => result.buttons.push({ type, x, y });
  const end = phase => ({ ...result, phase });
  if (img.video) {
    let gold = 0;
    for (let y=665; y<695; y+=2) for (let x=370; x<790; x+=2) {
      const p = (y*img.width+x)*4;
      if (img.data[p]>175 && img.data[p+2]<90) gold++;
    }
    if (gold>350) return end('replay');
  }
  // 「我回來了」金色按鈕和離開對話框兩側的橘色邊線。
  const gold = (x,y) => {
    const p = (y * img.width + x) * 4;
    return img.data[p] > 190 && img.data[p+1] > 125 && img.data[p+2] < 165;
  };
  if (gold(408,630) && gold(523,630) && gold(270,504) && gold(662,504)) {
    add('resume', 466, 630);
    return end('away');
  }
  if (find('lobby', 15)) return end('lobby');
  if (find('rewards', 15)) return end('rewards');
  if (find('final', 12)) { add('confirm', 861, 772); return end('final'); }
  if (find('banner', 10)) return end('final');
  if (find('result', 16)) {
    if (find('confirm', 13)) add('continue', 852, 776);
    return end('result');
  }
  if (find('scores', 14)) return { ...end('scores'), waiting: !!find('waiting', 12) };
  if (find('abort', 13)) return end('fourKongs');
  if (!find('help', img.video ? 25 : 15)) return result;
  result.toggles = toggles(img);
  const t = find('time', 9);
  if (t !== null) result.timer = { seconds: Math.abs(t), usingReserve: t < 0, reserve: t < 0 ? 0 : find('bank', 6) };
  if (find('cancel', img.video ? 23 : 15)) {
    add('cancel', 703, 703);
    return end('readyDiscard');
  }
  if (find('skip', 21)) {
    const choice = find('action', 23);
    if (choice) add(choice, 488, 691);
    add('pass', 626, 691);
    if (!choice) return result;
    return end(choice === 'ready' ? 'turn' : ['kong', 'win'].includes(choice) ? choice : 'claim');
  }
  // A sliding or fading pass button must never be treated as a discard prompt.
  if (img.video) {
    let strokes = 0;
    for (let y=671; y<705; y++) for (let x=632; x<716; x++) {
      const p = (y*img.width+x)*4;
      if (img.data[p]>112 && Math.abs(img.data[p]-img.data[p+1])<25 &&
          Math.abs(img.data[p]-img.data[p+2])<30) strokes++;
    }
    if (strokes > 80) return result;
  }
  if (!t && img.video) {
    // 動作入場動畫和數字倒數是獨立圖層。看見倒數也不能把尚未展開的按鈕當作出牌。
    const time = sample(img,'time');
    if (time.filter(v => v).length > 55) {
      const ink = sample(img,'action');
      let bright = 0;
      for (let j=0; j<ink.length; j+=3) if (ink[j]>150 && ink[j+1]>140) bright++;
      return bright > 15 ? result : end('discard');
    }
  }
  if (!t) return end('idle');
  const waits = find('hints', 8) ?? find('single', 8);
  if (waits) {
    // 每一張候選牌下方都顯示橘底「無役」才標記。灰藍色為張數。
    const codes = waits.split(' ');
    const noYaku = codes.every((_, i) => {
      const center = 464 + (i - (codes.length - 1) / 2) * 58;
      let orange = 0;
      for (let y = 687; y < 697; y++) for (let x = center - 15; x < center + 15; x++) {
        const p = (y * img.width + x) * 4;
        if (img.data[p] - img.data[p + 2] > 90) orange++;
      }
      return orange > 90;
    });
    result.waitHint = { codes, noYaku, furiten: !!find('furiten', 12) };
    return end('discard');
  }
  // 未見過的動作、二段選擇及遮罩都不視作一般出牌。
  let ink = 0;
  for (let y = 671; y < 708; y += 2) for (let x = 300; x < 675; x += 2) {
    const p = (y * img.width + x) * 4;
    if (img.data[p] > 157 || img.data[p + 1] > 156) ink++;
  }
  return ink > 80 ? result : end('discard');
}
