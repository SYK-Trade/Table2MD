"use strict";
(() => {
  // src/content/table-extractor.ts
  var CONFIG = {
    HIGHLIGHT_DEBOUNCE_DELAY: 500
  };
  function buildHeadingCache() {
    const allHeadings = document.querySelectorAll("h1, h2, h3, h4, h5, h6");
    return Array.from(allHeadings);
  }
  function findClosestHeading(table, headings) {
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
  function normalizeText(text) {
    if (!text) return "";
    return text.replace(/[\u00A0\u200B\u200C\u200D\u2060\uFEFF]/g, " ").trim();
  }
  function extractTableData(table) {
    const rows = [];
    const tableRows = table.querySelectorAll("tr");
    tableRows.forEach((row) => {
      const cells = [];
      const tableCells = row.querySelectorAll("td, th");
      tableCells.forEach((cell) => {
        cells.push(normalizeText(cell.textContent));
      });
      if (cells.length > 0) {
        rows.push(cells);
      }
    });
    return rows;
  }
  function extractTablesFromDocument() {
    const tables = [];
    const allTables = document.querySelectorAll("table");
    const headings = buildHeadingCache();
    allTables.forEach((table, index) => {
      const heading = findClosestHeading(table, headings);
      const tableData = extractTableData(table);
      if (tableData.length > 0) {
        table.dataset.tableId = String(index);
        tables.push({
          id: index,
          heading: normalizeText(heading?.textContent) || "Untitled Table",
          data: tableData
        });
      }
    });
    return tables;
  }
  function getTableById(tableId, cachedTables = []) {
    return cachedTables[tableId] ?? document.querySelectorAll("table")[tableId];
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
  function flashTable(table) {
    table.classList.remove("table2md-flash");
    void table.offsetWidth;
    table.classList.add("table2md-flash");
    table.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function unflashTable(table) {
    table.classList.remove("table2md-flash");
  }
  function clearAllHighlights(cachedTables = []) {
    const allTables = cachedTables.length > 0 ? cachedTables : Array.from(document.querySelectorAll("table"));
    allTables.forEach((table) => {
      table.style.outline = "";
      table.style.outlineOffset = "";
      table.classList.remove("table2md-flash");
      table.style.animation = "";
      table.style.boxShadow = "";
    });
  }
  function createDebouncedHighlight(callback, delay = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY) {
    let timeoutId = null;
    const debounced = (tableId) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      timeoutId = setTimeout(() => {
        callback(tableId);
      }, delay);
    };
    debounced.clear = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
    return debounced;
  }

  // src/content/content.ts
  var NS = "__table2md_6f8a9b2c__";
  if (!(NS + "cachedTables" in window)) {
    window[NS + "cachedTables"] = [];
  }
  if (!(NS + "headingCache" in window)) {
    window[NS + "headingCache"] = null;
  }
  function extractTables() {
    const tables = extractTablesFromDocument();
    const allTables = Array.from(document.querySelectorAll("table"));
    window[NS + "cachedTables"] = allTables;
    window[NS + "headingCache"] = null;
    return tables;
  }
  function getTableByIdWithCache(tableId) {
    return getTableById(tableId, window[NS + "cachedTables"]);
  }
  function flashTable2(tableId) {
    const table = getTableByIdWithCache(tableId);
    if (table) {
      flashTable(table);
    }
  }
  function unflashTable2(tableId) {
    const table = getTableByIdWithCache(tableId);
    if (table) {
      unflashTable(table);
    }
  }
  if (!(NS + "debouncedFlash" in window)) {
    window[NS + "debouncedFlash"] = createDebouncedHighlight(flashTable2);
    window[NS + "debouncedUnflash"] = createDebouncedHighlight(unflashTable2);
  }
  function clearAllHighlightsFromCache() {
    clearAllHighlights(window[NS + "cachedTables"]);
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
      window[NS + "debouncedFlash"](request.tableId);
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "unflashTable") {
      window[NS + "debouncedUnflash"](request.tableId);
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "clearAllHighlights") {
      clearAllHighlightsFromCache();
    }
    return true;
  });
})();
//# sourceMappingURL=content.js.map
