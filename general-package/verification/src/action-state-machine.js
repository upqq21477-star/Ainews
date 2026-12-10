'use strict';
/**
 * action-state-machine.js — v0.7 操作狀態機
 * 狀態：approved（已核准）/ submitted（已送出）/ confirmed（已確認）/
 *        failed（失敗）/ unknown（未知）
 * 未知不盲目重試：先查證外部結果，無法確認交使用者處理。
 * 核准綁定帳號、目標文章、留言內容、操作類型；核准後改了留言文字要重新核准。
 */
const { sha256Hex } = require('./id-model');

const STATES = ['approved', 'submitted', 'confirmed', 'failed', 'unknown'];
const TRANSITIONS = {
  approved: ['submitted', 'failed'],
  submitted: ['confirmed', 'failed', 'unknown'],
  confirmed: [],
  failed: ['approved'], // 重新核准後才能再送；不是直接重送
  unknown: [], // 未知只能走 resolveUnknown()，不能直接轉 submitted
};

class Action {
  constructor({ actionId, account, postId, snapshotId, type, commentText }) {
    if (!actionId || !account || !postId || !snapshotId || !type) throw new Error('action needs actionId, account, postId, snapshotId, type');
    if (!['like', 'comment', 'keep', 'drop'].includes(type)) throw new Error(`unknown action type: ${type}`);
    this.actionId = actionId; this.account = account; this.postId = postId;
    this.snapshotId = snapshotId; this.type = type;
    this.commentText = commentText || null;
    this.commentHash = commentText ? sha256Hex(commentText) : null;
    this.state = 'approved'; // 建立即代表已核准（核准綁定在建構時完成）
    this.history = [{ state: 'approved', at: new Date().toISOString(), note: 'approved with binding' }];
    this.needsReapproval = false;
  }
  /** 核准後改留言文字 → 雜湊變了，必須重新核准。 */
  editCommentText(newText) {
    if (this.commentText === newText) return { changed: false };
    this.commentText = newText; this.commentHash = sha256Hex(newText);
    this.needsReapproval = true;
    return { changed: true, needsReapproval: true };
  }
  reapprove() { this.needsReapproval = false; this.history.push({ state: this.state, at: new Date().toISOString(), note: 're-approved after edit' }); return this; }
  transition(to, note) {
    if (this.needsReapproval && to === 'submitted') throw new Error('comment text changed after approval: re-approval required before submit');
    if (!TRANSITIONS[this.state].includes(to)) throw new Error(`illegal transition ${this.state} -> ${to}`);
    this.state = to; this.history.push({ state: to, at: new Date().toISOString(), note: note || '' });
    return this;
  }
  submit() { return this.transition('submitted'); }
  confirm() { return this.transition('confirmed'); }
  fail(reason) { return this.transition('failed', reason); }
  markUnknown(reason) { return this.transition('unknown', reason); }
  /**
   * 未知狀態的處理：verify 是一個查證函式，回傳 'confirmed' | 'failed' | 'unresolved'。
   * 查不到 → 保持 unknown，交使用者處理；絕不自動重送。
   */
  resolveUnknown(verify) {
    if (this.state !== 'unknown') throw new Error('resolveUnknown only applies in unknown state');
    const result = verify(this);
    if (result === 'confirmed') { this.state = 'confirmed'; this.history.push({ state: 'confirmed', at: new Date().toISOString(), note: 'verified externally' }); return { outcome: 'confirmed' }; }
    if (result === 'failed') { this.state = 'failed'; this.history.push({ state: 'failed', at: new Date().toISOString(), note: 'verified as failed externally' }); return { outcome: 'failed' }; }
    return { outcome: 'unresolved', action: 'escalate-to-user', state: this.state };
  }
}

module.exports = { STATES, TRANSITIONS, Action };
