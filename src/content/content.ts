/**
 * Content script for Table2MD browser extension.
 * Handles DOM traversal, table extraction, and visual highlighting.
 */

import {
  buildHeadingCache,
  extractTablesFromDocument,
  getTableById,
  injectFlashStyles,
  flashTable as flashTableElement,
  unflashTable as unflashTableElement,
  clearAllHighlights,
  createDebouncedHighlight
} from './table-extractor';

// Unique namespace to prevent conflicts with other extensions
const NS = '__table2md_6f8a9b2c__' as const;

// Window-level cache type definition
interface WindowWithTable2MD extends Window {
  [key: string]: unknown;
  '__table2md_6f8a9b2c__headingCache': Element[] | null;
  '__table2md_6f8a9b2c__cachedTables': HTMLTableElement[];
  '__table2md_6f8a9b2c__debouncedFlash': ((tableId: number) => void) & { clear: () => void };
  '__table2md_6f8a9b2c__debouncedUnflash': ((tableId: number) => void) & { clear: () => void };
}

declare const window: WindowWithTable2MD;

// Initialize window-level namespace properties
if (!(NS + 'cachedTables' in window)) {
  window[NS + 'cachedTables'] = [];
}
if (!(NS + 'headingCache' in window)) {
  window[NS + 'headingCache'] = null;
}

/**
 * Extracts all tables from the document along with their headings.
 * Caches tables for later reference and clears heading cache.
 * @returns Array of extracted table objects with metadata
 */
function extractTables(): ReturnType<typeof extractTablesFromDocument> {
  const tables = extractTablesFromDocument();
  const allTables = Array.from(document.querySelectorAll<HTMLTableElement>('table'));

  window[NS + 'cachedTables'] = allTables;
  window[NS + 'headingCache'] = null;

  return tables;
}

/**
 * Gets a table element by its ID.
 * Uses cached tables for performance, falls back to querySelectorAll.
 * @param tableId - The ID of the table to retrieve
 * @returns The table element or undefined if not found
 */
function getTableByIdWithCache(tableId: number): HTMLTableElement | undefined {
  return getTableById(tableId, window[NS + 'cachedTables'] as HTMLTableElement[]);
}

/**
 * Applies a flash animation to a table element with debouncing.
 * @param tableId - The ID of the table to flash
 */
function flashTable(tableId: number): void {
  const table = getTableByIdWithCache(tableId);

  if (table) {
    flashTableElement(table);
  }
}

/**
 * Removes the flash animation from a table element with debouncing.
 * @param tableId - The ID of the table to unflash
 */
function unflashTable(tableId: number): void {
  const table = getTableByIdWithCache(tableId);

  if (table) {
    unflashTableElement(table);
  }
}

// Initialize debounced highlight functions
if (!(NS + 'debouncedFlash' in window)) {
  window[NS + 'debouncedFlash'] = createDebouncedHighlight(flashTable);
  window[NS + 'debouncedUnflash'] = createDebouncedHighlight(unflashTable);
}

/**
 * Clears all highlights and styles from all table elements.
 */
function clearAllHighlightsFromCache(): void {
  clearAllHighlights(window[NS + 'cachedTables'] as HTMLTableElement[]);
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
    (window[NS + 'debouncedFlash'] as (tableId: number) => void)(request.tableId as number);
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'unflashTable') {
    (window[NS + 'debouncedUnflash'] as (tableId: number) => void)(request.tableId as number);
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'clearAllHighlights') {
    clearAllHighlightsFromCache();
  }

  // Keep the message channel open in case callers expect async responses
  return true;
});

// Export to make this file a module (required for declare global)
export {};
