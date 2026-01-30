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
 * Normalizes text by replacing non-breaking spaces and other whitespace
 * characters with regular spaces, then trimming.
 * @param text - The text to normalize
 * @returns Normalized and trimmed text
 */
function normalizeText(text: string | null | undefined): string {
  if (!text) return '';
  // Replace non-breaking spaces (U+00A0) and other Unicode whitespace with regular space
  return text.replace(/[\u00A0\u200B\u200C\u200D\u2060\uFEFF]/g, ' ').trim();
}

/**
 * Extracts data from a table element.
 * Handles both td and th cells, trims whitespace.
 * @param table - The table element to extract data from
 * @returns 2D array of cell contents (rows x columns)
 */
export function extractTableData(table: HTMLTableElement): string[][] {
  const rows: string[][] = [];
  const tableRows = table.querySelectorAll('tr');

  tableRows.forEach((row) => {
    const cells: string[] = [];
    const tableCells = row.querySelectorAll('td, th');

    tableCells.forEach((cell) => {
      cells.push(normalizeText(cell.textContent));
    });

    if (cells.length > 0) {
      rows.push(cells);
    }
  });

  return rows;
}

/**
 * Complete table data structure with metadata
 */
export interface ExtractedTable {
  id: number;
  heading: string;
  data: string[][];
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

  allTables.forEach((table, index) => {
    const heading = findClosestHeading(table, headings);
    const tableData = extractTableData(table);

    if (tableData.length > 0) {
      // Store the table ID on the element for later reference
      table.dataset.tableId = String(index);

      tables.push({
        id: index,
        heading: normalizeText(heading?.textContent) || 'Untitled Table',
        data: tableData
      });
    }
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
