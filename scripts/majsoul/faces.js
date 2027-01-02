// 各家副露區的局部透視，a 從座位右側往左算，b 往桌心算，單位為一張牌寬。
function project(seat, a, b) {
  if (seat === 0) return [882 - a*35 - b*(8 - 0.7*a), 788 - b*26.8];
  if (seat === 2) return [193 + 22.7*a - b*(3.1 - 0.26*a), 311 + b*12.45];
  if (seat === 1) {
    const d = 13.4*a / (1 - 0.012*a);
    return [758 + d*0.31 - b*(22.6 + d*0.016), 314 + d];
  }
  const d = 27.9*a / (1 + 0.015*a);
  return [34 + d*0.315 + b*(31.6 - d*0.026), 750 - d];
}

function pixels(img, seat, start, side, dx, dy) {
  const out = new Uint8Array(480);
  for (let y=0, j=0; y<16; y++) for (let x=0; x<10; x++) {
    const u = 0.046 + 0.908*(x+0.5)/10, v = (y+0.5)/16;
    const [px, py] = side ? project(seat,start+1.35*(1-v),u) : project(seat,start+1-u,1.35*(1-v));
    const i = ((Math.floor(py)+dy)*img.width + Math.floor(px)+dx)*4, k = i+img.width*4;
    for (let c=0; c<3; c++) out[j++] = (img.data[i+c]+img.data[i+4+c]+img.data[k+c]+img.data[k+4+c])/4;
  }
  return out;
}

// 將墨色和色相加總成 5 × 8 格，避免把眩光當成筆畫。
function vector(values) {
  const result = new Float32Array(120);
  for (let j = 0; j < 160; j++) {
    const k = (Math.floor(j/20)*5 + Math.floor(j%10/2))*3;
    for (let c=0; c<3; c++) result[k+c] += Math.max(0, 220-values[3*j+c])/4;
  }
  return result;
}

export function makeFaces(model) {
  const labels = new Map();
  for (const [code, patch] of [...model.hand,...model.indicators]) {
    if (!labels.has(code)) labels.set(code, vector(patch));
  }
  return [...labels];
}

function identify(img, seat, start, side, faces) {
  const candidates = new Map();
  for (const dx of [-1,0,1]) for (const dy of [-1,0,1]) {
    const v = vector(pixels(img,seat,start,side,dx,dy));
    for (const [label, ref] of faces) {
      let diff = 0;
      for (let j=0; j<v.length; j++) diff += Math.abs(v[j] - ref[j]);
      const score = diff / v.length;
      if (score < (candidates.get(label) ?? Infinity)) candidates.set(label, score);
    }
  }
  const [[code, error], [, other]] = [...candidates].sort((a,b) => a[1]-b[1]);
  return { code, error, margin: other-error };
}

export function readGroup(img, seat, start, called, faces) {
  const tiles = [];
  for (let i=2; i>=0; i--) {
    const side = i === called;
    tiles.unshift(identify(img,seat,start,side,faces));
    start += side ? 1.35 : 1;
  }
  return tiles;
}

// 新組合必須有唯一的橫牌位置，並符合吃或碰的規則。
export function inferGroup(img, seat, start, faces) {
  const matches = [];
  for (let called = 0; called < 3; called++) {
    const parts = readGroup(img, seat, start, called, faces);
    if (parts.some(t => t.error > 24 || t.margin < 2)) continue;
    const tiles = parts.map(t => t.code);
    const kinds = tiles.map(c => c.replace(/^0/, '5'));
    const ranks = kinds.map(c => Number(c[0])).sort((a,b) => a-b);
    const chow = called === 0 && kinds.every(c => c[1] === kinds[0][1]) &&
      ranks[1] === ranks[0]+1 && ranks[2] === ranks[1]+1;
    if (!chow && new Set(kinds).size !== 1) continue;
    matches.push({ type: chow ? 'chow' : 'pong', tiles, called, from: (seat+3-called)%4 });
  }
  return matches.length === 1 ? matches[0] : null;
}

// 以手牌筆畫做比對，供沒有同家牌河樣本的牌使用。
export function projectRiver(img, seat, [x,y,w,h], faces) {
  return projectFace(img, seat, [240+x,365+y,w,h], faces);
}

export function projectFace(img, seat, [x,y,w,h], faces) {
  const scores = new Map();
  for (const dx of [-1,0,1]) for (const dy of [-1,0,1]) {
    const patch = new Uint8Array(480);
    for (let j=0, n=0; j<16; j++) for (let i=0; i<10; i++) {
      const u = 0.04 + (i+0.5)*0.092, v = (j+0.5)/16;
      const a = [u,v,1-u,1-v][seat], b = [v,1-u,1-v,u][seat];
      const p = ((y+dy+Math.floor(h*b))*img.width + x+dx+Math.floor(w*a))*4;
      const q = p+img.width*4;
      for(let c=0;c<3;c++) patch[n++] = (img.data[p+c]+img.data[p+c+4]+img.data[q+c]+img.data[q+c+4])/4;
    }
    const v = vector(patch);
    for (const [code,ref] of faces) {
      let dot = 0, power = 0;
      for (let j=0; j<v.length; j++) {
        dot += v[j]*ref[j];
        power += v[j]**2 + ref[j]**2;
      }
      const score = 2*dot / (power || 1);
      if (score > (scores.get(code) ?? -1)) scores.set(code,score);
    }
  }
  const [[code,score],[,second]] = [...scores].sort((a,b) => b[1]-a[1]);
  return { code,score, margin: score-second };
}
