import { practice, timer, verified } from './majsoul/autoplay.js';
import { choose, nextRound, rememberCall } from './majsoul/practice.js';
import { selectChoice } from './majsoul/choice.js';
import { loadPng } from './majsoul/png.js';
import { PracticeMemory } from './majsoul/memory.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { Screen } from '../platform/windows/screen.js';
import { frame, matches } from './capture-majsoul.js';
import { readTable, trainTable } from './majsoul/table.js';
import { normalizeTable, suggestionPoint } from './majsoul/viewport.js';
import { encodePng } from '../platform/png.js';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';

const screen = new Screen();
const memory = new PracticeMemory();
const rect = [135,121,1651,929];
const folder='output/practice-'+Date.now();
mkdirSync(folder,{recursive:true});
try {
  const windows = (await screen.windows()).filter(matches);
  if (windows.length !== 1) throw Error('window');
  const [win] = windows;
  if (!/[\\/](chrome|msedge)\.exe/i.test(await screen.argsOf(win.hwnd))) throw Error('browser');
  const model = trainTable();
  // Seven bamboo indicator at the practice viewport.
  model.hand.indicators.push(['7s',Buffer.from('39/c39/c39/c39/c39/c39/c39/c39/c39/c39/c39/c39/c39/c39/c2tPQza6s3t3a39/c39/c39/c39/c39/c39/c39/cuXp4tW9uxJiW39/c39/c39/c39/c39/c39/c39/cun17q1JSxpua39/c39/c39/c39/c39/c39/c39/cvoaFtnFw076739/c39/c39/c39/c39/c39/c39/ctGppuHh2w5WT39/c39/c39/c39/cwMzDwMzD3t/c0dfRs8S52tzY3d7bt8e8yNHK1tnUXpB1OXpX1tnUeqGLbZqBlbKhuci+eaGKTYZn2NvWSYRlOXlX19rWfKKNTYZonLamvsvCVYtuUYhq3d3af6SQWI1w3N3ahaiUcJuDvsvB09fSg6eSaZd+xs/IZ5Z8VYtux9DIY5N5d6CJk7CfrMCzeqKLV4xv3t7buMe8tcW63t7bydLKssO40tfR2dvXtcW6vsvC1trVaJZ9P31c1tnVe6KMdp+ImrWlvMnAhKeTUYhq19rWRoJiNnhU1trVeqGLT4hpl7OivMnAVotuTodo3N3ahaiUWo5x3N3ahKeTd5+Jv8vC09jSi6yZaZd9x9HJc52GZ5V8yNHKb5uCgKWQnLanscO4gqeSaJZ9','base64')]);
  const log = event => {
    console.log(JSON.stringify(event));
    appendFileSync('output/practice.jsonl',JSON.stringify({time:Date.now(),folder,...event})+'\n');
  };
  let previous, pending, last=Date.now(), round, hover, prior, declaration, transition, remembered;
  const resume=process.argv.find(v=>v.startsWith('--resume-choice='));
  if(resume && process.argv.includes('--practice')) {
    const path=resume.slice('--resume-choice='.length);
    if(!/^output\/practice-\d+\/\d+\.png$/.test(path)) throw Error('invalid reference');
    const f=readTable({...loadPng(path),video:true},model);
    const action=choose(f);
    if(!['chow','pong'].includes(action?.type)) throw Error('no previous call');
    pending={f,action,resuming:true};
  }
  for(let i=0;i<2400;i++) {
    await sleep(240);
    const raw=await frame(screen,win);
    if(raw?.width!==1920 || raw.height!==1050) throw Error('window changed');
    const img=normalizeTable(raw,rect);
    const save=()=>{
      const png=encodePng(img);
      writeFileSync('output/practice.png',png);
      writeFileSync(folder+'/'+i+'.png',png);
    };
    const f=readTable(img,model);
    const phase=f.actions.phase;
    if(!practice(img) || ['result','scores','final','fourKongs','lobby'].includes(phase)) {
      if(!transition) {
        transition=Date.now(); save(); log({transition:phase,frame:i});
        previous=hover=null;
      }
      if(pending && (pending.action.type==='win' ||
          (pending.action.type==='discard' && f.rivers.self[pending.f.rivers.self.length]?.code===pending.action.tile)) &&
          verified(pending.f,f,pending.action)) {
        log({verified:pending.action,phase}); pending=null;
      }
      if(!round || ['final','lobby'].includes(phase) || Date.now()-transition>45000) {
        save(); log({stop:phase,unverified:pending?.action}); break;
      }
      continue;
    }
    f.clock=timer(img);
    if(process.argv.includes("--practice") && !hover && !pending && f.clock && f.unknown==='moving' && f.status.turn==='self' && !i)
      await screen.send(`practiceHover ${win.hwnd} 930 750 ${win.title}`);
    if(hover?.before.afterCall && f.unknown==='moving' && f.clock && f.status.turn==='self' &&
       f.rivers.self.length===hover.before.rivers.self.length && !f.actions.buttons.length){
      // Compare the raised tile against its original position, 23 pixels lower.
      const x=Math.round((hover.point[0]-135)*929/1651);
      let d=0,n=0;
      for(let j=725;j<790;j+=2)for(let u=110;u<110+hover.before.hand.length*46;u+=2){if(j<746 && Math.abs(u-x)>=20)continue;
        const p=(j*929+u)*4;
        for(let c=0;c<3;c++){d+=Math.abs(img.data[p+c]-hover.img.data[p+c+(Math.abs(u-x)<20?23*929*4:0)]||0);n++}
      }
      if(d/n<15){f.hand=hover.before.hand;f.afterCall=true;f.unknown=undefined}
    }
    memory.observe(f);
    const {roundWind,handNumber,honba,turn}=f.status;
    const id=[roundWind,handNumber,honba].join();
    const river=f.rivers.self.map(t=>t?.code);
    if(remembered?.id===id && f.hand?.length+remembered.groups.length*3===13+Number(!!f.afterCall))
      f.melds.self=remembered.groups;
    if(pending?.resuming) {
      const signature=t=>JSON.stringify([t.hand?.map(v=>v.code),t.indicators,t.status.roundWind,
        t.status.handNumber,t.status.honba,t.rivers.self.length]);
      if(signature(f)!==signature(pending.f) || !selectChoice(img,pending.f,pending.action,model))
        throw Error('choice no longer matches');
      round=id; pending.resuming=false;
      log({resumed:pending.action});
    }
    if((transition || (round && id!==round)) && roundWind && handNumber && !f.status.unknown) {
      if(nextRound(round,f)) {
        log({next:id,unverified:pending?.action});
        round=id; pending=prior=declaration=remembered=previous=hover=null;
      }
      if(transition || round===id) last=Date.now();
      transition=null;
    }
    if(phase==='readyDiscard' && declaration) {
      f.hand=declaration.hand; f.draw=declaration.draw;
    }
    // Hover highlights matching river tiles and can change the estimated danger.
    const state=JSON.stringify([f.hand?.map(t=>t?.code),f.draw?.code,id,turn,f.actions.buttons,f.indicators,phase==='claim'||(phase==='kong'&&!f.draw)?f.last?.code:null]);
    const action=!pending && (f.clock || phase==='readyDiscard') &&
      (hover?.state===state ? hover.action : choose(f,prior));
    const key=JSON.stringify([action,state]);
    const timeout=!pending && f.status.riichi?.self ? 120000 : 25000;
    if(!i || Date.now()-last>timeout || !process.argv.includes('--practice')) {
      save(); log({folder,key,phase:f.actions.phase,unknown:f.unknown,
        stop:i?'no progress':undefined,unverified:pending?.action});
      if(i || !process.argv.includes('--practice')) break;
    }
    if(pending) {
      // The animated hand can cover the river with a white tile-shaped patch.
      if(Date.now()-last<750) continue;
      if(!pending.selected && ['chow','pong'].includes(pending.action.type) &&
        !f.afterCall && !f.actions.buttons.length) {
        const target=selectChoice(img,pending.f,pending.action,model);
        if(!target) pending.target=null;
        else {
          const [u,v]=target;
          const point=[Math.round(rect[0]+u*rect[2]/929),Math.round(rect[1]+(v-294)*rect[3]/523)];
          if(pending.target!==point.join()) {
            pending.target=point.join();
            await screen.send(`practiceHover ${win.hwnd} ${point.join(' ')} ${win.title}`);
          } else {
            save(); log({selection:pending.action.consume,point,frame:i});
            await screen.send(`hoverClick ${win.hwnd} ${point.join(' ')} ${win.title}`);
            pending.selected=true; last=Date.now();
          }
          continue;
        }
      }
      const observed=river[pending.f.rivers.self.length];
      if(pending.action.type==='discard' && river.length>pending.f.rivers.self.length+1 && !turn) continue;
      if(pending.action.type==='discard' && observed && observed!==pending.action.tile) {
        const hand=[...pending.f.hand,pending.f.draw].filter(Boolean).map(t=>t.code);
        const idx=hand.indexOf(pending.action.tile);
        if(idx>=0) hand.splice(idx,1);
        if(idx>=0 && !f.draw && turn && turn!=='self' && hand.sort().join()===f.hand?.map(t=>t.code).sort().join()){
          log({verified:pending.action,via:'hand',observed,frame:i});
          prior=pending.action;pending=null;last=Date.now();previous=declaration=null;continue;
        }
        if(pending.conflict!==observed) {pending.conflict=observed; continue;}
        save(); log({stop:'discard mismatch',observed,unverified:pending.action}); break;
      }
      if(verified(pending.f,f,pending.action)) {
        save();
        log({verified:pending.action,river,turn,frame:i});
        prior=pending.action;
        const groups=rememberCall(pending.f,prior);
        if(groups) remembered={id,groups};
        declaration=prior.type==='ready' ? pending.f : null;
        pending=null; last=Date.now(); previous=null;
      }
      continue;
    }
    if(!action || previous!==key) { previous=key; continue; }
    if(!roundWind || !handNumber || f.status.unknown) continue;
    round ??= id;
    if(round!==id) {
      if(!nextRound(round,f)) {save(); log({stop:'unexpected round'});break;}
      log({next:id}); round=id; prior=declaration=previous=null; continue;
    }
    if(action.type==='discard') f.actions.phase='discard';
    const point=suggestionPoint(f,action,rect);
    if(!point) continue;
    if(hover?.state!==state) {
      // Never send an input to another window. Retry from a new observation
      // after a transient focus loss, within the normal progress deadline.
      try {
        await screen.send(`practiceHover ${win.hwnd} 930 750 ${win.title}`);
        await sleep(130);
        await screen.send(`practiceHover ${win.hwnd} ${point.join(' ')} ${win.title}`);
      } catch (error) {
        if (!error.message.endsWith('err focus')) throw error;
        if(previous) log({paused:'focus',frame:i});
        hover=previous=null;
        await sleep(750);
        continue;
      }
      hover={state,action,before:f,point,img};
      continue;
    }
    const x=Math.round((point[0]-135)*929/1651);
    if(action.type==='discard' && ![-14,0,14].every(dx=>img.data[(728*929+x+dx)*4]>155)) continue;
    // The wait preview can cover the last discard while hovering.
    const before=hover.before;
    hover=null;
    save();
    log({action,point,river,frame:i,id,hand:f.hand?.map(t=>t.code),draw:f.draw?.code,
      indicators:f.indicators,points:f.status.points,remaining:f.status.remaining,
      gaps:Object.fromEntries(Object.entries(f.rivers).map(([s,r])=>[s,r.filter(t=>!t?.code).length]))});
    try {await screen.send(`hoverClick ${win.hwnd} ${point.join(' ')} ${win.title}`);}
    catch(e){if(!/err (focus|cursor)$/.test(e.message))throw e;log({blocked:true,frame:i});previous=null;continue}
    // Clear blue highlighting before reading the river or the next draw.
    await sleep(300);
    try { await screen.send(`practiceHover ${win.hwnd} 930 750 ${win.title}`); }
    catch(e) { if(!e.message.endsWith('err focus')) throw e; log({paused:'postclick focus'}) }
    pending={action,f:before}; last=Date.now();
  }
} finally { screen.close(); }
