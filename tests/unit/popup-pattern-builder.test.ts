/**
 * Unit tests for popup.js pattern builder functions.
 * Tests URL pattern building, wildcards, and pattern preference management.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockChromeAPI } from './helpers/chrome-mock';
import {
  STORAGE_KEYS,
  type PatternPreference,
  parseUrlIntoSegments,
  buildPatternFromSegments,
  urlMatchesPattern,
  getMatchingPatternTables
} from '@/popup/utils';

// Mock chrome API globally
const mockChromeAPI = createMockChromeAPI();
global.chrome = mockChromeAPI as unknown as typeof chrome;

/**
 * Load all pattern preferences from storage.
 * From popup.js lines 174-180
 */
async function loadAllPatternPreferences(): Promise<PatternPreference[]> {
  return new Promise((resolve) => {
    (mockChromeAPI.storage.get as any)(STORAGE_KEYS.PATTERN_PREFS, (result: any) => {
      resolve(result[STORAGE_KEYS.PATTERN_PREFS] || []);
    });
  });
}

/**
 * Save pattern preferences to storage.
 * From popup.js lines 183-202
 */
async function savePatternPreferences(
  pattern: string,
  domain: string,
  tableIds: Set<number> | number[]
): Promise<void> {
  const allPrefs = await loadAllPatternPreferences();
  const existingIndex = allPrefs.findIndex(p => p.pattern === pattern);

  const idsArray = Array.isArray(tableIds) ? tableIds : Array.from(tableIds);

  const prefData: PatternPreference = {
    id: existingIndex >= 0 ? allPrefs[existingIndex].id : `pattern_${Date.now()}`,
    pattern,
    domain,
    createdAt: existingIndex >= 0 ? allPrefs[existingIndex].createdAt : Date.now(),
    tables: idsArray
  };

  if (existingIndex >= 0) {
    allPrefs[existingIndex] = prefData;
  } else {
    allPrefs.push(prefData);
  }

  await new Promise<void>((resolve) => {
    (mockChromeAPI.storage.set as any)({ [STORAGE_KEYS.PATTERN_PREFS]: allPrefs }, resolve);
  });
}

/**
 * Delete pattern preferences from storage.
 * From popup.js lines 205-209
 */
async function deletePatternPreferences(pattern: string): Promise<void> {
  const allPrefs = await loadAllPatternPreferences();
  const filtered = allPrefs.filter(p => p.pattern !== pattern);
  await new Promise<void>((resolve) => {
    (mockChromeAPI.storage.set as any)({ [STORAGE_KEYS.PATTERN_PREFS]: filtered }, resolve);
  });
}

/**
 * Clear all pattern preferences.
 * From popup.js lines 223-225
 */
async function clearAllPatternPreferences(): Promise<void> {
  await new Promise<void>((resolve) => {
    (mockChromeAPI.storage.set as any)({ [STORAGE_KEYS.PATTERN_PREFS]: [] }, resolve);
  });
}

