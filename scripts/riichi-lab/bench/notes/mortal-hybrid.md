# Mortal 打牌、立直交給 `standard`，有沒有比原版 Mortal 強

權重是第三方的 [Mortal-S42](https://huggingface.co/haor/Mortal-S42)（作者 haor，Apache-2.0），程式是 [Mortal](https://github.com/Equim-chan/Mortal)（AGPL-3.0，只放在 `output/riichi-ext/`，不進 repo）。兩者都不是我們的。只做離線模擬，純供學術研究。

起因：把 `standard` 的立直換成 Mortal 的，兩桌平均每局少 46 ± 15 點，所以猜反過來會變強。這只是猜測：Mortal 默聽後自己接著打，結果可能不同；它是為名次訓練的，少立直也可能是對的。

## 候選

| 代號 | 比賽名稱 | 做法 |
|---|---|---|
| H1 | `mix:call+threat+near+far` | 可以立直的那一巡整個交給 `standard`，打哪張、槓、自摸都是；其他照 Mortal |
| H2 | `hybrid` | 一律先問 Mortal。它要立直，或它打的那張可以宣告立直卻選默聽時，才由 `standard` 比「那一張」立直和默聽的分數；打哪張、槓、自摸仍照 Mortal |

- H2 的程式是 `teacher/hybrid.js`。`standard` 的評估直接用現有的 `rank()`，沒有改 `src/`；測試證明單問一張和它平常的決定相同。
- Mortal 已經喊了立直、`standard` 改成默聽時，拿掉那個 `reach` 事件，把這一場重放一次。測試用另一個從真實事件重建的 Mortal 逐步比，每次決定都相同。
- `standard` 是現在的預設（`swap=1`）。

## 設定（開跑前寫下，之後不改）

### 第一步，挑選

- 種子 `mortal-hybrid-tune`，牌山 0～299；H1、H2、原版 `mortal`，對 `basic` ×3 和對 `majiang` ×3，每桌各 1,200 場。
- 選兩桌平均每局差（和 `mortal`，同牌山成對）較高的那一個。兩個都不高於 `mortal` 就停止，記為沒通過。

### 第二步，驗收

- 種子 `mortal-hybrid-valid`，牌山 0～1199；只驗選出來的那一個，和原版 `mortal` 各 4,800 場 × 2 桌。
- 通過標準，全部都要符合：
  - a. 兩桌平均的每局差高於 2 個標準誤
  - b. 兩桌的每局差都不是負的
  - c. 兩桌平均的平均名次差不大於 0（名次數字越小越好）
  - d. 兩桌的放槍率都沒有高超過 2 個標準誤
  - e. 出錯沒有比原版多，而且低於決定次數的 0.1%
- 兩桌平均的誤差：先把同一編號牌山的兩桌差平均，再以牌山為單位計算。
- 打滿才判定，中途不停、不加場。沒打滿就寫「未完成」。
- 判定由 `teacher/hybrid-report.js` 照上面的標準計算。

## 環境確認（種子 `smoke`，不算成績）

- 4 核心、Node 22。Mortal 對 `majiang`、對 `basic` 各重打 10 副牌山，和以前存的 `mortal-*-smoke.jsonl` 逐欄相同。
- majiang-ai 一半以上的時間在重算向聽數，`fast-majiang.js` 把算過的記住：同 10 副牌山所花的 CPU 時間從 768 秒降到 322 秒，成績逐欄相同。所有參賽者都用同一套。
- `npm test`：1,798 項，過 1,743、跳過 54、沒過 1。沒過的是 `test/sites/accounts.test.js` 的「換帳號時只關那個帳號的視窗」：它比 Windows 路徑，在 Linux 上沒改過的 `main`（b654bf3）也一樣沒過，和這次的改動無關。

## 重跑

```bash
bash scripts/riichi-lab/bench/setup/mortal.sh
```

```bash
bash scripts/riichi-lab/bench/hybrid.sh tune
```

```bash
node scripts/riichi-lab/bench/teacher/hybrid-report.js tune
```
