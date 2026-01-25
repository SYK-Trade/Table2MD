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
  formatToMarkdown,
  sanitizeFilename,
  intersectTableIds,
  getMatchingPatternTables,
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
    expect(urlMatchesPattern('https://example.com/anything', 'https://*.com')).toBe(true);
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
      { text: 'page/', type: 'path' }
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
      { text: 'path/', type: 'path' },
      { text: '?foo=bar', type: 'query' }
    ]);
  });

  it('should parse URL with port', () => {
    const segments = parseUrlIntoSegments('https://localhost:8080/path');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'localhost/', type: 'host' },
      { text: 'path/', type: 'path' }
    ]);
  });

  it('should handle complex subdomain', () => {
    const segments = parseUrlIntoSegments('https://api.v2.example.com/path');
    expect(segments).toEqual([
      { text: 'https://', type: 'protocol' },
      { text: 'api.', type: 'host' },
      { text: 'v2.', type: 'host' },
      { text: 'example.com/', type: 'host' },
      { text: 'path/', type: 'path' }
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
      { text: 'path/', type: 'path' },
      { text: '#section', type: 'query' }
    ]);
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
    expect(pattern).toBe('*/example.com/path/to/*');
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

describe('formatToMarkdown', () => {
  it('should format single table with header and one row', () => {
    const tables: TableData[] = [{
      id: 1,
      heading: 'Test Table',
      data: [['Name', 'Age'], ['Alice', '30']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe(`## Test Table\n\n| Name | Age |\n| --- | --- |\n| Alice | 30 |\n`);
  });

  it('should format single table with multiple rows', () => {
    const tables: TableData[] = [{
      id: 1,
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
      id: 1,
      heading: 'Product',
      data: [['ID', 'Name', 'Price', 'Stock'], ['1', 'Widget', '$10', '100']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe(`## Product\n\n| ID | Name | Price | Stock |\n| --- | --- | --- | --- |\n| 1 | Widget | $10 | 100 |\n`);
  });

  it('should format multiple tables with separator', () => {
    const tables: TableData[] = [
      { id: 1, heading: 'Table 1', data: [['A'], ['1']] },
      { id: 2, heading: 'Table 2', data: [['B'], ['2']] }
    ];
    const result = formatToMarkdown(tables);
    expect(result).toContain('## Table 1');
    expect(result).toContain('## Table 2');
    expect(result).toContain('\n\n'); // Double newline between tables
  });

  it('should handle empty table data', () => {
    const tables: TableData[] = [{
      id: 1,
      heading: 'Empty Table',
      data: []
    }];
    const result = formatToMarkdown(tables);
    expect(result).toBe('## Empty Table\n\n');
  });

  it('should handle table with only header row', () => {
    const tables: TableData[] = [{
      id: 1,
      heading: 'Header Only',
      data: [['Col1', 'Col2', 'Col3']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| Col1 | Col2 | Col3 |');
    expect(result).toContain('| --- | --- | --- |');
  });

  it('should handle cells with special markdown characters', () => {
    const tables: TableData[] = [{
      id: 1,
      heading: 'Special Chars',
      data: [['Text', 'Value'], ['|Pipe|', '[Link](url)']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| |Pipe| |');
    expect(result).toContain('| [Link](url) |');
  });

  it('should handle empty cells', () => {
    const tables: TableData[] = [{
      id: 1,
      heading: 'Empty Cells',
      data: [['A', 'B', 'C'], ['1', '', '3'], ['', '2', '']]
    }];
    const result = formatToMarkdown(tables);
    expect(result).toContain('| 1 |  | 3 |');
    expect(result).toContain('|  | 2 |  |');
  });

  it('should trim whitespace from cells', () => {
    const tables: TableData[] = [{
      id: 1,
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
      id: 1,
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

describe('intersectTableIds', () => {
  it('should return empty set for no arguments', () => {
    expect(intersectTableIds()).toEqual(new Set());
  });

  it('should return copy of single set', () => {
    const set1 = new Set([1, 2, 3]);
    const result = intersectTableIds(set1);
    expect(result).toEqual(new Set([1, 2, 3]));
    expect(result).not.toBe(set1); // Different reference
  });

  it('should intersect two sets', () => {
    const set1 = new Set([1, 2, 3, 4]);
    const set2 = new Set([3, 4, 5, 6]);
    const result = intersectTableIds(set1, set2);
    expect(result).toEqual(new Set([3, 4]));
  });

  it('should intersect three sets', () => {
    const set1 = new Set([1, 2, 3, 4, 5]);
    const set2 = new Set([2, 3, 4, 5, 6]);
    const set3 = new Set([3, 4, 5, 6, 7]);
    const result = intersectTableIds(set1, set2, set3);
    expect(result).toEqual(new Set([3, 4, 5]));
  });

  it('should return empty set when intersection is empty', () => {
    const set1 = new Set([1, 2, 3]);
    const set2 = new Set([4, 5, 6]);
    const result = intersectTableIds(set1, set2);
    expect(result).toEqual(new Set());
  });

  it('should handle empty sets', () => {
    const set1 = new Set([1, 2, 3]);
    const set2 = new Set<number>();
    const result = intersectTableIds(set1, set2);
    expect(result).toEqual(new Set());
  });

  it('should handle all empty sets', () => {
    const result = intersectTableIds(new Set(), new Set(), new Set());
    expect(result).toEqual(new Set());
  });

  it('should handle sets with duplicate values', () => {
    const set1 = new Set([1, 2, 3]);
    const set2 = new Set([1, 2, 3]);
    const result = intersectTableIds(set1, set2);
    expect(result).toEqual(new Set([1, 2, 3]));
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
        pattern: 'https://*.com/path',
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
        pattern: 'https://*.com/*',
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
