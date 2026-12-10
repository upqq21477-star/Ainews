'use strict';
/**
 * archive-proof.js — v0.7 歸檔證明
 * 內容雜湊綁定；舊版本證明不能授權刪除新版本；
 * 刪除前檢查「要刪的那個版本的雜湊已在歸檔裡」。
 */
const { sha256Hex } = require('./id-model');

class ArchiveStore {
  constructor() { this.archived = new Map(); /* contentHash -> {archiveId, snapshotId, archivedAt} */ }
  archive({ snapshotId, content, archiveId }) {
    if (!snapshotId) throw new Error('archive needs a snapshotId (no half-written record)');
    if (content == null) throw new Error('archive needs content to hash');
    const contentHash = sha256Hex(content);
    const rec = { archiveId: archiveId || `arc-${snapshotId}`, snapshotId, contentHash, archivedAt: new Date().toISOString() };
    this.archived.set(contentHash, rec);
    return rec;
  }
  hasHash(contentHash) { return this.archived.has(contentHash); }
  /** 刪除前檢查：傳入要刪版本的內容（或雜湊），只有該版本雜湊已歸檔才放行。 */
  canDelete({ content, contentHash }) {
    const hash = contentHash || sha256Hex(content);
    const rec = this.archived.get(hash);
    return rec ? { allowed: true, archiveId: rec.archiveId, contentHash: hash }
               : { allowed: false, reason: 'target version hash not in archive', contentHash: hash };
  }
  deleteIfArchived({ content, contentHash }) {
    const check = this.canDelete({ content, contentHash });
    if (!check.allowed) return { deleted: false, ...check };
    return { deleted: true, ...check };
  }
}

module.exports = { ArchiveStore, sha256Hex };
