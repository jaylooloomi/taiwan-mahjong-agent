# 接著訓練 Mortal-S42 值不值得做

狀態：進行中（未完成，還沒有結論）

## 小型測試的設定（開跑前寫下）

只量速度，不比強弱，不更新任何權重。機器：雲端容器，Intel Xeon 2.10 GHz（family 6 model 207，有 AMX），4 個虛擬核心，15 GB 記憶體，沒有顯示卡。各項輪流跑，不同時跑。

| 測試 | 設定 | 量什麼 |
|---|---|---|
| 我們的引擎 | `arena.js --a mortal --b mortal --seed training-speed --matches 160 --jobs 4` | 每小時場數（含啟動），順便看出錯次數 |
| Mortal 自己的對戰程式 | `training/speed.py play`，64 副牌山＝256 場同時打，4 執行緒、bf16 | 每小時場數、每場幾次決定 |
| 讀成訓練樣本 | `training/speed.py read`，`RAYON_NUM_THREADS=1` | 每核心每秒幾筆、每場幾筆 |
| 前向＋反向 | `training/speed.py step`，批次 64、30 秒，隨機輸入 | 每筆多少運算量，用來推算顯示卡 |

成績檔：`data/training-self-play.jsonl`、`data/training-speed.jsonl`。
