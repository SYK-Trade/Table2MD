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

    // Skip if heading is inside the table
    if (table.contains(heading)) {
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
 * Normalizes cell/heading text: zero-width chars, all newlines, and runs of
 * whitespace become single spaces. Keeps Markdown rows single-line.
 * @param text - The text to normalize
 * @returns Normalized and trimmed text
 */
function normalizeText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    // Zero-width / special spaces
    .replace(/[\u00A0\u200B\u200C\u200D\u2060\uFEFF]/g, ' ')
    // Newlines and Unicode line/paragraph separators (from <br>, multi-line th, etc.)
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a positive integer span attribute; invalid or missing values become 1.
 */
function parseSpan(value: string | null): number {
  if (!value) return 1;
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Reads visible cell text. Converts <br> to spaces so stacked labels like
 * "CMP<br>Rs." become "CMP Rs." (textContent alone often yields "CMPRs.").
 * Nested tables are stripped so parent cells do not smash child table text
 * (nested tables are extracted as separate document entries).
 */
function getCellText(cell: HTMLElement): string {
  const clone = cell.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('table').forEach(nested => nested.remove());
  clone.querySelectorAll('br').forEach(br => {
    br.replaceWith(document.createTextNode(' '));
  });
  return normalizeText(clone.textContent);
}

/**
 * How many leading rows form the header block (for multi-row thead merge).
 * Prefer explicit <thead>; otherwise count leading all-<th> rows.
 */
export function countHeaderRows(table: HTMLTableElement): number {
  const thead = table.tHead;
  if (thead && thead.rows.length > 0) {
    return thead.rows.length;
  }

  let count = 0;
  for (const row of Array.from(table.rows)) {
    const cells = Array.from(row.cells);
    if (cells.length === 0) break;
    if (cells.every(cell => cell.tagName === 'TH')) {
      count += 1;
    } else {
      break;
    }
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
      const rowspan = parseSpan(cell.getAttribute('rowspan'));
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
 * Whether the first data row should be treated as a Markdown header row.
 * True if the table has a non-empty thead, or every cell in the first row is th.
 * Mixed th/td first rows (row-header key/value tables) are not column headers.
 */
export function detectFirstRowIsHeader(table: HTMLTableElement): boolean {
  const thead = table.tHead;
  if (thead && thead.rows.length > 0) {
    return true;
  }

  const firstRow = table.rows[0];
  if (!firstRow) return true;

  const cells = Array.from(firstRow.cells);
  if (cells.length === 0) return true;

  return cells.every(cell => cell.tagName === 'TH');
}

/**
 * Whether a table should be offered for selection/export.
 * Skips layout roles (presentation/none) and decorative 1×1 tables.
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
  if (tableData.length === 1 && tableData[0].length <= 1) {
    return false;
  }

  return true;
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
 * Complete table data structure with metadata
 */
export interface ExtractedTable {
  id: number;
  heading: string;
  data: string[][];
  firstRowIsHeader?: boolean;
}

/**
 * Extracts all tables from the document along with their headings.
 * @returns Array of extracted table objects with metadata
 */
export function extractTablesFromDocument(): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  const allTables = document.querySelectorAll<HTMLTableElement>('table');

  // Build heading cache once for all tables
  const headings = buildHeadingCache();

  let nextId = 0;
  allTables.forEach(table => {
    const tableData = extractTableData(table);

    if (!shouldIncludeTable(table, tableData)) {
      return;
    }

    // Store the table ID on the element for later reference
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

/**
 * Gets a table element by its ID.
 * First checks the cached tables, falls back to querySelectorAll.
 * @param tableId - The ID of the table to retrieve
 * @param cachedTables - Optional array of cached table elements
 * @returns The table element or undefined if not found
 */
export function getTableById(
  tableId: number,
  cachedTables: HTMLTableElement[] = []
): HTMLTableElement | undefined {
  return cachedTables[tableId] ?? document.querySelectorAll<HTMLTableElement>('table')[tableId];
}

/**
 * Creates the flash animation styles and injects them into the document.
 * This is safe to call multiple times - it checks for existing styles.
 */
export function injectFlashStyles(): void {
  if (document.getElementById('table2md-flash-styles')) return;

  const style = document.createElement('style');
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
  document.head.appendChild(style);
}

/**
 * Applies a flash animation to a table element.
 * @param table - The table element to flash
 */
export function flashTable(table: HTMLTableElement): void {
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
 * @returns A debounced function that accepts a table ID
 */
export function createDebouncedHighlight(
  callback: (tableId: number) => void,
  delay: number = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY
): ((tableId: number) => void) & { clear: () => void } {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const debounced = (tableId: number) => {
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
