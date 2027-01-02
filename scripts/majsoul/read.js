import { projectFace } from './faces.js';
import { LABELS } from '../../src/core/tiles.js';
import { doraOf } from '../../src/core/riichi/tiles.js';
import { existsSync } from 'node:fs';
import { loadPng } from './png.js';

const kind = code => LABELS.indexOf(code.replace(/^0/, '5'));
export function describe(code, indicators) {
  const red = /^0[mps]$/.test(code);
  const dora = indicators.filter(i => doraOf(kind(i)) === kind(code)).length;
  return { code, red, dora, total: dora + Number(red) };
}

// 929 × 1022 Chrome 內容區，摸牌和手牌之間多留 15 px。
export const left = (i, drawn = false) => Math.round(109 + 45.85 * i + (drawn ? 14 : 0));
const indicatorX = i => Math.round(15 + 26.7 * i);
const offset = (img, x, y) => (y * img.width + x) * 4;
function orange(img, x, y) {
  const p = offset(img, x, y);
  return img.data[p] > 170 && img.data[p + 1] > 95 && img.data[p + 2] < 85;
}

// 以小區塊的平均顏色比對，保留赤五紅點與字色，減少抗鋸齒的影響。
function features(img, x, y, step) {
  const values = [];
  for (let row = 0; row < 16; row++) for (let col = 0; col < 10; col++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
      const p = offset(img, x + col * step + dx, y + row * step + dy);
      r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2];
    }
    values.push(r / step ** 2, g / step ** 2, b / step ** 2);
  }
  return Uint8Array.from(values);
}
const face = (img, x, y = 748) => features(img, x + 2, y, 4);
const small = (img, i) => features(img, indicatorX(i) + 3, 320, 2);
const videoSmall = (img, i) => features(img, indicatorX(i)+1, 320, 2);
let videoRefs;
function videoIndicator(values) {
  // 浮水印與回放縮放的局部樣本，只供影片分支比對，不加入手牌或實況模型。
  if (!videoRefs) {
    videoRefs = [];
    const four='output/practice-1798874872384/64.png';
    if(existsSync(four)) videoRefs.push(['4m',videoSmall(loadPng(four),0)]);
    for (const [folder, file, labels] of [
      ['BV1BUwcz4EkU-20270102-050736-529155','0000234000ms','8s'],
      ['BV1pv411C7rq-20270102-050736-504845','0000041000ms','C'],
      ['BV1pv411C7rq-20270102-050736-504845','0000101000ms','C 4s'],
      ['BV1pv411C7rq-20270102-050736-504845','0000113000ms','C 4s 7s 7p 1m'],
    ]) {
      const path = 'output/majsoul-video/' + folder + '/review/' + file + '.png';
      if (!existsSync(path)) continue;
      const img = loadPng(path);
      labels.split(' ').forEach((code, i) => videoRefs.push([code, videoSmall(img, i)]));
    }
  }
  return identify(videoRefs, values, 12, 4);
}

export function learn(model, img, hand, indicators, draw) {
  hand.forEach((code, i) => model.hand.push([code, face(img, left(i))]));
  indicators.forEach((code, i) => {
    if (orange(img, indicatorX(i) + 12, 333)) throw Error('指示牌標註落在牌背，第 ' + (i + 1) + ' 格');
    model.indicators.push([code, small(img, i)]);
  });
  if (draw) model.hand.push([draw, face(img, left(hand.length, true))]);
}

function identify(samples, values, limit = 14, margin = 2) {
  let best = Infinity, next = Infinity, label;
  for (const [code, sample] of samples) {
    let error = 0;
    for (let j = 0; j < values.length; j++) {
      // 寶牌的閃光是白色，降低過曝區域的權重。
      error += Math.abs(sample[j] - values[j]) * (values[j] > 232 ? 0.15 : 1);
    }
    error /= values.length;
    if (error < best) {
      if (code !== label) next = best;
      best = error;
      label = code;
    } else if (code !== label) next = Math.min(next, error);
  }
  return best < limit && next - best > margin ? label : null;
}

