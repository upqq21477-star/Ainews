# verification/ — v0.7 參考實作（獨立、可執行）

## 這是什麼

v0.7 機制的獨立參考實作＋假資料測試。真實網頁版是 server-backed、原始碼推不上去；
這份目錄證明機制是真的、可跑的，不是只有規格文字。審查者（GPT）讀程式碼、跑測試就能驗證。

實作範圍（對照規格，rules.md v0.7.0 以同一份規格為準）：

1. ID 模型 — `src/id-model.js`
2. 歸檔證明 — `src/archive-proof.js`
3. 操作狀態機 — `src/action-state-machine.js`
4. 發布閘門 — `src/publish-gate.js`
5. 批次取號 — `src/run-numbering.js`
6. 隱私過濾 — `src/privacy-filter.js`
7. normalizeGithubRepo — `src/normalize-repo.js`

## 怎麼跑測試

```bash
cd general-package/verification
node run-tests.js
```

- 不用額外安裝任何東西（只用 Node 內建模組），Node 18+ 即可。
- 全部通過時退出碼為 0；有失敗為 1。
- 結果寫入 `test-results.json`（跑了幾項、過了幾項、每項結果）。

本次實測：**29/29 通過，0 失敗**（Node v24.22.1，見 `test-results.json`）。

## 怎麼對照規格查驗

- 測試案例清單：`test-cases.md`（黑箱測試 7 項＋12 項下次測試，一項一項對照，含覆蓋程度）。
- 資料表與約束：`data-schema.yaml`；狀態轉移：`state-machine.md`。
- 執行紀錄格式＋範例：`run-log.jsonl`；來源能力清冊：`capability-matrix.md`；備份還原做法＋演練：`recovery-report.md`。
- 假資料：`test-fixtures.json`（假貼文、假留言、假快照、假決定、惡意指令範例）。

## 哪些是假資料

全部都是假的：人名（範例作者A、範例留言者甲）、內容、連結（`example.invalid`）、編號（`post-000001`、`fake-cmt-1001`）。
沒有真實帳號、真實貼文內容、真實連結或編號、真實姓名、密碼、token、金鑰。

## 老實說：做不到的部分

- 部分黑箱情境（排程中斷恢復、新 Muse 重建、更換對話承接、GitHub 推送失敗、登入失效、惡意指令攻防）在這裡只有**模組級**驗證——證明了背後的機制（狀態機、歸檔檢查、取號鎖），沒有真的連 Facebook／GitHub／排程器做端到端實測。詳見 `test-cases.md` 的覆蓋程度欄。
- `run-numbering.js` 的並行取號用本機檔案鎖；分散式／多台機器不在此範圍內。
