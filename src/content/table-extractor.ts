/**
 * Table extraction utilities for the Table2MD browser extension.
 * Handles DOM traversal, table data extraction, and heading discovery.
 */

/**
 * Configuration constants
 */
export const CONFIG = {
  HIGHLIGHT_DEBOUNCE_DELAY: 500
} as const;

/**
 * Options controlling DOM table extraction fidelity and filtering.
 */
export interface ExtractOptions {
  /** Include hidden tables/rows/cells (`display:none`, `hidden`, `aria-hidden`). Default: false. */
  includeHidden?: boolean;
  /** Repeat origin cell text into covered `colspan`/`rowspan` slots. Default: false. */
  fillMergedCells?: boolean;
  /** Drop columns that are empty across every row (header + body). Default: false. */
  dropEmptyColumns?: boolean;
  /** Horizontally stitch 1x2 wrapper tables holding paired label + data nested tables. Default: true. */
  stitchSplitTables?: boolean;
  /** Infer values for icon-only columns strictly when all body cells in that column have empty text. Default: true. */
  inferIconColumns?: boolean;
}

/** Semantic dialog/popover containers that bound backward heading searches. */
const HEADING_BOUNDARY_SELECTOR =
  'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover]';

/**
 * Finds the nearest semantic dialog/popover boundary containing `table`.
 * When `includeHidden` is true and `table` sits inside a hidden wrapper,
 * returns that outermost hidden wrapper so it does not steal outside headings.
 */
function findHeadingBoundary(
  table: HTMLTableElement,
  includeHidden = false
): Element | null {
  const semantic = table.closest(HEADING_BOUNDARY_SELECTOR);
  if (semantic) return semantic;

  if (includeHidden) {
    let outermostHidden: Element | null = null;
    let curr: Element | null = table.parentElement;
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

/**
 * Per-pass memoization caches so `getComputedStyle` and cell text collection
 * run at most once per element during a single extraction call.
 */
interface ExtractContext {
  selfHidden: WeakMap<Element, boolean>;
  ancestorHidden: WeakMap<Element, boolean>;
  cellText: WeakMap<HTMLElement, string>;
}

function createExtractContext(): ExtractContext {
  return {
    selfHidden: new WeakMap<Element, boolean>(),
    ancestorHidden: new WeakMap<Element, boolean>(),
    cellText: new WeakMap<HTMLElement, string>()
  };
}

/**
 * True when `el` or any ancestor up to `documentElement` is hidden.
 * Optional caches memoize results within a single extraction pass.
 */
export function isElementOrAncestorHidden(
  el: Element,
  ancestorCache?: WeakMap<Element, boolean>,
  selfCache?: WeakMap<Element, boolean>
): boolean {
  const chain: Element[] = [];
  let curr: Element | null = el;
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

/**
 * Returns rows that should participate in extraction (filtering hidden `<tr>`
 * elements unless `includeHidden` is true).
 */
function getVisibleRows(
  table: HTMLTableElement,
  includeHidden = false,
  ctx?: ExtractContext
): HTMLTableRowElement[] {
  const rows = Array.from(table.rows);
  if (includeHidden) return rows;
  return rows.filter(row => !isHiddenElement(row, ctx?.selfHidden));
}

/**
 * Returns cells in a row that should participate in extraction (filtering
 * hidden `<td>`/`<th>` elements unless `includeHidden` is true).
 */
function getVisibleCells(
  row: HTMLTableRowElement,
  includeHidden = false,
  ctx?: ExtractContext
): HTMLTableCellElement[] {
  const cells = Array.from(row.cells);
  if (includeHidden) return cells;
  return cells.filter(cell => !isHiddenElement(cell, ctx?.selfHidden));
}

/**
 * HTML colspan IDL limit (and a sane cap for rowspan). Browsers clamp
 * cell.colSpan / cell.rowSpan; extract must too or a huge span hangs the
 * content-script message and invents phantom rows/columns.
 */
export const MAX_CELL_SPAN = 1000;

/**
 * Builds a cache of all heading elements in the document.
 * This is called once and cached for performance.
 * @returns Array of all h1-h6 elements
 */
export function buildHeadingCache(): Element[] {
  const allHeadings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
  return Array.from(allHeadings);
}

/**
 * Finds the closest heading that precedes or contains a table element.
 * Respects dialog/popover boundaries and skips hidden headings by default.
 * @param table - The table element
 * @param headings - Cached array of heading elements
 * @param options - Extraction options (e.g., includeHidden)
 * @returns The closest heading element, or null if none found
 */
export function findClosestHeading(
  table: HTMLTableElement,
  headings: Element[],
  options?: ExtractOptions,
  ctx?: ExtractContext
): Element | null {
  const includeHidden = options?.includeHidden ?? false;
  const boundary = findHeadingBoundary(table, includeHidden);
  const localCtx = ctx ?? createExtractContext();
  let closestHeading: Element | null = null;

  for (let i = headings.length - 1; i >= 0; i--) {
    const heading = headings[i];

    // Skip headings that live inside any table (current or previous).
    // A heading in table N must not title table N+1.
    if (heading.closest('table')) {
      continue;
    }

    if (boundary) {
      // Never escape a dialog/popover/hidden container to steal an outside heading.
      if (!boundary.contains(heading)) {
        continue;
      }
    } else {
      // Never let a dialog/popover heading title a regular page table.
      if (heading.closest(HEADING_BOUNDARY_SELECTOR)) {
        continue;
      }
      // Skip headings hidden by display:none / visibility:hidden / hidden / aria-hidden.
      if (
        !includeHidden &&
        isElementOrAncestorHidden(heading, localCtx.ancestorHidden, localCtx.selfHidden)
      ) {
        continue;
      }
    }

    // If table is inside heading, return the heading
    if (heading.contains(table)) {
      return heading;
    }

    // Check if heading precedes the table in document order
    const position = table.compareDocumentPosition(heading);
    const precedes = (position & Node.DOCUMENT_POSITION_PRECEDING) !== 0;

    if (precedes) {
      closestHeading = heading;
      break;
    }
  }

  return closestHeading;
}

/**
 * Normalizes cell/heading text: NBSP and newlines become spaces; zero-width
 * format chars (ZWSP, WJ, BOM) are stripped. ZWJ / ZWNJ stay intact so
 * family emoji and Indic/Arabic conjuncts are not split into words.
 * @param text - The text to normalize
 * @returns Normalized and trimmed text
 */
function normalizeText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B\u2060\uFEFF]/g, '')
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a positive integer span attribute; invalid or missing values become 1.
 * Clamped to MAX_CELL_SPAN (HTML / browser colspan limit).
 */
function parseSpan(value: string | null, max = MAX_CELL_SPAN): number {
  if (!value) return 1;
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, max);
}

