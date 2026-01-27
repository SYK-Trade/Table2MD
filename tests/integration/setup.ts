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
  runtime: mockChromeAPI.runtime,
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
  // Reset storage and runtime state before each test
  mockChromeAPI.storage._clear?.();
  mockChromeAPI.runtime.lastError = null;
  // Reset all vi mocks
  vi.clearAllMocks();
});
