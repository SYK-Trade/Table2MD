"use strict";
(() => {
  // src/content/content.ts
  var CONFIG = {
    HIGHLIGHT_DEBOUNCE_DELAY: 500
  };
  var NS = "__table2md_6f8a9b2c__";
  if (!(NS + "headingCache" in window)) {
    window[NS + "headingCache"] = null;
  }
  function buildHeadingCache() {
    const allHeadings = document.querySelectorAll("h1, h2, h3, h4, h5, h6");
    return Array.from(allHeadings);
  }
  function findClosestHeading(table) {
    if (!window[NS + "headingCache"]) {
      window[NS + "headingCache"] = buildHeadingCache();
    }
    const headings = window[NS + "headingCache"];
    let closestHeading = null;
    for (let i = headings.length - 1; i >= 0; i--) {
      const heading = headings[i];
      if (table.contains(heading)) {
        continue;
      }
      if (heading.contains(table)) {
        return heading;
      }
      const position = table.compareDocumentPosition(heading);
      const precedes = (position & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
      if (precedes) {
        closestHeading = heading;
        break;
      }
    }
    return closestHeading;
  }
  function extractTableData(table) {
    const rows = [];
    const tableRows = table.querySelectorAll("tr");
    tableRows.forEach((row) => {
      const cells = [];
      const tableCells = row.querySelectorAll("td, th");
      tableCells.forEach((cell) => {
        cells.push(cell.textContent?.trim() || "");
      });
      if (cells.length > 0) {
        rows.push(cells);
      }
    });
    return rows;
  }
  if (!(NS + "cachedTables" in window)) {
    window[NS + "cachedTables"] = [];
  }
  if (!(NS + "highlightDebounceTimeout" in window)) {
    window[NS + "highlightDebounceTimeout"] = null;
  }
  function debounceHighlight(callback, tableId, delay = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY) {
    if (window[NS + "highlightDebounceTimeout"]) {
      clearTimeout(window[NS + "highlightDebounceTimeout"]);
    }
    window[NS + "highlightDebounceTimeout"] = setTimeout(() => {
      callback(tableId);
    }, delay);
  }
  function extractTables() {
    const tables = [];
    const allTables = document.querySelectorAll("table");
    allTables.forEach((table, index) => {
      const heading = findClosestHeading(table);
      const tableData = extractTableData(table);
      if (tableData.length > 0) {
        table.dataset.tableId = String(index);
        tables.push({
          id: index,
          heading: heading ? heading.textContent?.trim() || "Untitled Table" : "Untitled Table",
          data: tableData
        });
      }
    });
    window[NS + "cachedTables"] = Array.from(allTables);
    window[NS + "headingCache"] = null;
    return tables;
  }
  function getTableById(tableId) {
    return window[NS + "cachedTables"][tableId] || document.querySelectorAll("table")[tableId];
  }
  function flashTable(tableId) {
    const table = getTableById(tableId);
    if (table) {
      table.classList.remove("table2md-flash");
      void table.offsetWidth;
      table.classList.add("table2md-flash");
      table.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  function unflashTable(tableId) {
    const table = getTableById(tableId);
    if (table) {
      table.classList.remove("table2md-flash");
    }
  }
  function clearAllHighlights() {
    const allTables = window[NS + "cachedTables"].length > 0 ? window[NS + "cachedTables"] : Array.from(document.querySelectorAll("table"));
    allTables.forEach((table) => {
      table.style.outline = "";
      table.style.outlineOffset = "";
      table.classList.remove("table2md-flash");
      table.style.animation = "";
      table.style.boxShadow = "";
    });
  }
  function injectFlashStyles() {
    if (document.getElementById("table2md-flash-styles")) return;
    const style = document.createElement("style");
    style.id = "table2md-flash-styles";
    style.textContent = `
    @keyframes table2md-flash-animation {
      0%, 100% {
        outline: 3px solid #ffeb3b;
        outline-offset: 2px;
        box-shadow: 0 0 0 0 rgba(255, 235, 59, 0.4);
        background-color: transparent;
      }
      50% {
        outline: 4px solid #ffc107;
        outline-offset: 4px;
        box-shadow: 0 0 20px 5px rgba(255, 193, 7, 0.3);
        background-color: rgba(255, 235, 59, 0.2);
      }
    }
    .table2md-flash {
      animation: table2md-flash-animation 1s ease-in-out;
    }
  `;
    document.head.appendChild(style);
  }
  injectFlashStyles();
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ping") {
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "extractTables") {
      const tables = extractTables();
      sendResponse({ tables });
    }
    if (request.action === "flashTable") {
      debounceHighlight(flashTable, request.tableId);
    }
    if (request.action === "unflashTable") {
      debounceHighlight(unflashTable, request.tableId);
    }
    if (request.action === "clearAllHighlights") {
      clearAllHighlights();
    }
    return true;
  });
})();
//# sourceMappingURL=content.js.map
