// 雀魂四人桌，Chrome 929 × 1022。樣本只保存面板的特徵，沒有帳號或頭像。
import { existsSync } from 'node:fs';
import { loadPng } from './png.js';
const seats = ['self', 'right', 'opposite', 'left'];
const bySeat = fn => Object.fromEntries(seats.map((s, i) => [s, fn(i)]));
const winds = ['E', 'S', 'W', 'N'];
const scoreBoxes = [[444, 522, 41, 11], [500, 482, 14, 29], [445, 465, 38, 10], [417, 484, 14, 29]];
const windBoxes = [[388, 534, 21, 15], [519, 534, 21, 15], [515, 449, 22, 14], [394, 449, 22, 14]];
const turnLights = [[464, 538], [521, 498], [464, 459], [409, 498]];

function pixels(img, [x, y, w, h], channel) {
  const result = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    result[j * w + i] = img.data[((y + j) * img.width + x + i) * 4 + channel];
  }
  return result;
}

function match(img, { box, channel, samples, limit }) {
  const [x,y,w,h] = box;
  const dx = img.video ? (x < 200 ? -2 : x < 410 ? -1 : x > 510 ? 1 : 0) : 0;
  if (img.video && (x < 200 || x >= 445 && x < 485 && y >= 482)) {
    const scores = new Map();
    for (let i=x<200?-3:-1; i<=(x<200?0:2); i++) for (let j=-1; j<=1; j++) {
      const patch = pixels(img,[x+i,y+j,w,h],channel);
      for (const [value, ref] of samples) {
        let sum = 0;
        for (let k=0; k<patch.length; k++) sum += (patch[k]-ref[k])**2;
        scores.set(value, Math.min(scores.get(value) ?? Infinity, Math.sqrt(sum / patch.length)));
      }
    }
    const [[value, best], [, next] = [null, Infinity]] = [...scores].sort((a,b) => a[1]-b[1]);
    return best < limit * 1.75 && next-best > 1.5 ? value : null;
  }
  const actual = pixels(img, [x+dx,y,w,h], channel);
  let best = Infinity, second = Infinity, answer = null;
  for (const [value, ref] of samples) {
    let sum = 0;
    for (let i = 0; i < actual.length; i++) sum += (actual[i] - ref[i]) ** 2;
    const error = Math.sqrt(sum / actual.length);
    if (error < best) {
      second = best;
      best = error;
      answer = value;
    } else second = Math.min(second, error);
  }
  return best < limit * (img.video ? 1.65 : 1) && second - best > 3 ? answer : null;
}

