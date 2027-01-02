import { left } from './read.js';

export const original = [0,294,929,523];

// Explicit client-relative game rectangle, independent of the desktop origin.
export function normalizeTable(img, rect) {
  if (!rect || img.width === 929 && img.height === 1022 && rect === original) return img;
  const [x,y,w,h] = rect;
  if (rect.length !== 4 || !rect.every(Number.isInteger) || x<0 || y<0 ||
      w<929 || h<523 || x+w>img.width || y+h>img.height || Math.abs(w-h*16/9)>2)
    throw Error('無效的雀魂牌桌範圍');
  const data = new Uint8ClampedArray(929*1022*4);
  for (let j=0;j<523;j++) {
    const v = (j+.5)*h/523-.5, iy = Math.floor(v), fy=v-iy;
    const row = (y+iy)*img.width+x;
    for (let i=0;i<929;i++) {
      const u = (i+.5)*w/929-.5, ix=Math.floor(u), fx=u-ix;
      const a = (row+ix)*4, b = iy+1<h ? a+img.width*4 : a;
      const dx = ix+1<w ? 4 : 0, dst = ((294+j)*929+i)*4;
      for (let c=0;c<3;c++) data[dst+c] =
        (1-fy)*((1-fx)*img.data[a+c]+fx*img.data[a+c+dx]) +
        fy*((1-fx)*img.data[b+c]+fx*img.data[b+c+dx]);
      data[dst+3]=255;
    }
  }
  return {width:929,height:1022,data,video:true};
}

// Produce a location for the displayed instruction only. Never inject window input.
export function suggestionPoint(f, action, [x,y,w,h]=original) {
  if (!action || f.status.unknown || f.status.players===3) return null;
  const point = (u,v) => [Math.round(x+u*w/929),Math.round(y+(v-294)*h/523)];
  const {phase,buttons} = f.actions;
  if (action.type === 'discard' && (!action.ready || phase==='readyDiscard')) {
    if (!['turn','discard','readyDiscard','kong','win'].includes(phase) || !f.hand || !action.tile) return null;
    const drawn = f.draw?.code === action.tile;
    const i = drawn ? f.hand.length : f.hand.findIndex(t=>t.code===action.tile);
    return i<0 ? null : point(left(i,drawn)+21,772);
  }
  const type = action.ready ? 'ready' : ({ron:'win',tsumo:'win',addedKong:'kong',concealedKong:'kong'}[action.type] ?? action.type);
  const matches = buttons.filter(b=>b.type===type);
  return matches.length===1 ? point(matches[0].x,matches[0].y) : null;
}
