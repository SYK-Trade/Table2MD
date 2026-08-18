"use strict";
(() => {
  // src/content/table-extractor.ts
  var CONFIG = {
    HIGHLIGHT_DEBOUNCE_DELAY: 500
  };
  var MAX_CELL_SPAN = 1e3;
  function findClosestHeading(table, headings) {
    let closestHeading = null;
    for (let i = headings.length - 1; i >= 0; i--) {
      const heading = headings[i];
      if (heading.closest("table")) {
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
    return text.replace(/\u00A0/g, " ").replace(/[\u200B\u2060\uFEFF]/g, "").replace(/[\r\n\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function parseSpan(value, max = MAX_CELL_SPAN) {
    if (!value) return 1;
    const n = parseInt(value, 10);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(n, max);
  }
  var IGNORED_CELL_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  var BLOCK_CELL_TAGS = /* @__PURE__ */ new Set([
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "BR",
    "DD",
    "DIV",
    "DL",
    "DT",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "FORM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HR",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TR",
    "UL"
  ]);
  function isHiddenElement(el) {
    if (el.getAttribute("aria-hidden") === "true") return true;
    if (el instanceof HTMLElement) {
      if (el.hidden) return true;
      if (el instanceof HTMLInputElement && el.type === "hidden") return true;
      const inline = el.style;
      if (inline.display === "none" || inline.visibility === "hidden") return true;
      const view = el.ownerDocument?.defaultView;
      if (view && el.isConnected) {
        try {
          const computed = view.getComputedStyle(el);
          if (computed.display === "none" || computed.visibility === "hidden") {
            return true;
          }
        } catch {
        }
      }
    }
    return false;
  }
  function collectVisibleCellText(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }
    const el = node;
    const tag = el.tagName;
    if (tag === "TABLE" || IGNORED_CELL_TAGS.has(tag)) {
      return "";
    }
    if (isHiddenElement(el)) {
      return "";
    }
    if (tag === "BR" || tag === "HR") {
      return " ";
    }
    if (tag === "IMG") {
      const img = el;
      return img.alt || img.title || "";
    }
    if (tag === "INPUT") {
      const input = el;
      if (input.type === "checkbox" || input.type === "radio") {
        return input.checked ? input.value ?? "" : "";
      }
      return input.value ?? "";
    }
    if (tag === "TEXTAREA" || tag === "SELECT") {
      return el.value ?? "";
    }
    let text = "";
    for (const child of Array.from(el.childNodes)) {
      text += collectVisibleCellText(child);
    }
    if (BLOCK_CELL_TAGS.has(tag)) {
      return ` ${text} `;
    }
    return text;
  }
  function getCellText(cell) {
    return normalizeText(collectVisibleCellText(cell));
  }
  function rowHasVisibleText(row) {
    return Array.from(row.cells).some((cell) => getCellText(cell).length > 0);
  }
  function countHeaderRows(table) {
    const rows = Array.from(table.rows);
    const thead = table.tHead;
    let count = 0;
    if (thead && thead.rows.length > 0) {
      count = Array.from(thead.rows).filter(rowHasVisibleText).length;
    } else {
      for (const row of rows) {
        const cells = Array.from(row.cells);
        if (cells.length === 0) continue;
        if (cells.every((cell) => cell.tagName === "TH")) {
          if (rowHasVisibleText(row)) count += 1;
        } else {
          break;
        }
      }
    }
    const nonEmpty = rows.filter(rowHasVisibleText).length;
    if (count > 1 && count === nonEmpty) {
      return 1;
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
        const rowspan = parseSpan(
          cell.getAttribute("rowspan"),
          Math.min(MAX_CELL_SPAN, tableRows.length - rowIndex)
        );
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
  function firstRowWithCells(rows) {
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].cells.length > 0) return rows[i];
    }
    return null;
  }
  function detectFirstRowIsHeader(table) {
    const thead = table.tHead;
    if (thead && firstRowWithCells(thead.rows)) {
      return true;
    }
    const firstRow = firstRowWithCells(table.rows);
    if (!firstRow) return false;
    const cells = Array.from(firstRow.cells);
    return cells.every((cell) => cell.tagName === "TH");
  }
  function isPureLinkRowTable(table) {
    const rows = Array.from(table.rows);
    if (rows.length !== 1) return false;
    const cells = Array.from(rows[0].cells);
    if (cells.length < 2) return false;
    for (const cell of cells) {
      const clone = cell.cloneNode(true);
      clone.querySelectorAll("table").forEach((nested) => nested.remove());
      clone.querySelectorAll("a").forEach((a) => a.remove());
      const leftover = normalizeText(clone.textContent);
      if (leftover) return false;
    }
    const anyLinkText = cells.some((cell) => {
      const anchors = cell.querySelectorAll("a");
      return Array.from(anchors).some((a) => normalizeText(a.textContent));
    });
    return anyLinkText;
  }
  function isAllEmptyGrid(tableData) {
    if (tableData.length === 0) return true;
    return tableData.every((row) => row.every((cell) => !cell || !cell.trim()));
  }
  function shouldIncludeTable(table, tableData) {
    const role = (table.getAttribute("role") || "").toLowerCase().trim();
    if (role === "presentation" || role === "none") {
      return false;
    }
    if (tableData.length === 0) return false;
    if (isAllEmptyGrid(tableData)) return false;
    if (tableData.length === 1 && tableData[0].length <= 1) {
      return false;
    }
    if (isPureLinkRowTable(table)) {
      return false;
    }
    return true;
  }
  function shortHash(input) {
    let hash = 5381;
    for (let i = 0; i < input.length; i++) {
      hash = (hash << 5) + hash + input.charCodeAt(i) | 0;
    }
    return (hash >>> 0).toString(36);
  }
  function computeTableFingerprint(table, heading, data, framePath = "") {
    const rows = data.length;
    const cols = data[0]?.length ?? 0;
    const firstRow = (data[0] ?? []).slice(0, 8).join("");
    const secondRow = (data[1] ?? []).slice(0, 4).join("");
    const elId = table.id || "";
    const raw = `${heading}|${rows}x${cols}|${firstRow}|${secondRow}|${elId}|${framePath}`;
    return shortHash(raw);
  }
  function collectTablesFromDocument(root = document, framePath = "") {
    const results = [];
    const tables = root.querySelectorAll("table");
    tables.forEach((table) => {
      results.push({ table, framePath });
    });
    const iframes = root.querySelectorAll("iframe");
    iframes.forEach((iframe, index) => {
      try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        const childPath = framePath ? `${framePath}/iframe[${index}]` : `iframe[${index}]`;
        results.push(...collectTablesFromDocument(doc, childPath));
      } catch {
      }
    });
    return results;
  }
  function getTableByFingerprint(fingerprint, cache) {
    if (cache instanceof Map) {
      const hit = cache.get(fingerprint);
      if (hit) return hit;
    } else if (Array.isArray(cache)) {
      const hit = cache.find(
        (t) => t.dataset.table2mdId === fingerprint || t.dataset.tableId === fingerprint
      );
      if (hit) return hit;
    }
    const collected = collectTablesFromDocument(document);
    for (const { table } of collected) {
      if (table.dataset.table2mdId === fingerprint || table.dataset.tableId === fingerprint) {
        return table;
      }
    }
    return void 0;
  }
  function buildHeadingCacheForDocument(doc) {
    const allHeadings = doc.querySelectorAll("h1, h2, h3, h4, h5, h6");
    return Array.from(allHeadings);
  }
  function resolveTableHeadingInDocument(table, headings, doc) {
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
        const el = doc.getElementById(id);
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
  function extractTablesFromDocument(root = document) {
    const tables = [];
    const collected = collectTablesFromDocument(root);
    const seenDocs = /* @__PURE__ */ new Set();
    for (const { table } of collected) {
      const owner = table.ownerDocument;
      if (owner && !seenDocs.has(owner)) {
        seenDocs.add(owner);
        injectFlashStyles(owner);
      }
    }
    const headingCacheByDoc = /* @__PURE__ */ new WeakMap();
    const getHeadings = (doc) => {
      let cached = headingCacheByDoc.get(doc);
      if (!cached) {
        cached = buildHeadingCacheForDocument(doc);
        headingCacheByDoc.set(doc, cached);
      }
      return cached;
    };
    const usedFingerprints = /* @__PURE__ */ new Set();
    for (const { table, framePath } of collected) {
      const tableData = extractTableData(table);
      if (!shouldIncludeTable(table, tableData)) {
        const previousFingerprint = table.dataset.table2mdId;
        delete table.dataset.table2mdId;
        if (previousFingerprint && table.dataset.tableId === previousFingerprint) {
          delete table.dataset.tableId;
        }
        continue;
      }
      const ownerDoc = table.ownerDocument || root;
      const headings = getHeadings(ownerDoc);
      const heading = resolveTableHeadingInDocument(table, headings, ownerDoc);
      const baseFingerprint = computeTableFingerprint(
        table,
        heading,
        tableData,
        framePath
      );
      let fingerprint = baseFingerprint;
      let n = 1;
      while (usedFingerprints.has(fingerprint)) {
        n += 1;
        fingerprint = `${baseFingerprint}#${n}`;
      }
      usedFingerprints.add(fingerprint);
      table.dataset.table2mdId = fingerprint;
      tables.push({
        id: fingerprint,
        heading,
        data: tableData,
        firstRowIsHeader: detectFirstRowIsHeader(table)
      });
    }
    return tables;
  }
  function injectFlashStyles(doc = document) {
    if (doc.getElementById("table2md-flash-styles")) return;
    const style = doc.createElement("style");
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
    (doc.head ?? doc.documentElement).appendChild(style);
  }
  function flashTable(table) {
    injectFlashStyles(table.ownerDocument);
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
  if (!(NS + "tableMap" in window)) {
    window[NS + "tableMap"] = /* @__PURE__ */ new Map();
  }
  if (!(NS + "headingCache" in window)) {
    window[NS + "headingCache"] = null;
  }
  function extractTables() {
    const tables = extractTablesFromDocument();
    const tableMap = /* @__PURE__ */ new Map();
    for (const { table } of collectTablesFromDocument()) {
      const id = table.dataset.table2mdId || table.dataset.tableId;
      if (id) {
        tableMap.set(id, table);
      }
    }
    window[NS + "tableMap"] = tableMap;
    window[NS + "cachedTables"] = Array.from(tableMap.values());
    window[NS + "headingCache"] = null;
    return tables;
  }
  function getTableByIdWithCache(tableId) {
    const map = window[NS + "tableMap"];
    if (map?.has(tableId)) {
      return map.get(tableId);
    }
    return getTableByFingerprint(tableId, map);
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
    const map = window[NS + "tableMap"];
    const cached = map && map.size > 0 ? Array.from(map.values()) : window[NS + "cachedTables"];
    clearAllHighlights(cached);
  }
  injectFlashStyles();
  function handleContentMessage(request, _sender, sendResponse) {
    if (request.action === "ping") {
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "extractTables") {
      const tables = extractTables();
      sendResponse({ tables });
    }
    if (request.action === "flashTable") {
      window[NS + "debouncedFlash"](String(request.tableId));
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "unflashTable") {
      window[NS + "debouncedUnflash"](String(request.tableId));
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "clearAllHighlights") {
      clearAllHighlightsFromCache();
    }
    return true;
  }
  var previousListener = window[NS + "onMessage"];
  if (previousListener) {
    chrome.runtime.onMessage.removeListener(previousListener);
  }
  window[NS + "onMessage"] = handleContentMessage;
  chrome.runtime.onMessage.addListener(handleContentMessage);
})();
//# sourceMappingURL=content.js.map
