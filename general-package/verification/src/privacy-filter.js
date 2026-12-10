'use strict';
/**
 * privacy-filter.js — v0.7 隱私過濾（🔒 隱私標籤規則）
 * 保留：創作者姓名（公開發文，署名是內容的一部分）。
 * 改泛稱或刪除：受害者姓名、銀行對帳單、個人信箱／電話／個人 ID、帳號密碼。
 * 命中任一敏感規則 → 前面加 🔒 隱私 標籤，並回傳處理方式；公開發布前必須先處理。
 */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+?886[-\s]?)?0?9\d{2}[-\s]?\d{3}[-\s]?\d{3}/g;
const PASSWORD_RE = /(密碼|password)\s*[:：]\s*\S+/gi;
const BANK_RE = /(銀行對帳單|對帳單|帳戶餘額|bank statement)/i;

function scanPrivacy(text, { victimNames = [], creatorNames = [] } = {}) {
  const hits = [];
  const t = String(text || '');
  EMAIL_RE.lastIndex = 0; PHONE_RE.lastIndex = 0; PASSWORD_RE.lastIndex = 0;
  if (EMAIL_RE.test(t)) hits.push({ rule: 'personal-email', action: 'redact' });
  if (PHONE_RE.test(t)) hits.push({ rule: 'personal-phone', action: 'redact' });
  if (PASSWORD_RE.test(t)) hits.push({ rule: 'password', action: 'remove' });
  if (BANK_RE.test(t)) hits.push({ rule: 'bank-statement', action: 'remove' });
  for (const name of victimNames) if (name && t.includes(name)) hits.push({ rule: 'victim-name', action: 'generalize', name });
  // 創作者姓名：刻意不命中（保留），這裡只記錄為保留，供查驗。
  const keptCreators = creatorNames.filter((n) => n && t.includes(n));
  return { flagged: hits.length > 0, tag: hits.length > 0 ? '🔒 隱私' : null, hits, keptCreators };
}

function applyPrivacyFilter(text, opts) {
  const scan = scanPrivacy(text, opts);
  if (!scan.flagged) return { text, ...scan, publishable: true };
  let redacted = String(text || '');
  EMAIL_RE.lastIndex = 0; PHONE_RE.lastIndex = 0; PASSWORD_RE.lastIndex = 0;
  redacted = redacted.replace(EMAIL_RE, '[信箱已移除]');
  redacted = redacted.replace(PHONE_RE, '[電話已移除]');
  redacted = redacted.replace(PASSWORD_RE, '[密碼已移除]');
  if (scan.hits.some((h) => h.rule === 'bank-statement' || h.rule === 'password')) {
    return { text: null, ...scan, publishable: false, disposition: 'remove-item' };
  }
  for (const h of scan.hits.filter((x) => x.rule === 'victim-name')) redacted = redacted.split(h.name).join('[當事人]');
  return { text: `🔒 隱私 ${redacted}`, ...scan, publishable: true, disposition: 'redacted' };
}

module.exports = { scanPrivacy, applyPrivacyFilter };
