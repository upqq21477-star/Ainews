'use strict';
/**
 * id-model.js — v0.7 ID 模型（參考實作）
 * Post ID 永久不變：post-<編號>，不含日期。
 * Snapshot ID = Post ID + 抓取日期 + 內容雜湊（每次內容變化產生新快照）。
 * 留言用平台留言 ID；拿不到才用替代編號並標記 uncertain。
 * 決定 / 歸檔 / 刪除都綁 Snapshot ID。另有 Run ID、Action ID、Archive ID。
 * 純 Node 內建 crypto，無外部依賴。
 */
const crypto = require('crypto');

function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function createPostId(seq) {
  if (!Number.isInteger(seq) || seq < 1) throw new Error('post seq must be a positive integer');
  return `post-${String(seq).padStart(6, '0')}`;
}

function parsePostId(postId) {
  const m = /^post-(\d+)$/.exec(String(postId || ''));
  if (!m) throw new Error(`invalid post id: ${postId}`);
  return { seq: Number(m[1]) };
}

function createSnapshotId(postId, collectedDate, content) {
  parsePostId(postId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(collectedDate)) throw new Error('collectedDate must be YYYY-MM-DD');
  const hash = sha256Hex(content == null ? '' : typeof content === 'string' ? content : JSON.stringify(content));
  return { snapshotId: `${postId}@${collectedDate}#${hash.slice(0, 16)}`, contentHash: hash, postId, collectedDate };
}

function createCommentId(platformCommentId, fallbackSeq) {
  if (platformCommentId) return { commentId: `cmt-${platformCommentId}`, source: 'platform', uncertain: false };
  if (!Number.isInteger(fallbackSeq)) throw new Error('fallback comment needs a seq');
  return { commentId: `cmt-fallback-${String(fallbackSeq).padStart(4, '0')}`, source: 'fallback', uncertain: true };
}

function createRunId(date, seq) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('run date must be YYYY-MM-DD');
  return `run-${date}-${String(seq).padStart(3, '0')}`;
}
function createActionId(runId, seq) {
  return `${runId}-act-${String(seq).padStart(3, '0')}`;
}
function createArchiveId(postId, snapshotHashShort) {
  return `arc-${postId}-${snapshotHashShort}`;
}

/** 決定必須綁 Snapshot ID，綁 Post ID 而已不算數。 */
function bindDecision({ decisionId, snapshotId, action, account }) {
  if (!decisionId || !snapshotId || !action || !account) throw new Error('decision needs decisionId, snapshotId, action, account');
  if (!snapshotId.includes('@') || !snapshotId.includes('#')) throw new Error('decision must bind a snapshot id, not just a post id');
  return { decisionId, snapshotId, action, account, boundAt: new Date().toISOString() };
}

module.exports = { sha256Hex, createPostId, parsePostId, createSnapshotId, createCommentId, createRunId, createActionId, createArchiveId, bindDecision };
