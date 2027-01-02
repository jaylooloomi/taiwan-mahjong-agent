/** 雀魂離線樣本。各家的牌河依出牌順序，* 表示宣告立直的橫牌。 */
import { projectRiver } from './faces.js';
import { existsSync } from 'node:fs';
import { loadPng } from './png.js';

// 第二場補充不同方位的字牌、赤五與立直橫牌。只採樣牌面，不依回放時間判讀。
const extra = [
  ['17-11.720', 'N F C 4m 5s 9m 5m W 6p 8p 1p 3p W', 'N P C 6s 9p 1m P 7s 1s 1m 8m 3s',
    '2s 9m 5m C 3s 9s N 1s 1s 2s N', '2s 1m F 3p W 9m 9m P 2p 5s 6p 0s 9s 1p'],
  ['19-02.209', 'E E 2m', 'S C 9p', '9s 1m 8m', 'W 9s 2p 7s'],
  ['25-22.706', 'P 4m E 8s 2p 9m 9p C 4s', 'P N W W S 1p 1s 6m',
    '1s 3m 8p W S 3m 6s 8m E', '3m 2p 7s 2m S P 1p N 3p'],
  ['27-53.505', 'F 2s 9s *7s 3p', 'N F 1m P 2s S', '1m 4m 4m 7s 1p 1s', '9m F 1p 1s 2s 1s 2m'],
  ['31-02.062', 'P F 9s 6s 3p 1s 1p', 'S 7p 1s 7m 9m S 2p',
    'N 1m 2s 9p 3s 4p 8p 8s', 'P 9p 2m 1p 1m 1p 2m'],
];
const fourth = [
  ['19-48-31.814', 'F 9p 2p 3m 1s P 2m 8m S 8s 2p', '1p N 4p 6m 1m 1m 3p 9m E F C N',
    'E F W E 1p 9p E C P W S 9m', '6m 6m 8s 5s N 7m S 4s S 4m P C 9s'],
  ['19-51-39.066', 'W F 1p P 9p 9p P *4s', '1m 1p 2p 9m 2p E 1s 4m',
    '2p 6s 3s 2s 2s 9p 7s 3s 2s', 'W 8m 2s S 8s 9s 5s 5s'],
  ['19-54-01.153', 'W 4s E', '1m 3m 4s 3s C', 'F 1s S', 'W S 3s 5s'],
  ['19-58-12.454', 'W N 1m F 9s C 9s 9p P 9m', '9p 9s W P N 2p 6s W S 3s',
    'E 7m 7p 0s 5m S 7p 2s N', 'N 2s 6m F 5s 4m 8p 7s 9s 4m'],
  ['20-02-53.922', 'F 2m 1s 1s 6s 3p 1s 8m 6s 3s 7s P', 'W 3s 9s 6s 3m F 8s C 2s 4m 6p',
    'W F S 9p 1p P 8s S N 5p 4p', 'E E 1p 9s N N 8m W 3m 3p 1s 8s 6m'],
  ['20-07-07.236', 'N 9m 3m N 3s 9p P 6m 4m 9p', '1m 9m 2p 5p 1m 6p W 9m F',
    'E P 1m 9m W 2s 7s F F 3p', '3m 6s 5m 7m 9p 7p 3p 2m 4m F E 3p'],
];
const annotations = [
  [242, 'P E W C 9m 7m 1p 9m 6s E 6s', 'S P F 1p 9p 9s 9s W 8p N 1m C',
    'F E 1m 1p 4p 2s 5m N 9p 2m *7s 7s', 'P 5s W 1s 1p 6s 8s 9s F 5p 9p C 3s'],
  [470, 'E 1m *9s S 5m 3m 9s', '1p 8s N C S 8m 2m 6s 1s',
    '1s W E 9m 2m 9s 4m 2s 3p 6s', '3p 1m 6m 3m 8p 9p 8m 6m 1p 3m W'],
  [859, 'S 1m W 5s 3p 4p 0p 7p 3m 1m 0s E 3m 3m 3p', '1p 1p 9m N 6p 1m 8s 4m 8s W E 9p 9m 4p',
    '9s 9s N W 3s 4s 5m 2p 1p 5p 4s 6p 7p 9m', 'S 6s 9m 2s 6m 3s 5s 6p 6s 7p 4m 4p 3m N W 4m'],
  [1130, 'E 1p *3m 8s 3p 1s 4p 9s S 5p 5m 8s', '1s 9s P E 7p S 9p 7m 9m N',
    '3m E S N 4m 1s 3p 8p 7p 6m 6p 5p 6p N', '9p 1s 9s 3s 6s F 4p S 3p F 9m C N'],
  [1378, 'C E W 2m F 8s 2s', '8m S F C S 2p 8p 2m',
    'N S N F 8m 3m 5m N', '1p 9p 8p 6m W 3m W 7m 9p'],
  [1637, '1p 6s P 8s 3m 8m 4m 9s 1p 4s 2p 5m 1m', 'N 2p 9m 2s P 9m 5s 6p W 2m C 4p 2p 7s',
    'W 9p 3s C 4p N 5m W 9m 8m 6p 6p 8m 1p 5p', '1s 9s N 5s 7p 2m 9s 7p P 6m F 9s'],
];

