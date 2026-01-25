/**
 * Background service worker for Table2MD browser extension.
 * Handles extension lifecycle events.
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('Table2MD extension installed');
});

chrome.runtime.onStartup.addListener(() => {
  console.log('Table2MD extension started');
});