export function trainStatus(load) {
  const cache = new Map();
  function templates(box, channel, limit, refs) {
    const samples = refs.map(([value, index]) => {
      if (!cache.has(index)) cache.set(index, load(index));
      return [value, pixels(cache.get(index), box, channel)];
    });
    return { box, channel, limit, samples };
  }
  const digits = indices => indices.map((frame, digit) => [digit, frame]);
  const rounds = [[1, 0], [2, 310], [3, 1170], [4, 1450]];
  // 局數和場風分開比對，讓南場沿用東場的數字樣本。
  const roundWind = templates([445,482,14,15], 1, 16, [['E',0]]);
  const south = 'output/majsoul/2027-01-01T19-43-56.794Z/2027-01-01T19-59-17.907Z.png';
  if (existsSync(south)) roundWind.samples.push(['S', pixels(loadPng(south), roundWind.box, 1)]);
  const glyphs = [];
  // 莊家配完牌通常已餘 69。缺少 70 的實拍，只在個位是 0 時接受移位的 7。
  const tens = templates([462, 502, 10, 11], 1, 20, digits([860, 820, 210, 180, 100, 55, 0]));
  tens.samples.push([7, pixels(cache.get(60) ?? load(60), [473, 502, 10, 11], 1)]);
  const deposits = templates([56, 361, 14, 18], 1, 22, digits([0, 400]));
  const videoTens = { ...tens, samples: [...tens.samples] };
  const ones = templates([473, 502, 11, 11], 1, 20, digits([50, 45, 40, 35, 30, 20, 10, 60, 0, 55]));
  const videoOnes = { ...ones, samples: [...ones.samples] };
  // Normalization changes thin strokes in both digit positions. Sample each
  // digit once per position without changing the native capture templates.
  const seenTens = new Set(), seenOnes = new Set();
  for (const [frame, count] of [[5,68],[38,59],[104,45],[167,32],[187,27],[219,19],
    [200,24],[23,63],[176,30],[64,56],[169,31]]) {
    const file = 'output/practice-1798877186817/'+frame+'.png';
    if (!existsSync(file)) continue;
    const img = loadPng(file);
    for (const [target, seen, digit] of [[videoTens, seenTens, Math.floor(count/10)], [videoOnes, seenOnes, count%10]]) {
      if (seen.has(digit)) continue;
      target.samples.push([digit, pixels(img, target.box, 1)]);
      seen.add(digit);
    }
  }
  // The wall displays a leading zero below ten tiles (08).
  const leadingZero = 'output/practice-1798877726558/37.png';
  if (existsSync(leadingZero)) videoTens.samples.push([0, pixels(loadPng(leadingZero), tens.box, 1)]);
  const videoDeposits = { ...deposits, samples: [...deposits.samples] };
  const folder = 'output/majsoul-video/BV1BUwcz4EkU-20270102-050736-529155/review/';
  if (existsSync(folder+'0000169500ms.png')) {
    videoDeposits.samples.push([2,pixels(loadPng(folder+'0000169500ms.png'),[54,361,14,18],1)]);
  }
  if (existsSync(folder+'0000091000ms.png')) {
    videoTens.samples.push([5,pixels(loadPng(folder+'0000091000ms.png'),tens.box,1)]);
  }
  // Video-only score crops. Each seat must match independently, even in sanma.
  const videoScores = scoreBoxes.map(box => ({ box, channel:0, limit:10, samples:[] }));
  // Independently labeled, normalized practice crops. Keep these separate from
  // the native-size templates, and deduplicate scores before margin checks.
  const practiceGlyphs=[];
  for(const [file,values] of [
    ['1798873928058/0',[24000,24000,28000,24000]],
    ['1798874543464/3',[25000,25000,25000,25000]],
    ['1798874872384/64',[25000,22000,26000,26000]],
    ['1798875026605/239',[25000,22000,26000,25000]],
    ['1798875301579/224',[25000,25000,24000,25000]],
    ['1798876216244/138',[23500,25500,23500,26500]],
    ['1798876216244/335',[22200,27800,23500,26500]],
    ['1798876216244/514',[22200,27800,22500,26500]],
    ['1798876216244/602',[21200,26800,25500,25500]],
    ['1798877843354/18',[24000,24000,24000,28000]],
  ]) {
    const path='output/practice-'+file+'.png';
    if(!existsSync(path)) continue;
    const img=loadPng(path);
    values.forEach((value,i)=>{
      const samples=videoScores[i].samples;
      if(!samples.some(([n])=>n===value)) samples.push([value,pixels(img,scoreBoxes[i],0)]);
      Array.from(String(value),Number).forEach((digit,j)=>practiceGlyphs.push([digit,glyph(img,i,j)]));
    });
  }
  const clips = 'BV1yVDjBLEv7-20270102-050816-778317';
  const southClip = 'BV1pv411C7rq-20270102-050736-504845';
  for (const [dir,time,labels] of [
    [clips,36000,[13000,25000,34300,27700]],
    [clips,0,[35000,35000,35000]],
    ['BV1Ph411o7W8-20270102-050838-774628',10000,[43000,31000,31000]],
    [southClip,47000,[12400,50800,41800]],
    [southClip,86000,[11400]],
  ]) {
    const path = 'output/majsoul-video/'+dir+'/review/'+String(time).padStart(10,'0')+'ms.png';
    if (!existsSync(path)) continue;
    const frame = loadPng(path);
    labels.forEach((label,i) => videoScores[i].samples.push([label,pixels(frame,scoreBoxes[i],0)]));
  }
  return {
    glyphs, videoScores, practiceGlyphs,
    // 數字位置有半像素差，十位與個位各自建樣。
    tens, videoTens, videoDeposits,
    ones, videoOnes,
    roundWind, round: templates([459, 482, 26, 15], 1, 16, rounds),
    winds: windBoxes.map(box => templates(box, 1, 18, rounds)),
    deposits,
    honba: templates([124, 361, 14, 18], 1, 22, digits([0, 520, 940])),
    // 點數依方向分開讀取，未見過的數值回報未知。
    points: [
      [[25000, 0], [28000, 310], [27000, 400], [30900, 520], [29900, 1000], [27300, 1170], [22100, 1450]],
      [[25000, 0], [23000, 310], [20100, 520], [23700, 1170]],
      [[25000, 0], [24000, 310]],
      [[25000, 0], [30200, 1450]],
    ].map((list, i) => {
      const spec = templates(scoreBoxes[i], 0, 14, list);
      for (const [value, index] of list) {
        Array.from(String(value), Number).forEach((digit, j) => {
          const ref = glyph(cache.get(index), i, j);
          glyphs.push([digit, ref]);
          // 首場沒有出現 6，以旋轉的 9 做候選，需再核對全桌總分。
          if (digit === 9) glyphs.push([6, [...ref].reverse()]);
        });
      }
      return spec;
    }),
  };
}

