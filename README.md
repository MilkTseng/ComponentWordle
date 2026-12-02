# ComponentWordle

ComponentWordle 是一款以繁體中文部件作為猜測元素的 Wordle 類型遊戲。玩家需要在 6 次機會內，按照正確順序組合出由 5 個部件構成的謎底。專案也包含「組字達人」，可用部件自由組字、收集漢字並取得注音提示。

## 功能

- 以綠、黃、灰三種顏色提示部件位置與存在狀態
- 顯示目前輸入部件的組字參考
- 支援淺色與深色主題
- 可複製 Emoji 格式的遊戲結果
- 題目、鍵盤與組字資料皆由 JSON 載入
- 組字達人：至少選 2 個部件組成新字並送出；用 n 個部件組出一字則得 n 分。

### 組字達人提示點數

題目最高總分為各部件數乘上該類字數後加總。基準提示預算 `H_max` 為最高總分的 30%，無條件捨去。第 `x` 個門檻的基準累計點數為 `floor(H_max × x(x+1) / 90)`，每次以相鄰門檻的基準累計差額計算。10%～90% 的差額低於 2 點時以 2 點發放。3% 的固定獎勵另外計算，因此實際總發放點數可能高於基準預算。

## 專案結構

```text
ComponentWordle/
├── index.html       # 網頁結構
├── styles.css       # 自訂樣式
├── app.js           # 遊戲邏輯
├── game-progress.js # 每日題目載入與存檔
├── puzzle/          # 每日題目與日期清單
├── previous.html    # 上次題目與唯讀紀錄
├── master.html      # 組字達人頁面
├── master.css       # 組字達人樣式
├── master.js        # 組字達人邏輯
└── README.md
```

## 執行方式

專案透過 `fetch()` 載入每日題目 JSON，請使用網頁伺服器而不是直接雙擊 `index.html` 開啟。

```bash
cd ComponentWordle
python3 -m http.server 4173
```

然後在瀏覽器開啟：

<http://localhost:4173>

組字達人：<http://localhost:4173/master.html>

## 資料設定

每日題目存放於 `puzzle/YYYY-MM-DD.json`。日期寫在檔名即可，新增題目時也將日期列入 `puzzle/schedule.json`，讓遊戲找到已上線的題目。新題依瀏覽器當地時間在排定日期的午夜開放，開啟或重新整理頁面時才會選題。頁面跨過午夜仍可繼續玩原題，進度照常儲存。未排題的日期沿用最近一期的題目與進度。

每份題目包含以下欄位。

- `targetPuzzle`：本局謎底與部件順序
- `standaloneComponents`：可單獨成字的部件
- `keyboardRows`：鍵盤顯示的部件與變形
- `charCombos`：部件組合、對應漢字與注音

修改當日題目後，重新整理即可套用並重置該日存檔。先前日期的存檔會保留在同一瀏覽器，可從右上角選單的「上次題目」查看最近一期的輸入和解答。

## 技術

- HTML
- CSS
- JavaScript
- Tailwind CSS
- JSON
