import { projectRiver } from './faces.js';

// Find upright white tile faces above the hand. Borders and ink separate
// components; merged tiles cannot be selected safely.
function boxes(img) {
  const w=929, mask=new Uint8Array(w*740), queue=new Int32Array(w*160);
  for(let y=590;y<733;y++) for(let x=145;x<800;x++) {
    const i=y*w+x, p=i*4;
    const r=img.data[p],g=img.data[p+1],b=img.data[p+2];
    if(Math.min(r,g,b)>168 && Math.max(r,g,b)-Math.min(r,g,b)<34) mask[i]=1;
  }
  const result=[];
  for(let i=590*w;i<733*w;i++) if(mask[i]) {
    let n=1,l=w,r=0,t=740,b=0;
    queue[0]=i;
    mask[i]=0;
    for(let j=0;j<n;j++) {
      const k=queue[j], x=k%w, y=Math.floor(k/w);
      l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,y); b=Math.max(b,y);
      for(const p of [k-1,k+1,k-w,k+w]) if(mask[p]) {
        mask[p]=0;
        queue[n++]=p;
      }
    }
    const width=r-l+1,height=b-t+1;
    if(width>=22 && width<=56 && height>=width*1.25 && height<=width*1.8 &&
      n>width*height*.34) result.push({x:l,y:t,w:width,h:height});
  }
  return result.sort((a,b)=>a.x-b.x);
}

const key=pair=>pair.slice().sort().join(',');
function legal(f,action,pair) {
  const hand=f.hand.map(t=>t.code);
  for(const code of pair) {
    const index=hand.indexOf(code);
    if(index===-1) return false;
    hand.splice(index,1);
  }
  const group=[...pair,action.tile].map(c=>c.replace(/^0/,'5')).sort();
  if(action.type==='pong') return new Set(group).size===1;
  return f.last.seat==='left' && group.every((c,i)=>/^[1-9][mps]$/.test(c) &&
    c[1]===group[0][1] && Number(c[0])===Number(group[0][0])+i);
}

export function selectChoice(img,f,action,model) {
  if(img.width!==929 || img.height!==1022 || !f?.hand || !action?.tile ||
    f.last?.code!==action.tile || !['chow','pong'].includes(action.type) ||
    action.consume?.length!==2 || !(model?.faces?.length>1)) return null;
  // Ink can split the white face into components. The practice chooser
  // leaves an uninterrupted white strip above each glyph.
  const strip=[];
  let start=0;
  for(let x=240;x<730;x++) {
    const p=(642*929+x)*4;
    if(Math.min(img.data[p],img.data[p+1],img.data[p+2])>165) {
      if(!start) start=x;
    } else if(start) {
      if(x-start>=35 && x-start<=39) strip.push({x:start,y:644,w:x-start,h:50});
      start=0;
    }
  }
  const row=strip.length>=4 ? strip : boxes(img);
  if(row.length<4 || row.length>8 || row.length%2) return null;
  const targets=[];
  for(let i=0;i<row.length;i+=2) {
    const a=row[i], b=row[i+1], prev=row[i-1];
    if(b.x-a.x-a.w>6 || (prev && a.x-prev.x-prev.w<8)) return null;
    const pair=[];
    for(const box of [a,b]) {
      const {x,y,w,h}=box;
      if(Math.abs(w-row[0].w)>3 || Math.abs(y-row[0].y)>3 || Math.abs(h-row[0].h)>3) return null;
      const face=projectRiver(img,0,[x-240,y-365,w,h],model.faces);
      if(face.score<.84 || face.margin<.035 && !(face.code.endsWith('m') && face.score>.98 && face.margin>.012)) return null;
      pair.push(face.code);
    }
    if(!legal(f,action,pair)) return null;
    if(key(pair)===key(action.consume)) targets.push([a.x+(a.w>>1),a.y+(a.h>>1)]);
  }
  return targets.length===1 ? targets[0] : null;
}