// 調整立直選擇時不允許打出的暗牌亮度。頂邊維持相同色相比，避免把手指當成牌。
let videoFaces;
function extraFaces() {
  if (!videoFaces) {
    videoFaces = [];
    const raised='output/practice-1798875301579/40.png';
    if(existsSync(raised)) videoFaces.push(['8m',face(loadPng(raised),left(0)-1,726)]);
    for (const [folder, file, labels] of [
      ['BV1BUwcz4EkU-20270102-050736-529155','0000164000ms',[[1,'0m']]],
      ['BV1BUwcz4EkU-20270102-050736-529155','0000173500ms',[[1,'0m']]],
      ['BV1BUwcz4EkU-20270102-050736-529155','0000228000ms',[[7,'9s']]],
      ['BV1yVDjBLEv7-20270102-050816-778317','0000036000ms',[[0,'2m'],[5,'4m']]],
    ]) {
      const path = 'output/majsoul-video/'+folder+'/review/'+file+'.png';
      if (!existsSync(path)) continue;
      const image = loadPng(path);
      for (const [slot,code] of labels) videoFaces.push([code,face(image,left(slot)-1,748)]);
    }
  }
  return videoFaces;
}

function readSlot(img, x, model, drawn = false) {
  if (img.video) {
    let edgeSeen = false;
    for (const y of [741,718,726,738,740,720,737]) {
      // The player's title overlays the raised third tile's top edge.
      const behindTitle=x===left(2) && y===718 && [6,22,38].every(dx =>
        img.data[offset(img,x+dx,728)]>170 && img.data[offset(img,x+dx,800)]<130);
      const faceEdge = behindTitle || [6,22,38].every(dx => {
        const p = offset(img,x+dx,y+1), q = p + img.width*4*6;
        const [r,g,b] = img.data.subarray(p,p+3);
        return Math.max(r,g,b)-Math.min(r,g,b)>25 && Math.min(...img.data.subarray(q,q+3)) > 140;
      });
      const dim=y===741 && [6,22,38].every(dx=>{
        const p=offset(img,x+dx,y), q=offset(img,x+dx,y+8);
        return img.data[p]>102 && img.data[p]<145 && img.data[p+2]<45 &&
          img.data[q]>110 && img.data[q]<145 && Math.abs(img.data[q]-img.data[q+2])<10;
      });
      if (!faceEdge && !dim) continue;
      edgeSeen = true;
      const samples = model.hand.concat(model.indicators);
      // 牌譜用粉紅底標出同種牌。從白邊確認色偏後才還原綠、藍通道。
      const tinted = [6,22,38].every(dx => {
        const p = offset(img,x+dx,y+8);
        const [r,g,b] = img.data.subarray(p,p+3);
        return r > 200 && g < 190 && r-g > 32 && Math.abs(g-b)<15;
      });
      for (const dx of [-1,0,-2,1]) {
        const values = face(img,x+dx,y+8);
        if(dim) for(let j=0;j<values.length;j++) values[j]=Math.min(255,values[j]/.6);
        if (tinted) for (let j=0; j<values.length; j++) {
          if (j%3) values[j] = Math.min(255,values[j]*1.30);
        }
        const ref = identify(extraFaces(), values, 10, 4);
        if (ref) return ref;
        if (drawn && y === 737) {
          for (let j=0; j<values.length; j++) values[j] = Math.min(255,values[j]*1.21);
        }
        const code = identify(samples, values, 21, 3);
        if (code === 'P' && values.filter(v => v < 145).length > 20) continue;
        if (code) return code;
      }
      // Video scaling can move the narrow coloured rim by two scanlines.
    }
    if (edgeSeen) return null;
    return;
  }
  for (const y of drawn ? [740, 717, 725, 737] : [740, 717, 725]) {
    const edge = [6, 22, 38].map(dx => offset(img, x + dx, y));
    const dim = edge.every(p => img.data[p] >= 110 && img.data[p] < 145 &&
      img.data[p+1] >= 64 && img.data[p+1] < 96 && img.data[p+2] < 45);
    // 選取牌上緣可能被滑鼠或陰影蓋到，改查下方灰邊和兩處橘色。
    const raised = y === 717 && edge.filter(p => img.data[p] > 150 && img.data[p+1] > 90 &&
      img.data[p+2] < 70).length >= 2 && edge.every(p => {
      const q = p + 12 * img.width;
      return img.data[q] > 155 && Math.abs(img.data[q] - img.data[q+2]) < 12;
    });
    if (!dim && !raised && ![6, 22, 38].every(dx => orange(img, x + dx, y))) continue;
    const values = face(img, x, y + 8);
    // 摸牌淡入時位置稍高，利用白色牌底估算桌面混入比例。
    if (y === 737) {
      const opacity = (img.data[offset(img, x + 6, y + 8)] - 32) / (223 - 32);
      if (opacity < 0.75 || opacity > 1) continue;
      const background = [32, 55, 92];
      for (let i = 0; i < values.length; i++) {
        const value = (values[i] - (1 - opacity) * background[i % 3]) / opacity;
        values[i] = Math.max(0, Math.min(255, value));
      }
    }
    if (dim) for (let i = 0; i < values.length; i++) values[i] = Math.min(255, values[i] / 0.6);
    const code = identify(model.hand, values);
    if (code) return code;
    // 本場北風與九筒只有指示牌樣本，加入同尺寸的特徵一起比較，防止誤套近似字牌。
    const shared = identify(model.indicators.concat(model.hand), values, 27, 5);
    return shared && !model.hand.some(([c]) => c === shared) ? shared : null;
  }
}

