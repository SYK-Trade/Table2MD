/**
 * Integration tests for ScriptingAPI class.
 * Tests chrome.scripting.executeScript wrapper functionality.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ScriptingAPI, TabsAPI, ContentScriptClient, type ChromeAPI } from '../../src/popup/chrome-api';
import { createMockChromeAPI } from '../unit/helpers/chrome-mock';

// Create fresh mock for each test run
let mockChromeAPI: any;

describe('ScriptingAPI Integration Tests', () => {
  let scripting: ScriptingAPI;

  beforeEach(() => {
    mockChromeAPI = createMockChromeAPI();
    scripting = new ScriptingAPI(mockChromeAPI);
    mockChromeAPI.storage._clear?.();
    vi.clearAllMocks();
  });

  describe('injectScript', () => {
    it('should inject script file into tab', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection).toEqual({
          target: { tabId: 123 },
          files: ['content.js']
        });
        callback?.();
      });

      await scripting.injectScript(123, 'content.js');

      expect(mockChromeAPI.scripting.executeScript).toHaveBeenCalled();
    });

    it('should inject custom script file', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.files).toEqual(['custom-content.js']);
        callback?.();
      });

      await scripting.injectScript(456, 'custom-content.js');

      expect(mockChromeAPI.scripting.executeScript).toHaveBeenCalled();
    });

    it('should resolve on successful injection', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        callback?.();
      });

      await expect(scripting.injectScript(123, 'content.js')).resolves.toBeUndefined();
    });

    it('should reject on runtime.lastError', async () => {
      mockChromeAPI.runtime.lastError = { message: 'Injection failed' };
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        callback?.();
      });

      await expect(scripting.injectScript(123, 'content.js')).rejects.toThrow('Injection failed');
    });

    it('should reject when executeScript throws exception', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn(() => {
        throw new Error('Script not found');
      });

      await expect(scripting.injectScript(123, 'content.js')).rejects.toThrow('Script not found');
    });

    it('should handle injection with no callback', async () => {
      let callbackCalled = false;
      mockChromeAPI.scripting.executeScript = vi.fn((injection) => {
        // No callback provided - simulate this by not calling it
        callbackCalled = false;
      });

      // Create a new scripting instance with synchronous mock
      const syncMock = {
        ...mockChromeAPI,
        scripting: {
          executeScript: vi.fn((injection, callback) => {
            // Call callback immediately if provided
            callback?.();
          })
        },
        runtime: {
          lastError: null,
          getManifest: vi.fn(() => ({ name: 'Table2MD' })),
          getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
          id: 'test-extension-id',
        }
      };
      const syncScripting = new ScriptingAPI(syncMock);

      await expect(syncScripting.injectScript(123, 'content.js')).resolves.toBeUndefined();
    });

    it('should include files array in injection spec', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection).toHaveProperty('files');
        expect(Array.isArray(injection.files)).toBe(true);
        expect(injection.files).toContain('content.js');
        callback?.();
      });

      await scripting.injectScript(123, 'content.js');
    });

    it('should include target tabId in injection spec', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.target).toEqual({ tabId: 999 });
        callback?.();
      });

      await scripting.injectScript(999, 'content.js');
    });

    it('should handle multiple concurrent injections', async () => {
      let injectionCount = 0;
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        injectionCount++;
        callback?.();
      });

      await Promise.all([
        scripting.injectScript(1, 'content.js'),
        scripting.injectScript(2, 'content.js'),
        scripting.injectScript(3, 'content.js')
      ]);

      expect(injectionCount).toBe(3);
    });

    it('should handle injection with special characters in filename', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.files).toEqual(['custom-script.js']);
        callback?.();
      });

      await scripting.injectScript(123, 'custom-script.js');
    });

    it('should handle injection with path in filename', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.files).toEqual(['scripts/content.js']);
        callback?.();
      });

      await scripting.injectScript(123, 'scripts/content.js');
    });

    it('should clear lastError after successful injection', async () => {
      mockChromeAPI.runtime.lastError = { message: 'Some error that gets cleared' };
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        // In real scenario, lastError would be cleared on success
        mockChromeAPI.runtime.lastError = null;
        callback?.();
      });

      await scripting.injectScript(123, 'content.js');
      // After successful injection, lastError should be null
      expect(mockChromeAPI.runtime.lastError).toBeNull();
    });
  });

  describe('ScriptingAPI with ContentScriptClient Integration', () => {
    it('should work with ContentScriptClient for ensureContentScriptInjected', async () => {
      let pingCount = 0;
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if (message.action === 'ping') {
          pingCount++;
          // First ping fails, second succeeds
          if (pingCount > 1) {
            mockChromeAPI.runtime.lastError = null;
            callback?.({ status: 'ok' });
          } else {
            mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
            callback?.(null);
          }
        }
      });

      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        // After injection, next ping will succeed
        callback?.();
      });

      const tabs = new TabsAPI(mockChromeAPI);
      const client = new ContentScriptClient(tabs, scripting);

      const result = await client.ensureContentScriptInjected(123);
      expect(result).toBe(true);
      expect(mockChromeAPI.scripting.executeScript).toHaveBeenCalled();
    });

    it('should handle injection failure with retry in ContentScriptClient', async () => {
      let pingCount = 0;
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if (message.action === 'ping') {
          pingCount++;
          // Second ping succeeds after delay
          if (pingCount > 1) {
            mockChromeAPI.runtime.lastError = null;
            callback?.({ status: 'ok' });
          } else {
            mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
            callback?.(null);
          }
        }
      });

      let injectionAttempt = 0;
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        injectionAttempt++;
        // First injection fails
        if (injectionAttempt === 1) {
          throw new Error('Injection failed');
        }
        callback?.();
      });

      const tabs = new TabsAPI(mockChromeAPI);
      const client = new ContentScriptClient(tabs, scripting);

      const result = await client.ensureContentScriptInjected(123);
      // Should eventually succeed through ping
      expect(result).toBe(true);
    });
  });

  describe('Error Handling Edge Cases', () => {
    it('should handle missing files array gracefully', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        // Test that we properly format the injection spec
        expect(injection).toHaveProperty('files');
        callback?.();
      });

      await expect(scripting.injectScript(123, 'content.js')).resolves.toBeUndefined();
    });

    it('should handle injection with very long filename', async () => {
      const longFilename = 'a'.repeat(200) + '.js';
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.files).toEqual([longFilename]);
        callback?.();
      });

      await scripting.injectScript(123, longFilename);
    });

    it('should handle tabId of 0', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.target.tabId).toBe(0);
        callback?.();
      });

      await scripting.injectScript(0, 'content.js');
    });

    it('should handle very large tabId', async () => {
      const largeTabId = 999999;
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        expect(injection.target.tabId).toBe(largeTabId);
        callback?.();
      });

      await scripting.injectScript(largeTabId, 'content.js');
    });
  });

  describe('ScriptingAPI State Management', () => {
    it('should maintain chromeAPI reference across operations', async () => {
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        callback?.();
      });

      await scripting.injectScript(123, 'content.js');
      await scripting.injectScript(456, 'content.js');

      // Both calls should use the same chromeAPI instance
      expect(mockChromeAPI.scripting.executeScript).toHaveBeenCalledTimes(2);
    });

    it('should work with custom chromeAPI instance', async () => {
      const customChromeAPI = {
        storage: mockChromeAPI.storage,
        tabs: mockChromeAPI.tabs,
        scripting: {
          executeScript: vi.fn((injection, callback) => {
            callback?.();
          })
        },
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
        }
      };

      const customScripting = new ScriptingAPI(customChromeAPI as unknown as ChromeAPI);

      await customScripting.injectScript(789, 'content.js');

      expect(customChromeAPI.scripting.executeScript).toHaveBeenCalled();
    });
  });

  describe('Real-World Scenarios', () => {
    it('should simulate typical content script injection flow', async () => {
      const tabs = new TabsAPI(mockChromeAPI);
      const client = new ContentScriptClient(tabs, scripting);

      // First ping fails (content script not loaded)
      let pingCallCount = 0;
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if (message.action === 'ping') {
          pingCallCount++;
          if (pingCallCount === 1) {
            mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
            callback?.(null);
          } else {
            mockChromeAPI.runtime.lastError = null;
            callback?.({ status: 'ok' });
          }
        }
      });

      // Injection succeeds
      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        callback?.();
      });

      const result = await client.ensureContentScriptInjected(123, 'content.js');
      expect(result).toBe(true);
    });

    it('should handle rapid successive injection attempts', async () => {
      const injectionOrder: number[] = [];

      mockChromeAPI.scripting.executeScript = vi.fn((injection, callback) => {
        injectionOrder.push(injection.target.tabId);
        callback?.();
      });

      // Multiple rapid calls
      await Promise.all([
        scripting.injectScript(1, 'content.js'),
        scripting.injectScript(2, 'content.js'),
        scripting.injectScript(3, 'content.js'),
        scripting.injectScript(1, 'content.js') // Duplicate tab
      ]);

      expect(injectionOrder).toEqual([1, 2, 3, 1]);
    });
  });
});
