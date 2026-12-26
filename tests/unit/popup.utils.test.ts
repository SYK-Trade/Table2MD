/**
 * Unit tests for popup utility functions.
 * Tests pure functions from src/popup/utils.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  extractDomain,
  isValidTabUrl,
  urlMatchesPattern,
  parseUrlIntoSegments,
  buildPatternFromSegments,
  escapeHtml,
  escapeMarkdownCell,
  formatToMarkdown,
  sanitizeFilename,
  resolveFilename,
  DEFAULT_FILENAME_TEMPLATE,
  getMatchingPatternTables,
  matchPatternPreferences,
  resolveSavedTableIds,
  mergePreferenceSources,
  isLegacyNumericIds,
  isSavedTableRef,
  toSavedTableRefs,
  headingKey,
  MAX_SAVED_HEADING_LENGTH,
  formatToCSV,
  calculateDataSize,
  formatFileSize,
  canPersistDomainSelection,
  type CopyFormat,
  type UrlSegment,
  type TableData,
  type PatternPreference,
} from '@/popup/utils';

describe('extractDomain', () => {
  it('should extract domain from simple URL', () => {
    expect(extractDomain('https://example.com')).toBe('example.com');
    expect(extractDomain('http://example.com')).toBe('example.com');
  });

  it('should extract domain from URL with path', () => {
    expect(extractDomain('https://example.com/path/to/page')).toBe('example.com');
  });

  it('should extract domain from URL with subdomain', () => {
    expect(extractDomain('https://sub.example.com')).toBe('sub.example.com');
    expect(extractDomain('https://api.github.com/users')).toBe('api.github.com');
  });

  it('should extract domain from URL with port', () => {
    expect(extractDomain('https://example.com:8080')).toBe('example.com');
    expect(extractDomain('http://localhost:3000')).toBe('localhost');
  });

  it('should extract domain from URL with query parameters', () => {
    expect(extractDomain('https://example.com?query=param')).toBe('example.com');
    expect(extractDomain('https://example.com/path?foo=bar&baz=qux')).toBe('example.com');
  });

  it('should extract domain from URL with hash fragment', () => {
    expect(extractDomain('https://example.com#section')).toBe('example.com');
  });

  it('should extract domain from complex URL', () => {
    expect(extractDomain('https://api.example.co.uk:8443/v1/users?id=123#profile')).toBe('api.example.co.uk');
  });

  it('should return empty string for invalid URL', () => {
    expect(extractDomain('')).toBe('');
    expect(extractDomain('not-a-url')).toBe('');
    expect(extractDomain('://example.com')).toBe('');
  });

  it('should handle IP addresses', () => {
    expect(extractDomain('http://192.168.1.1')).toBe('192.168.1.1');
    expect(extractDomain('https://127.0.0.1:8080')).toBe('127.0.0.1');
  });

  it('should handle international domain names', () => {
    // Browser URL.hostname returns punycode for international domains
    // (domainToUnicode is a Node.js API not available in browsers)
    expect(extractDomain('https://müller.example.com')).toBe('xn--mller-kva.example.com');
    expect(extractDomain('https://example.中国')).toBe('example.xn--fiqs8s');
  });
});

describe('isValidTabUrl', () => {
  it('should return true for valid HTTP URLs', () => {
    expect(isValidTabUrl('http://example.com')).toBe(true);
    expect(isValidTabUrl('https://example.com')).toBe(true);
  });

  it('should return true for URLs with paths and query params', () => {
    expect(isValidTabUrl('https://example.com/path')).toBe(true);
    expect(isValidTabUrl('https://example.com?query=param')).toBe(true);
  });

  it('should return false for chrome:// URLs', () => {
    expect(isValidTabUrl('chrome://settings')).toBe(false);
    expect(isValidTabUrl('chrome://extensions')).toBe(false);
    expect(isValidTabUrl('chrome://version')).toBe(false);
  });

  it('should return false for chrome-extension:// URLs', () => {
    expect(isValidTabUrl('chrome-extension://abcdef/popup.html')).toBe(false);
  });

  it('should return false for edge:// URLs', () => {
    expect(isValidTabUrl('edge://settings')).toBe(false);
    expect(isValidTabUrl('edge://extensions')).toBe(false);
  });

  it('should return false for about: URLs', () => {
    expect(isValidTabUrl('about:blank')).toBe(false);
    expect(isValidTabUrl('about:preferences')).toBe(false);
  });

  it('should return false for undefined or null URLs', () => {
    expect(isValidTabUrl(undefined)).toBe(false);
    expect(isValidTabUrl(null)).toBe(false);
  });

  it('should return false for empty string', () => {
    expect(isValidTabUrl('')).toBe(false);
  });

  it('should handle case sensitivity', () => {
    expect(isValidTabUrl('Chrome://settings')).toBe(false); // Chrome:// is different
    expect(isValidTabUrl('HTTP://example.com')).toBe(true); // HTTP protocol is valid
  });
});

describe('urlMatchesPattern', () => {
  it('should match exact URLs without wildcards', () => {
    expect(urlMatchesPattern('https://example.com', 'https://example.com')).toBe(true);
    expect(urlMatchesPattern('https://example.com/path', 'https://example.com/path')).toBe(true);
  });

  it('should not match different URLs', () => {
    expect(urlMatchesPattern('https://example.com', 'https://other.com')).toBe(false);
    expect(urlMatchesPattern('https://example.com/path', 'https://example.com/other')).toBe(false);
  });

  it('should match single wildcard segments', () => {
    expect(urlMatchesPattern('https://example.com/path', 'https://example.com/*')).toBe(true);
    expect(urlMatchesPattern('https://sub.example.com', 'https://*.com')).toBe(true);
  });

  it('should not match the apex when the host wildcard is *.domain', () => {
    expect(urlMatchesPattern('https://example.com/path', 'https://*.example.com/path')).toBe(false);
    expect(urlMatchesPattern('https://example.com/anything', 'https://*.example.com/*')).toBe(false);
    // *.com still matches example.com (the label before .com is required, not optional)
    expect(urlMatchesPattern('https://example.com/anything', 'https://*.com')).toBe(true);
  });

  it('should match one or more subdomain labels against *.domain', () => {
    expect(urlMatchesPattern('https://api.example.com/path', 'https://*.example.com/path')).toBe(true);
    expect(urlMatchesPattern('https://a.b.example.com/path', 'https://*.example.com/path')).toBe(true);
  });

  it('should match multiple wildcards', () => {
    expect(urlMatchesPattern('https://sub.example.com/path', 'https://*.example.com/*')).toBe(true);
    expect(urlMatchesPattern('https://api.example.com/v1/users', 'https://*.example.com/*/users')).toBe(true);
  });

  it('should not match wildcards across slashes', () => {
    expect(urlMatchesPattern('https://example.com/path/to/page', 'https://example.com/*')).toBe(true);
    expect(urlMatchesPattern('https://example.com/path', 'https://example.com/path/to')).toBe(false);
  });

  it('should handle special regex characters in pattern', () => {
    expect(urlMatchesPattern('https://example.com/path+more', 'https://example.com/path+more')).toBe(true);
    expect(urlMatchesPattern('https://example.com/path?query=1', 'https://example.com/path?query=1')).toBe(true);
    expect(urlMatchesPattern('https://example.com/path$end', 'https://example.com/path$end')).toBe(true);
  });

  it('should handle wildcards with special characters', () => {
    expect(urlMatchesPattern('https://example.com/path+more', 'https://example.com/*')).toBe(true);
    expect(urlMatchesPattern('https://example.com/path?query=1', 'https://example.com/*?query=1')).toBe(true);
  });

  it('should handle dots correctly', () => {
    expect(urlMatchesPattern('https://api.github.com', 'https://api.github.com')).toBe(true);
    expect(urlMatchesPattern('https://api.github.com', 'https://*.github.com')).toBe(true);
  });

  it('should match query parameters', () => {
    expect(urlMatchesPattern('https://example.com?foo=bar', 'https://example.com?foo=bar')).toBe(true);
    expect(urlMatchesPattern('https://example.com?foo=bar&baz=qux', 'https://example.com?foo=bar*')).toBe(false); // & doesn't match
  });

  it('should handle patterns with protocol wildcards', () => {
    expect(urlMatchesPattern('https://example.com', 'https://*')).toBe(true);
    expect(urlMatchesPattern('https://example.com/users/42', '*://example.com/users/42')).toBe(true);
  });

  it('should match builder output for port, last-path, and query wildcards', () => {
    const portUrl = 'https://localhost:8080/dashboard';
    const portSegments = parseUrlIntoSegments(portUrl);
    expect(portSegments[1].text).toBe('localhost:8080/');
    const portPattern = buildPatternFromSegments(portSegments, new Set([2]));
    expect(portPattern).toBe('https://localhost:8080/*');
    expect(urlMatchesPattern(portUrl, portPattern)).toBe(true);

    const queryUrl = 'https://example.com/path?id=123';
    const querySegments = parseUrlIntoSegments(queryUrl);
    const queryPattern = buildPatternFromSegments(querySegments, new Set([3]));
    expect(queryPattern).toBe('https://example.com/path*');
    expect(urlMatchesPattern(queryUrl, queryPattern)).toBe(true);

    const midUrl = 'https://example.com/user/alice/settings';
    const midSegments = parseUrlIntoSegments(midUrl);
    const midPattern = buildPatternFromSegments(midSegments, new Set([3]));
    expect(midPattern).toBe('https://example.com/user/*/settings');
    expect(urlMatchesPattern(midUrl, midPattern)).toBe(true);
  });

  it('should match a host-only URL against a builder pattern with trailing slash', () => {
    expect(urlMatchesPattern('https://example.com', 'https://example.com/')).toBe(true);
  });

  it('should handle empty pattern', () => {
    expect(urlMatchesPattern('https://example.com', '')).toBe(false);
  });

  it('should handle multiple consecutive wildcards', () => {
    expect(urlMatchesPattern('https://example.com/path', 'https://example.com/**')).toBe(true);
  });
});