/** Tags whose text is never part of a cell's visible export. */
const IGNORED_CELL_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

/** Block-ish tags that act like a visual line break (same as `<br>`). */
const BLOCK_CELL_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DIV', 'DL', 'DT',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TR', 'UL'
]);

/**
 * True when an element should not contribute text (hidden / decorative).
 * Checks attributes and inline/computed style. Detached nodes still honor
 * `hidden`, `aria-hidden`, and inline `display`/`visibility`.
 */
function isHiddenElement(el: Element, cache?: WeakMap<Element, boolean>): boolean {
  if (cache?.has(el)) {
    return cache.get(el) ?? false;
  }

  let hidden = false;
  if (el.getAttribute('aria-hidden') === 'true') {
    hidden = true;
  } else if (el instanceof HTMLElement) {
    if (el.hidden) {
      hidden = true;
    } else if (el instanceof HTMLInputElement && el.type === 'hidden') {
      hidden = true;
    } else {
      const inline = el.style;
      if (inline.display === 'none' || inline.visibility === 'hidden' || inline.visibility === 'collapse') {
        hidden = true;
      } else {
        const view = el.ownerDocument?.defaultView;
        if (view && el.isConnected) {
          try {
            // Fast path: trust checkVisibility() === true as definitely visible;
            // fall back to getComputedStyle on false so display:contents is preserved.
            const maybeCheckVisibility = (
              el as Element & {
                checkVisibility?: (opts?: { visibilityProperty?: boolean }) => boolean;
              }
            ).checkVisibility;
            if (
              typeof maybeCheckVisibility === 'function' &&
              maybeCheckVisibility.call(el, { visibilityProperty: true }) === true
            ) {
              hidden = false;
            } else {
              const computed = view.getComputedStyle(el);
              if (
                computed.display === 'none' ||
                computed.visibility === 'hidden' ||
                computed.visibility === 'collapse'
              ) {
                hidden = true;
              }
            }
          } catch {
            // getComputedStyle can throw on some detached / foreign documents
          }
        }
      }
    }
  }

  cache?.set(el, hidden);
  return hidden;
}

/**
 * Collects visible text from a live cell subtree. Nested tables are skipped
 * (they are extracted as separate document entries). Script/style/hidden
 * nodes are ignored; images use alt/title; form controls use `.value`.
 */
function collectVisibleCellText(
  node: Node,
  selfHiddenCache?: WeakMap<Element, boolean>,
  ignoreSelfHidden = false
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as Element;
  const tag = el.tagName;

  if (tag === 'TABLE' || IGNORED_CELL_TAGS.has(tag)) {
    return '';
  }
  if (!ignoreSelfHidden && isHiddenElement(el, selfHiddenCache)) {
    return '';
  }
  if (tag === 'BR' || tag === 'HR') {
    return ' ';
  }
  if (tag === 'IMG') {
    const img = el as HTMLImageElement;
    return img.alt || img.title || '';
  }
  if (tag.toUpperCase() === 'SVG') {
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel;
    const titleEl = el.querySelector('title');
    return titleEl?.textContent ?? '';
  }
  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    const type = (input.type || '').toLowerCase();
    // Skip non-data action controls (e.g. Exit / Log In / Apply Filter buttons in overlays)
    if (
      type === 'button' ||
      type === 'submit' ||
      type === 'reset' ||
      type === 'image' ||
      type === 'hidden'
    ) {
      return '';
    }
    if (type === 'checkbox' || type === 'radio') {
      return input.checked ? (input.value ?? '') : '';
    }
    return input.value ?? '';
  }
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return (el as HTMLTextAreaElement | HTMLSelectElement).value ?? '';
  }

  let text = '';
  for (const child of Array.from(el.childNodes)) {
    // Propagate ignoreSelfHidden so visibility:hidden on a table/cell doesn't wipe text when includeHidden=true
    text += collectVisibleCellText(child, selfHiddenCache, ignoreSelfHidden);
  }

  if (!text.trim() && (el.getAttribute('role') || '').toLowerCase().trim() === 'img') {
    const label = el.getAttribute('aria-label') || el.getAttribute('title');
    if (label) {
      return BLOCK_CELL_TAGS.has(tag) ? ` ${label} ` : label;
    }
  }

  if (BLOCK_CELL_TAGS.has(tag)) {
    return ` ${text} `;
  }
  return text;
}

/**
 * Reads visible cell text. Block elements and `<br>` become spaces so stacked
 * labels like "CMP" / "Rs." export as "CMP Rs." Script/style/hidden text is
 * ignored; images use alt/title; form controls use their value. Nested tables
 * are skipped so parent cells do not smash child table text.
 */
function getCellText(
  cell: HTMLElement,
  includeHidden = false,
  ctx?: ExtractContext
): string {
  if (!includeHidden && ctx?.cellText.has(cell)) {
    return ctx.cellText.get(cell) ?? '';
  }
  const text =
    cell.children.length === 0 &&
    (cell.getAttribute('role') || '').toLowerCase().trim() !== 'img'
      ? normalizeText(cell.textContent)
      : normalizeText(collectVisibleCellText(cell, ctx?.selfHidden, includeHidden));
  if (!includeHidden) {
    ctx?.cellText.set(cell, text);
  }
  return text;
}

/**
 * True when a row has at least one visible cell with visible text.
 */
function rowHasVisibleText(
  row: HTMLTableRowElement,
  includeHidden = false,
  ctx?: ExtractContext
): boolean {
  return getVisibleCells(row, includeHidden, ctx).some(
    cell => getCellText(cell, includeHidden, ctx).length > 0
  );
}

/**
 * Returns the set of visible rows that belong to the table's header block.
 * Shared across `countHeaderRows` and `extractTableData` so hidden `<thead>`
 * rows (e.g. responsive mobile headers) never pull body rows into merging.
 */
function getHeaderRowSet(
  table: HTMLTableElement,
  visibleRows: HTMLTableRowElement[],
  includeHidden = false,
  ctx?: ExtractContext
): Set<HTMLTableRowElement> {
  const headerSet = new Set<HTMLTableRowElement>();
  const thead = table.tHead;

  if (thead && thead.rows.length > 0) {
    const theadVisible = Array.from(thead.rows).filter(
      row => includeHidden || !isHiddenElement(row, ctx?.selfHidden)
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
      if (cells.every(cell => cell.tagName === 'TH')) {
        if (rowHasVisibleText(row, includeHidden, ctx)) {
          headerSet.add(row);
        }
      } else {
        break;
      }
    }
  }

  // Entirely all-<th> (with or without <thead>) is a list, not a stacked header.
  const nonEmpty = visibleRows.filter(row => rowHasVisibleText(row, includeHidden, ctx));
  if (headerSet.size > 1 && headerSet.size === nonEmpty.length) {
    const firstHeader = visibleRows.find(row => headerSet.has(row));
    headerSet.clear();
    if (firstHeader) {
      headerSet.add(firstHeader);
    }
  }

  return headerSet;
}

