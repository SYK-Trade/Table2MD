/**
 * Setup file for unit tests.
 * Configures global test environment and mocks.
 *
 * Note: jsdom environment is provided by vitest.config.js (environment: 'jsdom')
 * This file only sets up additional mocks.
 */

import { vi } from 'vitest';

// Mock URL constructor for testing
const OriginalURL = globalThis.URL;
class SafeURL extends OriginalURL {
  constructor(input: string | URL, base?: string | URL) {
    if (typeof input === 'string' && input.trim() === '') {
      throw new TypeError('Invalid URL');
    }

    try {
      super(input, base);
    } catch (error) {
      if (typeof input === 'string' && base === undefined) {
        const sanitizedInput = input.startsWith('/') ? input : `/${input}`;
        super(`file://${sanitizedInput}`);
      } else {
        throw error;
      }
    }
  }
}
globalThis.URL = SafeURL as typeof URL;
global.URL = SafeURL as typeof URL;

// Mock chrome API globally
global.chrome = {
  runtime: {
    lastError: null,
    getManifest: vi.fn(() => ({ name: 'Table2MD' })),
    getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
    id: 'test-extension-id',
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
      hasListener: vi.fn(),
    },
    sendMessage: vi.fn(),
  },
  storage: {
    local: {
      get: vi.fn((keys, callback) => callback?.({})),
      set: vi.fn((items, callback) => callback?.()),
      remove: vi.fn((keys, callback) => callback?.()),
      clear: vi.fn((callback) => callback?.()),
    },
    // Production code uses chrome.storage.sync (see chrome-api.ts)
    sync: {
      get: vi.fn((keys, callback) => callback?.({})),
      set: vi.fn((items, callback) => callback?.()),
      remove: vi.fn((keys, callback) => callback?.()),
      clear: vi.fn((callback) => callback?.()),
    },
  },
  tabs: {
    query: vi.fn((query, callback) => callback?.([])),
    sendMessage: vi.fn(),
    create: vi.fn(),
  },
  scripting: {
    executeScript: vi.fn(),
  },
} as unknown as typeof chrome;
