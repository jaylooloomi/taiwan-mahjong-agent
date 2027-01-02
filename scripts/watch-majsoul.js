import { setTimeout as sleep } from 'node:timers/promises';
import { Screen } from '../platform/windows/screen.js';
import { frame, matches } from './capture-majsoul.js';
import { readTable, trainTable } from './majsoul/table.js';
import { Observer } from './majsoul/observer.js';
import { normalizeTable, suggestionPoint } from './majsoul/viewport.js';

const rect = process.argv[2]?.split(',').map(Number);

// 單獨啟動，只讀取符合標題的視窗，不寫入截圖，不發送按鍵或滑鼠操作。
const observer = new Observer();
console.log('載入本機牌面樣本，Ctrl+C 結束。');
const model = trainTable();
const screen = new Screen();
let done = false, previous = '';
process.on('SIGINT', () => { done = true; });
function show(message) {
  if (message === previous) return;
  previous = message;
  if (process.stdout.isTTY) {
    process.stdout.cursorTo(0);
    process.stdout.clearLine(0);
    process.stdout.write(message);
  } else console.log(message);
}
try {
  const windows = (await screen.windows()).filter(matches);
  if (windows.length !== 1 || !/[\\/](chrome|msedge)\.exe/i.test(await screen.argsOf(windows[0].hwnd))) {
    throw Error('請只開啟一個 Chrome 或 Edge 雀魂遊戲視窗');
  }
  while (!done) {
    const img = await frame(screen, windows[0]);
    if (!img) { show('已切換或關閉視窗，停止辨識'); break; }
    const start = performance.now();
    const table = readTable(normalizeTable(img,rect), model);
    const status = observer.observe(table);
    const point = observer.confirmed && suggestionPoint(observer.confirmedFrame,observer.decision.suggestion,rect);
    show(performance.now() - start < 900 ? status + (point ? '  視窗座標 '+point.join(',') : '') : '辨識超時，請自行操作');
    await sleep(175);
  }
} finally {
  screen.close();
  console.log();
}
