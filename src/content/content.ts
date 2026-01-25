/**
 * Content script for Table2MD browser extension.
 * Handles DOM traversal, table extraction, and visual highlighting.
 */

// Configuration constants
const CONFIG = {
  HIGHLIGHT_DEBOUNCE_DELAY: 500
} as const;

// Unique namespace to prevent conflicts with other extensions
const NS = '__table2md_6f8a9b2c__';

// Initialize window-level namespace properties
declare global {
  interface Window {
    [key: string]: unknown;
  }
}

if (!(NS + 'headingCache' in window)) {
  (window as any)[NS + 'headingCache'] = null;
}

/**
 * Builds a cache of all heading elements in the document.
 * @returns Array of all h1-h6 elements
 */
function buildHeadingCache(): Element[] {
  const allHeadings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
  return Array.from(allHeadings);
}

/**
 * Finds the closest heading that precedes or contains a table element.
 * @param table - The table element
 * @returns The closest heading element, or null if none found
 */
function findClosestHeading(table: HTMLTableElement): Element | null {
  if (!(window as any)[NS + 'headingCache']) {
    (window as any)[NS + 'headingCache'] = buildHeadingCache();
  }

  const headings = (window as any)[NS + 'headingCache'] as Element[];
  let closestHeading: Element | null = null;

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

/**
 * Extracts data from a table element.
 * @param table - The table element to extract data from
 * @returns 2D array of cell contents (rows x columns)
 */
function extractTableData(table: HTMLTableElement): string[][] {
  const rows: string[][] = [];
  const tableRows = table.querySelectorAll('tr');

  tableRows.forEach((row) => {
    const cells: string[] = [];
    const tableCells = row.querySelectorAll('td, th');

    tableCells.forEach((cell) => {
      cells.push(cell.textContent?.trim() || '');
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
interface ExtractedTable {
  id: number;
  heading: string;
  data: string[][];
}

// Initialize window-level cache properties
if (!(NS + 'cachedTables' in window)) {
  (window as any)[NS + 'cachedTables'] = [];
}
if (!(NS + 'highlightDebounceTimeout' in window)) {
  (window as any)[NS + 'highlightDebounceTimeout'] = null;
}

/**
 * Creates a debounced version of a highlight function.
 * @param callback - The function to debounce
 * @param tableId - The table ID to highlight
 * @param delay - Delay in milliseconds
 */
function debounceHighlight(callback: (tableId: number) => void, tableId: number, delay = CONFIG.HIGHLIGHT_DEBOUNCE_DELAY): void {
  if ((window as any)[NS + 'highlightDebounceTimeout']) {
    clearTimeout((window as any)[NS + 'highlightDebounceTimeout'] as ReturnType<typeof setTimeout>);
  }

  (window as any)[NS + 'highlightDebounceTimeout'] = setTimeout(() => {
    callback(tableId);
  }, delay);
}

/**
 * Extracts all tables from the document along with their headings.
 * @returns Array of extracted table objects with metadata
 */
function extractTables(): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  const allTables = document.querySelectorAll<HTMLTableElement>('table');

  allTables.forEach((table, index) => {
    const heading = findClosestHeading(table);
    const tableData = extractTableData(table);

    if (tableData.length > 0) {
      table.dataset.tableId = String(index);
      tables.push({
        id: index,
        heading: heading ? heading.textContent?.trim() || 'Untitled Table' : 'Untitled Table',
        data: tableData
      });
    }
  });

  (window as any)[NS + 'cachedTables'] = Array.from(allTables);
  (window as any)[NS + 'headingCache'] = null;
  return tables;
}

/**
 * Gets a table element by its ID.
 * @param tableId - The ID of the table to retrieve
 * @returns The table element or undefined if not found
 */
function getTableById(tableId: number): HTMLTableElement | undefined {
  return ((window as any)[NS + 'cachedTables'] as HTMLTableElement[])[tableId] || document.querySelectorAll<HTMLTableElement>('table')[tableId];
}

/**
 * Applies a flash animation to a table element.
 * @param tableId - The ID of the table to flash
 */
function flashTable(tableId: number): void {
  const table = getTableById(tableId);

  if (table) {
    table.classList.remove('table2md-flash');
    void table.offsetWidth; // Trigger reflow to restart animation
    table.classList.add('table2md-flash');
    table.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

/**
 * Removes the flash animation from a table element.
 * @param tableId - The ID of the table to unflash
 */
function unflashTable(tableId: number): void {
  const table = getTableById(tableId);

  if (table) {
    table.classList.remove('table2md-flash');
  }
}

/**
 * Clears all highlights and styles from all table elements.
 */
function clearAllHighlights(): void {
  const allTables = ((window as any)[NS + 'cachedTables'] as HTMLTableElement[]).length > 0
    ? ((window as any)[NS + 'cachedTables'] as HTMLTableElement[])
    : Array.from(document.querySelectorAll<HTMLTableElement>('table'));

  allTables.forEach(table => {
    table.style.outline = '';
    table.style.outlineOffset = '';
    table.classList.remove('table2md-flash');
    table.style.animation = '';
    table.style.boxShadow = '';
  });
}

/**
 * Creates the flash animation styles and injects them into the document.
 */
function injectFlashStyles(): void {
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

// Inject flash styles on load
injectFlashStyles();

/**
 * Message handler for content script communication.
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'ping') {
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'extractTables') {
    const tables = extractTables();
    sendResponse({ tables });
  }

  if (request.action === 'flashTable') {
    debounceHighlight(flashTable, request.tableId as number);
  }

  if (request.action === 'unflashTable') {
    debounceHighlight(unflashTable, request.tableId as number);
  }

  if (request.action === 'clearAllHighlights') {
    clearAllHighlights();
  }

  // Keep the message channel open in case callers expect async responses
  return true;
});

// Export to make this file a module (required for declare global)
export {};