const seats = ['self', 'right', 'opposite', 'left'];

// 畫面透視讓近側的牌較大。立直當列從橫牌起，後續直牌會平移。
export function box(seat, i, sideways, shift) {
  const j = i % 6, k = Math.floor(i / 6);
  if (seat === 0) return [
    Math.round([134, 131, 128][k] + [29.7, 30.4, 31.3][k] * j + shift),
    191 + 31 * k + (sideways ? 5 : 0), sideways ? 38 : 28, sideways ? 21 : 26,
  ];
  if (seat === 2) return [
    Math.round([277, 276, 275][k] - [26, 25, 24][k] * j - shift - (sideways ? 9 : 0)),
    [46, 25, 4][k], sideways ? 32 : 24, sideways ? 17 : 20,
  ];
  const left = seat === 3, t = left ? j : 5 - j;
  const dx = 35 * k + 1.65 * t + k * 1.25 * (t - 3);
  const x = Math.round(left ? 102 - dx : 311 + dx), y = [70, 87, 106, 125, 144, 165][t] + (left ? shift : -shift);
  const w = 32 + (t >> 1), h = 16 + Math.floor(t / 3);
  return sideways ? [x + 5, y - (left ? 0 : 8), w - 10, h + 8] : [x, y, w, h];
}

// 把四個方向的牌面轉正，再依照牌面比例分區平均。保留色彩以區分赤五。
function upright(img, [x,y,w,h], orientation) {
  const sums = new Float64Array(8 * 10 * 3), counts = new Uint8Array(8 * 10);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = (i + 0.5) / w, v = (j + 0.5) / h;
    const a = orientation === 0 ? u : orientation === 1 ? 1 - v : orientation === 2 ? 1 - u : v;
    const b = orientation === 0 ? v : orientation === 1 ? u : orientation === 2 ? 1 - v : 1 - u;
    const bin = Math.floor(a * 8) + Math.floor(b * 10) * 8;
    const p = 4 * ((365 + y + j) * img.width + 240 + x + i);
    counts[bin]++;
    for (let c = 0; c < 3; c++) sums[bin * 3 + c] += img.data[p + c];
  }
  return Uint8Array.from(sums, (sum, i) => sum / counts[Math.floor(i / 3)]);
}