// 側面棒由透視投影形成斜線，尋找穿過中央紅點、上下都是白色的長條。
function sideStick(img, start) {
  for (let x = start; x < start + 13; x++) for (let y = 491; y <= 503; y++) {
    const p = (y * img.width + x) * 4;
    if (img.data[p] < 200 || img.data[p + 1] > 140 || img.data[p + 2] > 140) continue;
    for (const skew of [-1, 0, 1]) {
      let white = 0;
      for (let dy = -19; dy <= 19; dy++) {
        if (Math.abs(dy) < 4) continue;
        const q = p + (dy * img.width + Math.round(skew * dy / 15)) * 4;
        if (Math.min(img.data[q], img.data[q + 1], img.data[q + 2]) > 205) white++;
      }
      if (white >= 29) return true;
    }
  }
  return null;
}

function readRiichi(img, deposits) {
  if (deposits === 0) return bySeat(() => false);
  // 立直棒可能是上局流局留下。只有在本人座位外側看到白棒才算宣告。
  const result = bySeat(() => null);
  for (const [seat, y] of [['self', 545], ['opposite', 452]]) {
    const white = pixels(img, [438, y, 50, 1], 2).filter(v => v > 210).length;
    if (white >= 38) result[seat] = true;
    else if (white < 4) result[seat] = false;
  }
  result.left = sideStick(img, 390);
  result.right = sideStick(img, 526);
  const count = Object.values(result).filter(Boolean).length;
  if (deposits !== null && count > deposits) return bySeat(() => null);
  if (count === deposits) return bySeat(i => !!result[seats[i]]);
  return result;
}

function blankSeat(img, box) {
  const data = pixels(img,box,0);
  let sum = 0, squared = 0;
  for (const v of data) { sum += v; squared += v*v; }
  return squared/data.length - (sum/data.length)**2 < 12**2;
}