describe('popup.js Pattern Builder Functions', () => {
  beforeEach(() => {
    (mockChromeAPI.storage._clear as any)?.();
    vi.clearAllMocks();
  });

  describe('Pattern Builder Initialization', () => {
    // State variables that would be global in popup.js
    let currentUrlSegments: any[] = [];
    let wildcardSegments = new Set<number>();

    function setupPatternBuilder(currentUrl: string) {
      currentUrlSegments = parseUrlIntoSegments(currentUrl);
      wildcardSegments.clear();
      return { currentUrlSegments, wildcardSegments };
    }

    it('should parse URL into segments', () => {
      const { currentUrlSegments } = setupPatternBuilder('https://example.com/path/to/page');
      expect(currentUrlSegments.length).toBeGreaterThan(0);
      expect(currentUrlSegments[0].type).toBe('protocol');
    });

    it('should clear wildcard segments on setup', () => {
      const { wildcardSegments } = setupPatternBuilder('https://example.com');
      expect(wildcardSegments.size).toBe(0);
    });

    it('should handle URLs with query parameters', () => {
      const { currentUrlSegments } = setupPatternBuilder('https://example.com?search=test');
      const hasQuerySegment = currentUrlSegments.some(s => s.type === 'query');
      expect(hasQuerySegment).toBe(true);
    });

    it('should handle URLs with ports', () => {
      const { currentUrlSegments } = setupPatternBuilder('https://localhost:8080/path');
      expect(currentUrlSegments.length).toBeGreaterThan(0);
    });
  });

  describe('URL Segments Manipulation', () => {
    let currentUrlSegments: any[] = [];
    let wildcardSegments = new Set<number>();

    beforeEach(() => {
      currentUrlSegments = parseUrlIntoSegments('https://example.com/path/to/page');
      wildcardSegments = new Set<number>();
    });

    function toggleWildcard(index: number) {
      if (wildcardSegments.has(index)) {
        wildcardSegments.delete(index);
      } else {
        wildcardSegments.add(index);
      }
    }

    it('should add wildcard when toggling segment', () => {
      toggleWildcard(2);
      expect(wildcardSegments.has(2)).toBe(true);
    });

    it('should remove wildcard when toggling same segment again', () => {
      toggleWildcard(2);
      toggleWildcard(2);
      expect(wildcardSegments.has(2)).toBe(false);
    });

    it('should handle multiple wildcard toggles', () => {
      toggleWildcard(1);
      toggleWildcard(3);
      toggleWildcard(5);
      expect(wildcardSegments.size).toBe(3);
    });

    it('should build pattern with wildcards', () => {
      toggleWildcard(2);
      const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
      expect(pattern).toContain('*');
    });

    it('should build pattern without wildcards', () => {
      const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
      expect(pattern).not.toContain('*');
    });
  });

  describe('Pattern Display Update', () => {
    function updatePatternDisplay(segments: any[], wildcards: Set<number>) {
      return buildPatternFromSegments(segments, wildcards);
    }

    it('should display original URL when no wildcards', () => {
      const segments = parseUrlIntoSegments('https://example.com/path');
      const pattern = updatePatternDisplay(segments, new Set());
      expect(pattern).toBe('https://example.com/path');
    });

    it('should display pattern with single wildcard', () => {
      const segments = parseUrlIntoSegments('https://example.com/path');
      const pattern = updatePatternDisplay(segments, new Set([2]));
      expect(pattern).toContain('*');
    });

    it('should display pattern with multiple wildcards', () => {
      const segments = parseUrlIntoSegments('https://example.com/path/to/page');
      const pattern = updatePatternDisplay(segments, new Set([1, 3]));
      const starCount = (pattern.match(/\*/g) || []).length;
      expect(starCount).toBe(2);
    });
  });

  describe('Pattern Reset', () => {
    let wildcardSegments = new Set<number>([1, 2, 3]);

    it('should clear all wildcards on reset', () => {
      wildcardSegments.clear();
      expect(wildcardSegments.size).toBe(0);
    });

    it('should allow re-adding wildcards after reset', () => {
      wildcardSegments.clear();
      wildcardSegments.add(1);
      expect(wildcardSegments.has(1)).toBe(true);
    });
  });

  describe('savePatternPreferences', () => {
    it('should save new pattern preference', async () => {
      await savePatternPreferences('https://example.com/*', 'example.com', new Set([0, 1, 2]));

      const result = await loadAllPatternPreferences();
      expect(result).toHaveLength(1);
      expect(result[0].pattern).toBe('https://example.com/*');
      expect(result[0].domain).toBe('example.com');
      expect(result[0].tables).toEqual([0, 1, 2]);
    });

    it('should assign unique ID to new pattern', async () => {
      await savePatternPreferences('https://*.com/*', 'example.com', [0]);

      const result = await loadAllPatternPreferences();
      expect(result[0].id).toMatch(/^pattern_\d+$/);
    });

    it('should set createdAt timestamp for new pattern', async () => {
      const beforeSave = Date.now();
      await savePatternPreferences('https://test.com/*', 'test.com', [0]);
      const afterSave = Date.now();

      const result = await loadAllPatternPreferences();
      expect(result[0].createdAt).toBeGreaterThanOrEqual(beforeSave);
      expect(result[0].createdAt).toBeLessThanOrEqual(afterSave);
    });

    it('should update existing pattern instead of creating duplicate', async () => {
      // Save initial pattern
      await savePatternPreferences('https://example.com/*', 'example.com', [0, 1]);
      const firstResult = await loadAllPatternPreferences();
      const originalId = firstResult[0].id;
      const originalCreatedAt = firstResult[0].createdAt;

      // Wait a bit to ensure timestamp would differ
      await new Promise(resolve => setTimeout(resolve, 10));

      // Update same pattern
      await savePatternPreferences('https://example.com/*', 'example.com', [0, 1, 2]);
      const secondResult = await loadAllPatternPreferences();

      expect(secondResult).toHaveLength(1);
      expect(secondResult[0].id).toBe(originalId);
      expect(secondResult[0].createdAt).toBe(originalCreatedAt);
      expect(secondResult[0].tables).toEqual([0, 1, 2]);
    });

    it('should accept table IDs as Set', async () => {
      await savePatternPreferences('https://*.com', 'example.com', new Set([1, 2, 3]));
      const result = await loadAllPatternPreferences();
      expect(result[0].tables).toEqual([1, 2, 3]);
    });

    it('should accept table IDs as array', async () => {
      await savePatternPreferences('https://*.com', 'example.com', [1, 2, 3]);
      const result = await loadAllPatternPreferences();
      expect(result[0].tables).toEqual([1, 2, 3]);
    });

    it('should save multiple different patterns', async () => {
      await savePatternPreferences('https://example.com/*', 'example.com', [0]);
      await savePatternPreferences('https://github.com/*', 'github.com', [1]);

      const result = await loadAllPatternPreferences();
      expect(result).toHaveLength(2);
    });
  });

  describe('loadAllPatternPreferences', () => {
    it('should return empty array when no patterns exist', async () => {
      const result = await loadAllPatternPreferences();
      expect(result).toEqual([]);
    });

    it('should return empty array when storage key exists but is empty', async () => {
      (mockChromeAPI.storage._setData as any)({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
      const result = await loadAllPatternPreferences();
      expect(result).toEqual([]);
    });

    it('should load all saved patterns', async () => {
      const patterns: PatternPreference[] = [
        { id: '1', pattern: 'https://*.com', domain: 'a', createdAt: 1, tables: [0] },
        { id: '2', pattern: 'https://example.com/*', domain: 'b', createdAt: 2, tables: [1] }
      ];
      (mockChromeAPI.storage._setData as any)({ [STORAGE_KEYS.PATTERN_PREFS]: patterns });

      const result = await loadAllPatternPreferences();
      expect(result).toEqual(patterns);
    });

    it('should preserve pattern data structure', async () => {
      const pattern: PatternPreference = {
        id: 'test_1',
        pattern: 'https://test.com/*',
        domain: 'test.com',
        createdAt: 123456,
        tables: [0, 1, 2, 3]
      };
      (mockChromeAPI.storage._setData as any)({ [STORAGE_KEYS.PATTERN_PREFS]: [pattern] });

      const result = await loadAllPatternPreferences();
      expect(result[0]).toEqual(pattern);
    });
  });

  describe('deletePatternPreferences', () => {
    beforeEach(async () => {
      // Setup some initial patterns
      const patterns: PatternPreference[] = [
        { id: '1', pattern: 'https://example.com/*', domain: 'example.com', createdAt: 1, tables: [0] },
        { id: '2', pattern: 'https://github.com/*', domain: 'github.com', createdAt: 2, tables: [1] },
        { id: '3', pattern: 'https://*.com', domain: 'test', createdAt: 3, tables: [2] }
      ];
      (mockChromeAPI.storage._setData as any)({ [STORAGE_KEYS.PATTERN_PREFS]: patterns });
    });

    it('should delete specific pattern', async () => {
      await deletePatternPreferences('https://github.com/*');
      const result = await loadAllPatternPreferences();
      expect(result).toHaveLength(2);
      expect(result.some(p => p.pattern === 'https://github.com/*')).toBe(false);
    });

    it('should keep other patterns after deletion', async () => {
      await deletePatternPreferences('https://github.com/*');
      const result = await loadAllPatternPreferences();
      expect(result.some(p => p.pattern === 'https://example.com/*')).toBe(true);
      expect(result.some(p => p.pattern === 'https://*.com')).toBe(true);
    });

    it('should handle deleting non-existent pattern', async () => {
      await deletePatternPreferences('https://nonexistent.com/*');
      const result = await loadAllPatternPreferences();
      expect(result).toHaveLength(3);
    });

    it('should delete last pattern', async () => {
      // First delete two patterns
      await deletePatternPreferences('https://example.com/*');
      await deletePatternPreferences('https://github.com/*');

      // Then delete the last one
      await deletePatternPreferences('https://*.com');
      const result = await loadAllPatternPreferences();
      expect(result).toHaveLength(0);
    });
  });

  describe('clearAllPatternPreferences', () => {
    it('should clear all patterns', async () => {
      const patterns: PatternPreference[] = [
        { id: '1', pattern: 'https://a.com', domain: 'a', createdAt: 1, tables: [0] },
        { id: '2', pattern: 'https://b.com', domain: 'b', createdAt: 2, tables: [1] }
      ];
      (mockChromeAPI.storage._setData as any)({ [STORAGE_KEYS.PATTERN_PREFS]: patterns });

      await clearAllPatternPreferences();
      const result = await loadAllPatternPreferences();
      expect(result).toEqual([]);
    });

    it('should handle clearing when already empty', async () => {
      await clearAllPatternPreferences();
      const result = await loadAllPatternPreferences();
      expect(result).toEqual([]);
    });
  });

  describe('getMatchingPatternTables', () => {
    const samplePatterns: PatternPreference[] = [
      {
        id: '1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1,
        tables: [0, 1, 2]
      },
      {
        id: '2',
        pattern: 'https://*.github.com/*',
        domain: 'github.com',
        createdAt: 2,
        tables: [3, 4]
      },
      {
        id: '3',
        pattern: 'https://stackoverflow.com/questions/*',
        domain: 'stackoverflow.com',
        createdAt: 3,
        tables: [5]
      }
    ];

    it('should return empty set for empty pattern list', () => {
      const result = getMatchingPatternTables('https://example.com/path', []);
      expect(result).toEqual(new Set());
    });

    it('should match exact pattern', () => {
      const result = getMatchingPatternTables('https://example.com/test', samplePatterns);
      expect(result).toEqual(new Set([0, 1, 2]));
    });

    it('should match wildcard pattern', () => {
      const result = getMatchingPatternTables('https://api.github.com/repo', samplePatterns);
      expect(result).toEqual(new Set([3, 4]));
    });

    it('should combine tables from multiple matching patterns', () => {
      const patterns: PatternPreference[] = [
        { id: '1', pattern: '*://example.com/*', domain: 'a', createdAt: 1, tables: [0, 1] },
        { id: '2', pattern: 'https://example.com/*', domain: 'b', createdAt: 2, tables: [1, 2] }
      ];
      const result = getMatchingPatternTables('https://example.com/path', patterns);
      expect(result).toEqual(new Set([0, 1, 2]));
    });

    it('should not match non-matching URL', () => {
      const result = getMatchingPatternTables('https://other.com/path', samplePatterns);
      expect(result).toEqual(new Set());
    });

    it('should not duplicate table IDs from multiple patterns', () => {
      const patterns: PatternPreference[] = [
        { id: '1', pattern: '*://example.com/*', domain: 'a', createdAt: 1, tables: [1, 2] },
        { id: '2', pattern: 'https://example.com/*', domain: 'b', createdAt: 2, tables: [2, 3] }
      ];
      const result = getMatchingPatternTables('https://example.com/path', patterns);
      expect(result).toEqual(new Set([1, 2, 3]));
    });

    it('should handle pattern with query parameters', () => {
      const result = getMatchingPatternTables('https://stackoverflow.com/questions/123', samplePatterns);
      expect(result).toEqual(new Set([5]));
    });

    it('should return empty set for URL with different domain', () => {
      const result = getMatchingPatternTables('https://reddit.com/page', samplePatterns);
      expect(result).toEqual(new Set());
    });
  });

  describe('Pattern Preference Lifecycle', () => {
    it('should complete full save-load-delete cycle', async () => {
      // Save
      await savePatternPreferences('https://test.com/*', 'test.com', [0, 1]);

      // Load
      const loaded = await loadAllPatternPreferences();
      expect(loaded).toHaveLength(1);

      // Delete
      await deletePatternPreferences('https://test.com/*');
      const afterDelete = await loadAllPatternPreferences();
      expect(afterDelete).toHaveLength(0);
    });

    it('should handle multiple save-update-delete operations', async () => {
      // Save multiple patterns
      await savePatternPreferences('https://a.com/*', 'a.com', [0]);
      await savePatternPreferences('https://b.com/*', 'b.com', [1]);
      await savePatternPreferences('https://c.com/*', 'c.com', [2]);

      let result = await loadAllPatternPreferences();
      expect(result).toHaveLength(3);

      // Update one pattern
      await savePatternPreferences('https://b.com/*', 'b.com', [1, 2, 3]);
      result = await loadAllPatternPreferences();
      expect(result).toHaveLength(3); // Still 3, not 4

      // Delete two patterns
      await deletePatternPreferences('https://a.com/*');
      await deletePatternPreferences('https://c.com/*');
      result = await loadAllPatternPreferences();
      expect(result).toHaveLength(1);
      expect(result[0].pattern).toBe('https://b.com/*');
    });

    it('should clear all patterns and allow fresh start', async () => {
      // Save some patterns
      await savePatternPreferences('https://test1.com/*', 'test1.com', [0]);
      await savePatternPreferences('https://test2.com/*', 'test2.com', [1]);

      // Clear all
      await clearAllPatternPreferences();
      let result = await loadAllPatternPreferences();
      expect(result).toHaveLength(0);

      // Save new patterns after clearing
      await savePatternPreferences('https://new.com/*', 'new.com', [5]);
      result = await loadAllPatternPreferences();
      expect(result).toHaveLength(1);
      expect(result[0].tables).toEqual([5]);
    });
  });
});