function patch(img, rect) {
  const [x, y, w, h] = rect;
  const out = new Uint8Array(10 * 8 * 3);
  let light = 0, p = 0, blue = 0;
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 10; i++) {
      const a = 4 * ((365 + y + Math.floor(j * h / 8)) * img.width + 240 + x + Math.floor(i * w / 10));
      const b = a + img.width * 4;
      for (let c = 0; c < 3; c++) {
        const d = img.data;
        out[p++] = (d[a+c] + d[a+c+4] + d[b+c] + d[b+c+4]) >> 2;
      }
      if (out[p-3] > 122 && out[p-2] > 124 && out[p-1] > 120) light++;
      if (Math.abs(out[p-3]-137)<10 && Math.abs(out[p-2]-185)<10 && Math.abs(out[p-1]-216)<10) blue++;
    }
  }
  // 滑鼠選中同種牌時，牌底由 (223,223,221) 變成 (137,185,216)。
  if (blue >= 3) {
    for (let i=0; i<out.length; i+=3) {
      out[i] = Math.min(255, out[i]*223/137);
      out[i+1] = Math.min(255, out[i+1]*223/185);
    }
    if (light >= 14) return out;
  }
  return light >= 28 ? out : null;
}

export function trainRivers(load) {
  const shared = [];
  const model = seats.map(() => ({ normal: [], side: [], shared }));
  const sources = [
    ...annotations,
    ...extra.map(([time, ...labels]) => ['output/majsoul/2027-01-01T18-10-06.433Z/2027-01-01T18-' + time + 'Z.png', ...labels]),
    ...fourth.map(([time, ...labels]) => ['output/majsoul/2027-01-01T19-43-56.794Z/2027-01-01T' + time + 'Z.png', ...labels]),
  ];
  for (const [index, ...labels] of sources) {
    if (typeof index === 'string' && !existsSync(index)) continue;
    const img = typeof index === 'string' ? loadPng(index) : load(index);
    labels.forEach((line, seat) => {
      let shift = 0;
      line.split(' ').forEach((word, i) => {
        if (!(i % 6)) shift = 0;
        const side = word.startsWith('*');
        const rect = box(seat, i, side, shift);
        const pixels = patch(img, rect);
        if (!pixels) throw new Error('牌河樣本不符 ' + [index, seat, i].join('/'));
        model[seat][side ? 'side' : 'normal'].push({ code: word.replace('*', ''), pixels });
        shared.push({ code: word.replace('*', ''), seat, pixels: upright(img, rect, (seat + Number(side)) % 4) });
        if (side) shift = seat === 0 ? 10 : 9;
      });
    });
  }
  // 本場沒打出赤五萬，用同一場未被特效遮住的手牌補足。
  const red = load(648);
  shared.push({ code: '0m', seat: -1, pixels: upright(red, [201 - 240, 748 - 365, 44, 62], 0) });
  const late = load(867);
  for (const [seat, i, code] of [[1,14,'S'], [2,14,'3p'], [3,16,'6p']]) {
    model[seat].normal.push({ code, pixels: patch(late, box(seat, i, false, 0)) });
  }
  // 吃走前短暫出現的牌與後段新棄牌，只取指定格，其他位置可能有動畫。
  for (const [time, ...tiles] of [
    ['19-58-22.792', [1,10,'4p']],
    ['20-01-22.182', [2,7,'5m']],
    ['20-03-07.255', [1,11,'2m'], [2,11,'8p'], [3,13,'4p']],
    ['20-07-21.976', [0,10,'1p'], [3,12,'2s']],
  ]) {
    const file = 'output/majsoul/2027-01-01T19-43-56.794Z/2027-01-01T' + time + 'Z.png';
    if (!existsSync(file)) continue;
    const img = loadPng(file);
    for (const [seat, i, code] of tiles) {
      const pixels = patch(img, box(seat, i, false, 0));
      if (pixels) model[seat].normal.push({ code, pixels });
    }
  }
  // 低畫質萬子及橫牌樣本。只在影片模式比對，不改動原本的桌面辨識。
  for (const seat of model) seat.video = { normal: [], side: [] };
  // Settled frames after passing. Keep the highlighted prompt for validation.
  let loaded, frame;
  for(const [file,seat,index,code,side=false] of [
    ['1798876086195/96',3,9,'8m'],['1798876086195/103',1,8,'0p'],
    ['1798876216244/172',3,2,'2m'],['1798876216244/505',3,14,'6s'],
    ['1798876216244/812',2,13,'8m'],
    ['1798876216244/505',0,5,'2m'],['1798876216244/812',0,1,'6m'],
    ['1798877186817/78',2,1,'2m'],
    ['1798877186817/221',0,8,'7s'],['1798877186817/221',1,11,'7s'],
    ['1798877186817/221',2,11,'7s'],
    ['1798877186817/266',2,12,'2s',true],['1798877186817/266',3,12,'7m'],
    ['1798877507285/158',2,5,'2m'],['1798877507285/158',2,1,'4m'],
    ['1798877507285/158',3,1,'5p'],['1798877507285/158',3,8,'6s'],
    ['1798877507285/217',1,9,'5s'],
    ['1798877726558/8',3,12,'9m'],['1798877726558/8',1,11,'8m'],
    ['1798877726558/8',3,0,'W'],['1798877726558/8',1,0,'9s'],
    ['1798877726558/8',0,11,'9s'],
    ['1798877726558/8',2,9,'8s'],['1798877726558/8',2,11,'9s'],
    ['1798877726558/50',3,13,'2m'],['1798877726558/50',3,14,'2s'],
    ['1798877726558/50',1,15,'9p'],['1798877726558/50',0,14,'6p'],
    ['1798877726558/50',1,16,'N'],['1798877726558/50',3,15,'E'],
    ['1798877726558/50',2,13,'3m'],['1798877726558/50',0,15,'4s'],
    ['1798877726558/59',1,17,'F'],['1798877726558/59',2,15,'6m'],
    ['1798877726558/59',3,16,'1m'],
    ['1798878155628/4',3,0,'S'],['1798878155628/4',3,4,'6p'],
    ['1798878155628/4',0,1,'E'],['1798878155628/4',1,3,'E'],
    ['1798878155628/11',0,7,'3s',true],
    ['1798878293550/77',0,4,'9s',true],
    ['1798878293550/171',0,6,'6m'],['1798878293550/171',0,10,'7m'],
    ['1798878293550/171',1,4,'8m'],['1798878293550/171',1,11,'3m'],
    ['1798878293550/171',1,7,'0p'],['1798878293550/171',1,13,'4s'],
    ['1798878293550/171',1,14,'0m'],['1798878293550/171',2,7,'8m'],
    ['1798878293550/171',3,12,'3p'],['1798878293550/171',3,13,'E'],
    ['1798878293550/342',0,4,'8m'],['1798878293550/342',2,1,'F'],
    ['1798878293550/342',1,2,'1m'],
    ['1798878293550/348',2,1,'F'],['1798878293550/351',0,7,'0m',true],
    ['1798878293550/463',0,7,'0m',true],
    ['1798878293550/463',1,10,'5s'],['1798878293550/463',1,11,'7p'],
    ['1798878293550/463',1,14,'1s'],['1798878293550/463',3,12,'4s'],
    ['1798878293550/463',3,13,'1m'],['1798878293550/463',3,14,'S'],
  ]) {
    const path='output/practice-'+file+'.png';
    if(!existsSync(path)) continue;
    if (loaded!==path) {
      frame=loadPng(path);
      loaded=path;
    }
    const pixels=patch(frame,box(seat,index,side,0));
    if(pixels) model[seat].video[side?'side':'normal'].push({code,pixels});
  }
  // Calibrated self discards from a normalized 1920x1050 practice window.
  for (const [file,...labels] of [
    ['1798874006267/221',[5,'2m'],[12,'3m'],[13,'7m']],
    ['1798875026605/79',[0,'8m']],
    // Visually checked against tile faces. The hand reader reported 2m
    // for the third discard, which actually has the two feet of 八.
    ['1798875301579/213',[0,'6m'],[2,'8m'],[11,'7p'],[13,'6s']],
    ['1798874742372/211',[4,'3m'],[10,'7m',true],[13,'8m'],[14,'6m'],[15,'3m']],
  ]) {
    const path = 'output/practice-'+file+'.png';
    if (!existsSync(path)) continue;
    const img = loadPng(path);
    for (const [i,code,side=false] of labels) {
      const pixels = patch(img,box(0,i,side,0));
      if (pixels) model[0].video[side?'side':'normal'].push({code,pixels});
    }
  }
  const gold = 'BV1BUwcz4EkU-20270102-050736-529155';
  const silver = 'BV1d9UNBhEWN-20270102-050736-530597';
  const replay = 'BV1pv411C7rq-20270102-050736-504845';
  for (const [dir, ms, ...labels] of [
    [gold,185000,[0,5,'9s'],[0,8,'*3m'],[1,9,'3m'],[1,10,'1m'],[1,11,'7m'],
      [2,2,'2m'],[2,4,'8m'],[2,9,'5m'],[2,10,'*2s'],[3,4,'6m'],[3,5,'9m'],[3,6,'1m']],
    [gold,267000,[0,0,'7m'],[3,1,'7m'],[3,3,'5m'],[3,4,'8m']],
    [gold,7500,[0,7,'*4m']],
    [silver,139000,[0,4,'8m'],[0,7,'*5s'],[2,6,'2m']],
    [silver,249500,[2,6,'1m'],[2,9,'5m'],[3,4,'6m']],
    [replay,95000,[0,0,'9m'],[0,4,'2s'],[0,6,'*9s'],[0,9,'6s',10],[1,9,'4s'],[1,10,'8s'],[2,10,'8s']],
    [replay,107000,[0,11,'6s',10],[1,11,'8s']],
    [gold,188000,[0,13,'8s'],[2,12,'7m'],[3,12,'9m'],[3,13,'2s']],
  ]) {
    const path = 'output/majsoul-video/'+dir+'/review/'+String(ms).padStart(10,'0')+'ms.png';
    if (!existsSync(path)) continue;
    const img = loadPng(path);
    for (const [seat,i,label,shift=0] of labels) {
      const side = label.startsWith('*');
      const pixels = patch(img,box(seat,i,side,shift));
      if (pixels) model[seat].video[side?'side':'normal'].push({code:label.replace('*',''),pixels});
    }
  }
  return model;
}

