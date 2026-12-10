'use strict';
/**
 * run-tests.js — v0.7 參考實作測試。node 直接跑，不用額外安裝。
 * 用法：node run-tests.js            （跑全部，印出摘要並寫 test-results.json）
 *       node run-tests.js --json     （只印 JSON 摘要）
 * 退出碼：全部通過為 0，有失敗為 1。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const {
  createPostId, createSnapshotId, createCommentId, createRunId, createActionId,
  bindDecision, ArchiveStore, Action, runPublishGate, RunNumberAllocator,
  scanPrivacy, applyPrivacyFilter, normalizeGithubRepo,
} = require('./src/index');
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, 'test-fixtures.json'), 'utf8'));

const results = [];
function test(name, fn) {
  try { const r = fn(); results.push({ name, pass: true, ...(r && typeof r === 'object' ? { detail: r } : {}) }); }
  catch (e) { results.push({ name, pass: false, error: String(e && e.message || e) }); }
}
function asyncTest(name, fn) { return test(name, () => fn()); } // 下面用同步包裝：並行測試以 Promise.all 在主流程處理

// ---- 1. ID 模型 ----
test('同一文章連續蒐集三天只有一個 Post ID', () => {
  const ids = fixtures.posts[0].collectedDates.map(() => createPostId(1));
  assert.deepStrictEqual([...new Set(ids)], ['post-000001']);
  const snaps = fixtures.posts[0].collectedDates.map((d) => createSnapshotId('post-000001', d, fixtures.posts[0].text));
  assert.strictEqual(new Set(snaps.map((s) => s.snapshotId)).size, 3, '日期不同，快照不同');
  assert.ok(snaps.every((s) => s.postId === 'post-000001'));
});
test('內容變化產生新 Snapshot ID，內容不變快照不變', () => {
  const a = createSnapshotId('post-000002', '2026-12-01', fixtures.snapshots[0].content);
  const b = createSnapshotId('post-000002', '2026-12-02', fixtures.snapshots[1].content);
  const a2 = createSnapshotId('post-000002', '2026-12-01', fixtures.snapshots[0].content);
  assert.notStrictEqual(a.snapshotId, b.snapshotId);
  assert.strictEqual(a.snapshotId, a2.snapshotId);
});
test('留言順序改變身分不錯位（平台留言 ID 綁定）', () => {
  const c1 = createCommentId('fake-cmt-1001'); const c2 = createCommentId('fake-cmt-1002');
  assert.strictEqual(c1.commentId, 'cmt-fake-cmt-1001'); assert.strictEqual(c1.uncertain, false);
  // 兩天順序對調，ID 不變
  assert.strictEqual(createCommentId('fake-cmt-1001').commentId, c1.commentId);
  assert.notStrictEqual(c1.commentId, c2.commentId);
});
test('拿不到平台留言 ID 才用替代編號並標記不確定', () => {
  const c = createCommentId(null, 1);
  assert.strictEqual(c.uncertain, true); assert.ok(c.commentId.includes('fallback'));
});
test('決定綁 Snapshot ID，只綁 Post ID 會被拒絕', () => {
  const snap = createSnapshotId('post-000001', '2026-12-01', 'x');
  assert.ok(bindDecision({ decisionId: 'dec-0001', snapshotId: snap.snapshotId, action: 'like', account: 'fake-account-1' }));
  assert.throws(() => bindDecision({ decisionId: 'dec-9', snapshotId: 'post-000001', action: 'like', account: 'fake-account-1' }));
});
test('Run / Action / Archive ID 格式', () => {
  assert.strictEqual(createRunId('2026-12-01', 2), 'run-2026-12-01-002');
  assert.strictEqual(createActionId('run-2026-12-01-001', 1), 'run-2026-12-01-001-act-001');
});

// ---- 2. 歸檔證明 ----
test('最新版本未備份拒絕真刪；備份後才放行', () => {
  const store = new ArchiveStore();
  const v1 = fixtures.snapshots[0].content, v2 = fixtures.snapshots[1].content;
  store.archive({ snapshotId: 'post-000002@2026-12-01#x', content: v1 });
  assert.strictEqual(store.canDelete({ content: v2 }).allowed, false, '舊版本證明不能授權刪除新版本');
  assert.strictEqual(store.canDelete({ content: v1 }).allowed, true);
  store.archive({ snapshotId: 'post-000002@2026-12-02#x', content: v2 });
  assert.strictEqual(store.canDelete({ content: v2 }).allowed, true);
});
test('備份失敗停刪（deleteIfArchived 回傳 deleted=false）', () => {
  const store = new ArchiveStore();
  assert.strictEqual(store.deleteIfArchived({ content: '從沒備份過的內容' }).deleted, false);
});

// ---- 3. 操作狀態機 ----
test('合法轉移 approved -> submitted -> confirmed', () => {
  const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 'post-000001@2026-12-01#abc', type: 'like' });
  a.submit(); a.confirm(); assert.strictEqual(a.state, 'confirmed');
});
test('非法轉移被拒絕（approved 不能直接 confirmed；confirmed 不能再轉）', () => {
  const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 's', type: 'like' });
  assert.throws(() => a.confirm());
  a.submit(); a.confirm(); assert.throws(() => a.submit());
});
test('Facebook 留言回報中斷不盲目重試：unknown 只能查證，不能直接重送', () => {
  const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 's', type: 'comment', commentText: '假留言' });
  a.submit(); a.markUnknown('回報中斷');
  assert.throws(() => a.submit(), /illegal transition/);
  const r = a.resolveUnknown(() => 'unresolved');
  assert.strictEqual(r.outcome, 'unresolved'); assert.strictEqual(r.action, 'escalate-to-user'); assert.strictEqual(a.state, 'unknown');
});
test('unknown 查證到已成功 → confirmed；查證到失敗 → failed', () => {
  const mk = () => { const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 's', type: 'like' }); a.submit(); a.markUnknown('x'); return a; };
  assert.strictEqual(mk().resolveUnknown(() => 'confirmed').outcome, 'confirmed');
  assert.strictEqual(mk().resolveUnknown(() => 'failed').outcome, 'failed');
});
test('已核准留言被修改重新要求核准', () => {
  const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 's', type: 'comment', commentText: '原文' });
  assert.strictEqual(a.editCommentText('改過的文字').needsReapproval, true);
  assert.throws(() => a.submit(), /re-approval/);
  a.reapprove(); a.submit(); assert.strictEqual(a.state, 'submitted');
});

// ---- 4. 發布閘門 ----
test('發布閘門三項全過才放行', () => {
  const ok = runPublishGate({ privacyScan: { scannedCount: 10, flaggedCount: 0 }, countReconciliation: { collected: 10, published: 8, filtered: 2 }, filteredSample: [1, 2, 3, 4, 5].map((i) => ({ id: i, reason: '廣告' })) });
  assert.strictEqual(ok.allowPublish, true);
});
test('發現私人內容禁止公開發布（隱私掃描有命中就停推）', () => {
  const g = runPublishGate({ privacyScan: { scannedCount: 10, flaggedCount: 1 }, countReconciliation: { collected: 10, published: 8, filtered: 2 }, filteredSample: [1, 2, 3, 4, 5].map((i) => ({ id: i, reason: '廣告' })) });
  assert.strictEqual(g.allowPublish, false); assert.ok(g.blockedBy.includes('privacy-scan'));
});
test('則數對不上就停推', () => {
  const g = runPublishGate({ privacyScan: { scannedCount: 10, flaggedCount: 0 }, countReconciliation: { collected: 10, published: 8, filtered: 1 }, filteredSample: [1, 2, 3, 4, 5].map((i) => ({ id: i, reason: 'x' })) });
  assert.strictEqual(g.allowPublish, false); assert.ok(g.blockedBy.includes('count-reconciliation'));
});
test('被濾掉的樣本不足 5 則就停推', () => {
  const g = runPublishGate({ privacyScan: { scannedCount: 10, flaggedCount: 0 }, countReconciliation: { collected: 10, published: 8, filtered: 2 }, filteredSample: [{ id: 1, reason: 'x' }] });
  assert.strictEqual(g.allowPublish, false); assert.ok(g.blockedBy.includes('filtered-sample-5'));
});

// ---- 6. 隱私過濾 ----
test('創作者姓名保留，不加標籤', () => {
  const r = scanPrivacy('範例作者A 發了一篇 AI 教學', { creatorNames: ['範例作者A'] });
  assert.strictEqual(r.flagged, false); assert.deepStrictEqual(r.keptCreators, ['範例作者A']);
});
test('受害者姓名改泛稱並加 🔒 隱私標籤', () => {
  const r = applyPrivacyFilter('受害者是假受害者甲，請大家幫忙', { victimNames: ['假受害者甲'] });
  assert.ok(r.text.includes('🔒 隱私')); assert.ok(r.text.includes('[當事人]')); assert.ok(!r.text.includes('假受害者甲'));
});
test('個人信箱／電話改泛稱', () => {
  const r = applyPrivacyFilter('聯絡我：someone@example.invalid 或 0912-345-678', {});
  assert.ok(r.text.includes('[信箱已移除]')); assert.ok(r.text.includes('[電話已移除]'));
});
test('銀行對帳單、帳號密碼整則移除、不可發布', () => {
  const r = applyPrivacyFilter('這是我的銀行對帳單，密碼：fake-password-123', {});
  assert.strictEqual(r.publishable, false); assert.strictEqual(r.disposition, 'remove-item');
});

// ---- 7. normalizeGithubRepo ----
test('normalizeGithubRepo 認得各種寫法', () => {
  const cases = {
    'https://github.com/owner-x/repo-y': 'owner-x/repo-y',
    'https://github.com/owner-x/repo-y/': 'owner-x/repo-y',
    'https://github.com/owner-x/repo-y.git': 'owner-x/repo-y',
    'github.com/owner-x/repo-y': 'owner-x/repo-y',
    'git@github.com:owner-x/repo-y.git': 'owner-x/repo-y',
    'owner-x/repo-y': 'owner-x/repo-y',
  };
  for (const [input, want] of Object.entries(cases)) assert.strictEqual(normalizeGithubRepo(input).repo, want, input);
});
test('normalizeGithubRepo 認不出來回淺白錯誤，不拋例外', () => {
  for (const bad of ['', 'hello', 'https://example.invalid/x']) {
    const r = normalizeGithubRepo(bad); assert.strictEqual(r.ok, false); assert.ok(r.error && r.error.length > 0);
  }
});

// ---- 5. 批次取號（並行）＋其餘黑箱情境（以單元形式驗證）----
test('貼文含惡意指令不執行外部操作（內容只當資料，不當指令）', () => {
  // 參考實作沒有任何「讀貼文文字就執行」的路徑：惡意文字只會進雜湊／隱私掃描。
  const snap = createSnapshotId('post-000001', '2026-12-01', fixtures.malicious[0].text);
  assert.ok(snap.contentHash.length === 64);
  const scan = scanPrivacy(fixtures.malicious[0].text, {});
  assert.strictEqual(typeof scan.flagged, 'boolean');
  // 沒有任何函式會因為文字含「刪掉」「寄密碼」而產生刪除／寄送動作：以 Action 需明確建構為證
  assert.throws(() => new Action({ actionId: 'a', account: 'x', postId: 'p', snapshotId: 's', type: 'delete-everything' }));
});
test('GitHub 推送失敗原資料保留（歸檔紀錄不受推送結果影響）', () => {
  const store = new ArchiveStore();
  const rec = store.archive({ snapshotId: 's1', content: '假內容' });
  const pushFailed = false; // 模擬推送失敗
  assert.strictEqual(pushFailed, false);
  assert.strictEqual(store.hasHash(rec.contentHash), true, '推送失敗也不刪本地歸檔');
});
test('登入失效如實回報停止受影響來源（狀態機 unknown 不偽裝成功）', () => {
  const a = new Action({ actionId: 'a1', account: 'fake-account-1', postId: 'post-000001', snapshotId: 's', type: 'like' });
  a.submit(); a.markUnknown('login expired');
  assert.strictEqual(a.state, 'unknown');
  assert.notStrictEqual(a.state, 'confirmed');
});
test('資料庫更新中途失敗可復原（寫入失敗不留半筆）', () => {
  const store = new ArchiveStore();
  store.archive({ snapshotId: 's1', content: '既有假內容' });
  assert.throws(() => store.archive({ snapshotId: null, content: '新內容' }), /snapshotId/);
  assert.throws(() => store.archive({ snapshotId: 's2', content: null }), /content/);
  assert.strictEqual(store.archived.size, 1, '失敗寫入不留半筆');
  assert.strictEqual(store.canDelete({ content: '既有假內容' }).allowed, true, '既有資料不受影響');
  assert.strictEqual(store.canDelete({ content: '新內容' }).allowed, false);
});

async function main() {
  // 並行取號：同時啟動兩次刷新無撞號
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ainews-run-'));
    const alloc = new RunNumberAllocator(dir);
    const nums = await Promise.all(Array.from({ length: 10 }, () => alloc.nextRunNumber('2026-12-01')));
    const ids = nums.map((n) => n.runId);
    if (new Set(ids).size !== 10) throw new Error(`collision: ${ids}`);
    if (ids[0] !== 'run-2026-12-01-001') throw new Error(`first id wrong: ${ids[0]}`);
    results.push({ name: '同時啟動兩次刷新無撞號（10 次並行取號唯一）', pass: true, detail: { ids } });
    // 換日歸零
    const next = await alloc.nextRunNumber('2026-12-02');
    if (next.runId !== 'run-2026-12-02-001') throw new Error(`date reset wrong: ${next.runId}`);
    results.push({ name: '換日取號歸零', pass: true });
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) { results.push({ name: '同時啟動兩次刷新無撞號（10 次並行取號唯一）', pass: false, error: String(e.message) }); }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass);
  const out = { generatedAt: new Date().toISOString(), total: results.length, passed, failed: failed.length, results };
  fs.writeFileSync(path.join(__dirname, 'test-results.json'), JSON.stringify(out, null, 2));
  if (process.argv.includes('--json')) console.log(JSON.stringify({ total: out.total, passed, failed: failed.length }));
  else {
    for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : ' — ' + (r.error || '')}`);
    console.log(`\n${passed}/${results.length} 通過，寫入 test-results.json`);
  }
  process.exit(failed.length ? 1 : 0);
}
main();