describe('parseUrlIntoSegments', () => {
  it('should parse simple URL', () => {
    const segments = parseUrlIntoSegments('https://example.com');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' }
    ]);
  });

  it('should parse URL with subdomain', () => {
    const segments = parseUrlIntoSegments('https://api.example.com');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'api.', type: 'host' },
      { text: 'example.com/', type: 'host' }
    ]);
  });

  it('should parse URL with path', () => {
    const segments = parseUrlIntoSegments('https://example.com/path/to/page');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' },
      { text: 'path/', type: 'path' },
      { text: 'to/', type: 'path' },
      { text: 'page', type: 'path' }
    ]);
  });

  it('should parse URL with query parameters', () => {
    const segments = parseUrlIntoSegments('https://example.com?query=param');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' },
      { text: '?query=param', type: 'query' }
    ]);
  });

  it('should parse URL with both path and query', () => {
    const segments = parseUrlIntoSegments('https://example.com/path?foo=bar');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' },
      { text: 'path', type: 'path' },
      { text: '?foo=bar', type: 'query' }
    ]);
  });

  it('should parse URL with port', () => {
    const segments = parseUrlIntoSegments('https://localhost:8080/path');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'localhost:8080/', type: 'host' },
      { text: 'path', type: 'path' }
    ]);
  });

  it('should handle complex subdomain', () => {
    const segments = parseUrlIntoSegments('https://api.v2.example.com/path');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'api.', type: 'host' },
      { text: 'v2.', type: 'host' },
      { text: 'example.com/', type: 'host' },
      { text: 'path', type: 'path' }
    ]);
  });

  it('should handle URL with trailing slash', () => {
    const segments = parseUrlIntoSegments('https://example.com/');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' }
    ]);
  });

  it('should handle URL with hash fragment', () => {
    const segments = parseUrlIntoSegments('https://example.com/path#section');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'example.com/', type: 'host' },
      { text: 'path', type: 'path' },
      { text: '#section', type: 'query' }
    ]);
  });

  it('should keep an IPv4 host as a single segment', () => {
    const segments = parseUrlIntoSegments('http://192.168.1.1:3000/dashboard');
    expect(segments).toEqual([
      { text: 'http://', type: 'protocol' },
      { text: '192.168.1.1:3000/', type: 'host' },
      { text: 'dashboard', type: 'path' }
    ]);
    const pattern = buildPatternFromSegments(segments, new Set([2]));
    expect(pattern).toBe('http://192.168.1.1:3000/*');
    expect(urlMatchesPattern('http://192.168.1.1:3000/dashboard', pattern)).toBe(true);
  });

  it('should keep an IPv6 host as a single segment', () => {
    const url = 'http://[::1]:3000/dashboard';
    const segments = parseUrlIntoSegments(url);
    expect(segments).toEqual([
      { text: 'http://', type: 'protocol' },
      { text: '[::1]:3000/', type: 'host' },
      { text: 'dashboard', type: 'path' }
    ]);
    const pattern = buildPatternFromSegments(segments, new Set([2]));
    expect(pattern).toBe('http://[::1]:3000/*');
    expect(urlMatchesPattern(url, pattern)).toBe(true);
    expect(urlMatchesPattern('http://[::1]:3000/other', pattern)).toBe(true);
  });
});

