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
 * Uses the cached heading list for performance.
 * @param table - The table element
 * @param headings - Cached array of heading elements
 * @returns The closest heading element, or null if none found
 */
export function findClosestHeading(table: HTMLTableElement, headings: Element[]): Element | null {
  let closestHeading: Element | null = null;

  for (let i = headings.length - 1; i >= 0; i--) {
    const heading = headings[i];

    // Skip headings that live inside any table (current or previous).
    // A heading in table N must not title table N+1.
    if (heading.closest('table')) {
      continue;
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
function isHiddenElement(el: Element): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return true;
  if (el instanceof HTMLElement) {
    if (el.hidden) return true;
    if (el instanceof HTMLInputElement && el.type === 'hidden') return true;
    const inline = el.style;
    if (inline.display === 'none' || inline.visibility === 'hidden') return true;
    const view = el.ownerDocument?.defaultView;
    if (view && el.isConnected) {
      try {
        const computed = view.getComputedStyle(el);
        if (computed.display === 'none' || computed.visibility === 'hidden') {
          return true;
        }
      } catch {
        // getComputedStyle can throw on some detached / foreign documents
      }
    }
  }
  return false;
}

/**
 * Collects visible text from a live cell subtree. Nested tables are skipped
 * (they are extracted as separate document entries). Script/style/hidden
 * nodes are ignored; images use alt/title; form controls use `.value`.
 */
function collectVisibleCellText(node: Node): string {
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
  if (isHiddenElement(el)) {
    return '';
  }
  if (tag === 'BR' || tag === 'HR') {
    return ' ';
  }
  if (tag === 'IMG') {
    const img = el as HTMLImageElement;
    return img.alt || img.title || '';
  }
  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.type === 'checkbox' || input.type === 'radio') {
      return input.checked ? (input.value ?? '') : '';
    }
    return input.value ?? '';
  }
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return (el as HTMLTextAreaElement | HTMLSelectElement).value ?? '';
  }

  let text = '';
  for (const child of Array.from(el.childNodes)) {
    text += collectVisibleCellText(child);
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
function getCellText(cell: HTMLElement): string {
  return normalizeText(collectVisibleCellText(cell));
}

/**
 * True when a row has at least one cell with visible text.
 */
function rowHasVisibleText(row: HTMLTableRowElement): boolean {
  return Array.from(row.cells).some(cell => getCellText(cell).length > 0);
}

/**
 * How many leading rows form the header block (for multi-row thead merge).
 * Prefer explicit <thead>; otherwise count leading all-<th> rows.
 * Empty rows are ignored so a blank <thead> row does not pull body rows
 * into the merge. A table that is entirely all-<th> is treated as a single
 * header row so a one-column th-list is not collapsed to 1×1.
 */
export function countHeaderRows(table: HTMLTableElement): number {
  const rows = Array.from(table.rows);
  const thead = table.tHead;
  let count = 0;
  if (thead && thead.rows.length > 0) {
    count = Array.from(thead.rows).filter(rowHasVisibleText).length;
  } else {
    for (const row of rows) {
      const cells = Array.from(row.cells);
      if (cells.length === 0) continue;
      if (cells.every(cell => cell.tagName === 'TH')) {
        if (rowHasVisibleText(row)) count += 1;
      } else {
        break;
      }
    }
  }

  // Entirely all-<th> (with or without <thead>) is a list, not a stacked header.
  const nonEmpty = rows.filter(rowHasVisibleText).length;
  if (count > 1 && count === nonEmpty) {
    return 1;
  }
  return count;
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
 * Extracts data from a table element into a rectangular grid.
 * Expands colspan/rowspan: value at origin, empty strings for covered cells.
 * Merges multi-row headers into one label row.
 * Uses row.cells so nested tables are not flattened into the parent row.
 * @param table - The table element to extract data from
 * @returns 2D array of cell contents (rows x columns)
 */
export function extractTableData(table: HTMLTableElement): string[][] {
  const tableRows = Array.from(table.rows);
  if (tableRows.length === 0) return [];

  // Sparse grid: undefined = unclaimed, string = claimed (value or '')
  const grid: (string | undefined)[][] = [];

  for (let rowIndex = 0; rowIndex < tableRows.length; rowIndex++) {
    if (!grid[rowIndex]) {
      grid[rowIndex] = [];
    }

    const row = tableRows[rowIndex];
    const cells = Array.from(row.cells);
    let colIndex = 0;

    for (const cell of cells) {
      // Skip slots already claimed by a previous rowspan
      while (grid[rowIndex][colIndex] !== undefined) {
        colIndex++;
      }

      const colspan = parseSpan(cell.getAttribute('colspan'));
      // Browsers do not invent rows for excess rowspan; clamp to remaining
      // <tr>s so a 2-row table with rowspan="10" stays 2 rows.
      const rowspan = parseSpan(
        cell.getAttribute('rowspan'),
        Math.min(MAX_CELL_SPAN, tableRows.length - rowIndex)
      );
      const text = getCellText(cell);

      for (let r = 0; r < rowspan; r++) {
        const targetRow = rowIndex + r;
        if (!grid[targetRow]) {
          grid[targetRow] = [];
        }
        for (let c = 0; c < colspan; c++) {
          // Value only at origin; covered cells are empty for a rectangular grid
          grid[targetRow][colIndex + c] = r === 0 && c === 0 ? text : '';
        }
      }

      colIndex += colspan;
    }
  }

  // Drop trailing rows that never received any cells (defensive)
  while (grid.length > 0 && grid[grid.length - 1].every(cell => cell === undefined)) {
    grid.pop();
  }

  if (grid.length === 0) return [];

  const maxCols = Math.max(...grid.map(row => row.length), 0);
  const rows: string[][] = [];

  for (const row of grid) {
    const normalized: string[] = [];
    let hasContent = false;
    for (let c = 0; c < maxCols; c++) {
      const value = row[c] ?? '';
      if (value !== '') hasContent = true;
      // undefined holes (malformed HTML) become empty strings
      normalized.push(value === undefined ? '' : value);
    }
    // Keep rows that had any defined cells originally (including all-empty covered rows)
    if (row.some(cell => cell !== undefined) || hasContent) {
      rows.push(normalized);
    }
  }

  // Multi-row thead / stacked th labels → one Markdown header row
  return mergeHeaderRows(rows, countHeaderRows(table));
}

/**
 * First row that actually has cells. Empty `<tr></tr>` is skipped so it
 * cannot steal header detection from the first data row.
 */
function firstRowWithCells(
  rows: HTMLCollectionOf<HTMLTableRowElement>
): HTMLTableRowElement | null {
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].cells.length > 0) return rows[i];
  }
  return null;
}

