# state-machine.md — 操作狀態機：合法／非法狀態轉移

狀態：`approved`（已核准）／`submitted`（已送出）／`confirmed`（已確認）／`failed`（失敗）／`unknown`（未知）。

## 合法轉移

| 從 | 到 | 意思 |
|---|---|---|
| approved | submitted | 核准後送出（留言文字未被改過，否則先重新核准） |
| approved | failed | 送出前就失敗（例如來源已不可讀） |
| submitted | confirmed | 外部回報成功，已確認 |
| submitted | failed | 外部回報失敗 |
| submitted | unknown | 回報中斷，不知道成沒成 |
| failed | approved | 重新核准後才能再送（不是直接重送） |
| unknown | confirmed | 查證外部結果：確認已成功 |
| unknown | failed | 查證外部結果：確認已失敗 |

## 非法轉移（程式會拋錯，測試有覆蓋）

- `approved -> confirmed`：沒送出不能直接說確認。
- `confirmed -> *`：已確認是終態，不能再轉。
- `unknown -> submitted`：**未知不盲目重試**。不知道成沒成時直接重送可能重複按讚／重複留言。
- `failed -> submitted`：失敗要先重新核准，不能直接重送。
- `submitted` 狀態下改留言文字後直接送出：改了文字要重新核准（`comment_hash` 變了）。

## unknown 的處理流程

1. 停在 `unknown`，不重送。
2. 查證外部結果（例如重讀該貼文看留言是否已出現）。
3. 查到了 → `confirmed` 或 `failed`。
4. 查不到 → 保持 `unknown`，交使用者處理（`resolveUnknown()` 回傳 `escalate-to-user`）。

## 核准綁定

核准時綁定四項：帳號、目標文章（Post ID＋Snapshot ID）、留言內容（雜湊）、操作類型。
任一項變了，舊核准失效。實作見 `src/action-state-machine.js`，測試見 `run-tests.js`。