describe('buildPatternFromSegments', () => {
  const sampleSegments: UrlSegment[] = [
    { text: 'https://', type: 'protocol' },
    { text: 'example.com/', type: 'host' },
    { text: 'path/', type: 'path' },
    { text: 'to/', type: 'path' },
    { text: 'page/', type: 'path' }
  ];

  it('should build pattern with no wildcards', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set());
    expect(pattern).toBe('https://example.com/path/to/page/');
  });

  it('should build pattern with single wildcard', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set([2]));
    expect(pattern).toBe('https://example.com/*/to/page/');
  });

  it('should build pattern with multiple wildcards', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set([1, 3]));
    expect(pattern).toBe('https://*/path/*/page/');
  });

  it('should build pattern with all wildcards', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set([0, 1, 2, 3, 4]));
    expect(pattern).toBe('*');
  });

  it('should handle empty segments', () => {
    const pattern = buildPatternFromSegments([], new Set());
    expect(pattern).toBe('');
  });

  it('should handle empty wildcard set', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set<number>());
    expect(pattern).toBe('https://example.com/path/to/page/');
  });

  it('should preserve segment order', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set([4, 0]));
    expect(pattern).toBe('*://example.com/path/to/*');
  });

  it('should emit *:// for a protocol wildcard', () => {
    const pattern = buildPatternFromSegments(sampleSegments, new Set([0]));
    expect(pattern).toBe('*://example.com/path/to/page/');
  });
});

