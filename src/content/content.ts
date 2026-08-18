/**
 * Content script for Table2MD browser extension.
 * Handles DOM traversal, table extraction, and visual highlighting.
 */

import {
  extractTablesFromDocument,
  collectTablesFromDocument,
  getTableByFingerprint,
  injectFlashStyles,
  flashTable as flashTableElement,
  unflashTable as unflashTableElement,
  clearAllHighlights,
  createDebouncedHighlight,
  type ExtractedTable
} from './table-extractor';

// Unique namespace to prevent conflicts with other extensions
const NS = '__table2md_6f8a9b2c__' as const;

// Window-level cache type definition
interface WindowWithTable2MD extends Window {
  [key: string]: unknown;
  '__table2md_6f8a9b2c__headingCache': Element[] | null;
  '__table2md_6f8a9b2c__cachedTables': HTMLTableElement[];
  '__table2md_6f8a9b2c__tableMap': Map<string, HTMLTableElement>;
  '__table2md_6f8a9b2c__debouncedFlash': ((tableId: string) => void) & { clear: () => void };
  '__table2md_6f8a9b2c__debouncedUnflash': ((tableId: string) => void) & { clear: () => void };
  '__table2md_6f8a9b2c__onMessage': (
    request: { action?: string; tableId?: string },
    sender: unknown,
    sendResponse: (response?: unknown) => void
  ) => boolean;
}

declare const window: WindowWithTable2MD;

// Initialize window-level namespace properties
if (!(NS + 'cachedTables' in window)) {
  window[NS + 'cachedTables'] = [];
}
if (!(NS + 'tableMap' in window)) {
  window[NS + 'tableMap'] = new Map<string, HTMLTableElement>();
}
if (!(NS + 'headingCache' in window)) {
  window[NS + 'headingCache'] = null;
}

/**
 * Extracts all tables from the document (and same-origin iframes).
 * Caches fingerprint → element map for highlight lookups.
 */
function extractTables(): ExtractedTable[] {
  const tables = extractTablesFromDocument();
  const tableMap = new Map<string, HTMLTableElement>();

  // Build map from elements marked during extract (main doc + same-origin iframes)
  for (const { table } of collectTablesFromDocument()) {
    const id = table.dataset.table2mdId || table.dataset.tableId;
    if (id) {
      tableMap.set(id, table);
    }
  }

  window[NS + 'tableMap'] = tableMap;
  window[NS + 'cachedTables'] = Array.from(tableMap.values());
  window[NS + 'headingCache'] = null;

  return tables;
}

/**
 * Gets a table element by fingerprint id.
 */
function getTableByIdWithCache(tableId: string): HTMLTableElement | undefined {
  const map = window[NS + 'tableMap'] as Map<string, HTMLTableElement>;
  if (map?.has(tableId)) {
    return map.get(tableId);
  }
  return getTableByFingerprint(tableId, map);
}

/**
 * Applies a flash animation to a table element with debouncing.
 */
function flashTable(tableId: string): void {
  const table = getTableByIdWithCache(tableId);

  if (table) {
    flashTableElement(table);
  }
}

/**
 * Removes the flash animation from a table element with debouncing.
 */
function unflashTable(tableId: string): void {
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
  const map = window[NS + 'tableMap'] as Map<string, HTMLTableElement>;
  const cached = map && map.size > 0
    ? Array.from(map.values())
    : (window[NS + 'cachedTables'] as HTMLTableElement[]);
  clearAllHighlights(cached);
}

// Inject flash styles on load
injectFlashStyles();

/**
 * Message handler for content script communication.
 * Re-injection (ping timeout) must replace the previous listener so extract
 * / flash do not run twice.
 */
function handleContentMessage(
  request: { action?: string; tableId?: string },
  _sender: unknown,
  sendResponse: (response?: unknown) => void
): boolean {
  if (request.action === 'ping') {
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'extractTables') {
    const tables = extractTables();
    sendResponse({ tables });
  }

  if (request.action === 'flashTable') {
    (window[NS + 'debouncedFlash'] as (tableId: string) => void)(String(request.tableId));
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'unflashTable') {
    (window[NS + 'debouncedUnflash'] as (tableId: string) => void)(String(request.tableId));
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'clearAllHighlights') {
    clearAllHighlightsFromCache();
  }

  // Keep the message channel open in case of async responses
  return true;
}

const previousListener = window[NS + 'onMessage'] as
  | typeof handleContentMessage
  | undefined;
if (previousListener) {
  chrome.runtime.onMessage.removeListener(previousListener);
}
window[NS + 'onMessage'] = handleContentMessage;
chrome.runtime.onMessage.addListener(handleContentMessage);

// Export to make this file a module (required for declare global)
export {};
