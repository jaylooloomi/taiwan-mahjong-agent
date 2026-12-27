# 日麻模型版：Mortal-S42

**這不是我們訓練的模型。** 日麻沙盒的「模型版」用的是第三方訓練的 [Mortal-S42](https://huggingface.co/haor/Mortal-S42)。

| 項目 | 內容 |
|---|---|
| 作者 | haor（Hugging Face） |
| 版本 | [`524981f`](https://huggingface.co/haor/Mortal-S42/tree/524981f21a929e3c3b269f65af79b84163bd02ca) 的 `weights/s42-inference.pth` |
| 授權 | 權重是 Apache-2.0（原作者的 [NOTICE](https://huggingface.co/haor/Mortal-S42/blob/524981f21a929e3c3b269f65af79b84163bd02ca/NOTICE)），全文在 [LICENSE](LICENSE)；原作者的聲明附在 [NOTICE](NOTICE)，裡面提到的 AGPL 程式這裡沒有放 |
| 我們改了什麼 | 只轉換格式：用 `scripts/riichi-lab/export-model.py` 把權重轉成 `model.onnx`，數值沒有改 |
| `model.onnx` 的 sha256 | `fb12fde86c0769d47380f0313bb4494570d3c36000d3ce85eed6686a0312dfc7` |

## 程式是自己寫的

Mortal 的程式是 AGPL-3.0，這裡**沒有放進它的任何程式碼**。輸入轉換在 `src/ai/riichi/model/`，分兩手寫：看過原版的人只寫一份文字規格，另一個沒看過原版的人照規格從零寫。裏寶牌的機率表也是用自己的對局統計的。這個專案維持 MIT。

跑模型用的 [onnxruntime-web](https://github.com/microsoft/onnxruntime) 1.31.1 是 Microsoft 的，MIT 授權，放在 `vendor/onnxruntime-web/`。

## 跟原版一不一樣

一樣（2026-12-27 核對）：

| 核對什麼 | 次數 | 不同 |
|---|---:|---:|
| 選的動作，和外部獨立程序的 mortal 在同一個局面各選一次 | 14,119 次決定（97 場） | 0 |
| 同上，專挑最後一局、自己墊底（9 次能胡而不胡） | 4,485 次決定（240 場） | 0 |
| 模型輸入的每一格 | 29,327 份 | 0 |

兩邊唯一刻意的不同是裏寶牌機率表：原版的表沒有拿來用。它只影響輸入裡少數幾格，1,988 份裡改變選擇 1 次。

瀏覽器裡每次決定約 0.1 秒。

重新核對（要先裝好外部的 mortal，見 [bench/README](../../scripts/riichi-lab/bench/README.md)）：

```bash
node scripts/riichi-lab/bench/model-check.js 5 種子
```

## 限制

- 只給日本麻將用，台灣麻將完全沒動。
- 模型只給每個選擇的分數，不說理由，也沒有放槍率。
- 強度的數據在[排名文件](../../docs/riichi-ranking.md)的 mortal。
