chrome.runtime.onInstalled.addListener(() => {
  console.log('Table Extractor extension installed');
});

chrome.runtime.onStartup.addListener(() => {
  console.log('Table Extractor extension started');
});