function match(samples, pixels, limit = 13, margin = 2, mask = null) {
  let best = Infinity, next = Infinity, code = null;
  if (pixels) for (const sample of samples) {
    let sum = 0;
    if (mask) {
      for(const i of mask) sum += Math.abs(sample.pixels[i]-pixels[i]);
    } else {
      for (let i = 0; i < pixels.length; i++) sum += Math.abs(sample.pixels[i] - pixels[i]);
    }
    const error = sum / (mask ? mask.length : pixels.length);
    if (error < best) {
      if (code !== sample.code) next = best;
      best = error;
      code = sample.code;
    } else if (code !== sample.code) next = Math.min(next, error);
  }
  return { error: best, margin: next - best, code: best < limit && next - best > margin ? code : null };
}

// The discard arrow may overlap the previous tile. Its glow is brighter
// than the white face. Ignore only small saturated regions, never whole rows.
function underGlow(model,pixels) {
  const visible=[];
  for(let i=0;i<pixels.length;i+=3) {
    if(Math.max(pixels[i],pixels[i+1],pixels[i+2])<239) visible.push(i,i+1,i+2);
  }
  if(visible.length<60*3 || visible.length>77*3) return null;
  const hit=match([...model.normal,...model.video.normal],pixels,10,4,visible);
  return hit.error<8 || hit.margin>10 ? hit.code : null;
}

