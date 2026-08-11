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
    return text.replace(/[\u00A0\u200B\u200C\u200D\u2060\uFEFF]/g, " ").replace(/[\r\n\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function parseSpan(value) {
    if (!value) return 1;
    const n = parseInt(value, 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  function getCellText(cell) {
    const clone = cell.cloneNode(true);
    clone.querySelectorAll("table").forEach((nested) => nested.remove());
    clone.querySelectorAll("br").forEach((br) => {
      br.replaceWith(document.createTextNode(" "));
    });
    return normalizeText(clone.textContent);
  }
  function countHeaderRows(table) {
    const thead = table.tHead;
    if (thead && thead.rows.length > 0) {
      return thead.rows.length;
    }
    let count = 0;
    for (const row of Array.from(table.rows)) {
      const cells = Array.from(row.cells);
      if (cells.length === 0) break;
      if (cells.every((cell) => cell.tagName === "TH")) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }
  function mergeHeaderRows(rows, headerRowCount) {
    if (headerRowCount <= 1 || rows.length === 0) {
      return rows;
    }
    const n = Math.min(headerRowCount, rows.length);
    const colCount = Math.max(...rows.slice(0, n).map((row) => row.length), 0);
    const merged = [];
    for (let c = 0; c < colCount; c++) {
      const parts = [];
      for (let r = 0; r < n; r++) {
        const val = (rows[r][c] ?? "").trim();
        if (!val) continue;
        if (parts[parts.length - 1] !== val) {
          parts.push(val);
        }
      }
      merged.push(parts.join(" "));
    }
    return [merged, ...rows.slice(n)];
  }
  function extractTableData(table) {
    const tableRows = Array.from(table.rows);
    if (tableRows.length === 0) return [];
    const grid = [];
    for (let rowIndex = 0; rowIndex < tableRows.length; rowIndex++) {
      if (!grid[rowIndex]) {
        grid[rowIndex] = [];
      }
      const row = tableRows[rowIndex];
      const cells = Array.from(row.cells);
      let colIndex = 0;
      for (const cell of cells) {
        while (grid[rowIndex][colIndex] !== void 0) {
          colIndex++;
        }
        const colspan = parseSpan(cell.getAttribute("colspan"));
        const rowspan = parseSpan(cell.getAttribute("rowspan"));
        const text = getCellText(cell);
        for (let r = 0; r < rowspan; r++) {
          const targetRow = rowIndex + r;
          if (!grid[targetRow]) {
            grid[targetRow] = [];
          }
          for (let c = 0; c < colspan; c++) {
            grid[targetRow][colIndex + c] = r === 0 && c === 0 ? text : "";
          }
        }
        colIndex += colspan;
      }
    }
    while (grid.length > 0 && grid[grid.length - 1].every((cell) => cell === void 0)) {
      grid.pop();
    }
    if (grid.length === 0) return [];
    const maxCols = Math.max(...grid.map((row) => row.length), 0);
    const rows = [];
    for (const row of grid) {
      const normalized = [];
      let hasContent = false;
      for (let c = 0; c < maxCols; c++) {
        const value = row[c] ?? "";
        if (value !== "") hasContent = true;
        normalized.push(value === void 0 ? "" : value);
      }
      if (row.some((cell) => cell !== void 0) || hasContent) {
        rows.push(normalized);
      }
    }
    return mergeHeaderRows(rows, countHeaderRows(table));
  }
  function detectFirstRowIsHeader(table) {
    const thead = table.tHead;
    if (thead && thead.rows.length > 0) {
      return true;
    }
    const firstRow = table.rows[0];
    if (!firstRow) return true;
    const cells = Array.from(firstRow.cells);
    if (cells.length === 0) return true;
    return cells.every((cell) => cell.tagName === "TH");
  }
  function shouldIncludeTable(table, tableData) {
    const role = (table.getAttribute("role") || "").toLowerCase().trim();
    if (role === "presentation" || role === "none") {
      return false;
    }
    if (tableData.length === 0) return false;
    if (tableData.length === 1 && tableData[0].length <= 1) {
      return false;
    }
    return true;
  }
  function resolveTableHeading(table, headings) {
    const caption = table.caption;
    if (caption) {
      const captionText = normalizeText(caption.textContent);
      if (captionText) return captionText;
    }
    const ariaLabel = normalizeText(table.getAttribute("aria-label"));
    if (ariaLabel) return ariaLabel;
    const labelledBy = table.getAttribute("aria-labelledby");
    if (labelledBy) {
      const ids = labelledBy.trim().split(/\s+/).filter(Boolean);
      const parts = [];
      for (const id of ids) {
        const el = document.getElementById(id);
        const text = normalizeText(el?.textContent);
        if (text) parts.push(text);
      }
      if (parts.length > 0) return parts.join(" ");
    }
    const heading = findClosestHeading(table, headings);
    const headingText = normalizeText(heading?.textContent);
    if (headingText) return headingText;
    return "Untitled Table";
  }
  function extractTablesFromDocument() {
    const tables = [];
    const allTables = document.querySelectorAll("table");
    const headings = buildHeadingCache();
    let nextId = 0;
    allTables.forEach((table) => {
      const tableData = extractTableData(table);
      if (!shouldIncludeTable(table, tableData)) {
        return;
      }
      table.dataset.tableId = String(nextId);
      tables.push({
        id: nextId,
        heading: resolveTableHeading(table, headings),
        data: tableData,
        firstRowIsHeader: detectFirstRowIsHeader(table)
      });
      nextId += 1;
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
