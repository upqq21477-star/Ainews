'use strict';
/** verification 入口：匯出全部 v0.7 參考模組。 */
module.exports = {
  ...require('./id-model'),
  ...require('./archive-proof'),
  ...require('./action-state-machine'),
  ...require('./publish-gate'),
  ...require('./run-numbering'),
  ...require('./privacy-filter'),
  ...require('./normalize-repo'),
};
