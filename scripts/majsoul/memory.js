// Keep evidence only for the same round. A called discard can leave the
// river, so never grow a line or carry a tentative last tile into a claim.
export class PracticeMemory {
  reset(id) {
    this.id=id;
    this.lines={};
    this.groups={};
    this.last=null;
  }

  observe(f) {
    const s=f.status;
    if(s.unknown || !s.roundWind || !s.handNumber || s.honba==null) return;
    const id=[s.roundWind,s.handNumber,s.honba].join();
    if(this.id!==id) this.reset(id);
    const claim=f.actions.phase==='claim'||(f.actions.phase==='kong'&&!f.draw);
    const key=JSON.stringify([f.hand?.map(t=>t?.code),f.actions.buttons,s.turn,
      Object.values(f.rivers).map(line=>line.length)]);
    if(!claim || key!==this.last?.key) this.last=null;
    for(const [seat,line] of Object.entries(f.rivers)) {
      const memo=this.lines[seat]??=[];
      memo.length=line.length;
      for(const [i,tile] of line.entries()) {
        if(!tile) continue;
        const old=memo[i];
        if(tile.code) {
          if(old?.code===tile.code) old.n++;
          else memo[i]={code:tile.code,n:1};
        } else if(old?.n>=2 && i<line.length-1 && memo[i+1]?.n>=2) {
          tile.code=old.code;
        }
      }
      const groups=f.melds[seat];
      if(!groups) continue;
      const saved=this.groups[seat]??=[];
      for(const [i,m] of groups.entries()) {
        if(!m?.tiles?.every(Boolean)) {
          if(saved[i]?.n>=2 && !m && saved[i].m.type==='kong') groups[i]=saved[i].m;
          continue;
        }
        const sig=JSON.stringify(m);
        if(saved[i]?.sig===sig) saved[i].n++;
        else saved[i]={sig,n:1,m};
      }
    }
    if(claim && s.turn && s.turn!=='self') {
      const tile=f.rivers[s.turn]?.at(-1);
      if(f.last?.seat===s.turn && tile?.code===f.last.code) this.last={key,last:f.last};
      if(!f.last && this.last && tile?.code===this.last.last.code) f.last=this.last.last;
    }
  }
}
