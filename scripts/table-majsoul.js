import { closeSync, openSync, renameSync, writeSync, writeFileSync, mkdirSync } from 'node:fs';
import { encodePng } from '../platform/png.js';
import { videoFrames } from './majsoul/video.js';
import { join } from 'node:path';
import { loadPng } from './majsoul/png.js';
import { hint, name, positions, verbs } from './majsoul/format.js';
import { trainTable, readTable, frames, source } from './majsoul/table.js';
import { seats } from './majsoul/track.js';
import { Observer } from './majsoul/observer.js';

const csv = cells => cells.map(v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',') + '\r\n';
const displayMeld = m => m.kong === 'concealed' ? '暗槓' + m.tiles.map(name).join('') :
  (m.kong === 'added' ? '加槓' : verbs[m.type]) + m.tiles.map(name).join('') + '←' + positions[m.from];

function row(file, f, decision) {
  const s = f.status;
  const fields = [file, s.handNumber ? name(s.roundWind) + s.handNumber : '', s.honba, s.deposits,
    s.seatWind && name(s.seatWind), s.remaining, s.turn && positions[seats.indexOf(s.turn)],
    f.indicators?.map(name).join(' '), f.hand?.map(t => name(t.code) + '◆'.repeat(t.dora)).join(' ') ?? f.visibleSlots?.map(name).join(' '),
    f.draw ? name(f.draw.code) + '◆'.repeat(f.draw.dora) : f.visibleDraw ? name(f.visibleDraw) : '', f.actions.phase,
    f.actions.buttons.map(b => b.type).join(' '), f.last && positions[seats.indexOf(f.last.seat)] + name(f.last.code),
    hint(decision.suggestion), decision.reason];
  for (const [i,k] of seats.entries()) fields.push(s.points?.[k], f.rivers?.[k].map((t,j) => (t.riichi ? '立直' : '') + name(decision.verifiedRivers?.[i][j] ?? t.code)).join(' '),
    f.melds ? f.melds[k]?.map(displayMeld).join(' / ') ?? '？' : '');
  return csv(fields);
}

const dir = process.argv[2] ?? source;
const model = trainTable(), video = process.argv.includes('--video');
let observer = new Observer();
const files = frames(dir);
if (!video && !files.length) throw new Error('找不到 PNG 截圖');
function* screenshots() {
  for (const file of files) yield { file, img: loadPng(join(dir, file)) };
}
const json = join(dir, 'table.jsonl'), report = join(dir, 'table.csv');
const fd = openSync(json + '.tmp', 'w');
let summary = '\uFEFF' + csv(['截圖','場局','本場','供託','自風','餘張','輪次','指示牌','手牌','摸牌','場景','按鈕','最新棄牌','回放建議','未建議原因',...positions.flatMap(p => [p+'點數',p+'牌河',p+'副露'])]);
const counts = { frames: 0, tables: 0, completeRivers: 0, completeMelds: 0, decisions: 0, suggestions: 0 };
const review = [], lastSaved = new Map();
const metrics = { hands: 0, partialHands: 0, indicators: 0, points: 0, confirmed: 0 };
if (video) mkdirSync(join(dir, 'review'), { recursive: true });
const events = [];
let previous = '';
try {
  for await (const { file, img, ms, score } of video ? videoFrames(process.stdin) : screenshots()) {
    counts.frames++;
    if (!img) {
      observer = new Observer();
      previous = '';
      writeSync(fd, JSON.stringify({ file, ms, score, reason: 'noPanel' }) + '\n');
      continue;
    }
    const frame = readTable(img, model);
    const message = observer.observe(frame), decision = observer.decision;
    if (frame.hand) metrics.hands++;
    if (frame.visibleSlots) metrics.partialHands++;
    if (frame.indicators) metrics.indicators++;
    if (frame.status.pointsValid) metrics.points++;
    if (observer.confirmed) metrics.confirmed++;
    if (frame.rivers && !frame.status.unknown) {
      counts.tables++;
      if (Object.values(frame.rivers).flat().every(t => t.code)) counts.completeRivers++;
      if (Object.values(frame.melds).every(Boolean)) counts.completeMelds++;
    }
    const phase = frame.actions.phase;
    if (['turn','discard','readyDiscard','kong','claim','win'].includes(phase)) {
      counts.decisions++;
      if (previous !== phase) events.push({ phase, file, frames: 0 });
      const event = events.at(-1);
      event.frames++;
      if (decision.suggestion) event.first ??= hint(decision.suggestion);
      if (observer.confirmed) event.stable ??= message;
    }
    previous = phase;
    if (decision.suggestion) counts.suggestions++;
    if (video) {
      const issues = [frame.status.unknown, frame.unknown, !frame.status.pointsValid && 'points',
        Object.values(frame.rivers).flat().some(t => !t.code) && 'river',
        Object.values(frame.melds).some(m => !m) && 'meld', phase === 'unknown' && 'buttons',
        decision.reason !== 'idle' && decision.reason].filter(Boolean);
      const reason = [...new Set(issues)].join('+');
      if (reason && review.length < 100 && ms - (lastSaved.get(reason) ?? -Infinity) >= 3000) {
        const png = file + '.png';
        writeFileSync(join(dir, 'review', png), encodePng(img));
        review.push(csv([png, ms, reason]));
        lastSaved.set(reason, ms);
      }
    }
    writeSync(fd, JSON.stringify({ file, ms, score, ...frame, ...decision, confirmed: observer.confirmed }) + '\n');
    summary += row(file, frame, decision);
  }
} finally { closeSync(fd); }
writeFileSync(report + '.tmp', summary);
renameSync(json + '.tmp', json);
renameSync(report + '.tmp', report);
const eventRows = events.map(e => csv([e.file, e.phase, e.frames, e.first, e.stable]));
if (video) writeFileSync(join(dir, 'review.csv'), '\uFEFF' + csv(['截圖','毫秒','待核對原因']) + review.join(''));
writeFileSync(join(dir, 'events.csv'), '\uFEFF' + csv(['起始截圖','操作階段','截圖張數','首個回放建議','連續兩張一致的提示']) + eventRows.join(''));
const outcomes = { events: events.length, answered: events.filter(e => e.first).length, stable: events.filter(e => e.stable).length };
if (video) writeFileSync(join(dir, 'summary.json'), JSON.stringify({ ...counts, ...metrics, ...outcomes, review: review.length }, null, 2));
console.log(dir, counts, outcomes);
