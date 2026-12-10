'use strict';
/**
 * normalize-repo.js — v0.7 normalizeGithubRepo
 * 認得：https://github.com/owner/repo、結尾斜線、.git、沒寫 https 的 github.com、
 * git@ SSH、直接打 owner/repo。認不出來回淺白錯誤（不拋例外、不硬擋流程）。
 */
function normalizeGithubRepo(input) {
  const raw = String(input || '').trim();
  if (!raw) return { ok: false, error: '請貼上 GitHub 儲存庫網址，例如 https://github.com/owner/repo' };
  let s = raw.replace(/\.git\/?$/, '').replace(/\/+$/, '');
  let m = s.match(/^git@github\.com:([^/\s]+)\/([^/\s]+)$/);
  if (m) return { ok: true, repo: `${m[1]}/${m[2]}` };
  m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)(?:\/.*)?$/);
  if (m) return { ok: true, repo: `${m[1]}/${m[2]}` };
  m = s.match(/^([^/\s]+)\/([^/\s]+)$/);
  if (m && !s.includes(' ') && !s.includes('.')) return { ok: true, repo: `${m[1]}/${m[2]}` };
  return { ok: false, error: '看不懂這個網址，請貼成 https://github.com/owner/repo 的樣子，或直接打 owner/repo' };
}

module.exports = { normalizeGithubRepo };
