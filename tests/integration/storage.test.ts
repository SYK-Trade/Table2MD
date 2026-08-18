/**
 * Integration tests for Chrome storage operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StorageAPI } from '@/popup/chrome-api';
import { STORAGE_KEYS } from '@/popup/utils';
import { mockChromeAPI } from './setup';

describe('StorageAPI Integration Tests', () => {
  let storage: StorageAPI;

  beforeEach(() => {
    storage = new StorageAPI(mockChromeAPI);
    mockChromeAPI.storage._clear?.();
    vi.clearAllMocks();
  });

  describe('get operation', () => {
    it('should retrieve stored value by key', async () => {
      mockChromeAPI.storage._setData?.({ testKey: 'testValue' });
      const result = await storage.get('testKey');
      expect(result).toEqual({ testKey: 'testValue' });
    });

    it('should return empty object for non-existent key', async () => {
      const result = await storage.get('nonExistentKey');
      expect(result).toEqual({});
    });

    it('should retrieve multiple keys', async () => {
      mockChromeAPI.storage._setData?.({
        key1: 'value1',
        key2: 'value2',
        key3: 'value3'
      });
      const result = await storage.get(['key1', 'key2']);
      expect(result).toEqual({ key1: 'value1', key2: 'value2' });
    });

    it('should retrieve all data with null keys', async () => {
      mockChromeAPI.storage._setData?.({
        'prefs_example.com': [0, 1, 2],
        'prefsEnabled_example.com': true,
        otherKey: 'otherValue'
      });
      const result = await storage.get(null);
      expect(result).toEqual({
        'prefs_example.com': [0, 1, 2],
        'prefsEnabled_example.com': true,
        'otherKey': 'otherValue'
      });
    });

    it('should handle empty array keys', async () => {
      mockChromeAPI.storage._setData?.({ key: 'value' });
      const result = await storage.get([]);
      expect(result).toEqual({});
    });
  });

  describe('set operation', () => {
    it('should store single value', async () => {
      await storage.set({ testKey: 'testValue' });
      const result = await storage.get('testKey');
      expect(result).toEqual({ testKey: 'testValue' });
    });

    it('should store multiple values', async () => {
      await storage.set({
        key1: 'value1',
        key2: 'value2',
        key3: 'value3'
      });
      const result = await storage.get(['key1', 'key2', 'key3']);
      expect(result).toEqual({
        key1: 'value1',
        key2: 'value2',
        key3: 'value3'
      });
    });

    it('should overwrite existing value', async () => {
      await storage.set({ key: 'initial' });
      await storage.set({ key: 'updated' });
      const result = await storage.get('key');
      expect(result).toEqual({ key: 'updated' });
    });

    it('should handle complex data types', async () => {
      const complexData = {
        array: [1, 2, 3],
        object: { nested: { value: 'test' } },
        boolean: true,
        number: 42,
        null: null
      };
      await storage.set({ complex: complexData });
      const result = await storage.get('complex');
      expect(result.complex).toEqual(complexData);
    });
  });

  describe('remove operation', () => {
    it('should remove single key', async () => {
      await storage.set({ key1: 'value1', key2: 'value2' });
      await storage.remove('key1');
      const result = await storage.get(['key1', 'key2']);
      expect(result).toEqual({ key2: 'value2' });
    });

    it('should remove multiple keys', async () => {
      await storage.set({
        key1: 'value1',
        key2: 'value2',
        key3: 'value3'
      });
      await storage.remove(['key1', 'key2']);
      const result = await storage.get(['key1', 'key2', 'key3']);
      expect(result).toEqual({ key3: 'value3' });
    });

    it('should handle removing non-existent key', async () => {
      await storage.set({ key1: 'value1' });
      await storage.remove('nonExistent');
      const result = await storage.get('key1');
      expect(result).toEqual({ key1: 'value1' });
    });
  });

  describe('getAll operation', () => {
    it('should return all stored data', async () => {
      await storage.set({
        'prefs_example.com': [0, 1],
        'prefsEnabled_example.com': true,
        'otherKey': 'otherValue'
      });
      const result = await storage.getAll();
      expect(result).toEqual({
        'prefs_example.com': [0, 1],
        'prefsEnabled_example.com': true,
        'otherKey': 'otherValue'
      });
    });

    it('should return empty object when storage is empty', async () => {
      const result = await storage.getAll();
      expect(result).toEqual({});
    });
  });

  describe('Domain preferences integration', () => {
    it('should save and load domain preferences', async () => {
      const domain = 'example.com';
      const tableIds = [0, 1, 2, 3];

      await storage.set({ [STORAGE_KEYS.PREFS(domain)]: tableIds });
      const result = await storage.get(STORAGE_KEYS.PREFS(domain));

      expect(result[STORAGE_KEYS.PREFS(domain)]).toEqual(tableIds);
    });

    it('should save and load prefs enabled flag', async () => {
      const domain = 'example.com';
      const enabled = true;

      await storage.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: enabled });
      const result = await storage.get(STORAGE_KEYS.PREFS_ENABLED(domain));

      expect(result[STORAGE_KEYS.PREFS_ENABLED(domain)]).toBe(true);
    });

    it('should handle multiple domain preferences', async () => {
      await storage.set({
        [STORAGE_KEYS.PREFS('example.com')]: [0, 1],
        [STORAGE_KEYS.PREFS('github.com')]: [2, 3],
        [STORAGE_KEYS.PREFS('stackoverflow.com')]: [4, 5]
      });

      const all = await storage.getAll();
      expect(all[STORAGE_KEYS.PREFS('example.com')]).toEqual([0, 1]);
      expect(all[STORAGE_KEYS.PREFS('github.com')]).toEqual([2, 3]);
      expect(all[STORAGE_KEYS.PREFS('stackoverflow.com')]).toEqual([4, 5]);
    });

    it('should filter preferences by prefix', async () => {
      await storage.set({
        'prefs_example.com': [0, 1],
        'prefsEnabled_example.com': true,
        'patternPrefs': [{ pattern: 'https://*', domain: 'example.com', tables: [0] }],
        'otherKey': 'otherValue'
      });

      const all = await storage.getAll();
      const prefKeys = Object.keys(all).filter(key => key.startsWith(STORAGE_KEYS.PREFS_PREFIX));

      // Only 'prefs_example.com' starts with 'prefs_'; 'prefsEnabled_example.com' starts with 'prefsEnabled_'
      expect(prefKeys).toEqual(['prefs_example.com']);
    });

    it('should clear domain preferences', async () => {
      const domain = 'example.com';
      await storage.set({
        [STORAGE_KEYS.PREFS(domain)]: [0, 1],
        [STORAGE_KEYS.PREFS_ENABLED(domain)]: true
      });

      await storage.remove(STORAGE_KEYS.PREFS(domain));
      const result = await storage.get(STORAGE_KEYS.PREFS(domain));

      expect(result).toEqual({});
    });
  });

  describe('Pattern preferences integration', () => {
    it('should save and load pattern preferences', async () => {
      const patternPrefs = [
        {
          id: 'pattern_1',
          pattern: 'https://example.com/*',
          domain: 'example.com',
          createdAt: Date.now(),
          tables: [0, 1, 2]
        },
        {
          id: 'pattern_2',
          pattern: 'https://*.github.com/*',
          domain: 'github.com',
          createdAt: Date.now(),
          tables: [3, 4]
        }
      ];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: patternPrefs });
      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);

      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual(patternPrefs);
    });

    it('should update existing pattern preference', async () => {
      const initial = [{
        id: 'pattern_1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1000,
        tables: [0, 1]
      }];

      const updated = [{
        id: 'pattern_1',
        pattern: 'https://example.com/*',
        domain: 'example.com',
        createdAt: 1000, // preserve original createdAt
        tables: [0, 1, 2, 3] // updated tables
      }];

      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: initial });
      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: updated });

      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual(updated);
    });

    it('should handle empty pattern preferences', async () => {
      await storage.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
      const result = await storage.get(STORAGE_KEYS.PATTERN_PREFS);
      expect(result[STORAGE_KEYS.PATTERN_PREFS]).toEqual([]);
    });
  });

  describe('Error handling', () => {
    it('should handle storage get errors gracefully', async () => {
      const originalGet = mockChromeAPI.storage.get;
      mockChromeAPI.storage.get = vi.fn(() => {
        throw new Error('Storage error');
      });

      await expect(storage.get('key')).rejects.toThrow('Storage error');
      mockChromeAPI.storage.get = originalGet;
    });

    it('should handle storage set errors gracefully', async () => {
      const originalSet = mockChromeAPI.storage.set;
      mockChromeAPI.storage.set = vi.fn(() => {
        throw new Error('Storage error');
      });

      await expect(storage.set({ key: 'value' })).rejects.toThrow('Storage error');
      mockChromeAPI.storage.set = originalSet;
    });

    it('should reject set when runtime.lastError is set', async () => {
      mockChromeAPI.runtime.lastError = { message: 'QUOTA_BYTES_PER_ITEM quota exceeded' };
      await expect(storage.set({ key: 'value' })).rejects.toThrow('QUOTA_BYTES_PER_ITEM');
    });

    it('should reject remove when runtime.lastError is set', async () => {
      mockChromeAPI.runtime.lastError = { message: 'Storage write failed' };
      await expect(storage.remove('key')).rejects.toThrow('Storage write failed');
    });

    it('should reject get when runtime.lastError is set', async () => {
      mockChromeAPI.runtime.lastError = { message: 'Storage read failed' };
      await expect(storage.get('key')).rejects.toThrow('Storage read failed');
    });
  });
});