describe('escapeHtml', () => {
  it('should escape HTML special characters', () => {
    expect(escapeHtml('<div>')).toBe('&lt;div&gt;');
    expect(escapeHtml('&')).toBe('&amp;');
    expect(escapeHtml('"')).toBe('&quot;');
    expect(escapeHtml("'")).toBe('&#039;');
  });

  it('should escape multiple special characters', () => {
    expect(escapeHtml('<script>alert("XSS")</script>'))
      .toBe('&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  });

  it('should handle empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('should handle string with no special characters', () => {
    expect(escapeHtml('Hello, World!')).toBe('Hello, World!');
  });

  it('should handle mixed content', () => {
    expect(escapeHtml('Click <a href="url">here</a>'))
      .toBe('Click &lt;a href=&quot;url&quot;&gt;here&lt;/a&gt;');
  });

  it('should escape newlines and tabs', () => {
    expect(escapeHtml('line1\nline2')).toBe('line1\nline2');
    expect(escapeHtml('col1\tcol2')).toBe('col1\tcol2');
  });

  it('should handle unicode characters', () => {
    expect(escapeHtml('Hello 世界 🌍')).toBe('Hello 世界 🌍');
  });
});

describe('escapeMarkdownCell', () => {
  it('should escape pipe characters', () => {
    expect(escapeMarkdownCell('a|b')).toBe('a\\|b');
    expect(escapeMarkdownCell('|Pipe|')).toBe('\\|Pipe\\|');
  });

  it('should escape backslashes before pipes so GFM does not see a raw pipe', () => {
    expect(escapeMarkdownCell('\\|')).toBe('\\\\\\|');
    expect(escapeMarkdownCell('\\')).toBe('\\\\');
    expect(escapeMarkdownCell('a\\b|c')).toBe('a\\\\b\\|c');
  });

  it('should replace newlines with spaces', () => {
    expect(escapeMarkdownCell('line1\nline2')).toBe('line1 line2');
    expect(escapeMarkdownCell('a\r\nb\rc')).toBe('a b c');
  });

  it('should collapse runs of whitespace', () => {
    expect(escapeMarkdownCell('CMP\n                  Rs.')).toBe('CMP Rs.');
    expect(escapeMarkdownCell('  a   b  ')).toBe('a b');
  });

  it('should trim whitespace', () => {
    expect(escapeMarkdownCell('  hello  ')).toBe('hello');
  });

  it('should handle empty string', () => {
    expect(escapeMarkdownCell('')).toBe('');
  });
});

describe('formatToMarkdown', () => {
  it('should format single table with header and one row', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Test Table',
      data: [['Name', 'Age'], ['Alice', '30']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe(`## Test Table\n\n| Name | Age |\n| --- | --- |\n| Alice | 30 |\n`);
  });

  it('should format single table with multiple rows', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Users',
      data: [['Name', 'Age'], ['Alice', '30'], ['Bob', '25'], ['Charlie', '35']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| Alice | 30 |');
    expect(result).toContain('| Bob | 25 |');
    expect(result).toContain('| Charlie | 35 |');
  });

  it('should format table with multiple columns', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Product',
      data: [['ID', 'Name', 'Price', 'Stock'], ['1', 'Widget', '$10', '100']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe(`## Product\n\n| ID | Name | Price | Stock |\n| --- | --- | --- | --- |\n| 1 | Widget | $10 | 100 |\n`);
  });

  it('should format multiple tables with separator', () => {
    const tables: TableData[] = [
      { id: '1', heading: 'Table 1', data: [['A'], ['1']] },
      { id: '2', heading: 'Table 2', data: [['B'], ['2']] }
    ];
    const result = formatToMarkdown(tables);
    expect(result).toContain('## Table 1');
    expect(result).toContain('## Table 2');
    expect(result).toContain('\n\n'); // Double newline between tables
  });

  it('should handle empty table data', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Empty Table',
      data: []
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe('## Empty Table\n\n');
  });

  it('should handle table with only header row', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Header Only',
      data: [['Col1', 'Col2', 'Col3']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| Col1 | Col2 | Col3 |');
    expect(result).toContain('| --- | --- | --- |');
  });

  it('should escape pipes in markdown cells', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Special Chars',
      data: [['Text', 'Value'], ['|Pipe|', '[Link](url)']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| \\|Pipe\\| |');
    expect(result).toContain('| [Link](url) |');
  });

  it('should collapse newlines in markdown cells', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Multiline',
      data: [['Col'], ['line1\nline2\r\nline3']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| line1 line2 line3 |');
    expect(result).not.toMatch(/\| line1\n/);
  });

  it('should treat first row as body when firstRowIsHeader is false', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Data Only',
      data: [['Alice', '30'], ['Bob', '25']],
      firstRowIsHeader: false
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| Column 1 | Column 2 |');
    expect(result).toContain('| --- | --- |');
    expect(result).toContain('| Alice | 30 |');
    expect(result).toContain('| Bob | 25 |');
  });

  it('should allow global firstRowIsHeader override', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Override',
      data: [['Name', 'Age'], ['Alice', '30']],
      firstRowIsHeader: true
    }];
    const result = formatToMarkdown(tables, { firstRowIsHeader: false });
    expect(result).toContain('| Column 1 | Column 2 |');
    expect(result).toContain('| Name | Age |');
    expect(result).toContain('| Alice | 30 |');
  });

  it('should handle empty cells', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Empty Cells',
      data: [['A', 'B', 'C'], ['1', '', '3'], ['', '2', '']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| 1 |  | 3 |');
    expect(result).toContain('|  | 2 |  |');
  });

  it('should trim whitespace from cells', () => {
    const tables: TableData[] = [{
      id: '1',
      heading: 'Whitespace',
      data: [['  A  ', '  B  '], ['  C  ', '  D  ']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| A | B |');
    expect(result).toContain('| C | D |');
  });

  it('should handle very long tables', () => {
    const rows = Array.from({ length: 100 }, (_, i) => [`Row${i}`, `Value${i}`]);
    const tables: TableData[] = [{
      id: '1',
      heading: 'Large Table',
      data: [['Index', 'Value'], ...rows]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| Index | Value |');
    expect(result).toContain('| Row0 | Value0 |');
    expect(result).toContain('| Row99 | Value99 |');
  });
});

describe('sanitizeFilename', () => {
  it('should remove invalid filename characters', () => {
    expect(sanitizeFilename('file<>name')).toBe('file-name');
    expect(sanitizeFilename('file:name')).toBe('file-name');
    expect(sanitizeFilename('file"name')).toBe('file-name');
    expect(sanitizeFilename('file/name')).toBe('file-name');
    expect(sanitizeFilename('file\\name')).toBe('file-name');
    expect(sanitizeFilename('file|name')).toBe('file-name');
    expect(sanitizeFilename('file?name')).toBe('file-name');
    expect(sanitizeFilename('file*name')).toBe('file-name');
  });

  it('should replace whitespace with hyphens', () => {
    expect(sanitizeFilename('my file name')).toBe('my-file-name');
    expect(sanitizeFilename('file  name')).toBe('file-name'); // Multiple spaces
  });

  it('should collapse multiple hyphens', () => {
    expect(sanitizeFilename('file---name')).toBe('file-name');
    expect(sanitizeFilename('file--  --name')).toBe('file-name');
  });

  it('should enforce maximum length', () => {
    const longName = 'a'.repeat(300);
    const result = sanitizeFilename(longName, 100);
    expect(result.length).toBe(100);
  });

  it('should use default max length of 200', () => {
    const longName = 'a'.repeat(250);
    const result = sanitizeFilename(longName);
    expect(result.length).toBe(200);
  });

  it('should handle empty string', () => {
    expect(sanitizeFilename('')).toBe('');
  });

  it('should handle string with only invalid characters', () => {
    expect(sanitizeFilename('<>:"/\\|?*')).toBe('-');
  });

  it('should preserve valid characters', () => {
    expect(sanitizeFilename('file-123_name.txt')).toBe('file-123_name.txt');
    expect(sanitizeFilename('Hello World 2024')).toBe('Hello-World-2024');
  });

  it('should handle leading/trailing invalid characters', () => {
    expect(sanitizeFilename('<<<filename>>>')).toBe('-filename-');
  });

  it('should handle mixed case', () => {
    expect(sanitizeFilename('MyFile Name')).toBe('MyFile-Name');
  });
});

describe('resolveFilename', () => {
  const fixedDate = new Date(2026, 11, 26, 9, 5); // 2026-12-26 09:05 local

  it('resolves all supported tokens cleanly', () => {
    expect(
      resolveFilename('{domain}_{title}_{table}_{date}_{time}', {
        pageTitle: 'Quarterly Report: Q4',
        tableHeading: 'Revenue Breakdown',
        domain: 'example.com',
        date: fixedDate
      })
    ).toBe('example.com_Quarterly-Report-Q4_Revenue-Breakdown_2026-12-26_09-05');
  });

  it('includes the single table heading when provided', () => {
    expect(
      resolveFilename('{title}-{table}', {
        pageTitle: 'Dashboard',
        tableHeading: 'Top Holdings',
        date: fixedDate
      })
    ).toBe('Dashboard-Top-Holdings');

    expect(
      resolveFilename('{table}', {
        pageTitle: 'Dashboard',
        tableHeading: 'Top Holdings',
        date: fixedDate
      })
    ).toBe('Top-Holdings');
  });

  it('cleans dangling separators when {table} or {domain} is empty', () => {
    expect(
      resolveFilename('{title} - {table}', {
        pageTitle: 'Dashboard',
        tableHeading: '',
        date: fixedDate
      })
    ).toBe('Dashboard');

    expect(
      resolveFilename('{title}_{table}_{date}', {
        pageTitle: 'Dashboard',
        tableHeading: '',
        date: fixedDate
      })
    ).toBe('Dashboard_2026-12-26');

    expect(
      resolveFilename('{domain}_{title}', {
        pageTitle: 'Local Report',
        domain: '',
        date: fixedDate
      })
    ).toBe('Local-Report');
  });

  it('falls back to page title or "tables" when the resolved stem is empty', () => {
    expect(
      resolveFilename('{table}', {
        pageTitle: 'Quarterly Report',
        tableHeading: '',
        date: fixedDate
      })
    ).toBe('Quarterly-Report');

    expect(
      resolveFilename('', {
        pageTitle: 'Quarterly Report',
        date: fixedDate
      })
    ).toBe(resolveFilename(DEFAULT_FILENAME_TEMPLATE, { pageTitle: 'Quarterly Report', date: fixedDate }));

    expect(
      resolveFilename('{table}', {
        pageTitle: '',
        tableHeading: '',
        date: fixedDate
      })
    ).toBe('tables');
  });

  it('truncates long names without leaving trailing separators', () => {
    const result = resolveFilename('{title}', {
      pageTitle: 'word-'.repeat(30),
      maxLength: 10,
      date: fixedDate
    });
    expect(result.length).toBeLessThanOrEqual(10);
    expect(result.endsWith('-')).toBe(false);
  });
});

describe('resolveSavedTableIds', () => {
  const current = [
    { id: 'fp-a' },
    { id: 'fp-b' },
    { id: 'fp-c' },
  ];

  it('maps legacy numeric indices by extract order', () => {
    expect(isLegacyNumericIds([0, 2])).toBe(true);
    const resolved = resolveSavedTableIds([0, 2], current);
    expect(resolved).toEqual(new Set(['fp-a', 'fp-c']));
  });

  it('keeps matching string fingerprints', () => {
    const resolved = resolveSavedTableIds(['fp-b', 'missing'], current);
    expect(resolved).toEqual(new Set(['fp-b']));
  });

  it('returns empty for null/empty saved', () => {
    expect(resolveSavedTableIds(null, current).size).toBe(0);
    expect(resolveSavedTableIds([], current).size).toBe(0);
  });

  it('ignores out-of-range legacy indices', () => {
    const resolved = resolveSavedTableIds([0, 99], current);
    expect(resolved).toEqual(new Set(['fp-a']));
  });

  it('resolves mixed fingerprints and legacy indices (does not drop numbers)', () => {
    const resolved = resolveSavedTableIds(['fp-b', 0, 2], current);
    expect(resolved).toEqual(new Set(['fp-b', 'fp-a', 'fp-c']));
    expect(resolved.has('0')).toBe(false);
  });

  const pageA = [
    { id: 'fp-france-infobox', heading: 'Infobox' },
    { id: 'fp-france-climate', heading: 'Climate' },
    { id: 'fp-france-refs', heading: 'References' },
  ];
  const pageB = [
    { id: 'fp-germany-infobox', heading: 'Infobox' },
    { id: 'fp-germany-history', heading: 'History' },
    { id: 'fp-germany-refs', heading: 'References' },
  ];

  it('prefers fingerprint when the same table is still on the page', () => {
    const saved = toSavedTableRefs(new Set(['fp-france-infobox', 'fp-france-refs']), pageA);
    expect(resolveSavedTableIds(saved, pageA)).toEqual(
      new Set(['fp-france-infobox', 'fp-france-refs'])
    );
  });

  it('falls back to a unique heading when fingerprints miss on another page', () => {
    const saved = toSavedTableRefs(new Set(['fp-france-infobox', 'fp-france-refs']), pageA);
    expect(resolveSavedTableIds(saved, pageB)).toEqual(
      new Set(['fp-germany-infobox', 'fp-germany-refs'])
    );
  });

  it('falls back to extract-order index when heading is not unique', () => {
    const saved = [{ id: 'fp-old', heading: 'Untitled Table', index: 1 }];
    const current = [
      { id: 'fp-new-0', heading: 'Untitled Table' },
      { id: 'fp-new-1', heading: 'Untitled Table' },
      { id: 'fp-new-2', heading: 'Untitled Table' },
    ];
    expect(resolveSavedTableIds(saved, current)).toEqual(new Set(['fp-new-1']));
  });

  it('ignores a ref whose fingerprint, heading, and index all miss', () => {
    const saved = [{ id: 'fp-gone', heading: 'Missing', index: 99 }];
    expect(resolveSavedTableIds(saved, pageB).size).toBe(0);
  });

  it('does not treat a leftover object without index as a ref', () => {
    expect(isSavedTableRef({ id: 'fp-a', heading: 'Infobox' })).toBe(false);
    expect(resolveSavedTableIds([{ id: 'fp-a', heading: 'Infobox' } as never], pageA).size).toBe(0);
  });
});

describe('toSavedTableRefs', () => {
  it('records extract-order index and truncated heading for selected tables', () => {
    const longHeading = 'H'.repeat(MAX_SAVED_HEADING_LENGTH + 40);
    const tables = [
      { id: 'fp-a', heading: 'Infobox' },
      { id: 'fp-b', heading: longHeading },
      { id: 'fp-c', heading: 'References' },
    ];
    const refs = toSavedTableRefs(new Set(['fp-b', 'fp-c']), tables);
    expect(refs).toEqual([
      { id: 'fp-b', heading: headingKey(longHeading), index: 1 },
      { id: 'fp-c', heading: 'References', index: 2 },
    ]);
    expect(refs[0].heading).toHaveLength(MAX_SAVED_HEADING_LENGTH);
  });

  it('returns an empty array for select-none', () => {
    expect(toSavedTableRefs(new Set(), [{ id: 'fp-a', heading: 'A' }])).toEqual([]);
  });
});

describe('mergePreferenceSources', () => {
  const current = [
    { id: 'fp-a' },
    { id: 'fp-b' },
    { id: 'fp-c' },
  ];

  it('returns null when neither domain nor pattern prefs exist', () => {
    expect(mergePreferenceSources(null, { matched: false, ids: [] }, current)).toBeNull();
  });

  it('unions domain fingerprints with legacy pattern indices', () => {
    const merged = mergePreferenceSources(['fp-b'], { matched: true, ids: [0, 2] }, current);
    expect(merged).toEqual(new Set(['fp-b', 'fp-a', 'fp-c']));
  });

  it('unions legacy domain indices with pattern fingerprints', () => {
    const merged = mergePreferenceSources([1], { matched: true, ids: ['fp-c'] }, current);
    expect(merged).toEqual(new Set(['fp-b', 'fp-c']));
  });

  it('treats empty domain prefs as select-none for that source', () => {
    const merged = mergePreferenceSources([], { matched: true, ids: [0] }, current);
    expect(merged).toEqual(new Set(['fp-a']));
  });

  it('treats a matching empty pattern as select-none', () => {
    const merged = mergePreferenceSources(null, { matched: true, ids: [] }, current);
    expect(merged).toEqual(new Set());
  });

  it('unions domain fingerprints with a matching empty pattern', () => {
    const merged = mergePreferenceSources(['fp-b'], { matched: true, ids: [] }, current);
    expect(merged).toEqual(new Set(['fp-b']));
  });

  it('applies a matching URL pattern onto another page via heading fallback', () => {
    const pageB = [
      { id: 'fp-germany-infobox', heading: 'Infobox' },
      { id: 'fp-germany-history', heading: 'History' },
      { id: 'fp-germany-refs', heading: 'References' },
    ];
    const savedRefs = [
      { id: 'fp-france-infobox', heading: 'Infobox', index: 0 },
      { id: 'fp-france-refs', heading: 'References', index: 2 },
    ];
    const prefs: PatternPreference[] = [{
      id: 'p1',
      pattern: 'https://en.wikipedia.org/wiki/*',
      domain: 'en.wikipedia.org',
      createdAt: 1,
      tables: savedRefs,
    }];
    const match = matchPatternPreferences('https://en.wikipedia.org/wiki/Germany', prefs);
    expect(match.matched).toBe(true);
    const merged = mergePreferenceSources(
      null,
      { matched: match.matched, ids: match.tables },
      pageB
    );
    expect(merged).toEqual(new Set(['fp-germany-infobox', 'fp-germany-refs']));
  });
});

describe('getMatchingPatternTables', () => {
  it('should return empty set for empty pattern preferences', () => {
    const result = getMatchingPatternTables('https://example.com/path', []);
    expect(result).toEqual(new Set());
  });

  it('should match single pattern', () => {
    const prefs: PatternPreference[] = [{
      id: '1',
      pattern: 'https://example.com/*',
      domain: 'example.com',
      createdAt: 1,
      tables: [0, 1, 2]
    }];
    const result = getMatchingPatternTables('https://example.com/path', prefs);
    expect(result).toEqual(new Set([0, 1, 2]));
  });

  it('should not match non-matching pattern', () => {
    const prefs: PatternPreference[] = [{
      id: '1',
      pattern: 'https://other.com/*',
      domain: 'other.com',
      createdAt: 1,
      tables: [0, 1]
    }];
    const result = getMatchingPatternTables('https://example.com/path', prefs);
    expect(result).toEqual(new Set());
  });

  it('should combine tables from multiple matching patterns', () => {
    const prefs: PatternPreference[] = [
      {
        id: '1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1,
        tables: [0, 1, 2]
      },
      {
        id: '2',
        pattern: '*://example.com/path',
        domain: 'example.com',
        createdAt: 2,
        tables: [1, 2, 3]
      }
    ];
    const result = getMatchingPatternTables('https://example.com/path', prefs);
    expect(result).toEqual(new Set([0, 1, 2, 3]));
  });

  it('should not duplicate table IDs from multiple patterns', () => {
    const prefs: PatternPreference[] = [
      {
        id: '1',
        pattern: '*://example.com/*',
        domain: 'example.com',
        createdAt: 1,
        tables: [0, 1]
      },
      {
        id: '2',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 2,
        tables: [1, 2]
      }
    ];
    const result = getMatchingPatternTables('https://example.com/path', prefs);
    expect(result).toEqual(new Set([0, 1, 2]));
  });

  it('should handle empty tables array in pattern', () => {
    const prefs: PatternPreference[] = [{
      id: '1',
      pattern: 'https://example.com/*',
      domain: 'example.com',
      createdAt: 1,
      tables: []
    }];
    const result = getMatchingPatternTables('https://example.com/path', prefs);
    expect(result).toEqual(new Set());
  });
});

describe('matchPatternPreferences', () => {
  it('reports no match when no pattern applies', () => {
    const result = matchPatternPreferences('https://example.com/path', []);
    expect(result.matched).toBe(false);
    expect(result.tables).toEqual(new Set());
  });

  it('reports a match with empty tables as select-none, not no-pattern', () => {
    const prefs: PatternPreference[] = [{
      id: '1',
      pattern: 'https://example.com/*',
      domain: 'example.com',
      createdAt: 1,
      tables: []
    }];
    const result = matchPatternPreferences('https://example.com/path', prefs);
    expect(result.matched).toBe(true);
    expect(result.tables).toEqual(new Set());
  });
});

describe('formatToCSV', () => {
  it('should format a simple table to CSV with heading prefix', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['Name', 'Age'], ['Alice', '30'], ['Bob', '25']] }
    ];
    const result = formatToCSV(tables);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe('Test\nName,Age\nAlice,30\nBob,25');
  });

  it('should escape cells containing commas', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['Name', 'Location'], ['Alice', 'New York, NY']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nName,Location\nAlice,"New York, NY"');
  });

  it('should escape double quotes by doubling them', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['Quote'], ['She said "hello"']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nQuote\n"She said ""hello"""');
  });

  it('should escape cells containing newlines', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['Text'], ['Line 1\nLine 2']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nText\n"Line 1\nLine 2"');
  });

  it('should return multiple CSV strings for multiple tables', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'T1', data: [['A'], ['1']] },
      { id: '1', heading: 'T2', data: [['B'], ['2']] }
    ];
    const result = formatToCSV(tables);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe('T1\nA\n1');
    expect(result[1]).toBe('T2\nB\n2');
  });

  it('should trim whitespace from cells', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['  A  ', '  B  '], ['  C  ', '  D  ']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nA,B\nC,D');
  });

  it('should handle empty cells', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Test', data: [['A', 'B', 'C'], ['1', '', '3'], ['', '2', '']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nA,B,C\n1,,3\n,2,');
  });

  it('should handle table with only header row', () => {
    const tables: TableData[] = [
      { id: '0', heading: 'Header Only', data: [['Col1', 'Col2', 'Col3']] }
    ];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Header Only\nCol1,Col2,Col3');
  });

  it('should handle empty table data (heading only)', () => {
    const tables: TableData[] = [{
      id: '0',
      heading: 'Empty Table',
      data: []
    }];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Empty Table\n');
  });

  it('should quote a heading that contains a comma', () => {
    const tables: TableData[] = [{
      id: '0',
      heading: 'Sales, North America',
      data: [['A'], ['1']]
    }];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('"Sales, North America"\nA\n1');
  });

  it('should quote cells that contain an isolated carriage return', () => {
    const tables: TableData[] = [{
      id: '0',
      heading: 'Test',
      data: [['Text'], ['a\rb']]
    }];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nText\n"a\rb"');
  });

  it('should emit synthetic column headers when first row is not a header', () => {
    const tables: TableData[] = [{
      id: '0',
      heading: 'Test',
      data: [['Alice', '30'], ['Bob', '25']],
      firstRowIsHeader: false
    }];
    const result = formatToCSV(tables);
    expect(result[0]).toBe('Test\nColumn 1,Column 2\nAlice,30\nBob,25');
  });

  it('should honor a global firstRowIsHeader false override', () => {
    const tables: TableData[] = [{
      id: '0',
      heading: 'Test',
      data: [['Alice', '30']]
    }];
    const result = formatToCSV(tables, { firstRowIsHeader: false });
    expect(result[0]).toBe('Test\nColumn 1,Column 2\nAlice,30');
  });
});

