"use strict";
(() => {
  chrome.runtime.onInstalled.addListener(() => {
    console.log("Table2MD extension installed");
  });
  chrome.runtime.onStartup.addListener(() => {
    console.log("Table2MD extension started");
  });
})();
//# sourceMappingURL=background.js.map
