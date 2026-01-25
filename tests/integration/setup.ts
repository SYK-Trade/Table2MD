/**
 * Setup file for integration tests.
 * Configures Chrome API mocks with realistic behavior.
 */

import { vi } from 'vitest';
import { createMockChromeAPI } from '../unit/helpers/chrome-mock';

// Create a fresh mock Chrome API for integration tests
const mockChromeAPI = createMockChromeAPI();

// Override global chrome with our mock
(global.chrome as any) = {
  runtime: {
    lastError: null,
    getManifest: vi.fn(() => ({ name: 'Table2MD', version: '1.0.0' })),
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
      get: mockChromeAPI.storage.get,
      set: mockChromeAPI.storage.set,
      remove: mockChromeAPI.storage.remove,
      clear: vi.fn((callback) => callback?.()),
    },
  },
  tabs: {
    query: mockChromeAPI.tabs.query,
    sendMessage: mockChromeAPI.tabs.sendMessage,
    create: vi.fn(),
  },
  scripting: {
    executeScript: mockChromeAPI.scripting.executeScript,
  },
};

// Export mock helpers for use in tests
export { mockChromeAPI };

beforeEach(() => {
  // Reset storage before each test
  mockChromeAPI.storage._clear?.();
  vi.clearAllMocks();
});