describe('calculateDataSize', () => {
  it('should calculate size of a simple string', () => {
    const size = calculateDataSize('Hello, world!');
    // Size should be reasonable (around 13 bytes for the string content)
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(100);
  });

  it('should calculate size of string with unicode characters', () => {
    const size = calculateDataSize('Hello 世界 🌍');
    expect(size).toBeGreaterThan(0);
    // Unicode characters take more bytes
    expect(size).toBeGreaterThan(10);
  });

  it('should calculate total size of string array', () => {
    const size = calculateDataSize(['Hello', 'world', 'test']);
    expect(size).toBeGreaterThan(0);
    // Should be roughly the sum of individual strings
    const individualSum = calculateDataSize('Hello') + calculateDataSize('world') + calculateDataSize('test');
    expect(size).toBeCloseTo(individualSum, 0);
  });

  it('should handle empty string', () => {
    const size = calculateDataSize('');
    expect(size).toBe(0);
  });

  it('should handle empty array', () => {
    const size = calculateDataSize([]);
    expect(size).toBe(0);
  });

  it('should handle array with empty strings', () => {
    const size = calculateDataSize(['', '', '']);
    expect(size).toBe(0);
  });
});

describe('formatFileSize', () => {
  it('should format bytes', () => {
    expect(formatFileSize(0)).toBe('0 bytes');
    expect(formatFileSize(500)).toBe('500 bytes');
    expect(formatFileSize(999)).toBe('999 bytes');
  });

  it('should format kilobytes', () => {
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 * 1024 - 1)).toBe('1024.0 KB');
  });

  it('should format megabytes', () => {
    expect(formatFileSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('should handle large values', () => {
    expect(formatFileSize(10 * 1024 * 1024)).toBe('10.0 MB');
    expect(formatFileSize(100 * 1024 * 1024)).toBe('100.0 MB');
  });

  it('should handle decimal precision correctly', () => {
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2560)).toBe('2.5 KB');
    expect(formatFileSize(5120)).toBe('5.0 KB');
  });
});

describe('canPersistDomainSelection', () => {
  it('should refuse domain save when the page has no tables', () => {
    expect(canPersistDomainSelection(0)).toBe(false);
  });

  it('should allow domain save when the page has tables', () => {
    expect(canPersistDomainSelection(1)).toBe(true);
    expect(canPersistDomainSelection(5)).toBe(true);
  });
});