export function readStatus(img, model) {
  if (img.width !== 929 || img.height !== 1022) return { unknown: 'layout' };
  const read = spec => match(img, spec);
  const handNumber = read(model.round), roundWind = read(model.roundWind);
  if (handNumber === null || roundWind === null) return { unknown: 'table' };
  const tens = read(img.video ? model.videoTens : model.tens), ones = read(img.video ? model.videoOnes ?? model.ones : model.ones);
  const deposits = read(img.video ? model.videoDeposits : model.deposits), honba = read(model.honba);
  const three = img.video && blankSeat(img, scoreBoxes[3]) && blankSeat(img, windBoxes[3]) &&
      scoreBoxes.slice(0,3).every(box => !blankSeat(img,box));
  const score = i => (img.video ? read(model.videoScores[i]) : null) ??
    (img.video && !three ? readScore(img,i,model.practiceGlyphs) : null) ??
    read(model.points[i]) ?? readScore(img, i, model.glyphs);
  if (three) {
    const wall = tens === null || ones === null ? null : tens*10+ones;
    const points = Object.fromEntries(seats.slice(0,3).map((s,i) => [s,score(i)]));
    const values = Object.values(points);
    const pointsValid = deposits !== null && !values.includes(null) &&
      values.reduce((a,b)=>a+b,0) + 1000*deposits === 105000;
    return { unknown:'threePlayer', players:3, roundWind, handNumber, deposits, honba, points, pointsValid,
      remaining: wall !== null && wall <= 55 ? wall : null };
  }
  const points = bySeat(score);
  if (deposits !== null && Object.values(points).includes(null)) {
    resolveScores(img, points, model.glyphs, 100000 - deposits * 1000);
  }
  const total = Object.values(points).reduce((n, p) => n + p, 0);
  const pointsValid = deposits !== null && !Object.values(points).includes(null) && total + deposits * 1000 === 100000;
  const lights = turnLights.map(([x, y], i) => {
    // 輪次燈會呼吸變暗，五個取樣點需至少四個同時呈橘黃。
    return [-8, -4, 0, 4, 8].filter(d => {
      const p = ((y + (i % 2 ? d : 0)) * img.width + x + (i % 2 ? 0 : d)) * 4;
      return img.data[p] - img.data[p + 2] > 18 && img.data[p + 1] > 118 && img.data[p + 2] < 150;
    }).length >= 4;
  });
  const turn = lights.filter(Boolean).length === 1 ? seats[lights.indexOf(true)] : null;
  const seatWinds = bySeat(i => {
    const windSample = read(model.winds[i]);
    return windSample == null ? null : winds[(6 - windSample + i) % 4];
  });
  if (img.video) {
    const candidates = Object.values(seatWinds).map((v,i) => v && (winds.indexOf(v)+4-i)%4)
      .filter(v => v !== null);
    if (candidates.length >= 2 && new Set(candidates).size === 1) {
      seats.forEach((seat,i) => { seatWinds[seat] = winds[(candidates[0]+i)%4]; });
    } else if (seatWinds.self===null) {
      // Four-player practice marks East with a solid red wind plate.
      const dealer=windBoxes.map(([x,y])=>{
        let red=0;
        for(let j=y;j<y+14;j++) for(let i=x;i<x+21;i++) {
          const p=(j*img.width+i)*4;
          if(img.data[p]>110 && img.data[p]-img.data[p+1]>75) red++;
        }
        return red>95;
      });
      const self=(4-dealer.indexOf(true))%4;
      if(dealer.filter(Boolean).length===1 && candidates.every(n=>n===self))
        seats.forEach((seat,i)=>{seatWinds[seat]=winds[(self+i)%4];});
    }
  }
  return {
    roundWind, handNumber, winds: seatWinds, seatWind: seatWinds.self,
    remaining: tens === null || ones === null || tens * 10 + ones > 70 ? null : tens * 10 + ones,
    points, pointsValid, honba, deposits, turn, riichi: readRiichi(img, deposits),
  };
}
// 依各座位的讀字方向把五位點數展開成同一尺寸，容許不同位置的小數像素偏移。
const glyphGeometry = [
  [445.6, 521.8, 7.65, 10],
  [499.9, 509.2, 5.16, 13.6],
  [482.4, 474, 7.38, 8.6],
  [430.8, 485.4, 5.16, 13.6],
];
function glyph(img, seat, index) {
  const [x, y, advance, height] = glyphGeometry[seat];
  const out = [];
  for (let j = 0; j < 10; j++) for (let i = 0; i < 7; i++) {
    const u = advance * (index + (i + 0.5) / 7), v = height * (j + 0.5) / 10;
    const px = x + [u, v, -u, -v][seat] - 0.5;
    const py = y + [v, -u, -v, u][seat] - 0.5;
    const fx = Math.floor(px), fy = Math.floor(py), dx = px - fx, dy = py - fy;
    const p = (fy * img.width + fx) * 4, q = p + img.width * 4;
    out.push((1 - dy) * (img.data[p] * (1 - dx) + img.data[p + 4] * dx)
      + dy * (img.data[q] * (1 - dx) + img.data[q + 4] * dx));
  }
  return out;
}

function candidates(img, seat, samples, relaxed) {
  let scores = [0];
  for (let i = 0; i < 5; i++) {
    const patch = glyph(img, seat, i);
    const errors = Array(10).fill(Infinity);
    for (const [value, ref] of samples) {
      let sum = 0;
      for (let j = 0; j < patch.length; j++) sum += (patch[j] - ref[j]) ** 2;
      errors[value] = Math.min(errors[value], Math.sqrt(sum / patch.length));
    }
    const best = Math.min(...errors);
    // 異方向的字形受透視與取樣位置影響。只允許前三位保留相近候選。
    const soft = relaxed && i < 3;
    if (best > (soft ? 46 : 33)) return [];
    const choices = errors.flatMap((error, d) =>
      error < best + (soft ? 6 : 3) && error <= 46 ? [d] : []);
    if (!soft && choices.length !== 1) return [];
    scores = scores.flatMap(n => choices.map(d => n * 10 + d));
  }
  return scores.filter(n => n >= 10000 && n % 100 === 0);
}

export function readScore(img, seat, samples) {
  return candidates(img, seat, samples, false)[0] ?? null;
}

// 僅當四家字形候選中恰有一組符合總點數與供託，才補上未確認的分數。
function resolveScores(img, points, samples, target) {
  const options = seats.map((s, i) => points[s] === null ? candidates(img, i, samples, true) : [points[s]]);
  if (options.reduce((size, a) => size * a.length, 1) > 4096 || options.some(a => !a.length)) return;
  let found;
  for (const a of options[0]) for (const b of options[1]) {
    for (const c of options[2]) for (const d of options[3]) {
      if (a + b + c + d !== target) continue;
      if (found) return;
      found = [a, b, c, d];
    }
  }
  if (found) Object.assign(points, bySeat(i => found[i]));
}