// 交叉檢查時可傳入排除同一方位的樣本。
export const matchUpright = (samples, pixels) => match(samples, pixels, 17, 5);

// 斜桌的小數像素偏移會讓筆畫落入不同取樣格。只在鄰近位置的高信心結果一致時補讀。
function nearby(img, [x,y,w,h], seat, samples) {
  let label = null, votes = 0;
  for (let dx=-1; dx<=1; dx++) for (let dy=-1; dy<=1; dy++) {
    if (!dx && !dy) continue;
    const hit = matchUpright(samples, upright(img, [x+dx,y+dy,w,h], seat));
    if (!hit.code || hit.error > 14 || hit.margin < 7) continue;
    if (label && hit.code !== label) return null;
    label = hit.code;
    votes++;
  }
  return votes >= 2 ? label : null;
}

// 左右家的橫牌較窄又較高，牌面兩側應留空。不能只靠牌種判斷，尤其白板沒有花紋。
function narrow(img, [x, y, w, h]) {
  let outside = 0, inside = 0;
  for (let j = 2; j < h - 2; j++) {
    for (const i of [-3, 1, w - 2, w + 2]) {
      const p = ((365 + y + j) * img.width + 240 + x + i) * 4;
      if (img.data[p] > 140 && img.data[p+1] > 140 && img.data[p+2] > 140) {
        if (i < 0 || i >= w) outside++;
        else inside++;
      }
    }
  }
  return outside < h * 0.3 && inside > h;
}