// 短手牌需有相應數目的副露，避免把剛發出的幾張牌誤認成整手。
function meldEvidence(img, count) {
  for (let group = 0; group < count; group++) {
    let white = 0;
    for (let x = 770 - group * 116; x < 870 - group * 116; x += 4) {
      for (let y = 766; y <= 786; y += 4) {
        const p = offset(img, x, y), r = img.data[p], g = img.data[p+1], b = img.data[p+2];
        if (r > 150 && Math.abs(r - g) < 20 && Math.abs(r - b) < 25) white++;
      }
    }
    if (white < 55) return false;
  }
  return true;
}

function projectedIndicator(img, i, faces) {
  if (!faces?.length) return null;
  const {code,score,margin}=projectFace(img,0,[indicatorX(i),320,23,34],faces);
  return score >= .93 && margin >= .015 ? code : null;
}

export function readHand(img, model, faces) {
  if (img.width !== 929 || img.height !== 1022) return { unknown: 'layout' };
  const indicators = [];
  for (let i = 0; i < 5; i++) {
    if (img.video ? videoBack(img, indicatorX(i)) : orange(img, indicatorX(i) + 12, 333)) break;
    const values = img.video ? videoSmall(img, i) : small(img, i);
    const code = (img.video ? videoIndicator(values) ?? projectedIndicator(img,i,faces) : null) ??
      identify(model.indicators, values, img.video ? 23 : 14) ?? identify(model.hand, values, 27, 3.5);
    if (!code) {
      if (!img.video) return { unknown: 'indicator' };
      // 直播浮水印可能只遮住左上角，保留手牌牌碼，但不推算寶牌數或出牌。
      const partial = readTiles(img, model, []);
      return {
        unknown: 'indicator',
        visibleSlots: partial.hand?.map(t => t.code),
        visibleDraw: partial.draw?.code,
      };
    }
    indicators.push(code);
  }
  if (!indicators.length) return { unknown: 'table' };
  // 手牌動畫不影響已翻開的指示牌，仍保留手牌未知，避免產生提示。
  const result = readTiles(img, model, indicators);
  if (result.unknown === 'moving') {
    // 只保留可見的格子，絕不把動畫留下的洞當作手牌結尾或猜測已打出的牌。
    const draw = readSlot(img, left(13, true), model, true);
    if (draw) {
      const slots = Array.from({length: 13}, (_, i) => readSlot(img, left(i), model) ?? null);
      if (slots.filter(Boolean).length === 12) {
        result.visibleSlots = slots;
        result.draw = describe(draw, indicators);
      }
    }
  }
  return { indicators, ...result };
}

function videoBack(img, x) {
  let colored = 0;
  for (let y=323; y<350; y+=3) for (let dx=4; dx<23; dx+=3) {
    const i = offset(img, x+dx, y);
    const [r,g,b] = img.data.subarray(i,i+3);
    if (Math.max(r,g,b)-Math.min(r,g,b)>38) colored++;
  }
  return colored >= 47;
}

function readTiles(img, model, indicators) {
  const slot = x => readSlot(img, x, model);
  const codes = [];
  for (let i = 0; i < 13; i++) {
    const code = slot(left(i));
    if (code === undefined) break;
    if (!code) return { unknown: 'tile', slot: i };
    codes.push(code);
  }
  const afterCall = [2, 5, 8, 11].includes(codes.length);
  if (!afterCall && ![1, 4, 7, 10, 13].includes(codes.length)) return { unknown: 'moving' };
  if ((afterCall || codes.length < 7) && !meldEvidence(img, Math.ceil((13 - codes.length) / 3))) return { unknown: 'moving' };
  const draw = readSlot(img, left(codes.length, true), model, true);
  if (draw === null || (afterCall && draw)) return { unknown: 'moving' };
  // 發牌或理牌動畫中，空格右方可能還有幾張散牌。
  for (let i = codes.length + 1; i <= 13; i++) {
    if (slot(left(i, i === 13)) !== undefined) return { unknown: 'moving' };
  }
  return { hand: codes.map(c => describe(c, indicators)), draw: draw ? describe(draw, indicators) : null, afterCall };
}
