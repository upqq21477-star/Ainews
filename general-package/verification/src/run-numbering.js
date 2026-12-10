'use strict';
/**
 * run-numbering.js — v0.7 批次取號：唯一、不撞號（並行執行也要）
 * 做法：以檔案系統的 mkdir 作為原子鎖（mkdir 在同一路徑上只有一個能成功），
 * 鎖內讀取計數檔、+1、寫回、放鎖。async 並行呼叫也會排隊取號。
 * 計數檔預設放在呼叫端傳入的目錄；測試用 tmp 目錄，不污染專案。
 */
const fs = require('fs');
const path = require('path');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

class RunNumberAllocator {
  constructor(dir) { this.dir = dir; this.counterFile = path.join(dir, 'run-counter.json'); this.lockDir = path.join(dir, 'run-counter.lock'); }
  async _acquireLock() {
    for (let i = 0; i < 500; i++) {
      try { fs.mkdirSync(this.lockDir); return; } catch (e) { if (e.code !== 'EEXIST') throw e; await sleep(5); }
    }
    throw new Error('could not acquire run-number lock');
  }
  _releaseLock() { try { fs.rmdirSync(this.lockDir); } catch (_) { /* already gone */ } }
  async nextRunNumber(date) {
    fs.mkdirSync(this.dir, { recursive: true });
    await this._acquireLock();
    try {
      let data = { date: null, seq: 0 };
      if (fs.existsSync(this.counterFile)) data = JSON.parse(fs.readFileSync(this.counterFile, 'utf8'));
      if (data.date !== date) { data = { date, seq: 0 }; } // 換日歸零
      data.seq += 1;
      fs.writeFileSync(this.counterFile, JSON.stringify(data));
      return { runId: `run-${date}-${String(data.seq).padStart(3, '0')}`, seq: data.seq, date };
    } finally { this._releaseLock(); }
  }
}

module.exports = { RunNumberAllocator };