// 影片壓縮會改變牌面底色。對齊筆畫後比較去均值的色彩，保留次佳牌種差距。
const centered = new WeakMap();
function strokes(pixels) {
  if (centered.has(pixels)) return centered.get(pixels);
  let mean = 0;
  for (const x of pixels) mean += x;
  mean /= pixels.length;
  const values = Float32Array.from(pixels, x => x - mean);
  let energy = 0;
  for (const x of values) energy += x*x;
  const result = { values, energy };
  centered.set(pixels, result);
  return result;
}
function compressedTile(img, [x,y,w,h], seat, samples) {
  const scores = new Map();
  for (let dx=-1; dx<=1; dx++) for (let dy=-1; dy<=1; dy++) {
    const p = strokes(upright(img, [x+dx,y+dy,w,h], seat));
    if (p.energy < 50000) continue;
    for (const { code, pixels } of samples) {
      const q = strokes(pixels);
      let dot = 0;
      for (let j=0; j<p.values.length; j++) dot += p.values[j]*q.values[j];
      const score = 2*dot/(p.energy+q.energy);
      if (score > (scores.get(code) ?? 0)) scores.set(code, score);
    }
  }
  const ranked = [...scores].sort((a,b) => b[1]-a[1]);
  if (ranked.length < 2) return null;
  const [[code, score], [,second]] = ranked;
  return score > 0.80 && score-second > 0.08 ? code : null;
}

