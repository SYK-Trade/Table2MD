/**
 * Pure utility functions for the Table2MD browser extension.
 * These functions have no side effects and are easily testable.
 */

/**
 * Extracts the domain (hostname) from a URL string.
 * @param url - The URL to extract the domain from
 * @returns The hostname, or empty string if the URL is invalid
 */
export function extractDomain(url: string): string {
  if (!url || !/^https?:\/\//i.test(url)) {
    return '';
  }

  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch {
    return '';
  }
}

/**
 * Validates if a URL can be used for table extraction.
 * Browser internal pages like chrome://, edge://, about: are not valid.
 * @param url - The URL to validate
 * @returns true if the URL is valid for table extraction
 */
export function isValidTabUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const lowerUrl = url.toLowerCase();
  const invalidPrefixes = ['chrome://', 'chrome-extension://', 'edge://', 'about:'];
  return !invalidPrefixes.some(prefix => lowerUrl.startsWith(prefix));
}

/**
 * Tests if a URL matches a pattern with wildcard support.
 * Wildcards (*) match any characters except forward slashes.
 * Special regex characters in the pattern are properly escaped.
 * @param url - The URL to test
 * @param pattern - The pattern to match against (supports * wildcards)
 * @returns true if the URL matches the pattern
 */
export function urlMatchesPattern(url: string, pattern: string): boolean {
  if (!pattern) return false;

  let urlObj: URL;
  try {
    urlObj = new URL(url);
  } catch {
    return false;
  }

  const protocolRegex = /^([^:/?#]+):\/\//;
  const patternProtocolMatch = pattern.match(protocolRegex);
  const urlProtocolMatch = url.match(protocolRegex);

  const patternProtocol = patternProtocolMatch?.[1] ?? null;
  const urlProtocol = urlProtocolMatch?.[1] ?? null;
  const patternRest = patternProtocolMatch ? pattern.slice(patternProtocolMatch[0].length) : pattern;
  const urlRestRaw = urlProtocolMatch ? url.slice(urlProtocolMatch[0].length) : url;

  if (patternProtocol) {
    if (!urlProtocol) return false;
    const normalizedPatternProtocol = patternProtocol.toLowerCase();
    const normalizedUrlProtocol = urlProtocol.toLowerCase();

    if (normalizedPatternProtocol !== '*') {
      if (normalizedPatternProtocol === 'http' || normalizedPatternProtocol === 'https') {
        if (normalizedUrlProtocol !== 'http' && normalizedUrlProtocol !== 'https') {
          return false;
        }
      } else if (normalizedPatternProtocol !== normalizedUrlProtocol) {
        return false;
      }
    }
  }

  const hostOnlyPattern = !/[/?#]/.test(patternRest);

  // Track patterns ending with /* (slash-wildcard) separately from patterns ending with * (bare wildcard)
  const slashWildcardPattern = patternRest.endsWith('/*');
  const greedyTrailingWildcard = slashWildcardPattern || (!/[/?#]/.test(patternRest) && patternRest.endsWith('*'));

  // When pattern ends with /*, it requires at least one path segment (not just /)
  // This applies to all hosts, not just IPs
  if (slashWildcardPattern && urlObj.pathname === '/' && !urlObj.search && !urlObj.hash) {
    return false;
  }

  const patternToRegex = (value: string) => {
    let regex = '';
    let inQuery = false;
    let inFragment = false;
    let inHost = true;

    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      const nextChar = value[i + 1];

      if (char === '/') {
        inHost = false;
        regex += '/';
        continue;
      }

      if (char === '?') {
        inQuery = true;
        inHost = false;
        regex += '\\?';
        continue;
      }

      if (char === '#') {
        inFragment = true;
        inHost = false;
        regex += '#';
        continue;
      }

      if (char === '*' && nextChar === '*') {
        regex += '.*';
        i += 1;
        continue;
      }

      if (char === '*') {
        const isLast = i === value.length - 1;

        if (inHost && nextChar === '.') {
          // Required host prefix (Chrome-like): *.example.com matches
          // api.example.com and a.b.example.com, but not the apex.
          regex += '(?:[^/]+\\.)';
          i += 1;
          continue;
        }

        if (inQuery && !inFragment) {
          regex += '[^&]*';
        } else if (isLast && greedyTrailingWildcard) {
          regex += '.*';
        } else if (!greedyTrailingWildcard && inHost) {
          regex += '[^/]+';
        } else {
          regex += '[^/]+';
        }
        continue;
      }

      if (/[.+^${}()|[\]\\]/.test(char)) {
        regex += `\\${char}`;
      } else {
        regex += char;
      }
    }

    return new RegExp(`^${regex}$`);
  };

  const regex = patternToRegex(patternRest);

  if (hostOnlyPattern) {
    return regex.test(urlObj.host);
  }

  const normalizedRest = `${urlObj.host}${urlObj.pathname}${urlObj.search}${urlObj.hash}`;
  if (regex.test(urlRestRaw)) return true;
  if (urlRestRaw !== normalizedRest && regex.test(normalizedRest)) return true;
  return false;
}

/**
 * URL segment type classification
 */
export interface UrlSegment {
  text: string;
  type: 'protocol' | 'host' | 'path' | 'query';
}

/**
 * Parses a URL into clickable segments for the pattern builder UI.
 * @param url - The URL to parse
 * @returns Array of URL segments with type information
 */
export function parseUrlIntoSegments(url: string): UrlSegment[] {
  // Type checking: ensure url is a string
  if (typeof url !== 'string') {
    console.warn('parseUrlIntoSegments: url must be a string, got', typeof url);
    return [];
  }

  // Handle empty or falsy URLs
  if (!url || url.trim() === '') {
    console.warn('parseUrlIntoSegments: url is empty or whitespace');
    return [];
  }

  let urlObj: URL;
  try {
    urlObj = new URL(url);
  } catch (e) {
    // Invalid URL format
    console.warn('parseUrlIntoSegments: invalid URL format:', url, e);
    return [];
  }

  const segments: UrlSegment[] = [];

  segments.push({ text: urlObj.protocol + '//', type: 'protocol' });

  const portSuffix = urlObj.port ? `:${urlObj.port}` : '';
  const hostParts = urlObj.hostname.split('.').filter(Boolean);
  const isIPv6 = urlObj.hostname.includes(':');
  const isIPv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(urlObj.hostname);
  if (isIPv4 || isIPv6 || hostParts.length <= 2) {
    // Use host (not hostname) so IPv6 keeps brackets. Chrome hostname is
    // `::1`; matcher remainder is `[::1]:port`. host is the same in both.
    segments.push({ text: `${urlObj.host}/`, type: 'host' });
  } else {
    const mainDomain = hostParts.slice(-2).join('.');
    hostParts.slice(0, -2).forEach(part => {
      segments.push({ text: `${part}.`, type: 'host' });
    });
    segments.push({ text: `${mainDomain}${portSuffix}/`, type: 'host' });
  }

  const pathParts = urlObj.pathname.split('/').filter(p => p);
  const pathnameEndsWithSlash = urlObj.pathname.endsWith('/');
  pathParts.forEach((part, i) => {
    const isLastPath = i === pathParts.length - 1;
    // Keep `/` as a separator between path segments. Only the last path
    // segment gets a trailing slash when the original URL actually had one.
    if (isLastPath && !pathnameEndsWithSlash) {
      segments.push({ text: part, type: 'path' });
    } else {
      segments.push({ text: part + '/', type: 'path' });
    }
  });

  if (urlObj.search) {
    segments.push({ text: urlObj.search, type: 'query' });
  }

  if (urlObj.hash) {
    segments.push({ text: urlObj.hash, type: 'query' });
  }

  return segments;
}

/**
 * Builds a pattern string from segments, replacing certain indices with wildcards.
 * @param segments - Array of URL segments
 * @param wildcardIndices - Set of indices to replace with wildcards
 * @returns The pattern string with wildcards
 */
export function buildPatternFromSegments(
  segments: UrlSegment[],
  wildcardIndices: Set<number>
): string {
  if (segments.length === 0) return '';

  const allWildcards = segments.every((_, idx) => wildcardIndices.has(idx));
  if (allWildcards) return '*';

  return segments
    .map((seg, idx) => {
      if (!wildcardIndices.has(idx)) {
        return seg.text;
      }

      const isLast = idx === segments.length - 1;

      if (seg.type === 'protocol') {
        return '*://';
      }

      if (seg.text.endsWith('/') && !isLast) {
        return '*/';
      }

      if (seg.text.endsWith('.') && !isLast) {
        return '*.';
      }

      return '*';
    })
    .join('');
}

/**
 * Escapes HTML special characters to prevent XSS.
 * @param text - The text to escape
 * @returns HTML-escaped text
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Table data structure.
 * `id` is a stable content fingerprint (string), not a DOM index.
 */
/**
 * 0-indexed inclusive rectangular span for a merged cell (`rowspan`/`colspan`).
 */
export interface CellMerge {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface TableData {
  id: string;
  heading: string;
  data: string[][];
  /** When false, first data row is body (not MD header). Default true when omitted. */
  firstRowIsHeader?: boolean;
  /** Surviving merged-cell spans (0-indexed inclusive), omitted when empty. */
  merges?: CellMerge[];
}

/**
 * Options for Markdown formatting.
 */
export interface FormatMarkdownOptions {
  /**
   * Global override for whether the first row is a header.
   * When undefined, uses each table's `firstRowIsHeader` (default true).
   */
  firstRowIsHeader?: boolean;
}

/**
 * Escapes cell content for GitHub-flavored Markdown tables.
 * Pipes break column boundaries; newlines/whitespace runs break row layout.
 * @param cell - Raw cell text
 * @returns Escaped single-line cell text
 */
export function escapeMarkdownCell(cell: string): string {
  return String(cell)
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|');
}

/**
 * Pads a row to the given column count with empty strings.
 */
function padRow(row: string[], colCount: number): string[] {
  if (row.length >= colCount) return row.slice(0, colCount);
  return [...row, ...Array(colCount - row.length).fill('')];
}

/**
 * Formats an array of tables into Markdown format.
 * @param tables - Array of table data objects
 * @param options - Optional formatting overrides
 * @returns Markdown formatted string
 */
export function formatToMarkdown(
  tables: TableData[],
  options?: FormatMarkdownOptions
): string {
  let markdown = '';

  tables.forEach((table, index) => {
    if (index > 0) {
      markdown += '\n\n';
    }

    markdown += `## ${table.heading}\n\n`;

    if (table.data.length > 0) {
      const useFirstRowAsHeader =
        options?.firstRowIsHeader ?? table.firstRowIsHeader ?? true;

      const colCount = Math.max(...table.data.map(row => row.length), 0);

      let headerRow: string[];
      let bodyStartIndex: number;

      if (useFirstRowAsHeader) {
        headerRow = padRow(
          table.data[0].map(cell => escapeMarkdownCell(cell)),
          colCount
        );
        bodyStartIndex = 1;
      } else {
        headerRow = Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
        bodyStartIndex = 0;
      }

      markdown += `| ${headerRow.join(' | ')} |\n`;
      markdown += `| ${headerRow.map(() => '---').join(' | ')} |\n`;

      for (let i = bodyStartIndex; i < table.data.length; i++) {
        const row = padRow(
          table.data[i].map(cell => escapeMarkdownCell(cell)),
          colCount
        );
        markdown += `| ${row.join(' | ')} |\n`;
      }
    }
  });

  return markdown;
}

/**
 * Copy format type
 */
export type CopyFormat = 'markdown' | 'csv';

/**
 * RFC 4180-style CSV field: quote when the value contains a comma, quote,
 * CR, or LF. Isolated `\r` must be quoted the same way as `\n`.
 */
function escapeCsvField(value: string): string {
  const cellText = String(value).trim();
  if (
    cellText.includes(',') ||
    cellText.includes('"') ||
    cellText.includes('\n') ||
    cellText.includes('\r')
  ) {
    return `"${cellText.replace(/"/g, '""')}"`;
  }
  return cellText;
}

/**
 * Formats an array of tables to CSV format (one string per table).
 * Heading is quoted like a cell so commas in captions stay one column.
 * Honors the same first-row-is-header override as Markdown.
 * @param tables - Array of table data objects
 * @param options - Optional formatting overrides
 * @returns Array of CSV formatted strings (one per table)
 */
export function formatToCSV(
  tables: TableData[],
  options?: FormatMarkdownOptions
): string[] {
  return tables.map(table => {
    const headingLine = escapeCsvField(table.heading);
    const useFirstRowAsHeader =
      options?.firstRowIsHeader ?? table.firstRowIsHeader ?? true;

    const colCount = table.data.length > 0
      ? Math.max(...table.data.map(row => row.length), 0)
      : 0;

    const bodyRows = table.data.map(row =>
      row.map(cell => escapeCsvField(cell)).join(',')
    );

    if (!useFirstRowAsHeader && colCount > 0) {
      const synthetic = Array.from(
        { length: colCount },
        (_, i) => escapeCsvField(`Column ${i + 1}`)
      ).join(',');
      return `${headingLine}\n${synthetic}\n${bodyRows.join('\n')}`;
    }

    return `${headingLine}\n${bodyRows.join('\n')}`;
  });
}

/**
 * Calculates the size of data in bytes.
 * @param data - String or array of strings to measure
 * @returns Size in bytes
 */
export function calculateDataSize(data: string | string[]): number {
  if (Array.isArray(data)) {
    return data.reduce((total, str) => total + new Blob([str]).size, 0);
  }
  return new Blob([data]).size;
}

/**
 * Formats a byte count into a human-readable file size.
 * @param bytes - Number of bytes
 * @returns Formatted string (e.g., "1.5 MB", "500 KB", "123 bytes")
 */
export function formatFileSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  if (kb >= 1) return `${kb.toFixed(1)} KB`;
  return `${bytes} bytes`;
}

/**
 * Sanitizes a filename by removing invalid characters.
 * @param name - The page title or desired filename
 * @param maxLength - Maximum length for the filename
 * @returns Sanitized filename safe for file systems
 */
export function sanitizeFilename(name: string, maxLength = 200): string {
  return name
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, maxLength);
}

/**
 * Default export filename template (without extension).
 */
export const DEFAULT_FILENAME_TEMPLATE = '{title}' as const;

/**
 * Context values substituted into a filename template.
 */
export interface FilenameContext {
  pageTitle: string;
  tableHeading?: string;
  domain?: string;
  date?: Date;
  maxLength?: number;
}

function formatDateStamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTimeStamp(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}-${minutes}`;
}

function cleanFilenameStem(raw: string, maxLength: number): string {
  return sanitizeFilename(raw, maxLength * 2)
    .replace(/_+/g, '_')
    .replace(/-_-|-_|_-/g, '_')
    .replace(/^[-_.\s]+|[-_.\s]+$/g, '')
    .slice(0, maxLength)
    .replace(/[-_.\s]+$/g, '');
}

/**
 * Resolves a filename template (without extension) into a safe filename stem.
 * Supports `{title}`, `{table}`, `{domain}`, `{date}`, and `{time}` tokens.
 * Cleans dangling separators when optional tokens (like `{table}`) are empty,
 * and falls back to the sanitized page title or `'tables'`.
 */
export function resolveFilename(template: string, context: FilenameContext): string {
  const maxLength = context.maxLength ?? CONFIG.MAX_FILENAME_LENGTH;
  const now = context.date ?? new Date();
  const trimmedTemplate = template.trim() || DEFAULT_FILENAME_TEMPLATE;

  const tokens: Record<string, string> = {
    title: context.pageTitle.trim(),
    table: (context.tableHeading ?? '').trim(),
    domain: (context.domain ?? '').trim(),
    date: formatDateStamp(now),
    time: formatTimeStamp(now)
  };

  const replaced = trimmedTemplate.replace(/\{(title|table|domain|date|time)\}/g, (_match, key: string) => {
    return tokens[key] ?? '';
  });

  const stem = cleanFilenameStem(replaced, maxLength);
  if (stem) return stem;

  const fallback = cleanFilenameStem(context.pageTitle, maxLength);
  return fallback || 'tables';
}

/**
 * Storage key constants
 */
export const STORAGE_KEYS = {
  PREFS: (domain: string) => `prefs_${domain}`,
  PREFS_ENABLED: (domain: string) => `prefsEnabled_${domain}`,
  PREFS_PREFIX: 'prefs_',
  PREFS_ENABLED_PREFIX: 'prefsEnabled_',
  PATTERN_PREFS: 'patternPrefs',
  EXPORT_FORMAT: 'exportFormat',
  HEADER_MODE: 'headerMode',
  FILENAME_TEMPLATE: 'filenameTemplate'
} as const;

/**
 * Domain save writes prefs_<domain> = selected fingerprints.
 * An empty array means "select none" on every page of that domain, so a
 * no-table page must not persist — it would uncheck tables elsewhere.
 */
export function canPersistDomainSelection(extractedTableCount: number): boolean {
  return extractedTableCount > 0;
}

/**
 * Configuration constants
 */
export const CONFIG = {
  PING_TIMEOUT: 800,
  INJECTION_DELAY: 300,
  SEND_MESSAGE_TIMEOUT: 2000,
  FLASH_TIMEOUT: 1000,
  MAX_FILENAME_LENGTH: 200
} as const;

/**
 * Pattern preference structure.
 * `tables` holds SavedTableRef objects (fingerprint + heading + extract-order
 * index). Legacy string[] fingerprints and number[] indices still load.
 */
export interface PatternPreference {
  id: string;
  pattern: string;
  domain: string;
  createdAt: number;
  tables: SavedTableId[];
}

/**
 * One selected table as stored in domain / URL-pattern prefs.
 * Fingerprints identify the same table content; heading and index are
 * fallbacks so a pattern still applies on other matching pages.
 */
export interface SavedTableRef {
  id: string;
  heading: string;
  index: number;
}

export type SavedTableId = string | number | SavedTableRef;

/** Headings stored with prefs are truncated so sync quota stays small. */
export const MAX_SAVED_HEADING_LENGTH = 200;

export function isSavedTableRef(value: unknown): value is SavedTableRef {
  if (typeof value !== 'object' || value === null) return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.heading === 'string' &&
    typeof rec.index === 'number' &&
    Number.isInteger(rec.index)
  );
}

export function headingKey(heading: string): string {
  return heading.slice(0, MAX_SAVED_HEADING_LENGTH);
}

/**
 * Builds persistable table refs from the current extract and selection.
 * Index is extract order so it can be used as a last-resort fallback.
 */
export function toSavedTableRefs(
  selectedIds: Set<string>,
  currentTables: Array<{ id: string; heading: string }>
): SavedTableRef[] {
  const refs: SavedTableRef[] = [];
  currentTables.forEach((table, index) => {
    if (!selectedIds.has(table.id)) return;
    refs.push({
      id: table.id,
      heading: headingKey(table.heading),
      index
    });
  });
  return refs;
}

/**
 * Whether a stored prefs array is legacy numeric DOM indices.
 */
export function isLegacyNumericIds(ids: unknown[]): ids is number[] {
  return (
    ids.length > 0 &&
    ids.every(id => typeof id === 'number' && Number.isFinite(id))
  );
}

/**
 * Maps saved preference ids onto current table fingerprints.
 * Numeric values are legacy extract-order indices; strings are fingerprints.
 * SavedTableRef tries fingerprint, then a unique heading, then index — so a
 * URL pattern saved on one page still selects the same tables on another
 * matching page whose content (and therefore fingerprints) differ.
 * Mixed arrays resolve every side — numbers are never stringified to `"0"`.
 */
export function resolveSavedTableIds(
  saved: Array<SavedTableId> | null | undefined,
  currentTables: Array<{ id: string; heading?: string }>
): Set<string> {
  const resolved = new Set<string>();
  if (!saved || saved.length === 0) return resolved;

  const currentIds = new Set(currentTables.map(t => t.id));
  const headingToIndexes = new Map<string, number[]>();
  currentTables.forEach((table, index) => {
    const key = headingKey(table.heading ?? '');
    if (!key) return;
    const list = headingToIndexes.get(key);
    if (list) {
      list.push(index);
    } else {
      headingToIndexes.set(key, [index]);
    }
  });

  const claim = (index: number): void => {
    if (index >= 0 && index < currentTables.length) {
      resolved.add(currentTables[index].id);
    }
  };

  for (const id of saved) {
    if (typeof id === 'number' && Number.isInteger(id)) {
      claim(id);
      continue;
    }
    if (typeof id === 'string') {
      if (id.length > 0 && currentIds.has(id)) {
        resolved.add(id);
      }
      continue;
    }
    if (!isSavedTableRef(id)) continue;

    if (id.id && currentIds.has(id.id)) {
      resolved.add(id.id);
      continue;
    }

    const headingHits = id.heading ? headingToIndexes.get(headingKey(id.heading)) : undefined;
    if (headingHits && headingHits.length === 1) {
      claim(headingHits[0]);
      continue;
    }

    claim(id.index);
  }
  return resolved;
}

/**
 * Pattern-pref match result. `matched` is true when at least one stored
 * pattern applies to the URL, even if that pattern's table list is empty
 * (empty list = select-none, not "no pattern").
 */
export interface PatternPreferenceMatch {
  matched: boolean;
  tables: Set<SavedTableId>;
}

/**
 * Resolve domain prefs and matching pattern ids independently, then union.
 * Returns null only when neither source exists (default select-all).
 * An empty stored array still means select-none for that source.
 * A matching pattern with `tables: []` is select-none, not "no pattern."
 */
export function mergePreferenceSources(
  domainPrefs: Array<SavedTableId> | null,
  patternSource: { matched: boolean; ids: Iterable<SavedTableId> },
  currentTables: Array<{ id: string; heading?: string }>
): Set<string> | null {
  const patternList = Array.from(patternSource.ids);
  if (domainPrefs === null && !patternSource.matched) {
    return null;
  }

  const merged = new Set<string>();
  for (const id of resolveSavedTableIds(domainPrefs, currentTables)) {
    merged.add(id);
  }
  for (const id of resolveSavedTableIds(patternList, currentTables)) {
    merged.add(id);
  }
  return merged;
}

/**
 * Finds stored URL patterns that match `url` and unions their table ids.
 * `matched` is true even when the only hit has `tables: []`.
 */
export function matchPatternPreferences(
  url: string,
  patternPrefs: PatternPreference[]
): PatternPreferenceMatch {
  const tables = new Set<SavedTableId>();
  let matched = false;
  for (const pref of patternPrefs) {
    if (urlMatchesPattern(url, pref.pattern)) {
      matched = true;
      pref.tables.forEach(id => tables.add(id));
    }
  }
  return { matched, tables };
}

/**
 * Gets matching table IDs from pattern preferences based on URL.
 * Returns raw stored ids (string fingerprints or legacy numbers).
 * Call resolveSavedTableIds with current tables to map onto fingerprints.
 * Does not distinguish "no match" from "matched with empty tables" — use
 * matchPatternPreferences when that distinction matters.
 */
export function getMatchingPatternTables(
  url: string,
  patternPrefs: PatternPreference[]
): Set<SavedTableId> {
  return matchPatternPreferences(url, patternPrefs).tables;
}