/**
 * Whether the first data row should be treated as a Markdown header row.
 * True if the table has a thead row with cells, or every cell in the first
 * non-empty row is th. Empty leading `<tr>` / empty-only thead are ignored
 * so Alice/30 stay body rows instead of becoming GFM column names.
 * Mixed th/td first rows (row-header key/value tables) are not column headers.
 */
export function detectFirstRowIsHeader(table: HTMLTableElement): boolean {
  const thead = table.tHead;
  if (thead && firstRowWithCells(thead.rows)) {
    return true;
  }

  const firstRow = firstRowWithCells(table.rows);
  if (!firstRow) return false;

  const cells = Array.from(firstRow.cells);
  return cells.every(cell => cell.tagName === 'TH');
}

/**
 * True when every cell's visible text comes only from anchor tags (or is empty).
 * Used to detect single-row pure-link nav chrome without role=presentation.
 */
export function isPureLinkRowTable(table: HTMLTableElement): boolean {
  const rows = Array.from(table.rows);
  if (rows.length !== 1) return false;

  const cells = Array.from(rows[0].cells);
  if (cells.length < 2) return false;

  for (const cell of cells) {
    const clone = cell.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('table').forEach(nested => nested.remove());
    // Strip anchors and see if any non-link text remains
    clone.querySelectorAll('a').forEach(a => a.remove());
    const leftover = normalizeText(clone.textContent);
    if (leftover) return false;
  }

  // At least one cell must have had link text (not all empty)
  const anyLinkText = cells.some(cell => {
    const anchors = cell.querySelectorAll('a');
    return Array.from(anchors).some(a => normalizeText(a.textContent));
  });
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
  tableData: string[][]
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
  if (isPureLinkRowTable(table)) {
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
 * Priority: caption → aria-label → aria-labelledby → closest h1–h6 → Untitled Table.
 */
export function resolveTableHeading(
  table: HTMLTableElement,
  headings: Element[]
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
      const el = document.getElementById(id);
      const text = normalizeText(el?.textContent);
      if (text) parts.push(text);
    }
    if (parts.length > 0) return parts.join(' ');
  }

  const heading = findClosestHeading(table, headings);
  const headingText = normalizeText(heading?.textContent);
  if (headingText) return headingText;

  return 'Untitled Table';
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
  doc: Document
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

  const heading = findClosestHeading(table, headings);
  const headingText = normalizeText(heading?.textContent);
  if (headingText) return headingText;

  return 'Untitled Table';
}

/**
 * Extracts all tables from the document (and same-origin iframes) with headings.
 * Assigns stable content fingerprints as ids (collision-disambiguated per page).
 * @returns Array of extracted table objects with metadata
 */
export function extractTablesFromDocument(root: Document = document): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  const collected = collectTablesFromDocument(root);

  const seenDocs = new Set<Document>();
  for (const { table } of collected) {
    const owner = table.ownerDocument;
    if (owner && !seenDocs.has(owner)) {
      seenDocs.add(owner);
      injectFlashStyles(owner);
    }
  }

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
    const tableData = extractTableData(table);

    if (!shouldIncludeTable(table, tableData)) {
      const previousFingerprint = table.dataset.table2mdId;
      delete table.dataset.table2mdId;
      // Only remove data-table-id when it is our leftover alias, never a
      // page-owned id (sites use data-table-id for their own selectors).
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
 * Applies a flash animation to a table element.
 * @param table - The table element to flash
 */
export function flashTable(table: HTMLTableElement): void {
  injectFlashStyles(table.ownerDocument);
  table.classList.remove('table2md-flash');
  // Trigger reflow to restart animation
  void table.offsetWidth;
  table.classList.add('table2md-flash');
  table.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
): ((tableId: string) => void) & { clear: () => void } {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const debounced = (tableId: string) => {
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