// The shared red 萬 occupies half of each character tile. Compare only
// the dark numeral above it once the red seal has been verified.
function numeral(img, [x,y,w,h], seat, samples) {
  const candidates=new Map();
  for(let dx=-2;dx<=2;dx++) for(let dy=-1;dy<=1;dy++) {
    const p=upright(img,[x+dx,y+dy,w,h],seat);
    let red=0,dark=0;
    for(let i=0;i<240;i+=3) {
      if(i>=120 && p[i]-p[i+1]>40 && p[i]-p[i+2]>40) red++;
      if(i<120 && Math.max(p[i],p[i+1],p[i+2])<150) dark++;
    }
    if(red<7 || dark<3) continue;
    for(const {code,pixels} of samples) {
      if(!/^[1-9]m$/.test(code)) continue;
      let dot=0, energy=0;
      for(let i=3;i<120;i+=3) {
        if(i%24===0 || i%24===21) continue;
        const a=Math.max(0,215-p[i]), b=Math.max(0,215-pixels[i]);
        dot+=a*b;
        energy+=a*a+b*b;
      }
      const score=2*dot/(energy||1);
      if(score>(candidates.get(code)||0)) candidates.set(code,score);
    }
  }
  const ranked=[...candidates].sort((a,b)=>b[1]-a[1]);
  if(ranked.length<2) return null;
  const [[code,score],[second,other]]=ranked;
  if(score>=0.95 && score-other>=(score>=0.975 ? 0.035 : 0.045)) return code;
  // When 二 and 三 blur together at 8x10, sample the original sloping
  // brush strokes. 二 has a clean gap separating two broad strokes.
  if(seat%2 && other>=0.94 && [code,second].sort().join('')==='2m3m') {
    const rows=[];
    for(let j=3;j<=16;j++) {
      let count=0;
      for(let i=3;i<h-3;i++) {
        const v=j-Math.round((i-8)*0.4);
        const px=x+(seat===1?v:w-1-v), py=y+(seat===1?h-1-i:i);
        const p=((365+py)*img.width+240+px)*4;
        if(Math.max(img.data[p],img.data[p+1],img.data[p+2])<145) count++;
      }
      rows.push(count);
    }
    const bands=rows.map(n=>n>=4?'#':n===0?'_':'.').join('');
    if(/^[._]*#{2,}[._]*_[._]*#{2,}[._]*$/.test(bands)
      && rows.reduce((a,b)=>a+b,0)<40) return '2m';
  }
  return null;
}

// A normal five of circles has four grey pips and one red centre.
// Require ink in all four corners to exclude diagonal threes.
function selfFiveCircles(img,[x,y,w,h]) {
  const corners=[0,0,0,0];
  let centre=0, outside=0;
  for(let j=2;j<h-1;j++) for(let i=2;i<w-3;i++) {
    const p=((365+y+j)*img.width+240+x+i)*4;
    const r=img.data[p],g=img.data[p+1],b=img.data[p+2];
    if(r-g>45 && r-b>45) {
      if(Math.abs(i-13)<=6 && Math.abs(j-14)<=4) centre++;
      else outside++;
    }
    if(Math.abs(i-13)>=4 && Math.abs(j-14)>=5 && Math.max(r,g,b)<158)
      corners[Number(j>14)*2+Number(i>13)]++;
  }
  return centre>=18 && outside<5 && corners.every(n=>n>=20);
}

