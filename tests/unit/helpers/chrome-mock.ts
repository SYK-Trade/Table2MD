/**
 * Chrome API mock factory using sinon-chrome style API.
 * Provides consistent mocking for Chrome Extension APIs in tests.
 */

import { vi } from 'vitest';
import type { ChromeAPI, ChromeRuntime } from '@/popup/chrome-api';

/**
 * Mock storage data for testing
 */
interface MockStorageData {
  [key: string]: unknown;
}

/**
 * Creates a mock Chrome storage API
 */
export function createMockStorage(initialData: MockStorageData = {}) {
  let storageData: MockStorageData = { ...initialData };

  return {
    get: vi.fn((keys: string | string[] | null, callback: (result: Record<string, unknown>) => void) => {
      let result: Record<string, unknown> = {};

      if (keys === null) {
        result = { ...storageData };
      } else if (typeof keys === 'string') {
        if (Object.prototype.hasOwnProperty.call(storageData, keys)) {
          result[keys] = storageData[keys];
        }
      } else if (Array.isArray(keys)) {
        keys.forEach(key => {
          if (Object.prototype.hasOwnProperty.call(storageData, key)) {
            result[key] = storageData[key];
          }
        });
      }

      callback(result);
    }),
    set: vi.fn((items: Record<string, unknown>, callback?: () => void) => {
      storageData = { ...storageData, ...items };
      callback?.();
    }),
    remove: vi.fn((keys: string | string[], callback?: () => void) => {
      const keysToRemove = Array.isArray(keys) ? keys : [keys];
      keysToRemove.forEach(key => {
        delete storageData[key];
      });
      callback?.();
    }),
    // Helper methods for testing
    _getData: () => ({ ...storageData }),
    _setData: (data: MockStorageData) => {
      storageData = { ...data };
    },
    _clear: () => {
      storageData = {};
    },
  };
}

/**
 * Creates a mock Chrome tabs API
 */
export function createMockTabs() {
  const mockTabs = {
    query: vi.fn((query: { active: boolean; currentWindow: boolean }, callback: (tabs: chrome.tabs.Tab[]) => void) => {
      // Default: return a mock active tab
      callback([
        {
          id: 1,
          url: 'https://example.com',
          title: 'Example Page',
          active: true,
          index: 0,
          windowId: 1,
          highlighted: false,
          pinned: false,
          status: 'complete',
          incognito: false,
          selected: true,
          discarded: false,
          autoDiscardable: true,
          groupId: 1,
        },
      ]);
    }),
    sendMessage: vi.fn((tabId: number, message: unknown, callback?: (response: unknown) => void) => {
      // Default: respond with success
      callback?.({ status: 'ok' });
    }),
  };

  return mockTabs;
}

/**
 * Creates a mock Chrome scripting API
 */
export function createMockScripting() {
  return {
    executeScript: vi.fn((injection: chrome.scripting.ScriptInjection<[string], any>, callback?: () => void) => {
      callback?.();
    }),
  };
}

/**
 * Creates a mock Chrome runtime API
 */
export function createMockRuntime() {
  let _lastError: { message: string } | null = null;

  return {
    get lastError() { return _lastError; },
    set lastError(value: { message: string } | null) { _lastError = value; },
    getManifest: vi.fn(() => ({ name: 'Table2MD', version: '1.0.0' })),
    getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
    id: 'test-extension-id',
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
      hasListener: vi.fn(),
    },
    sendMessage: vi.fn(),
    // Helper methods for testing
    _setLastError: (error: { message: string } | null) => {
      _lastError = error;
    },
  };
}

/**
 * Creates a complete mock Chrome API
 */
export function createMockChromeAPI(): ChromeAPI {
  return {
    storage: createMockStorage(),
    tabs: createMockTabs(),
    scripting: createMockScripting(),
    runtime: createMockRuntime() as unknown as ChromeRuntime,
  };
}

/**
 * Resets all mocks to their initial state
 */
export function resetMocks(): void {
  vi.clearAllMocks();
}
