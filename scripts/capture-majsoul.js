import { mkdirSync, statfsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Screen } from '../platform/windows/screen.js';
import { encodePng } from '../platform/png.js';

const stamp = () => new Date().toISOString().replaceAll(':', '-');
const GiB = 1024 ** 3;
export const matches = w => /^(雀魂(?:麻將|麻将)?|Mahjong Soul|じゃんたま)(?: - (?:Google Chrome|Microsoft Edge))?$/i.test(w.title);

export async function frame(screen, target) {
  const check = async () => (await screen.windows()).some(w =>
    w.hwnd === target.hwnd && w.pid === target.pid && w.title === target.title);
  if (!await check()) return;
  const { img } = await screen.captureWindow(target.hwnd);
  if (await check()) return img;
}

// 倒數區亮起時加拍兩張，讓短暫的吃碰提示也有機會連續確認。
// 大廳等亮色畫面也可能觸發，持續亮著時恢復原頻率以限制磁碟用量。
export function captureCadence() {
  let streak = 0, buttons = false;
  return img => {
    let bright = 0;
    if (img?.width === 929 && img.height === 1022) {
      for (let y = 663; y <= 715; y += 2) {
        for (let x = 690; x <= 760; x += 2) {
          const i = (y * img.width + x) * 4;
          if (img.data[i] > 172 && img.data[i + 1] > 127) bright++;
        }
      }
    }
    // 吃碰或按下立直後倒數會持續，按鈕消失時也需要加拍選牌畫面。
    let lit = 0;
    if (bright > 25) {
      for (let y = 674; y < 706; y++) for (let x = 451; x < 660; x++) {
        const i = (y * img.width + x) * 4;
        if (img.data[i] > 180 && img.data[i+1] > 105) lit++;
      }
    }
    if (buttons && lit < 300) streak = 0;
    buttons = lit > 400;
    streak = bright > 25 ? streak + 1 : 0;
    return streak && streak <= 2 ? 250 : 1000;
  };
}

async function main() {
  const interval = captureCadence();
  const dir = fileURLToPath(new URL('../output/majsoul/' + stamp(), import.meta.url));
  const screen = new Screen();
  const input = createInterface({ input: process.stdin, output: process.stdout });
  let active = false, done = false, target, previous, count = 0, bytes = 0, waiting = false;
  input.on('line', line => {
    if (line.trim().toLowerCase() === 'q') return input.close();
    active = !active;
    console.log(active ? '尋找雀魂視窗…' : '已暫停，按 Enter 繼續');
  });
  input.on('close', () => { done = true; });
  input.on('SIGINT', () => input.close());
  console.log('登入後請讓雀魂保持在獨立視窗，按 Enter 開始或暫停，輸入 q 再按 Enter 結束。', dir);
  try {
    while (!done) {
      if (!active) { await sleep(150); continue; }
      const start = Date.now();
      if (!target) {
        const candidates = (await screen.windows()).filter(matches);
        if (candidates.length === 1 && /[\\/](chrome|msedge)\.exe/i.test(await screen.argsOf(candidates[0].hwnd))) {
          target = candidates[0];
          console.log('已鎖定', target.title);
        } else {
          console.log('請只保留一個 Chrome 或 Edge 雀魂遊戲視窗，再按 Enter。');
          active = false;
          continue;
        }
      }
      const img = await frame(screen, target).catch(error => {
        if (!error.message.includes('minimized')) throw error;
      });
      if (!img && !waiting) console.log('視窗暫時無法擷取，等待原雀魂視窗恢復。Enter 暫停，q 結束。');
      if (img && waiting && active && !done) console.log('已重新確認原雀魂視窗，恢復截圖。');
      waiting = !img;
      if (img && active && !done && (previous?.width !== img.width || !Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length).equals(previous.data))) {
        if (!count) mkdirSync(dir, { recursive: true });
        const png = encodePng(img);
        const disk = statfsSync(dir);
        if (bytes + png.length > 4 * GiB || disk.bavail * disk.bsize < GiB + png.length) {
          console.log('達到單次 4 GiB 上限或剩餘空間不足 1 GiB，停止錄製。');
          break;
        }
        writeFileSync(join(dir, stamp() + '.png'), png, { flag: 'wx' });
        previous = img;
        bytes += png.length;
        if (++count === 1 || count % 30 === 0) console.log('已存', count, '張', Math.ceil(bytes / 1048576), 'MiB');
      }
      await sleep(Math.max(0, interval(img) - (Date.now() - start)));
    }
  } finally {
    input.close();
    screen.close();
    console.log('結束，共存了', count, '張', dir);
  }
  if (count && process.argv.includes('--report')) {
    console.log('正在本機分析本場截圖，請等到報告完成。');
    const result = spawnSync(process.execPath, ['scripts/table-majsoul.js', dir], {
      cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: 'inherit',
    });
    if (result.status === 0) console.log('報告完成，請查看本場資料夾的 table.csv 和 events.csv');
    else {
      console.error('未完成分析，原始截圖已保留。', result.error?.message ?? '');
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