/**
 * How many leading visible rows form the header block (for multi-row thead merge).
 * Prefer explicit <thead>; otherwise count leading all-<th> rows.
 * Hidden and empty rows are ignored so responsive duplicate headers or blank
 * <thead> rows do not corrupt column names or pull body rows into the merge.
 * A table that is entirely all-<th> is treated as a single header row so a
 * one-column th-list is not collapsed to 1×1.
 */
export function countHeaderRows(
  table: HTMLTableElement,
  options?: ExtractOptions
): number {
  const includeHidden = options?.includeHidden ?? false;
  const ctx = createExtractContext();
  const visibleRows = getVisibleRows(table, includeHidden, ctx);
  return getHeaderRowSet(table, visibleRows, includeHidden, ctx).size;
}

/**
 * Merges multi-row headers into a single row by joining non-empty cell parts
 * per column (e.g. "CMP" + "Rs." → "CMP Rs.", "EPS Var 3Yrs" + "%" → "EPS Var 3Yrs %").
 * Empty rowspan-covered slots are skipped so labels are not duplicated.
 */
export function mergeHeaderRows(rows: string[][], headerRowCount: number): string[][] {
  if (headerRowCount <= 1 || rows.length === 0) {
    return rows;
  }

  const n = Math.min(headerRowCount, rows.length);
  const colCount = Math.max(...rows.slice(0, n).map(row => row.length), 0);
  const merged: string[] = [];

  for (let c = 0; c < colCount; c++) {
    const parts: string[] = [];
    for (let r = 0; r < n; r++) {
      const val = (rows[r][c] ?? '').trim();
      if (!val) continue;
      // Avoid duplicating the same label when rowspan copied value (we use empty for covers,
      // but defensive if a site repeats text)
      if (parts[parts.length - 1] !== val) {
        parts.push(val);
      }
    }
    merged.push(parts.join(' '));
  }

  return [merged, ...rows.slice(n)];
}

/**
 * 0-indexed inclusive rectangular span for a merged cell (`rowspan`/`colspan`).
 */
export interface CellMerge {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

/**
 * Expands a table's visible rows into a rectangular grid without dropping
 * empty rows or merging headers. Used by `extractTableData` and split-pane
 * table stitching (which needs raw row indices to stay aligned).
 */
function expandRawTableGrid(
  table: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): {
  grid: string[][];
  headerRowFlags: boolean[];
  merges: CellMerge[];
  cellGrid: (HTMLTableCellElement | null)[][];
} {
  const includeHidden = options?.includeHidden ?? false;
  const fillMergedCells = options?.fillMergedCells ?? false;
  const localCtx = ctx ?? createExtractContext();
  const tableRows = getVisibleRows(table, includeHidden, localCtx);
  if (tableRows.length === 0) {
    return { grid: [], headerRowFlags: [], merges: [], cellGrid: [] };
  }

  const headerSet = getHeaderRowSet(table, tableRows, includeHidden, localCtx);

  // Sparse grid: undefined = unclaimed, string = claimed (value or '')
  const sparse: (string | undefined)[][] = [];
  const sparseCells: (HTMLTableCellElement | null)[][] = [];
  const headerFlags: boolean[] = [];
  const merges: CellMerge[] = [];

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
      // Skip slots already claimed by a previous rowspan
      while (sparse[rowIndex][colIndex] !== undefined) {
        colIndex++;
      }

      const colspan = parseSpan(cell.getAttribute('colspan'));
      // Browsers do not invent rows for excess rowspan; clamp to remaining
      // visible rows so a 2-row table with rowspan="10" stays 2 rows.
      const rowspan = parseSpan(
        cell.getAttribute('rowspan'),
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
          sparse[targetRow][colIndex + c] =
            isOrigin || fillMergedCells ? text : '';
          sparseCells[targetRow][colIndex + c] = isOrigin ? cell : null;
        }
      }

      colIndex += colspan;
    }
  }

  const maxCols = Math.max(...sparse.map(row => row.length), 0);
  const grid: string[][] = [];
  const headerRowFlags: boolean[] = [];
  const cellGrid: (HTMLTableCellElement | null)[][] = [];

  for (let i = 0; i < sparse.length; i++) {
    const row = sparse[i];
    const cellRow = sparseCells[i];
    const normalized: string[] = [];
    const normalizedCells: (HTMLTableCellElement | null)[] = [];
    for (let c = 0; c < maxCols; c++) {
      normalized.push(row[c] ?? '');
      normalizedCells.push(cellRow?.[c] ?? null);
    }
    grid.push(normalized);
    cellGrid.push(normalizedCells);
    headerRowFlags.push(Boolean(headerFlags[i]));
  }

  return { grid, headerRowFlags, merges, cellGrid };
}

/**
 * Drops rows where every cell is empty/whitespace while keeping header count,
 * merge coordinates, and origin cell references aligned with surviving rows.
 */