function river(img, seat, model, faces) {
  const tiles = [];
  let shift = 0, declared = false;
  for (let i = 0; i < 18; i++) {
    if (!(i % 6)) shift = 0;
    const rect = box(seat, i, false, shift);
    const pixels = patch(img, rect);
    if (!pixels) break;
    // 斜桌的牌側和最新棄牌的綠框會伸進下一格。空格中央沒有白色牌面。
    const normal = match(model.normal, pixels);
    if (img.video && !declared && model.video.side.length) {
      const side = match(model.video.side, patch(img, box(seat,i,true,shift)), 9, 3);
      if (side.code && side.error+2 < normal.error) {
        tiles.push({code:side.code,riichi:true});
        declared = true;
        shift = seat === 0 ? 10 : 9;
        continue;
      }
    }
    if (seat === 3 && i % 6 && !normal.code) {
      let white = 0;
      for (let p = 0; p < pixels.length; p += 3) {
        const r = pixels[p], g = pixels[p+1], b = pixels[p+2];
        if (Math.min(r,g,b) > 135 && Math.max(r,g,b) - Math.min(r,g,b) < 36) white++;
      }
      if (white < 27) break;
      if (img.video) {
        // 上家上一張牌的牌背伸入空格，中央仍是桌布。
        let center = 0;
        for (let y=3; y<6; y++) for (let x=2; x<8; x++) {
          const p = 3*(10*y+x);
          if (Math.min(pixels[p],pixels[p+1],pixels[p+2]) > 135) center++;
        }
        if (!center) break;
      }
    }
    if (!declared && model.side.length) {
      const side = match(model.side, patch(img, box(seat, i, true, shift)));
      if (side.code && side.error + 2 < normal.error) {
        tiles.push({ code: side.code, riichi: true });
        shift = seat === 0 ? 10 : 9;
        declared = true;
        continue;
      }
    }
    if (!normal.code && !declared && seat % 2) {
      const sideways = box(seat, i, true, shift);
      if (narrow(img, sideways)) {
        const side = matchUpright(model.shared, upright(img, sideways, (seat + 1) % 4));
        tiles.push({ code: side.code, riichi: true });
        shift = 8;
        declared = true;
        continue;
      }
    }
    let code = normal.code;
    if (img.video) {
      const ref = match(model.video.normal,pixels,9,3);
      if (ref.code && (!code || ref.error+2 < normal.error)) code = ref.code;
      if (!code) code=underGlow(model,pixels);
    }
    if (!code) code = matchUpright(model.shared, upright(img, rect, seat)).code;
    if (!code) code = nearby(img, rect, seat, model.shared);
    if (!code && img.video) code = compressedTile(img, rect, seat, model.shared);
    if (!code && img.video && seat===0 && selfFiveCircles(img,rect)) code='5p';
    // Red five circles can be clipped at the right edge by perspective.
    // Require all five red pips and clear space between the outer pairs.
    if (!code && img.video && seat===1 && rect[2]===33) {
      const red=(dx,dy)=>{
        const p=((365+rect[1]+dy)*img.width+240+rect[0]+dx)*4;
        return img.data[p]-img.data[p+1]>40 && img.data[p]-img.data[p+2]>40;
      };
      for(let cx=12;cx<=21;cx++) {
        const pip=(x,y)=>[-1,0,1].filter(d=>red(x+d,y)).length>=2;
        if(pip(cx,8) && [cx-9,cx+9].every(x=>pip(x,4)&&pip(x,12)&&!pip(x,8))) {
          code='0p';
          break;
        }
      }
    }
    if (!code && faces) {
      const guess = projectRiver(img, seat, rect, faces);
      if (guess.score > 0.82 && guess.margin > 0.07) code = guess.code;
    }
    // In the third row the shared 萬 glyph sometimes dominates the much
    // smaller numeral. Require ink across the bottom stroke of 三 before
    // accepting it. 八 has a wide white gap between the two feet.
    if (img.video && seat===0 && i>=12 && code==='3m') {
      const [x,y]=rect;
      const dark=(dx,dy)=>img.data[((365+y+dy)*img.width+240+x+dx)*4+1]<145;
      let middle=0, left=0, right=0;
      for(let dy=8;dy<=10;dy++) for(let dx=5;dx<=24;dx++) {
        if(!dark(dx,dy)) continue;
        if(dx<12) left++;
        else if(dx>17) right++;
        else middle++;
      }
      if(!middle && left>=4 && right>=4) code='8m';
    }
    if(!code && img.video) code=numeral(img,rect,seat,model.shared);
    tiles.push({ code, riichi: false });
  }
  return tiles;
}

export function readRivers(img, model, faces) {
  // 桌心的青色局數與餘牌數。大廳、結算與其他尺寸都不套用這個版面。
  let cyan = 0;
  if (img.width === 929 && img.height === 1022) {
    for (let y = 474; y < 521; y++) for (let x = 438; x < 498; x++) {
      const p = (y * img.width + x) * 4;
      const r = img.data[p], g = img.data[p + 1], b = img.data[p + 2];
      if (r < 125 && g > 125 && b > 120 && g > r + 30) cyan++;
    }
  }
  if (cyan < 120) return { self: [], right: [], opposite: [], left: [] };
  return Object.fromEntries(seats.map((name, i) => [name, river(img, i, model[i], faces)]));
}
