# 雀魂影片離線辨識

從專案根目錄執行。需要 Python、OpenCV、NumPy、FFmpeg、ffprobe 和 Node.js。辨識沿用本機四場截圖的特徵，請保留 `output/majsoul/` 原始檔。影片不會送到網路，也不會載入日麻或台麻沙盒頁面。

```powershell
python scripts/video-majsoul.py output/majsoul-video/BV1d9UNBhEWN.mp4
python scripts/video-majsoul.py output/majsoul-video/BV1d9UNBhEWN.mp4 --fps 4 --start 58 --seconds 5
```

預設每秒兩張。可選每秒 1 到 4 張，開始時間及持續時間均以秒為單位。直播有固定邊框時可加 `--crop 0 0 1680 945`，四個數字是原片左上角 x、y 和寬、高。請依原片修改。程式以桌心面板搜尋常見比例並校正至 929 × 523 的牌桌範圍，嵌回舊版辨識器的視窗座標。面板消失時清除連續提示。

每次分析另建 `output/majsoul-video/影片名-時間/`。完成時才寫入 video.json，包含取樣設定與找到面板的張數。

| 檔案 | 內容 |
|---|---|
| summary.json | 各欄位有結果的張數與提示次數，未經人工核對，不能當正確率 |
| table.csv | 找到面板的畫面。首欄為原片取樣時間（毫秒），◆ 代表指示牌產生的寶牌 |
| table.jsonl | 所有取樣，含毫秒、面板相似度、原始辨識及未能提示原因。noPanel 表示沒有定位到桌心 |
| events.csv | 連續相同操作階段及回放建議 |
| review.csv、review/ | 需人工核對的原因與標準化 PNG，每種原因組合最短間隔三秒，每支影片最多一百張 |

只在完整辨識和狀態檢查通過後產生回放建議。浮水印遮住指示牌時保留可讀牌碼，寶牌數未知。三人場、牌譜回放、切換鏡頭和其他語系可能只有局部結果。四人場點數與牌數檢查不適用於三人場。影片未加入正式驗收集，程式不會自動拿預測結果訓練。
## 複查既有截圖

在專案根目錄用 PowerShell 執行下列指令。若只要複查指定批次，可將 $dirs 換成批次資料夾名稱清單。

~~~powershell
$dirs = Get-ChildItem output/majsoul-video -Directory |
  Where-Object { Test-Path "$($_.FullName)/summary.json" } |
  ForEach-Object Name
node scripts/review-majsoul.js $dirs
~~~

程式以各批次的 table.jsonl 對照 review 內的 PNG，更新 output/majsoul-video/recheck.html 和 recheck.json。點縮圖看原圖，點時間連結播放本機影片。離散截圖不串接為連續牌局。

初次複查的五個批次共 293 張，其中 75 張判為三麻，包含 71 張牌譜。副露欄可讀包含空副露，牌河分母是當次偵測的格數。部分本機截圖也用於校準，移除本機素材可能改變結果。覆蓋量無法取代獨立標註的準確率驗證。
