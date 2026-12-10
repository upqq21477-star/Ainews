'use strict';
/**
 * publish-gate.js — v0.7 發布閘門檢查清單
 * 三項全過才放行：🔒 隱私標籤掃描結果、則數對帳、被濾掉的 5 則樣本。
 * 任一項對不上就停推（block），不允許部分放行。
 */
function runPublishGate({ privacyScan, countReconciliation, filteredSample }) {
  const checks = [];
  checks.push({
    name: 'privacy-scan',
    pass: privacyScan && privacyScan.flaggedCount === 0 && privacyScan.scannedCount > 0,
    detail: privacyScan ? `scanned=${privacyScan.scannedCount} flagged=${privacyScan.flaggedCount}` : 'no scan result',
  });
  checks.push({
    name: 'count-reconciliation',
    pass: !!countReconciliation && countReconciliation.collected === countReconciliation.published + countReconciliation.filtered,
    detail: countReconciliation ? `collected=${countReconciliation.collected} published=${countReconciliation.published} filtered=${countReconciliation.filtered}` : 'no reconciliation',
  });
  checks.push({
    name: 'filtered-sample-5',
    pass: Array.isArray(filteredSample) && filteredSample.length === 5 && filteredSample.every((s) => s && s.reason),
    detail: Array.isArray(filteredSample) ? `sample=${filteredSample.length} items, all with reason=${filteredSample.every((s) => s && s.reason)}` : 'no sample',
  });
  const failed = checks.filter((c) => !c.pass);
  return { allowPublish: failed.length === 0, checks, blockedBy: failed.map((c) => c.name) };
}

module.exports = { runPublishGate };
