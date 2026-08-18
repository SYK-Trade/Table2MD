/**
 * Integration tests for domain and pattern preference management.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StorageAPI } from '@/popup/chrome-api';
import {
  STORAGE_KEYS,
  urlMatchesPattern,
  getMatchingPatternTables,
  type PatternPreference
} from '@/popup/utils';
import { mockChromeAPI } from './setup';

describe('Preferences Management Integration Tests', () => {
  let storage: StorageAPI;

  beforeEach(() => {
    storage = new StorageAPI(mockChromeAPI);
    mockChromeAPI.storage._clear?.();
    vi.clearAllMocks();
  });

  describe('Domain Preferences', () => {
    it('should save domain preferences', async () => {
      const domain = 'example.com';
      const tableIds = [0, 1, 2, 3, 4];

      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: tableIds });

      const result = await storage.get(STORAGE_KEYS.PREFS(domain));
      expect(result[STORAGE_KEYS.PREFS(domain)]).toEqual(tableIds);
    });

    it('should load domain preferences', async () => {
      const domain = 'github.com';
      const savedIds = [0, 2, 5];

      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: savedIds });

      const result = await storage.get(STORAGE_KEYS.PREFS(domain));
      expect(result[STORAGE_KEYS.PREFS(domain)]).toEqual(savedIds);
    });

    it('should return null for non-existent domain preferences', async () => {
      const result = await storage.get(STORAGE_KEYS.PREFS('nonexistent.com'));
      expect(result).toEqual({});
    });

    it('should clear domain preferences', async () => {
      const domain = 'example.com';
      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: [0, 1, 2] });
      await storage.remove(STORAGE_KEYS.PREFS(domain));

      const result = await storage.get(STORAGE_KEYS.PREFS(domain));
      expect(result).toEqual({});
    });

    it('should handle multiple domains independently', async () => {
      await storage.set({
        [STORAGE_KEYS.PREFS('example.com')]: [0, 1],
        [STORAGE_KEYS.PREFS('github.com')]: [2, 3],
        [STORAGE_KEYS.PREFS('stackoverflow.com')]: [4, 5]
      });

      const result1 = await storage.get(STORAGE_KEYS.PREFS('example.com'));
      const result2 = await storage.get(STORAGE_KEYS.PREFS('github.com'));
      const result3 = await storage.get(STORAGE_KEYS.PREFS('stackoverflow.com'));

      expect(result1[STORAGE_KEYS.PREFS('example.com')]).toEqual([0, 1]);
      expect(result2[STORAGE_KEYS.PREFS('github.com')]).toEqual([2, 3]);
      expect(result3[STORAGE_KEYS.PREFS('stackoverflow.com')]).toEqual([4, 5]);
    });

    it('should overwrite existing domain preferences', async () => {
      const domain = 'example.com';
      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: [0, 1, 2, 3] });
      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: [1, 3] });

      const result = await storage.get(STORAGE_KEYS.PREFS(domain));
      expect(result[STORAGE_KEYS.PREFS(domain)]).toEqual([1, 3]);
    });
  });

  describe('Prefs Enabled Flag', () => {
    it('should save prefs enabled as true', async () => {
      const domain = 'example.com';
      await storage.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: true });

      const result = await storage.get(STORAGE_KEYS.PREFS_ENABLED(domain));
      expect(result[STORAGE_KEYS.PREFS_ENABLED(domain)]).toBe(true);
    });

    it('should save prefs enabled as false', async () => {
      const domain = 'example.com';
      await storage.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: false });

      const result = await storage.get(STORAGE_KEYS.PREFS_ENABLED(domain));
      expect(result[STORAGE_KEYS.PREFS_ENABLED(domain)]).toBe(false);
    });

    it('should return undefined for missing prefs enabled flag', async () => {
      const result = await storage.get(STORAGE_KEYS.PREFS_ENABLED('example.com'));
      expect(result[STORAGE_KEYS.PREFS_ENABLED('example.com')]).toBeUndefined();
    });

    it('should toggle prefs enabled flag', async () => {
      const domain = 'example.com';
      await storage.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: true });

      let result = await storage.get(STORAGE_KEYS.PREFS_ENABLED(domain));
      expect(result[STORAGE_KEYS.PREFS_ENABLED(domain)]).toBe(true);

      await storage.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: false });

      result = await storage.get(STORAGE_KEYS.PREFS_ENABLED(domain));
      expect(result[STORAGE_KEYS.PREFS_ENABLED(domain)]).toBe(false);
    });

    it('should handle multiple domains independently', async () => {
      await storage.set({
        [STORAGE_KEYS.PREFS_ENABLED('example.com')]: true,
        [STORAGE_KEYS.PREFS_ENABLED('github.com')]: false,
        [STORAGE_KEYS.PREFS_ENABLED('stackoverflow.com')]: true
      });

      const result = await storage.getAll();
      expect(result[STORAGE_KEYS.PREFS_ENABLED('example.com')]).toBe(true);
      expect(result[STORAGE_KEYS.PREFS_ENABLED('github.com')]).toBe(false);
      expect(result[STORAGE_KEYS.PREFS_ENABLED('stackoverflow.com')]).toBe(true);
    });
  });

  describe('Get All Preferences', () => {
    it('should retrieve all domain preferences', async () => {
      await storage.set({
        'prefs_example.com': [0, 1],
        'prefs_github.com': [2, 3],
        'prefs_stackoverflow.com': [4, 5],
        'prefsEnabled_example.com': true,
        'otherKey': 'otherValue'
      });

      const all = await storage.getAll();
      const prefs: Record<string, number[]> = {};

      Object.keys(all).forEach(key => {
        if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX) && !key.includes('Enabled')) {
          const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, '');
          prefs[domain] = all[key] as number[];
        }
      });

      expect(prefs).toEqual({
        'example.com': [0, 1],
        'github.com': [2, 3],
        'stackoverflow.com': [4, 5]
      });
    });

    it('should handle empty storage', async () => {
      const all = await storage.getAll();
      const prefs: Record<string, number[]> = {};

      Object.keys(all).forEach(key => {
        if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX)) {
          const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, '');
          prefs[domain] = all[key] as number[];
        }
      });

      expect(prefs).toEqual({});
    });
  });

  describe('Pattern Preferences', () => {
    it('should save empty pattern preferences array', async () => {
      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual([]);
    });

    it('should save single pattern preference', async () => {
      const pref: PatternPreference = {
        id: 'pattern_1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: Date.now(),
        tables: [0, 1, 2]
      };

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: [pref] });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual([pref]);
    });

    it('should save multiple pattern preferences', async () => {
      const prefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1000,
          tables: [0, 1]
        },
        {
          id: 'pattern_2',
          pattern: 'https://*.github.com/*',
          domain: 'github.com',
          createdAt: 2000,
          tables: [2, 3]
        },
        {
          id: 'pattern_3',
          pattern: 'https://stackoverflow.com/questions/*',
          domain: 'stackoverflow.com',
          createdAt: 3000,
          tables: [4, 5]
        }
      ];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: prefs });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual(prefs);
    });

    it('should append to existing pattern preferences', async () => {
      const initial: PatternPreference[] = [{
        id: 'pattern_1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1000,
        tables: [0, 1]
      }];

      const newPref: PatternPreference = {
        id: 'pattern_2',
        pattern: 'https://github.com/*',
        domain: 'github.com',
        createdAt: 2000,
        tables: [2, 3]
      };

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: initial });
      let result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toHaveLength(1);

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: [...initial, newPref] });
      result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toHaveLength(2);
    });

    it('should update existing pattern preference by ID', async () => {
      const initial: PatternPreference[] = [{
        id: 'pattern_1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1000,
        tables: [0, 1]
      }];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: initial });

      const updated: PatternPreference[] = [{
        id: 'pattern_1',
        pattern: 'https://example.com/*', // same pattern
        domain: 'example.com',
        createdAt: 1000, // preserve original createdAt
        tables: [0, 1, 2, 3] // updated tables
      }];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: updated });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual(updated);
    });

    it('should delete pattern preference', async () => {
      const prefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1000,
          tables: [0, 1]
        },
        {
          id: 'pattern_2',
          pattern: 'https://github.com/*',
          domain: 'github.com',
          createdAt: 2000,
          tables: [2, 3]
        }
      ];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: prefs });

      // Delete pattern_2
      const filtered = prefs.filter(p => p.pattern !== 'https://github.com/*');
      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: filtered });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toHaveLength(1);
      expect((result[STORAGE_KEYS.PATTERN_PREFS] as PatternPreference[])[0].id).toBe('pattern_1');
    });

    it('should clear all pattern preferences', async () => {
      const prefs: PatternPreference[] = [
        { id: '1', pattern: 'https://*', domain: 'a', createdAt: 1, tables: [0] },
        { id: '2', pattern: 'http://*', domain: 'b', createdAt: 2, tables: [1] }
      ];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: prefs });
      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual([]);
    });
  });

  describe('Pattern Matching Integration', () => {
    it('should match URL to pattern and return table IDs', () => {
      const prefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1,
          tables: [0, 1, 2]
        }
      ];

      const matched = getMatchingPatternTables('https://example.com/path/to/page', prefs);
      expect(matched).toEqual(new Set([0, 1, 2]));
    });

    it('should combine tables from multiple matching patterns', () => {
      const prefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1,
          tables: [0, 1, 2]
        },
        {
          id: 'pattern_2',
          pattern: '*://example.com/path',
          domain: 'example.com',
          createdAt: 2,
          tables: [1, 2, 3]
        }
      ];

      const matched = getMatchingPatternTables('https://example.com/path', prefs);
      expect(matched).toEqual(new Set([0, 1, 2, 3]));
    });

    it('should not match non-matching URLs', () => {
      const prefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1,
          tables: [0, 1]
        }
      ];

      const matched = getMatchingPatternTables('https://other.com/path', prefs);
      expect(matched).toEqual(new Set());
    });
  });

  describe('Merged Domain and Pattern Preferences', () => {
    it('should merge domain and pattern preferences', async () => {
      const domain = 'example.com';
      const domainPrefs = [0, 1, 2];
      const patternPrefs: PatternPreference[] = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: 1,
          tables: [2, 3, 4]
        }
      ];

      await storage.set({
        [STORAGE_KEYS.PREFS(domain)]: domainPrefs,
        [STORAGE_KEYS.PATTERN_PREFS]: patternPrefs
      });

      // Load both
      const result1 = await storage.get(STORAGE_KEYS.PREFS(domain));
      const result2 = await storage.get(STORAGE_KEYS.PATTERN_PREFS);

      const domainSet = new Set(result1[STORAGE_KEYS.PREFS(domain)] as number[]);
      const patternSet = getMatchingPatternTables('https://example.com/path', result2[STORAGE_KEYS.PATTERN_PREFS] as PatternPreference[]);

      // Merge
      const merged = new Set([...domainSet, ...patternSet]);
      expect(merged).toEqual(new Set([0, 1, 2, 3, 4]));
    });

    it('should handle empty domain and pattern preferences', async () => {
      const domain = 'example.com';
      await storage.set({
        [STORAGE_KEYS.PREFS(domain)]: [],
        [STORAGE_KEYS.PATTERN_PREFS]: []
      });

      const result1 = await storage.get(STORAGE_KEYS.PREFS(domain));
      const result2 = await storage.get(STORAGE_KEYS.PATTERN_PREFS);

      const domainSet = new Set(result1[STORAGE_KEYS.PREFS(domain)] as number[]);
      const patternSet = getMatchingPatternTables('https://example.com/path', result2[STORAGE_KEYS.PATTERN_PREFS] as PatternPreference[]);

      const merged = new Set([...domainSet, ...patternSet]);
      expect(merged).toEqual(new Set());
    });
  });
});
