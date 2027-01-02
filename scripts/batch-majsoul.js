import { Screen } from '../platform/windows/screen.js';
import { matches, frame } from './capture-majsoul.js';
import { encodePng } from '../platform/png.js';
import { loadPng } from './majsoul/png.js';
import { normalizeTable } from './majsoul/viewport.js';
import { practice } from './majsoul/autoplay.js';
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
// init records the empty room and uses the previous practice result as reference.
// room starts from that room, play resumes a match, end resumes from results.
if (!['init', 'room', 'play', 'end'].includes(process.argv[2]))
  throw Error('Expected init, room, play or end');
const s = new Screen(),
  dir = 'output/tenA/';
fs.mkdirSync(dir, { recursive: true });
try {
  const wins = (await s.windows()).filter(matches);
  if (wins.length !== 1) throw Error('window');
  const w = wins[0];
  async function snap() {
    const r = await frame(s, w);
    if (r?.width !== 1920 || r.height !== 1050) throw Error('size');
    return normalizeTable(r, [135, 121, 1651, 929]);
  }
  if (process.argv[2] === 'init') {
    fs.copyFileSync('output/practice.png', dir + 'end.png');
    fs.writeFileSync(dir + 'room.png', encodePng(await snap()));
    fs.writeFileSync(dir + 'start', String(Date.now()));
  } else {
    const room = loadPng(dir + 'room.png'),
      end = loadPng(dir + 'end.png');
    function similar(a, b, x, y, width, height, t) {
      let n = 0,
        d = 0;
      for (let j = y; j < y + height; j += 2)
        for (let i = x; i < x + width; i += 2)
          for (let k = 0; k < 3; k++) {
            const p = (j * 929 + i) * 4 + k;
            d += Math.abs(a.data[p] - b.data[p]);
            n++;
          }
      return d / n < t;
    }
    const empty = (a) =>
      similar(a, room, 360, 320, 200, 36, 8) &&
      similar(a, room, 780, 382, 120, 160, 9) &&
      similar(a, room, 485, 760, 130, 35, 16) &&
      similar(a, room, 220, 380, 540, 350, 15);
    const title = (a) => {
      let n = 0,
        hits = 0;
      for (let y = 320; y < 352; y++)
        for (let x = 424; x < 486; x++) {
          const j = (y * 929 + x) * 4;
          if (end.data[j + 1] > 175) {
            n++;
            if (a.data[j + 1] > 145) hits++;
          }
        }
      return n > 30 && hits / n > 0.82;
    };
    const final = (a) =>
      title(a) &&
      similar(a, end, 785, 756, 118, 35, 18) &&
      similar(a, end, 15, 385, 120, 20, 16);
    async function click(test, x, y) {
      for (let k = 0; k < 25; k++) {
        await sleep(800);
        if (!test(await snap())) continue;
        await s.send(
          'practiceHover ' + w.hwnd + ' ' + x + ' ' + y + ' ' + w.title,
        );
        await sleep(250);
        if (!test(await snap())) continue;
        await s.send(
          'hoverClick ' + w.hwnd + ' ' + x + ' ' + y + ' ' + w.title,
        );
        return;
      }
      fs.writeFileSync(dir + 'check.png', encodePng(await snap()));
      throw Error('guard ' + x);
    }
    let mode = process.argv[2];
    for (let i = 1; i <= 10; i++) {
      if (fs.existsSync(dir + i + '.png')) continue;
      if (mode === 'end') await click(final, 1633, 972);
      if (mode !== 'play') {
        await click(empty, 1118, 978);
        console.log('started', i);
        await sleep(6000);
      }
      let a = await snap();
      for (let t = 0; t < 60 && !practice(a); t++) {
        await sleep(1000);
        a = await snap();
      }
      fs.writeFileSync(dir + 'now.png', encodePng(a));
      if (!practice(a)) throw Error('practice badge');
      const log = fs.openSync(dir + i + '.log', 'a');
      const r = spawnSync(
        process.execPath,
        ['scripts/play-majsoul.js', '--practice'],
        { stdio: ['ignore', log, log], windowsHide: true },
      );
      fs.closeSync(log);
      if (r.error) throw r.error;
      if (r.status !== 0) throw Error('Practice runner failed, see match log');
      console.log(
        i,
        r.status,
        fs
          .readFileSync(dir + i + '.log', 'utf8')
          .trim()
          .split('\n')
          .at(-1),
      );
      await sleep(3200);
      const b = await snap();
      if (!final(b)) throw Error('not final');
      fs.writeFileSync(dir + i + '.png', encodePng(b));
      mode = 'end';
    }
  }
} finally {
  s.close();
}
