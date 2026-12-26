"use strict";
(() => {
  // src/content/table-extractor.ts
  var CONFIG = {
    HIGHLIGHT_DEBOUNCE_DELAY: 500
  };
  var HEADING_BOUNDARY_SELECTOR = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover]';
  function findHeadingBoundary(table, includeHidden = false) {
    const semantic = table.closest(HEADING_BOUNDARY_SELECTOR);
    if (semantic) return semantic;
    if (includeHidden) {
      let outermostHidden = null;
      let curr = table.parentElement;
      while (curr && curr !== table.ownerDocument?.documentElement) {
        if (isHiddenElement(curr)) {
          outermostHidden = curr;
        }
        curr = curr.parentElement;
      }
      return outermostHidden;
    }
    return null;
  }
  function createExtractContext() {
    return {
      selfHidden: /* @__PURE__ */ new WeakMap(),
      ancestorHidden: /* @__PURE__ */ new WeakMap(),
      cellText: /* @__PURE__ */ new WeakMap()
    };
  }
  function isElementOrAncestorHidden(el, ancestorCache, selfCache) {
    const chain = [];
    let curr = el;
    let result = false;
    while (curr) {
      if (ancestorCache?.has(curr)) {
        result = ancestorCache.get(curr) ?? false;
        break;
      }
      chain.push(curr);
      if (isHiddenElement(curr, selfCache)) {
        result = true;
        break;
      }
      curr = curr.parentElement;
    }
    if (ancestorCache) {
      for (const node of chain) {
        ancestorCache.set(node, result);
      }
    }
    return result;
  }
  function getVisibleRows(table, includeHidden = false, ctx) {
    const rows = Array.from(table.rows);
    if (includeHidden) return rows;
    return rows.filter((row) => !isHiddenElement(row, ctx?.selfHidden));
  }
  function getVisibleCells(row, includeHidden = false, ctx) {
    const cells = Array.from(row.cells);
    if (includeHidden) return cells;
    return cells.filter((cell) => !isHiddenElement(cell, ctx?.selfHidden));
  }
  var MAX_CELL_SPAN = 1e3;
  function findClosestHeading(table, headings, options, ctx) {
    const includeHidden = options?.includeHidden ?? false;
    const boundary = findHeadingBoundary(table, includeHidden);
    const localCtx = ctx ?? createExtractContext();
    let closestHeading = null;
    for (let i = headings.length - 1; i >= 0; i--) {
      const heading = headings[i];
      if (heading.closest("table")) {
        continue;
      }
      if (boundary) {
        if (!boundary.contains(heading)) {
          continue;
        }
      } else {
        if (heading.closest(HEADING_BOUNDARY_SELECTOR)) {
          continue;
        }
        if (!includeHidden && isElementOrAncestorHidden(heading, localCtx.ancestorHidden, localCtx.selfHidden)) {
          continue;
        }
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
  function isHiddenElement(el, cache) {
    if (cache?.has(el)) {
      return cache.get(el) ?? false;
    }
    let hidden = false;
    if (el.getAttribute("aria-hidden") === "true") {
      hidden = true;
    } else if (el instanceof HTMLElement) {
      if (el.hidden) {
        hidden = true;
      } else if (el instanceof HTMLInputElement && el.type === "hidden") {
        hidden = true;
      } else {
        const inline = el.style;
        if (inline.display === "none" || inline.visibility === "hidden" || inline.visibility === "collapse") {
          hidden = true;
        } else {
          const view = el.ownerDocument?.defaultView;
          if (view && el.isConnected) {
            try {
              const computed = view.getComputedStyle(el);
              if (computed.display === "none" || computed.visibility === "hidden" || computed.visibility === "collapse") {
                hidden = true;
              }
            } catch {
            }
          }
        }
      }
    }
    cache?.set(el, hidden);
    return hidden;
  }
  function collectVisibleCellText(node, selfHiddenCache, ignoreSelfHidden = false) {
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
    if (!ignoreSelfHidden && isHiddenElement(el, selfHiddenCache)) {
      return "";
    }
    if (tag === "BR" || tag === "HR") {
      return " ";
    }
    if (tag === "IMG") {
      const img = el;
      return img.alt || img.title || "";
    }
    if (tag.toUpperCase() === "SVG") {
      const ariaLabel = el.getAttribute("aria-label");
      if (ariaLabel) return ariaLabel;
      const titleEl = el.querySelector("title");
      return titleEl?.textContent ?? "";
    }
    if (tag === "INPUT") {
      const input = el;
      const type = (input.type || "").toLowerCase();
      if (type === "button" || type === "submit" || type === "reset" || type === "image" || type === "hidden") {
        return "";
      }
      if (type === "checkbox" || type === "radio") {
        return input.checked ? input.value ?? "" : "";
      }
      return input.value ?? "";
    }
    if (tag === "TEXTAREA" || tag === "SELECT") {
      return el.value ?? "";
    }
    let text = "";
    for (const child of Array.from(el.childNodes)) {
      text += collectVisibleCellText(child, selfHiddenCache, ignoreSelfHidden);
    }
    if (!text.trim() && (el.getAttribute("role") || "").toLowerCase().trim() === "img") {
      const label = el.getAttribute("aria-label") || el.getAttribute("title");
      if (label) {
        return BLOCK_CELL_TAGS.has(tag) ? ` ${label} ` : label;
      }
    }
    if (BLOCK_CELL_TAGS.has(tag)) {
      return ` ${text} `;
    }
    return text;
  }
  function getCellText(cell, includeHidden = false, ctx) {
    if (!includeHidden && ctx?.cellText.has(cell)) {
      return ctx.cellText.get(cell) ?? "";
    }
    const text = normalizeText(
      collectVisibleCellText(cell, ctx?.selfHidden, includeHidden)
    );
    if (!includeHidden) {
      ctx?.cellText.set(cell, text);
    }
    return text;
  }
  function rowHasVisibleText(row, includeHidden = false, ctx) {
    return getVisibleCells(row, includeHidden, ctx).some(
      (cell) => getCellText(cell, includeHidden, ctx).length > 0
    );
  }
  function getHeaderRowSet(table, visibleRows, includeHidden = false, ctx) {
    const headerSet = /* @__PURE__ */ new Set();
    const thead = table.tHead;
    if (thead && thead.rows.length > 0) {
      const theadVisible = Array.from(thead.rows).filter(
        (row) => includeHidden || !isHiddenElement(row, ctx?.selfHidden)
      );
      for (const row of theadVisible) {
        if (rowHasVisibleText(row, includeHidden, ctx)) {
          headerSet.add(row);
        }
      }
    } else {
      for (const row of visibleRows) {
        const cells = getVisibleCells(row, includeHidden, ctx);
        if (cells.length === 0) continue;
        if (cells.every((cell) => cell.tagName === "TH")) {
          if (rowHasVisibleText(row, includeHidden, ctx)) {
            headerSet.add(row);
          }
        } else {
          break;
        }
      }
    }
    const nonEmpty = visibleRows.filter((row) => rowHasVisibleText(row, includeHidden, ctx));
    if (headerSet.size > 1 && headerSet.size === nonEmpty.length) {
      const firstHeader = visibleRows.find((row) => headerSet.has(row));
      headerSet.clear();
      if (firstHeader) {
        headerSet.add(firstHeader);
      }
    }
    return headerSet;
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
  function expandRawTableGrid(table, options, ctx) {
    const includeHidden = options?.includeHidden ?? false;
    const fillMergedCells = options?.fillMergedCells ?? false;
    const localCtx = ctx ?? createExtractContext();
    const tableRows = getVisibleRows(table, includeHidden, localCtx);
    if (tableRows.length === 0) {
      return { grid: [], headerRowFlags: [], merges: [], cellGrid: [] };
    }
    const headerSet = getHeaderRowSet(table, tableRows, includeHidden, localCtx);
    const sparse = [];
    const sparseCells = [];
    const headerFlags = [];
    const merges = [];
    for (let rowIndex = 0; rowIndex < tableRows.length; rowIndex++) {
      if (!sparse[rowIndex]) {
        sparse[rowIndex] = [];
        sparseCells[rowIndex] = [];
      }
      const row = tableRows[rowIndex];
      headerFlags[rowIndex] = headerSet.has(row);
      const cells = getVisibleCells(row, includeHidden, localCtx);
      let colIndex = 0;
      for (const cell of cells) {
        while (sparse[rowIndex][colIndex] !== void 0) {
          colIndex++;
        }
        const colspan = parseSpan(cell.getAttribute("colspan"));
        const rowspan = parseSpan(
          cell.getAttribute("rowspan"),
          Math.min(MAX_CELL_SPAN, tableRows.length - rowIndex)
        );
        const text = getCellText(cell, includeHidden, localCtx);
        if (rowspan > 1 || colspan > 1) {
          merges.push({
            s: { r: rowIndex, c: colIndex },
            e: { r: rowIndex + rowspan - 1, c: colIndex + colspan - 1 }
          });
        }
        for (let r = 0; r < rowspan; r++) {
          const targetRow = rowIndex + r;
          if (!sparse[targetRow]) {
            sparse[targetRow] = [];
            sparseCells[targetRow] = [];
          }
          for (let c = 0; c < colspan; c++) {
            const isOrigin = r === 0 && c === 0;
            sparse[targetRow][colIndex + c] = isOrigin || fillMergedCells ? text : "";
            sparseCells[targetRow][colIndex + c] = isOrigin ? cell : null;
          }
        }
        colIndex += colspan;
      }
    }
    const maxCols = Math.max(...sparse.map((row) => row.length), 0);
    const grid = [];
    const headerRowFlags = [];
    const cellGrid = [];
    for (let i = 0; i < sparse.length; i++) {
      const row = sparse[i];
      const cellRow = sparseCells[i];
      const normalized = [];
      const normalizedCells = [];
      for (let c = 0; c < maxCols; c++) {
        normalized.push(row[c] ?? "");
        normalizedCells.push(cellRow?.[c] ?? null);
      }
      grid.push(normalized);
      cellGrid.push(normalizedCells);
      headerRowFlags.push(Boolean(headerFlags[i]));
    }
    return { grid, headerRowFlags, merges, cellGrid };
  }
  function dropAllEmptyRows(grid, headerRowFlags, rawMerges = [], rawCellGrid = []) {
    const rows = [];
    const cellGrid = [];
    const rowMap = new Array(grid.length).fill(-1);
    let headerRowCount = 0;
    for (let i = 0; i < grid.length; i++) {
      const row = grid[i];
      if (!row.some((cell) => cell.trim().length > 0)) {
        continue;
      }
      rowMap[i] = rows.length;
      rows.push(row);
      cellGrid.push(rawCellGrid[i] ?? new Array(row.length).fill(null));
      if (headerRowFlags[i]) {
        headerRowCount += 1;
      }
    }
    const merges = [];
    for (const merge of rawMerges) {
      let firstRow = -1;
      let lastRow = -1;
      const endR = Math.min(merge.e.r, grid.length - 1);
      for (let r = Math.max(0, merge.s.r); r <= endR; r++) {
        const mapped = rowMap[r];
        if (mapped !== -1) {
          if (firstRow === -1) firstRow = mapped;
          lastRow = mapped;
        }
      }
      if (firstRow === -1) continue;
      if (firstRow !== lastRow || merge.s.c !== merge.e.c) {
        merges.push({
          s: { r: firstRow, c: merge.s.c },
          e: { r: lastRow, c: merge.e.c }
        });
      }
    }
    return { rows, headerRowCount, merges, cellGrid };
  }
  function remapMergesForHeaderMerge(merges, headerRowCount) {
    if (merges.length === 0 || headerRowCount <= 1) {
      return merges;
    }
    const delta = headerRowCount - 1;
    const remapped = [];
    for (const merge of merges) {
      if (merge.e.r < headerRowCount) {
        continue;
      }
      const startR = merge.s.r < headerRowCount ? 1 : merge.s.r - delta;
      const endR = merge.e.r - delta;
      if (startR > endR) continue;
      if (startR !== endR || merge.s.c !== merge.e.c) {
        remapped.push({
          s: { r: startR, c: merge.s.c },
          e: { r: endR, c: merge.e.c }
        });
      }
    }
    return remapped;
  }
  function dropEmptyColumnsWithMerges(rows, skipFirstRow, rawMerges) {
    if (rows.length === 0) return { rows: [], merges: [] };
    const colCount = Math.max(...rows.map((row) => row.length), 0);
    const checkRows = skipFirstRow && rows.length > 1 ? rows.slice(1) : rows;
    const keptCols = [];
    const colMap = new Array(colCount).fill(-1);
    for (let c = 0; c < colCount; c++) {
      if (checkRows.some((row) => (row[c] ?? "").trim().length > 0)) {
        colMap[c] = keptCols.length;
        keptCols.push(c);
      }
    }
    if (keptCols.length === 0) return { rows: [], merges: [] };
    const merges = [];
    for (const merge of rawMerges) {
      let firstCol = -1;
      let lastCol = -1;
      const endC = Math.min(merge.e.c, colCount - 1);
      for (let c = Math.max(0, merge.s.c); c <= endC; c++) {
        const mapped = colMap[c];
        if (mapped !== -1) {
          if (firstCol === -1) firstCol = mapped;
          lastCol = mapped;
        }
      }
      if (firstCol === -1) continue;
      if (merge.s.r !== merge.e.r || firstCol !== lastCol) {
        merges.push({
          s: { r: merge.s.r, c: firstCol },
          e: { r: merge.e.r, c: lastCol }
        });
      }
    }
    return {
      rows: rows.map((row) => keptCols.map((c) => row[c] ?? "")),
      merges
    };
  }
  var EXCLUDED_ICON_TAGS = /* @__PURE__ */ new Set([
    "A",
    "BUTTON",
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "TABLE"
  ]);
  var SEMANTIC_VALUE_ATTRS = [
    "data-impact",
    "data-status",
    "data-level",
    "data-rating",
    "data-priority",
    "data-severity",
    "data-state",
    "data-trend",
    "data-value",
    "data-sort",
    "aria-valuenow"
  ];
  function findSingleIconLeaf(cell, includeHidden, ctx) {
    const leaves = [];
    const visit = (node) => {
      const tag = node.tagName.toUpperCase();
      if (EXCLUDED_ICON_TAGS.has(tag)) return;
      if (!includeHidden && isHiddenElement(node, ctx?.selfHidden)) return;
      if (tag === "SVG" || tag === "IMG" || node.children.length === 0) {
        leaves.push(node);
        return;
      }
      for (const child of Array.from(node.children)) {
        visit(child);
      }
    };
    for (const child of Array.from(cell.children)) {
      visit(child);
      if (leaves.length > 1) return null;
    }
    return leaves.length === 1 ? leaves[0] : null;
  }
  function stripCommonPrefixAtSeparator(values) {
    const unique = Array.from(new Set(values.filter(Boolean)));
    if (unique.length < 2) return values;
    let lcp = unique[0];
    for (let i = 1; i < unique.length; i++) {
      const candidate = unique[i];
      let len = 0;
      const limit = Math.min(lcp.length, candidate.length);
      while (len < limit && lcp[len] === candidate[len]) {
        len++;
      }
      lcp = lcp.slice(0, len);
      if (!lcp) break;
    }
    const lastSep = Math.max(
      lcp.lastIndexOf("-"),
      lcp.lastIndexOf("_"),
      lcp.lastIndexOf(" ")
    );
    if (lastSep < 0) return values;
    const prefix = lcp.slice(0, lastSep + 1);
    if (unique.some((v) => v.slice(prefix.length).trim().length === 0)) {
      return values;
    }
    return values.map((v) => v.startsWith(prefix) ? v.slice(prefix.length).trim() : v);
  }
  function extractMediaStem(leaf) {
    const tag = leaf.tagName.toUpperCase();
    if (tag === "SVG") {
      const useEl = leaf.querySelector("use");
      if (!useEl) return "";
      const href = useEl.getAttribute("href") || useEl.getAttribute("xlink:href") || "";
      const hashIdx = href.indexOf("#");
      return hashIdx >= 0 ? href.slice(hashIdx + 1).trim() : "";
    }
    if (tag === "IMG") {
      const src = (leaf.getAttribute("src") || "").split(/[?#]/)[0];
      const filename = src.slice(src.lastIndexOf("/") + 1);
      const dotIdx = filename.lastIndexOf(".");
      return (dotIdx > 0 ? filename.slice(0, dotIdx) : filename).trim();
    }
    return "";
  }
  function normalizeCssColorToHex(raw) {
    const trimmed = (raw || "").trim().toLowerCase();
    if (!trimmed || trimmed === "transparent" || trimmed === "none") return "";
    const match = trimmed.match(
      /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/
    );
    if (!match) return "";
    if (match[4] !== void 0 && Number(match[4]) === 0) return "";
    const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
    return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
  }
  function cleanPseudoContent(raw) {
    const trimmed = (raw || "").trim();
    if (!trimmed || trimmed === "none" || trimmed === "normal" || trimmed === '""' || trimmed === "''") {
      return "";
    }
    const unquoted = trimmed.replace(/^["']|["']$/g, "").trim();
    if (!unquoted || /[\uE000-\uF8FF]/.test(unquoted)) return "";
    return unquoted;
  }
  function hasAtLeastTwoDistinct(values) {
    const distinct = new Set(values.filter(Boolean));
    return distinct.size >= 2;
  }
  function inferColumnIconValues(entries, includeHidden, ctx) {
    if (entries.length < 2) return null;
    const leaves = entries.map((entry) => ({
      row: entry.row,
      cell: entry.cell,
      leaf: findSingleIconLeaf(entry.cell, includeHidden, ctx)
    }));
    const buildResult = (rawValues, stripPrefix = false) => {
      const finalValues = stripPrefix ? stripCommonPrefixAtSeparator(rawValues) : rawValues;
      const map = /* @__PURE__ */ new Map();
      for (let i = 0; i < leaves.length; i++) {
        if (finalValues[i]) {
          map.set(leaves[i].row, finalValues[i]);
        }
      }
      return map;
    };
    const tier1 = leaves.map(({ cell, leaf }) => {
      const fromLeaf = leaf ? normalizeText(leaf.getAttribute("aria-label") || leaf.getAttribute("title")) : "";
      return fromLeaf || normalizeText(cell.getAttribute("aria-label") || cell.getAttribute("title"));
    });
    if (hasAtLeastTwoDistinct(tier1)) {
      return buildResult(tier1);
    }
    for (const attr of SEMANTIC_VALUE_ATTRS) {
      const values = leaves.map(({ cell, leaf }) => {
        const fromLeaf = leaf ? normalizeText(leaf.getAttribute(attr)) : "";
        return fromLeaf || normalizeText(cell.getAttribute(attr));
      });
      if (hasAtLeastTwoDistinct(values)) {
        return buildResult(values);
      }
    }
    const leafTokenLists = leaves.map(({ leaf }) => {
      if (!leaf) return null;
      const cls = (leaf.getAttribute("class") || "").trim();
      if (!cls) return [];
      return Array.from(new Set(cls.split(/\s+/).filter(Boolean)));
    });
    const nonEmptyLists = leafTokenLists.filter((list) => list !== null && list.length > 0);
    if (nonEmptyLists.length >= 2) {
      const commonTokens = new Set(nonEmptyLists[0]);
      for (let i = 1; i < nonEmptyLists.length; i++) {
        const current = new Set(nonEmptyLists[i]);
        for (const token of Array.from(commonTokens)) {
          if (!current.has(token)) {
            commonTokens.delete(token);
          }
        }
      }
      const diffSignatures = leafTokenLists.map((list) => {
        if (!list || list.length === 0) return "";
        return list.filter((token) => !commonTokens.has(token)).sort().join(" ");
      });
      if (hasAtLeastTwoDistinct(diffSignatures)) {
        return buildResult(diffSignatures, true);
      }
    }
    const stems = leaves.map(({ leaf }) => leaf ? extractMediaStem(leaf) : "");
    if (hasAtLeastTwoDistinct(stems)) {
      return buildResult(stems, true);
    }
    const sampleWin = leaves[0].cell.ownerDocument?.defaultView;
    if (typeof sampleWin?.getComputedStyle === "function") {
      const computedEntries = leaves.map(({ leaf }) => {
        if (!leaf) return null;
        return {
          leaf,
          style: sampleWin.getComputedStyle(leaf),
          before: sampleWin.getComputedStyle(leaf, "::before"),
          after: sampleWin.getComputedStyle(leaf, "::after")
        };
      });
      const pseudoValues = computedEntries.map((entry) => {
        if (!entry) return "";
        return cleanPseudoContent(entry.before.content) || cleanPseudoContent(entry.after.content);
      });
      if (hasAtLeastTwoDistinct(pseudoValues)) {
        return buildResult(pseudoValues);
      }
      const bgColors = computedEntries.map(
        (entry) => entry ? normalizeCssColorToHex(entry.style.backgroundColor) : ""
      );
      if (hasAtLeastTwoDistinct(bgColors)) {
        return buildResult(bgColors);
      }
      const fills = computedEntries.map((entry) => {
        if (!entry || entry.leaf.tagName.toUpperCase() !== "SVG") return "";
        return normalizeCssColorToHex(entry.style.fill);
      });
      if (hasAtLeastTwoDistinct(fills)) {
        return buildResult(fills);
      }
      const spritePositions = computedEntries.map((entry) => {
        if (!entry) return "";
        const img = entry.style.backgroundImage;
        if (!img || img === "none") return "";
        return (entry.style.backgroundPosition || "").trim();
      });
      if (hasAtLeastTwoDistinct(spritePositions)) {
        const labelsByPos = /* @__PURE__ */ new Map();
        const mapped = spritePositions.map((pos) => {
          if (!pos) return "";
          let label = labelsByPos.get(pos);
          if (!label) {
            label = `icon-${labelsByPos.size + 1}`;
            labelsByPos.set(pos, label);
          }
          return label;
        });
        return buildResult(mapped);
      }
    }
    return null;
  }
  function inferEmptyIconColumns(rows, cellGrid, normalizedHeaderCount, options, ctx) {
    if (options?.inferIconColumns === false || rows.length === 0) return;
    const includeHidden = options?.includeHidden ?? false;
    const bodyStartRow = normalizedHeaderCount > 0 ? 1 : 0;
    if (bodyStartRow >= rows.length) return;
    const colCount = rows[0]?.length ?? 0;
    for (let c = 0; c < colCount; c++) {
      let hasBodyText = false;
      for (let r = bodyStartRow; r < rows.length; r++) {
        if ((rows[r][c] ?? "").trim().length > 0) {
          hasBodyText = true;
          break;
        }
      }
      if (hasBodyText) continue;
      const entries = [];
      for (let r = bodyStartRow; r < rows.length; r++) {
        const cell = cellGrid[r]?.[c];
        if (cell) {
          entries.push({ row: r, cell });
        }
      }
      const inferred = inferColumnIconValues(entries, includeHidden, ctx);
      if (!inferred) continue;
      for (const [rowIdx, value] of inferred.entries()) {
        rows[rowIdx][c] = value;
      }
    }
  }
  function extractTableDataWithMerges(table, options, ctx) {
    const { grid, headerRowFlags, merges: rawMerges, cellGrid: rawCellGrid } = expandRawTableGrid(table, options, ctx);
    if (grid.length === 0) return { data: [], merges: [], headerRowCount: 0 };
    const { rows, headerRowCount, merges: rowMerges, cellGrid } = dropAllEmptyRows(
      grid,
      headerRowFlags,
      rawMerges,
      rawCellGrid
    );
    if (rows.length === 0) return { data: [], merges: [], headerRowCount: 0 };
    const merged = mergeHeaderRows(rows, headerRowCount);
    const headerAdjustedMerges = remapMergesForHeaderMerge(rowMerges, headerRowCount);
    const normalizedHeaderCount = headerRowCount > 0 ? 1 : 0;
    const colCount = merged[0]?.length ?? 0;
    const normalizedCellGrid = headerRowCount > 1 ? [new Array(colCount).fill(null), ...cellGrid.slice(headerRowCount)] : cellGrid;
    inferEmptyIconColumns(merged, normalizedCellGrid, normalizedHeaderCount, options, ctx);
    if (options?.dropEmptyColumns) {
      const cleaned = dropEmptyColumnsWithMerges(
        merged,
        normalizedHeaderCount > 0,
        headerAdjustedMerges
      );
      return {
        data: cleaned.rows,
        merges: cleaned.merges,
        headerRowCount: normalizedHeaderCount
      };
    }
    return {
      data: merged,
      merges: headerAdjustedMerges,
      headerRowCount: normalizedHeaderCount
    };
  }
  function firstRowWithCells(rows, includeHidden = false, ctx) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!includeHidden && isHiddenElement(row, ctx?.selfHidden)) continue;
      if (rowHasVisibleText(row, includeHidden, ctx)) return row;
    }
    return null;
  }
  function detectFirstRowIsHeader(table, options, ctx) {
    const includeHidden = options?.includeHidden ?? false;
    const localCtx = ctx ?? createExtractContext();
    const thead = table.tHead;
    if (thead && firstRowWithCells(thead.rows, includeHidden, localCtx)) {
      return true;
    }
    const firstRow = firstRowWithCells(table.rows, includeHidden, localCtx);
    if (!firstRow) return false;
    const cells = getVisibleCells(firstRow, includeHidden, localCtx);
    return cells.length > 0 && cells.every((cell) => cell.tagName === "TH");
  }
  function isPureLinkRowTable(table, options, ctx) {
    const includeHidden = options?.includeHidden ?? false;
    const rows = getVisibleRows(table, includeHidden, ctx);
    if (rows.length !== 1) return false;
    const cells = getVisibleCells(rows[0], includeHidden, ctx);
    if (cells.length < 2) return false;
    let anyLinkText = false;
    for (const cell of cells) {
      const clone = cell.cloneNode(true);
      clone.querySelectorAll("table").forEach((nested) => nested.remove());
      if (!anyLinkText) {
        const anchors = clone.querySelectorAll("a");
        if (Array.from(anchors).some((a) => normalizeText(a.textContent))) {
          anyLinkText = true;
        }
      }
      clone.querySelectorAll("a").forEach((a) => a.remove());
      const leftover = normalizeText(clone.textContent);
      if (leftover) return false;
    }
    return anyLinkText;
  }
  function isAllEmptyGrid(tableData) {
    if (tableData.length === 0) return true;
    return tableData.every((row) => row.every((cell) => !cell || !cell.trim()));
  }
  function shouldIncludeTable(table, tableData, options) {
    const role = (table.getAttribute("role") || "").toLowerCase().trim();
    if (role === "presentation" || role === "none") {
      return false;
    }
    if (tableData.length === 0) return false;
    if (isAllEmptyGrid(tableData)) return false;
    if (tableData.length === 1 && tableData[0].length <= 1) {
      return false;
    }
    if (isPureLinkRowTable(table, options)) {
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
  function resolveTableHeadingInDocument(table, headings, doc, options, ctx) {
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
    const heading = findClosestHeading(table, headings, options, ctx);
    const headingText = normalizeText(heading?.textContent);
    if (headingText) return headingText;
    return "Untitled Table";
  }
  function clearTableMarker(table) {
    const previousFingerprint = table.dataset.table2mdId;
    delete table.dataset.table2mdId;
    if (previousFingerprint && table.dataset.tableId === previousFingerprint) {
      delete table.dataset.tableId;
    }
  }
  function tryStitchSplitPaneTable(outerTable, options, ctx) {
    if (options?.stitchSplitTables === false) return null;
    const includeHidden = options?.includeHidden ?? false;
    const localCtx = ctx ?? createExtractContext();
    const visibleRows = getVisibleRows(outerTable, includeHidden, localCtx);
    if (visibleRows.length !== 1) return null;
    const visibleCells = getVisibleCells(visibleRows[0], includeHidden, localCtx);
    if (visibleCells.length !== 2) return null;
    const findDirectInnerTable = (cell) => {
      const nested = Array.from(cell.querySelectorAll("table")).filter(
        (t) => t.parentElement?.closest("table") === outerTable
      );
      if (nested.length !== 1) return null;
      const inner = nested[0];
      if (inner.querySelector("table")) return null;
      if (!includeHidden && isElementOrAncestorHidden(inner, localCtx.ancestorHidden, localCtx.selfHidden)) {
        return null;
      }
      const clone = cell.cloneNode(true);
      clone.querySelectorAll("table").forEach((t) => t.remove());
      if (normalizeText(collectVisibleCellText(clone, localCtx.selfHidden, includeHidden))) {
        return null;
      }
      return inner;
    };
    const leftTable = findDirectInnerTable(visibleCells[0]);
    const rightTable = findDirectInnerTable(visibleCells[1]);
    if (!leftTable || !rightTable) return null;
    const left = expandRawTableGrid(leftTable, options, localCtx);
    const right = expandRawTableGrid(rightTable, options, localCtx);
    if (left.grid.length < 2 || left.grid.length !== right.grid.length) return null;
    const leftCols = left.grid[0]?.length ?? 0;
    const rightCols = right.grid[0]?.length ?? 0;
    if (leftCols < 1 || leftCols > 2 || rightCols < 2) return null;
    const stitchedGrid = left.grid.map((row, idx) => [...row, ...right.grid[idx]]);
    const stitchedCellGrid = left.cellGrid.map((row, idx) => [...row, ...right.cellGrid[idx]]);
    const stitchedHeaderFlags = left.grid.map(
      (_, idx) => Boolean(left.headerRowFlags[idx] || right.headerRowFlags[idx])
    );
    const stitchedRawMerges = [
      ...left.merges,
      ...right.merges.map((m) => ({
        s: { r: m.s.r, c: m.s.c + leftCols },
        e: { r: m.e.r, c: m.e.c + leftCols }
      }))
    ];
    const { rows, headerRowCount, merges: rowMerges, cellGrid } = dropAllEmptyRows(
      stitchedGrid,
      stitchedHeaderFlags,
      stitchedRawMerges,
      stitchedCellGrid
    );
    if (rows.length === 0) return null;
    const merged = mergeHeaderRows(rows, headerRowCount);
    const headerAdjustedMerges = remapMergesForHeaderMerge(rowMerges, headerRowCount);
    const normalizedHeaderCount = headerRowCount > 0 ? 1 : 0;
    const colCount = merged[0]?.length ?? 0;
    const normalizedCellGrid = headerRowCount > 1 ? [new Array(colCount).fill(null), ...cellGrid.slice(headerRowCount)] : cellGrid;
    inferEmptyIconColumns(merged, normalizedCellGrid, normalizedHeaderCount, options, localCtx);
    const firstRowIsHeader = detectFirstRowIsHeader(rightTable, options, localCtx);
    let finalData = merged;
    let finalMerges = headerAdjustedMerges;
    if (options?.dropEmptyColumns) {
      const cleaned = dropEmptyColumnsWithMerges(
        merged,
        normalizedHeaderCount > 0,
        headerAdjustedMerges
      );
      finalData = cleaned.rows;
      finalMerges = cleaned.merges;
    }
    if (finalData.length === 0) return null;
    return {
      data: finalData,
      merges: finalMerges,
      firstRowIsHeader,
      consumed: [leftTable, rightTable]
    };
  }
  function extractTablesFromDocument(root = document, options) {
    const includeHidden = options?.includeHidden ?? false;
    const tables = [];
    const collected = collectTablesFromDocument(root);
    const ctx = createExtractContext();
    const consumedTables = /* @__PURE__ */ new Set();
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
      if (consumedTables.has(table)) {
        clearTableMarker(table);
        continue;
      }
      if (!includeHidden && isElementOrAncestorHidden(table, ctx.ancestorHidden, ctx.selfHidden)) {
        clearTableMarker(table);
        continue;
      }
      const stitched = tryStitchSplitPaneTable(table, options, ctx);
      let tableData;
      let tableMerges;
      let firstRowIsHeader;
      if (stitched) {
        tableData = stitched.data;
        tableMerges = stitched.merges;
        firstRowIsHeader = stitched.firstRowIsHeader;
      } else {
        const extracted = extractTableDataWithMerges(table, options, ctx);
        tableData = extracted.data;
        tableMerges = extracted.merges;
        firstRowIsHeader = detectFirstRowIsHeader(table, options, ctx);
      }
      if (!shouldIncludeTable(table, tableData, options)) {
        clearTableMarker(table);
        continue;
      }
      if (stitched) {
        stitched.consumed.forEach((inner) => consumedTables.add(inner));
      }
      const ownerDoc = table.ownerDocument || root;
      const headings = getHeadings(ownerDoc);
      const heading = resolveTableHeadingInDocument(table, headings, ownerDoc, options, ctx);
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
      const entry = {
        id: fingerprint,
        heading,
        data: tableData,
        firstRowIsHeader
      };
      if (tableMerges.length > 0) {
        entry.merges = tableMerges;
      }
      tables.push(entry);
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
  function createPerTableDebouncedHighlight(callback, delay = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY) {
    const timeouts = /* @__PURE__ */ new Map();
    const debounced = (tableId) => {
      const existing = timeouts.get(tableId);
      if (existing) {
        clearTimeout(existing);
      }
      const timeoutId = setTimeout(() => {
        timeouts.delete(tableId);
        callback(tableId);
      }, delay);
      timeouts.set(tableId, timeoutId);
    };
    debounced.clear = (tableId) => {
      if (tableId !== void 0) {
        const existing = timeouts.get(tableId);
        if (existing) {
          clearTimeout(existing);
          timeouts.delete(tableId);
        }
        return;
      }
      timeouts.forEach((timeoutId) => clearTimeout(timeoutId));
      timeouts.clear();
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
  if (!(NS + "lastFlashedTableId" in window)) {
    window[NS + "lastFlashedTableId"] = null;
  }
  function extractTables(options) {
    const tables = extractTablesFromDocument(document, options);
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
    window[NS + "lastFlashedTableId"] = null;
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
    if (!table) return;
    window["__table2md_6f8a9b2c__debouncedUnflash"]?.clear(tableId);
    const previousId = window["__table2md_6f8a9b2c__lastFlashedTableId"];
    if (previousId && previousId !== tableId) {
      const previousTable = getTableByIdWithCache(previousId);
      if (previousTable) {
        unflashTable(previousTable);
      }
    }
    flashTable(table);
    window["__table2md_6f8a9b2c__lastFlashedTableId"] = tableId;
  }
  function unflashTable2(tableId) {
    const table = getTableByIdWithCache(tableId);
    if (table) {
      unflashTable(table);
    }
    if (window["__table2md_6f8a9b2c__lastFlashedTableId"] === tableId) {
      window["__table2md_6f8a9b2c__lastFlashedTableId"] = null;
    }
  }
  if (NS + "debouncedFlash" in window) {
    window["__table2md_6f8a9b2c__debouncedFlash"]?.clear();
  }
  if (NS + "debouncedUnflash" in window) {
    window["__table2md_6f8a9b2c__debouncedUnflash"]?.clear();
  }
  window["__table2md_6f8a9b2c__debouncedFlash"] = createDebouncedHighlight(flashTable2);
  window["__table2md_6f8a9b2c__debouncedUnflash"] = createPerTableDebouncedHighlight(unflashTable2);
  function clearAllHighlightsFromCache() {
    window["__table2md_6f8a9b2c__debouncedFlash"]?.clear();
    window["__table2md_6f8a9b2c__debouncedUnflash"]?.clear();
    window["__table2md_6f8a9b2c__lastFlashedTableId"] = null;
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
      const tables = extractTables(request.options);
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