function dropAllEmptyRows(
  grid: string[][],
  headerRowFlags: boolean[],
  rawMerges: CellMerge[] = [],
  rawCellGrid: (HTMLTableCellElement | null)[][] = []
): {
  rows: string[][];
  headerRowCount: number;
  merges: CellMerge[];
  cellGrid: (HTMLTableCellElement | null)[][];
} {
  const rows: string[][] = [];
  const cellGrid: (HTMLTableCellElement | null)[][] = [];
  const rowMap: number[] = new Array(grid.length).fill(-1);
  let headerRowCount = 0;

  for (let i = 0; i < grid.length; i++) {
    const row = grid[i];
    if (!row.some(cell => cell.trim().length > 0)) {
      continue;
    }
    rowMap[i] = rows.length;
    rows.push(row);
    cellGrid.push(rawCellGrid[i] ?? new Array(row.length).fill(null));
    if (headerRowFlags[i]) {
      headerRowCount += 1;
    }
  }

  const merges: CellMerge[] = [];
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

/**
 * Remaps merge coordinates after multi-row headers are collapsed into row 0.
 * - Drops merges fully inside a collapsed multi-row header (`headerRowCount > 1`).
 * - Clamps any merge crossing header/body boundary to start at row 1 (body).
 * - Preserves single-row header colspans when `headerRowCount <= 1`.
 */
function remapMergesForHeaderMerge(
  merges: CellMerge[],
  headerRowCount: number
): CellMerge[] {
  if (merges.length === 0 || headerRowCount <= 1) {
    return merges;
  }

  const delta = headerRowCount - 1;
  const remapped: CellMerge[] = [];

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

/**
 * Drops empty columns and remaps surviving merge column coordinates.
 */
function dropEmptyColumnsWithMerges(
  rows: string[][],
  skipFirstRow: boolean,
  rawMerges: CellMerge[]
): { rows: string[][]; merges: CellMerge[] } {
  if (rows.length === 0) return { rows: [], merges: [] };
  const colCount = Math.max(...rows.map(row => row.length), 0);
  const checkRows = skipFirstRow && rows.length > 1 ? rows.slice(1) : rows;
  const keptCols: number[] = [];
  const colMap: number[] = new Array(colCount).fill(-1);

  for (let c = 0; c < colCount; c++) {
    if (checkRows.some(row => (row[c] ?? '').trim().length > 0)) {
      colMap[c] = keptCols.length;
      keptCols.push(c);
    }
  }

  if (keptCols.length === 0) return { rows: [], merges: [] };

  const merges: CellMerge[] = [];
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
    rows: rows.map(row => keptCols.map(c => row[c] ?? '')),
    merges
  };
}

/**
 * Drops columns that are empty across every checked row.
 * When `skipFirstRow` is true (i.e. row 0 is a header and body rows exist),
 * checks only body rows so empty icon/action columns with text headers
 * (e.g. "Alerts", "Detail", "Graph") are removed cleanly while preserving
 * untitled data columns whose body has values (e.g. event title columns).
 */
export function dropEmptyColumnsFromGrid(
  rows: string[][],
  skipFirstRow = false
): string[][] {
  return dropEmptyColumnsWithMerges(rows, skipFirstRow, []).rows;
}

const EXCLUDED_ICON_TAGS = new Set([
  'A',
  'BUTTON',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'TABLE'
]);

const SEMANTIC_VALUE_ATTRS = [
  'data-impact',
  'data-status',
  'data-level',
  'data-rating',
  'data-priority',
  'data-severity',
  'data-state',
  'data-trend',
  'data-value',
  'data-sort',
  'aria-valuenow'
] as const;

/**
 * Finds the single non-link, visible leaf icon element inside an empty cell.
 * Returns null if there are zero or multiple distinct leaf elements so
 * composite widgets (e.g. star clusters) are not misrepresented.
 */
function findSingleIconLeaf(
  cell: HTMLTableCellElement,
  includeHidden: boolean,
  ctx?: ExtractContext
): Element | null {
  const leaves: Element[] = [];

  const visit = (node: Element): void => {
    const tag = node.tagName.toUpperCase();
    if (EXCLUDED_ICON_TAGS.has(tag)) return;
    if (!includeHidden && isHiddenElement(node, ctx?.selfHidden)) return;

    if (tag === 'SVG' || tag === 'IMG' || node.children.length === 0) {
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

/**
 * Strips the longest common prefix across distinct labels, trimmed back to a
 * word separator (`-`, `_`, or space) so words are never cut mid-token.
 * E.g. `['icon--ff-impact-gra', 'icon--ff-impact-ora']` -> `['gra', 'ora']`.
 */
function stripCommonPrefixAtSeparator(values: string[]): string[] {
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
    lcp.lastIndexOf('-'),
    lcp.lastIndexOf('_'),
    lcp.lastIndexOf(' ')
  );
  if (lastSep < 0) return values;

  const prefix = lcp.slice(0, lastSep + 1);
  if (unique.some(v => v.slice(prefix.length).trim().length === 0)) {
    return values;
  }
  return values.map(v => (v.startsWith(prefix) ? v.slice(prefix.length).trim() : v));
}

function extractMediaStem(leaf: Element): string {
  const tag = leaf.tagName.toUpperCase();
  if (tag === 'SVG') {
    const useEl = leaf.querySelector('use');
    if (!useEl) return '';
    const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href') || '';
    const hashIdx = href.indexOf('#');
    return hashIdx >= 0 ? href.slice(hashIdx + 1).trim() : '';
  }
  if (tag === 'IMG') {
    const src = (leaf.getAttribute('src') || '').split(/[?#]/)[0];
    const filename = src.slice(src.lastIndexOf('/') + 1);
    const dotIdx = filename.lastIndexOf('.');
    return (dotIdx > 0 ? filename.slice(0, dotIdx) : filename).trim();
  }
  return '';
}

function normalizeCssColorToHex(raw: string): string {
  const trimmed = (raw || '').trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none') return '';
  const match = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/
  );
  if (!match) return '';
  if (match[4] !== undefined && Number(match[4]) === 0) return '';
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
}

function cleanPseudoContent(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === 'none' || trimmed === 'normal' || trimmed === '""' || trimmed === "''") {
    return '';
  }
  const unquoted = trimmed.replace(/^["']|["']$/g, '').trim();
  // Skip icon-font Private Use Area glyphs
  if (!unquoted || /[\uE000-\uF8FF]/.test(unquoted)) return '';
  return unquoted;
}

function hasAtLeastTwoDistinct(values: string[]): boolean {
  const distinct = new Set(values.filter(Boolean));
  return distinct.size >= 2;
}

/**
 * Infers values for a column whose body cells all have empty text.
 * Runs tiers in priority order and returns the first signal producing >= 2
 * distinct non-empty values across the column:
 *   1. `title` / `aria-label` on empty non-link leaf elements
 *   2. Semantic `data-*` / `aria-valuenow` attributes on cell or leaf
 *   3. Class-token diffing on empty leaf elements (with separator-aware prefix strip)
 *   4. SVG `<use href="#...">` fragment / `<img src>` filename stems
 *   5. Computed `::before`/`::after` content, solid color/fill, or sprite position
 */
function inferColumnIconValues(
  entries: Array<{ row: number; cell: HTMLTableCellElement }>,
  includeHidden: boolean,
  ctx?: ExtractContext
): Map<number, string> | null {
  if (entries.length < 2) return null;

  const leaves = entries.map(entry => ({
    row: entry.row,
    cell: entry.cell,
    leaf: findSingleIconLeaf(entry.cell, includeHidden, ctx)
  }));

  const buildResult = (rawValues: string[], stripPrefix = false): Map<number, string> => {
    const finalValues = stripPrefix ? stripCommonPrefixAtSeparator(rawValues) : rawValues;
    const map = new Map<number, string>();
    for (let i = 0; i < leaves.length; i++) {
      if (finalValues[i]) {
        map.set(leaves[i].row, finalValues[i]);
      }
    }
    return map;
  };

  // Tier 1: explicit title / aria-label on empty leaf elements (or cell itself)
  const tier1 = leaves.map(({ cell, leaf }) => {
    const fromLeaf = leaf
      ? normalizeText(leaf.getAttribute('aria-label') || leaf.getAttribute('title'))
      : '';
    return fromLeaf || normalizeText(cell.getAttribute('aria-label') || cell.getAttribute('title'));
  });
  if (hasAtLeastTwoDistinct(tier1)) {
    return buildResult(tier1);
  }

  // Tier 2: semantic data-* / aria-valuenow attributes on cell or leaf
  for (const attr of SEMANTIC_VALUE_ATTRS) {
    const values = leaves.map(({ cell, leaf }) => {
      const fromLeaf = leaf ? normalizeText(leaf.getAttribute(attr)) : '';
      return fromLeaf || normalizeText(cell.getAttribute(attr));
    });
    if (hasAtLeastTwoDistinct(values)) {
      return buildResult(values);
    }
  }

  // Tier 3: class-token diffing on empty leaf elements (never <td> classes)
  const leafTokenLists = leaves.map(({ leaf }) => {
    if (!leaf) return null;
    const cls = (leaf.getAttribute('class') || '').trim();
    if (!cls) return [];
    return Array.from(new Set(cls.split(/\s+/).filter(Boolean)));
  });
  const nonEmptyLists = leafTokenLists.filter((list): list is string[] => list !== null && list.length > 0);
  if (nonEmptyLists.length >= 2) {
    const commonTokens = new Set<string>(nonEmptyLists[0]);
    for (let i = 1; i < nonEmptyLists.length; i++) {
      const current = new Set(nonEmptyLists[i]);
      for (const token of Array.from(commonTokens)) {
        if (!current.has(token)) {
          commonTokens.delete(token);
        }
      }
    }
    const diffSignatures = leafTokenLists.map(list => {
      if (!list || list.length === 0) return '';
      return list.filter(token => !commonTokens.has(token)).sort().join(' ');
    });
    if (hasAtLeastTwoDistinct(diffSignatures)) {
      return buildResult(diffSignatures, true);
    }
  }

  // Tier 4: SVG <use href="#..."> or <img src> filename stems
  const stems = leaves.map(({ leaf }) => (leaf ? extractMediaStem(leaf) : ''));
  if (hasAtLeastTwoDistinct(stems)) {
    return buildResult(stems, true);
  }

  // Tier 5: computed visual signals (only reached when Tiers 1-4 found nothing)
  const sampleWin = leaves[0].cell.ownerDocument?.defaultView;
  if (typeof sampleWin?.getComputedStyle === 'function') {
    const computedEntries = leaves.map(({ leaf }) => {
      if (!leaf) return null;
      return {
        leaf,
        style: sampleWin.getComputedStyle(leaf),
        before: sampleWin.getComputedStyle(leaf, '::before'),
        after: sampleWin.getComputedStyle(leaf, '::after')
      };
    });

    const pseudoValues = computedEntries.map(entry => {
      if (!entry) return '';
      return (
        cleanPseudoContent(entry.before.content) ||
        cleanPseudoContent(entry.after.content)
      );
    });
    if (hasAtLeastTwoDistinct(pseudoValues)) {
      return buildResult(pseudoValues);
    }

    const bgColors = computedEntries.map(entry =>
      entry ? normalizeCssColorToHex(entry.style.backgroundColor) : ''
    );
    if (hasAtLeastTwoDistinct(bgColors)) {
      return buildResult(bgColors);
    }

    const fills = computedEntries.map(entry => {
      if (!entry || entry.leaf.tagName.toUpperCase() !== 'SVG') return '';
      return normalizeCssColorToHex(entry.style.fill);
    });
    if (hasAtLeastTwoDistinct(fills)) {
      return buildResult(fills);
    }

    const spritePositions = computedEntries.map(entry => {
      if (!entry) return '';
      const img = entry.style.backgroundImage;
      if (!img || img === 'none') return '';
      return (entry.style.backgroundPosition || '').trim();
    });
    if (hasAtLeastTwoDistinct(spritePositions)) {
      const labelsByPos = new Map<string, string>();
      const mapped = spritePositions.map(pos => {
        if (!pos) return '';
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

/**
 * Fills empty-text icon-only columns in place.
 * Strictly skips any column that has non-empty extracted text in any body cell.
 */
function inferEmptyIconColumns(
  rows: string[][],
  cellGrid: (HTMLTableCellElement | null)[][],
  normalizedHeaderCount: number,
  options?: ExtractOptions,
  ctx?: ExtractContext
): void {
  if (options?.inferIconColumns === false || rows.length === 0) return;

  const includeHidden = options?.includeHidden ?? false;
  const bodyStartRow = normalizedHeaderCount > 0 ? 1 : 0;
  if (bodyStartRow >= rows.length) return;

  const colCount = rows[0]?.length ?? 0;

  for (let c = 0; c < colCount; c++) {
    let hasBodyText = false;
    for (let r = bodyStartRow; r < rows.length; r++) {
      if ((rows[r][c] ?? '').trim().length > 0) {
        hasBodyText = true;
        break;
      }
    }
    // Strict gate: never run icon inference on a column that already has text
    if (hasBodyText) continue;

    const entries: Array<{ row: number; cell: HTMLTableCellElement }> = [];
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

/**
 * Extracts table grid data along with surviving merged-cell coordinates.
 */
export function extractTableDataWithMerges(
  table: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): { data: string[][]; merges: CellMerge[]; headerRowCount: number } {
  const { grid, headerRowFlags, merges: rawMerges, cellGrid: rawCellGrid } =
    expandRawTableGrid(table, options, ctx);
  if (grid.length === 0) return { data: [], merges: [], headerRowCount: 0 };

  const { rows, headerRowCount, merges: rowMerges, cellGrid } = dropAllEmptyRows(
    grid,
    headerRowFlags,
    rawMerges,
    rawCellGrid
  );
  if (rows.length === 0) return { data: [], merges: [], headerRowCount: 0 };

  // Multi-row thead / stacked th labels → one Markdown header row
  const merged = mergeHeaderRows(rows, headerRowCount);
  const headerAdjustedMerges = remapMergesForHeaderMerge(rowMerges, headerRowCount);
  const normalizedHeaderCount = headerRowCount > 0 ? 1 : 0;
  const colCount = merged[0]?.length ?? 0;
  const normalizedCellGrid: (HTMLTableCellElement | null)[][] = headerRowCount > 1
    ? [new Array<HTMLTableCellElement | null>(colCount).fill(null), ...cellGrid.slice(headerRowCount)]
    : cellGrid;

  // Infer icon-only columns strictly on empty-text columns BEFORE dropEmptyColumns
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

/**
 * Extracts data from a table element into a rectangular grid.
 * Expands colspan/rowspan (origin-only by default, or filled down when
 * `fillMergedCells` is true), skips hidden rows/cells by default, drops
 * all-empty spacer/borderfix rows, merges multi-row headers into one label
 * row, and optionally removes all-empty columns.
 * Uses row.cells so nested tables are not flattened into the parent row.
 * @param table - The table element to extract data from
 * @param options - Optional extraction flags
 * @returns 2D array of cell contents (rows x columns)
 */
export function extractTableData(
  table: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): string[][] {
  return extractTableDataWithMerges(table, options, ctx).data;
}

/**
 * First visible row that actually has visible text.
 * Skips hidden rows, empty `<tr></tr>`, and blank spacer `<tr><td></td></tr>`
 * so they cannot steal header detection from the first real row.
 */
function firstRowWithCells(
  rows: HTMLCollectionOf<HTMLTableRowElement> | HTMLTableRowElement[],
  includeHidden = false,
  ctx?: ExtractContext
): HTMLTableRowElement | null {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!includeHidden && isHiddenElement(row, ctx?.selfHidden)) continue;
    if (rowHasVisibleText(row, includeHidden, ctx)) return row;
  }
  return null;
}

/**
 * Whether the first visible data row should be treated as a Markdown header row.
 * True if the table has a visible non-empty thead row, or every visible cell
 * in the first non-empty visible row is th.
 * Mixed th/td first rows (row-header key/value tables) are not column headers.
 */
export function detectFirstRowIsHeader(
  table: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): boolean {
  const includeHidden = options?.includeHidden ?? false;
  const localCtx = ctx ?? createExtractContext();
  const thead = table.tHead;
  if (thead && firstRowWithCells(thead.rows, includeHidden, localCtx)) {
    return true;
  }

  const firstRow = firstRowWithCells(table.rows, includeHidden, localCtx);
  if (!firstRow) return false;

  const cells = getVisibleCells(firstRow, includeHidden, localCtx);
  return cells.length > 0 && cells.every(cell => cell.tagName === 'TH');
}

/**
 * True when every cell's visible text comes only from anchor tags (or is empty).
 * Used to detect single-row pure-link nav chrome without role=presentation.
 */
export function isPureLinkRowTable(
  table: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): boolean {
  const includeHidden = options?.includeHidden ?? false;
  const rows = getVisibleRows(table, includeHidden, ctx);
  if (rows.length !== 1) return false;

  const cells = getVisibleCells(rows[0], includeHidden, ctx);
  if (cells.length < 2) return false;

  let anyLinkText = false;
  let hasNonLinkText = false;

  // Walk DOM directly without cloning cells; skip nested tables to match wrapper-table behavior
  const walk = (node: Node, insideAnchor: boolean): void => {
    if (hasNonLinkText) return;
    if (node.nodeType === Node.TEXT_NODE) {
      if (normalizeText(node.textContent)) {
        if (insideAnchor) {
          anyLinkText = true;
        } else {
          hasNonLinkText = true;
        }
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = (node as Element).tagName.toUpperCase();
    if (tag === 'TABLE') return;
    const nextInsideAnchor = insideAnchor || tag === 'A';
    for (const child of Array.from(node.childNodes)) {
      walk(child, nextInsideAnchor);
      if (hasNonLinkText) return;
    }
  };

  for (const cell of cells) {
    walk(cell, false);
    if (hasNonLinkText) return false;
  }

  return anyLinkText;
}

/**
 * True when every cell in the extracted grid is empty.
 */
export function isAllEmptyGrid(tableData: string[][]): boolean {
  if (tableData.length === 0) return true;
  return tableData.every(row => row.every(cell => !cell || !cell.trim()));
}

/**
 * Whether a table should be offered for selection/export.
 * Skips layout roles (presentation/none), decorative 1×1 / empty grids,
 * and single-row pure-link nav chrome.
 */
export function shouldIncludeTable(
  table: HTMLTableElement,
  tableData: string[][],
  options?: ExtractOptions,
  ctx?: ExtractContext
): boolean {
  const role = (table.getAttribute('role') || '').toLowerCase().trim();
  if (role === 'presentation' || role === 'none') {
    return false;
  }

  // Decorative 1×1 (or empty after extract)
  if (tableData.length === 0) return false;
  if (isAllEmptyGrid(tableData)) return false;
  if (tableData.length === 1 && tableData[0].length <= 1) {
    return false;
  }

  // Single-row pure-link nav (footer/header chrome without role=presentation)
  if (isPureLinkRowTable(table, options, ctx)) {
    return false;
  }

  return true;
}

/**
 * djb2-style hash → short base36 string for compact fingerprints.
 */
export function shortHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  // Unsigned 32-bit then base36
  return (hash >>> 0).toString(36);
}

/**
 * Builds a stable content fingerprint for a table (heading + shape + first rows).
 * Does not include DOM order so prefs survive layout-noise inserts.
 * @param framePath - Optional marker when the table lives in a nested frame
 */
export function computeTableFingerprint(
  table: HTMLTableElement,
  heading: string,
  data: string[][],
  framePath: string = ''
): string {
  const rows = data.length;
  const cols = data[0]?.length ?? 0;
  const firstRow = (data[0] ?? []).slice(0, 8).join('\u001f');
  const secondRow = (data[1] ?? []).slice(0, 4).join('\u001f');
  const elId = table.id || '';
  const raw = `${heading}|${rows}x${cols}|${firstRow}|${secondRow}|${elId}|${framePath}`;
  return shortHash(raw);
}

/**
 * Collects all tables in a document tree, including same-origin iframes.
 * Cross-origin frames are skipped silently.
 * @param root - Document to walk (defaults to the page document)
 * @param framePath - Internal path label for nested frames (used in fingerprints)
 * @returns Tables with the frame path they were found under
 */
export function collectTablesFromDocument(
  root: Document = document,
  framePath: string = ''
): Array<{ table: HTMLTableElement; framePath: string }> {
  const results: Array<{ table: HTMLTableElement; framePath: string }> = [];

  const tables = root.querySelectorAll<HTMLTableElement>('table');
  tables.forEach(table => {
    results.push({ table, framePath });
  });

  const iframes = root.querySelectorAll('iframe');
  iframes.forEach((iframe, index) => {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const childPath = framePath
        ? `${framePath}/iframe[${index}]`
        : `iframe[${index}]`;
      results.push(...collectTablesFromDocument(doc, childPath));
    } catch {
      // Cross-origin: cannot access contentDocument
    }
  });

  return results;
}

/**
 * Finds a table by fingerprint in a map or by scanning documents + same-origin iframes.
 */
export function getTableByFingerprint(
  fingerprint: string,
  cache?: Map<string, HTMLTableElement> | HTMLTableElement[]
): HTMLTableElement | undefined {
  if (cache instanceof Map) {
    const hit = cache.get(fingerprint);
    if (hit) return hit;
  } else if (Array.isArray(cache)) {
    const hit = cache.find(
      t => t.dataset.table2mdId === fingerprint || t.dataset.tableId === fingerprint
    );
    if (hit) return hit;
  }

  // Fallback: scan main document + same-origin iframes via data attribute
  const collected = collectTablesFromDocument(document);
  for (const { table } of collected) {
    if (
      table.dataset.table2mdId === fingerprint ||
      table.dataset.tableId === fingerprint
    ) {
      return table;
    }
  }
  return undefined;
}

/**
 * @deprecated Prefer getTableByFingerprint. Kept for transitional call sites.
 * Interprets tableId as index only when cache is a plain array of all tables.
 */
export function getTableById(
  tableId: number | string,
  cachedTables: HTMLTableElement[] = []
): HTMLTableElement | undefined {
  if (typeof tableId === 'string') {
    return getTableByFingerprint(tableId, cachedTables);
  }
  if (tableId < 0) return undefined;
  return cachedTables[tableId] ?? document.querySelectorAll<HTMLTableElement>('table')[tableId];
}

/**
 * Resolves a display heading for a table.
 * Priority: caption → aria-label → aria-labelledby → closest scoped h1–h6 → Untitled Table.
 */
export function resolveTableHeading(
  table: HTMLTableElement,
  headings: Element[],
  options?: ExtractOptions
): string {
  const doc = table.ownerDocument || document;
  return resolveTableHeadingInDocument(table, headings, doc, options);
}

/**
 * Complete table data structure with metadata.
 * `id` is a stable content fingerprint (not DOM index).
 */
export interface ExtractedTable {
  id: string;
  heading: string;
  data: string[][];
  firstRowIsHeader?: boolean;
  /** Surviving merged-cell spans (0-indexed inclusive), omitted when empty. */
  merges?: CellMerge[];
}

/**
 * Builds a heading cache for a specific document (main page or iframe).
 */
export function buildHeadingCacheForDocument(doc: Document): Element[] {
  const allHeadings = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');
  return Array.from(allHeadings);
}

/**
 * Resolves heading using the table's owner document for aria-labelledby lookups.
 */
function resolveTableHeadingInDocument(
  table: HTMLTableElement,
  headings: Element[],
  doc: Document,
  options?: ExtractOptions,
  ctx?: ExtractContext
): string {
  const caption = table.caption;
  if (caption) {
    const captionText = normalizeText(caption.textContent);
    if (captionText) return captionText;
  }

  const ariaLabel = normalizeText(table.getAttribute('aria-label'));
  if (ariaLabel) return ariaLabel;

  const labelledBy = table.getAttribute('aria-labelledby');
  if (labelledBy) {
    const ids = labelledBy.trim().split(/\s+/).filter(Boolean);
    const parts: string[] = [];
    for (const id of ids) {
      const el = doc.getElementById(id);
      const text = normalizeText(el?.textContent);
      if (text) parts.push(text);
    }
    if (parts.length > 0) return parts.join(' ');
  }

  const heading = findClosestHeading(table, headings, options, ctx);
  const headingText = normalizeText(heading?.textContent);
  if (headingText) return headingText;

  return 'Untitled Table';
}

/**
 * Clears Table2MD's own fingerprint markers from an excluded/consumed table
 * without touching any page-owned `data-table-id`.
 */
function clearTableMarker(table: HTMLTableElement): void {
  const previousFingerprint = table.dataset.table2mdId;
  delete table.dataset.table2mdId;
  if (previousFingerprint && table.dataset.tableId === previousFingerprint) {
    delete table.dataset.tableId;
  }
}

/**
 * Detects a split-pane wrapper table: a 1-row × 2-cell layout table holding a
 * narrow frozen row-label table (1–2 cols) beside a matching-row-count data
 * table (≥2 cols). Stitches them horizontally into one unified grid so row
 * labels are not detached from their values.
 */
export function tryStitchSplitPaneTable(
  outerTable: HTMLTableElement,
  options?: ExtractOptions,
  ctx?: ExtractContext
): {
  data: string[][];
  merges: CellMerge[];
  firstRowIsHeader: boolean;
  consumed: HTMLTableElement[];
} | null {
  if (options?.stitchSplitTables === false) return null;
  // Fast exit: non-wrapper tables never hold nested tables
  if (!outerTable.querySelector('table')) return null;

  const includeHidden = options?.includeHidden ?? false;
  const localCtx = ctx ?? createExtractContext();
  const visibleRows = getVisibleRows(outerTable, includeHidden, localCtx);
  if (visibleRows.length !== 1) return null;

  const visibleCells = getVisibleCells(visibleRows[0], includeHidden, localCtx);
  if (visibleCells.length !== 2) return null;

  const findDirectInnerTable = (cell: HTMLTableCellElement): HTMLTableElement | null => {
    const nested = Array.from(cell.querySelectorAll<HTMLTableElement>('table')).filter(
      t => t.parentElement?.closest('table') === outerTable
    );
    if (nested.length !== 1) return null;

    const inner = nested[0];
    // Skip deeper nesting inside either pane to avoid flattening multi-level layouts
    if (inner.querySelector('table')) return null;
    if (
      !includeHidden &&
      isElementOrAncestorHidden(inner, localCtx.ancestorHidden, localCtx.selfHidden)
    ) {
      return null;
    }

    // Ensure the outer cell is pure wrapper chrome (no significant text outside the inner table)
    const clone = cell.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('table').forEach(t => t.remove());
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
  const stitchedHeaderFlags = left.grid.map((_, idx) =>
    Boolean(left.headerRowFlags[idx] || right.headerRowFlags[idx])
  );
  const stitchedRawMerges: CellMerge[] = [
    ...left.merges,
    ...right.merges.map(m => ({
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
  const normalizedCellGrid: (HTMLTableCellElement | null)[][] = headerRowCount > 1
    ? [new Array<HTMLTableCellElement | null>(colCount).fill(null), ...cellGrid.slice(headerRowCount)]
    : cellGrid;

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

/**
 * Extracts all tables from the document (and same-origin iframes) along with
 * the fingerprint -> HTMLTableElement map built in the same pass.
 * Skips hidden tables/rows/cells by default (`options.includeHidden` overrides).
 * Injects flash styles after extraction so style trees are not invalidated
 * before computed-style checks run.
 */
export function extractTablesFromDocumentWithMap(
  root: Document = document,
  options?: ExtractOptions
): { tables: ExtractedTable[]; tableMap: Map<string, HTMLTableElement> } {
  const includeHidden = options?.includeHidden ?? false;
  const tables: ExtractedTable[] = [];
  const tableMap = new Map<string, HTMLTableElement>();
  const collected = collectTablesFromDocument(root);
  const ctx = createExtractContext();
  const consumedTables = new Set<HTMLTableElement>();
  const styleDocs = new Set<Document>();

  // Per-document heading caches (main + each iframe)
  const headingCacheByDoc = new WeakMap<Document, Element[]>();
  const getHeadings = (doc: Document): Element[] => {
    let cached = headingCacheByDoc.get(doc);
    if (!cached) {
      cached = buildHeadingCacheForDocument(doc);
      headingCacheByDoc.set(doc, cached);
    }
    return cached;
  };

  const usedFingerprints = new Set<string>();

  for (const { table, framePath } of collected) {
    if (consumedTables.has(table)) {
      clearTableMarker(table);
      continue;
    }

    const role = (table.getAttribute('role') || '').toLowerCase().trim();
    if (role === 'presentation' || role === 'none') {
      clearTableMarker(table);
      continue;
    }

    if (
      !includeHidden &&
      isElementOrAncestorHidden(table, ctx.ancestorHidden, ctx.selfHidden)
    ) {
      clearTableMarker(table);
      continue;
    }

    const stitched = tryStitchSplitPaneTable(table, options, ctx);
    let tableData: string[][];
    let tableMerges: CellMerge[];
    let firstRowIsHeader: boolean;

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

    if (!shouldIncludeTable(table, tableData, options, ctx)) {
      clearTableMarker(table);
      continue;
    }

    if (stitched) {
      stitched.consumed.forEach(inner => consumedTables.add(inner));
    }

    const ownerDoc = table.ownerDocument || root;
    styleDocs.add(ownerDoc);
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
    tableMap.set(fingerprint, table);

    const entry: ExtractedTable = {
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

  // Inject flash styles after extraction so DOM mutations never force extra style recalculations
  for (const doc of styleDocs) {
    injectFlashStyles(doc);
  }

  return { tables, tableMap };
}

/**
 * Extracts all tables from the document (and same-origin iframes) with headings.
 * Skips hidden tables/rows/cells by default (`options.includeHidden` overrides).
 * Assigns stable content fingerprints as ids (collision-disambiguated per page).
 * @returns Array of extracted table objects with metadata
 */
export function extractTablesFromDocument(
  root: Document = document,
  options?: ExtractOptions
): ExtractedTable[] {
  return extractTablesFromDocumentWithMap(root, options).tables;
}

/**
 * Creates the flash animation styles and injects them into the document.
 * Safe to call multiple times — checks for an existing style element.
 * Pass an iframe document so same-origin iframe tables can highlight.
 */
export function injectFlashStyles(doc: Document = document): void {
  if (doc.getElementById('table2md-flash-styles')) return;

  const style = doc.createElement('style');
  style.id = 'table2md-flash-styles';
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

/**
 * Scrolls the table so its top edge sits at 25% of the viewport/container height
 * (start of the 2nd quarter), clearing typical sticky headers while keeping most
 * of the table visible.
 */
function scrollTableToQuarterOffset(table: HTMLTableElement): void {
  const doc = table.ownerDocument;
  const win = doc?.defaultView;
  if (!doc || !win) return;

  const rect = table.getBoundingClientRect();

  // Prefer the nearest vertically scrollable container if the table lives inside one
  let parent: HTMLElement | null = table.parentElement;
  while (parent && parent !== doc.body && parent !== doc.documentElement) {
    if (parent.scrollHeight > parent.clientHeight) {
      const overflowY = win.getComputedStyle(parent).overflowY;
      if (
        (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
        typeof parent.scrollTo === 'function'
      ) {
        const parentRect = parent.getBoundingClientRect();
        const targetTop = Math.max(
          0,
          parent.scrollTop + (rect.top - parentRect.top) - parent.clientHeight * 0.25
        );
        parent.scrollTo({ top: targetTop, behavior: 'smooth' });
        return;
      }
    }
    parent = parent.parentElement;
  }

  if (typeof win.scrollTo === 'function') {
    const targetTop = Math.max(0, win.scrollY + rect.top - win.innerHeight * 0.25);
    win.scrollTo({ top: targetTop, behavior: 'smooth' });
    return;
  }

  table.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Applies a flash animation to a table element.
 * @param table - The table element to flash
 */
export function flashTable(table: HTMLTableElement): void {
  injectFlashStyles(table.ownerDocument);
  table.classList.remove('table2md-flash');
  // Trigger reflow to restart animation
  void table.offsetWidth;
  table.classList.add('table2md-flash');
  scrollTableToQuarterOffset(table);
}

/**
 * Removes the flash animation from a table element.
 * @param table - The table element to unflash
 */
export function unflashTable(table: HTMLTableElement): void {
  table.classList.remove('table2md-flash');
}

/**
 * Clears all highlights and styles from all table elements.
 * @param cachedTables - Optional array of cached table elements
 */
export function clearAllHighlights(cachedTables: HTMLTableElement[] = []): void {
  const allTables =
    cachedTables.length > 0 ? cachedTables : Array.from(document.querySelectorAll<HTMLTableElement>('table'));

  allTables.forEach(table => {
    table.style.outline = '';
    table.style.outlineOffset = '';
    table.classList.remove('table2md-flash');
    table.style.animation = '';
    table.style.boxShadow = '';
  });
}

/**
 * Creates a debounced version of a highlight function.
 * @param callback - The function to debounce
 * @param delay - Delay in milliseconds
 * @returns A debounced function that accepts a table fingerprint id
 */
export function createDebouncedHighlight(
  callback: (tableId: string) => void,
  delay: number = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY
): ((tableId: string) => void) & { clear: (tableId?: string) => void } {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let pendingTableId: string | null = null;

  const debounced = (tableId: string) => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }

    pendingTableId = tableId;
    timeoutId = setTimeout(() => {
      timeoutId = null;
      pendingTableId = null;
      callback(tableId);
    }, delay);
  };

  debounced.clear = (tableId?: string) => {
    if (tableId !== undefined && pendingTableId !== tableId) {
      return;
    }

    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    pendingTableId = null;
  };

  return debounced;
}

/**
 * Creates a per-tableId debounced highlight function.
 * Unlike createDebouncedHighlight (which coalesces across ids so rapid hovering
 * only flashes the latest table), each tableId has its own timer so unflashing
 * table A is never cancelled by leaving table B.
 */
export function createPerTableDebouncedHighlight(
  callback: (tableId: string) => void,
  delay: number = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY
): ((tableId: string) => void) & { clear: (tableId?: string) => void } {
  const timeouts = new Map<string, ReturnType<typeof setTimeout>>();

  const debounced = (tableId: string) => {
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

  debounced.clear = (tableId?: string) => {
    if (tableId !== undefined) {
      const existing = timeouts.get(tableId);
      if (existing) {
        clearTimeout(existing);
        timeouts.delete(tableId);
      }
      return;
    }

    timeouts.forEach(timeoutId => clearTimeout(timeoutId));
    timeouts.clear();
  };

  return debounced;
}
