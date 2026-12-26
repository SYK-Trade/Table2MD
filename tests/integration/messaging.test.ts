/**
 * Integration tests for message passing between popup and content script.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TabsAPI, ContentScriptClient } from '@/popup/chrome-api';
import { CONFIG } from '@/popup/utils';
import { mockChromeAPI } from './setup';

describe('TabsAPI Integration Tests', () => {
  let tabs: TabsAPI;

  beforeEach(() => {
    tabs = new TabsAPI(mockChromeAPI);
    vi.clearAllMocks();
  });

  describe('getActiveTab', () => {
    it('should return the active tab', async () => {
      const mockTab = {
        id: '1',
        url: 'https://example.com',
        title: 'Example Page',
        active: true,
        currentWindow: true,
        index: 0,
        windowId: 1,
        highlighted: false,
        pinned: false,
        status: 'complete' as const,
        incognito: false,
        selected: true,
        discarded: false,
        autoDiscardable: true,
        groupId: 1,
      };

      mockChromeAPI.tabs.query = vi.fn((query, callback) => {
        callback([mockTab]);
      });

      const result = await tabs.getActiveTab();
      expect(result).toEqual(mockTab);
    });

    it('should return undefined when no active tab', async () => {
      mockChromeAPI.tabs.query = vi.fn((query, callback) => {
        callback([]);
      });

      const result = await tabs.getActiveTab();
      expect(result).toBeUndefined();
    });

    it('should call tabs.query with correct parameters', async () => {
      mockChromeAPI.tabs.query = vi.fn((query, callback) => {
        expect(query).toEqual({ active: true, currentWindow: true });
        callback([]);
      });

      await tabs.getActiveTab();
      expect(mockChromeAPI.tabs.query).toHaveBeenCalledWith(
        { active: true, currentWindow: true },
        expect.any(Function)
      );
    });
  });

  describe('sendMessage', () => {
    it('should send message and receive response', async () => {
      const mockResponse = { status: 'ok', data: 'test' };
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        callback!(mockResponse);
      });

      const result = await tabs.sendMessage(1, { action: 'test' });
      expect(result).toEqual(mockResponse);
    });

    it('should handle timeout', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        // Don't call callback, simulate timeout
      });

      await expect(tabs.sendMessage(1, { action: 'test' }, 100)).rejects.toThrow('sendMessage timeout');
    });

    it('should reject on runtime lastError', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        mockChromeAPI.runtime.lastError = { message: 'Could not establish connection' };
        callback?.(null);
      });

      await expect(tabs.sendMessage(1, { action: 'test' })).rejects.toThrow('Could not establish connection');
    });

    it('should handle sendMessage throwing exception', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn(() => {
        throw new Error('API error');
      });

      await expect(tabs.sendMessage(1, { action: 'test' })).rejects.toThrow('API error');
    });

    it('should clear timeout on successful response', async () => {
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        // Call callback after a microtask to ensure timer is set first
        queueMicrotask(() => callback!({ success: true }));
      });

      await tabs.sendMessage(1, { action: 'test' }, 1000);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });

    it('should pass correct tabId and message', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        expect(tabId).toBe(123);
        expect((message as { action: string }).action).toEqual({ action: 'extractTables' }.action);
        callback!({});
      });

      await tabs.sendMessage(123, { action: 'extractTables' });
    });
  });
});

describe('ContentScriptClient Integration Tests', () => {
  let client: ContentScriptClient;

  beforeEach(() => {
    const tabs = new TabsAPI(mockChromeAPI);
    const scripting = { injectScript: vi.fn() };
    client = new ContentScriptClient(tabs, scripting as any);
    vi.clearAllMocks();
  });

  describe('isContentScriptReady', () => {
    it('should return true when content script responds to ping', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          callback!({ status: 'ok' });
        }
      });

      const result = await client.isContentScriptReady(1);
      expect(result).toBe(true);
    });

    it('should return false when ping fails', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
          callback?.(null);
        }
      });

      const result = await client.isContentScriptReady(1);
      expect(result).toBe(false);
    });

    it('should return false on timeout', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn(() => {
        // Don't call callback, causing timeout
      });

      const result = await client.isContentScriptReady(1, 100);
      expect(result).toBe(false);
    });
  });

  describe('ensureContentScriptInjected', () => {
    it('should return true when content script already loaded', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          callback!({ status: 'ok' });
        }
      });

      const result = await client.ensureContentScriptInjected(1);
      expect(result).toBe(true);
    });

    it('should inject script and verify when not loaded', async () => {
      let pingCount = 0;
      const scripting = {
        injectScript: vi.fn(async () => {
          // After injection, next ping succeeds
          pingCount++;
        })
      };
      const tabs = new TabsAPI(mockChromeAPI);

      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          pingCount++;
          if (pingCount > 1) {
            mockChromeAPI.runtime.lastError = null;  // Clear error for successful response
            callback!({ status: 'ok' });
          } else {
            mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
            callback?.(null);
          }
        }
      });

      const client = new ContentScriptClient(tabs, scripting as any);
      const result = await client.ensureContentScriptInjected(1);

      expect(scripting.injectScript).toHaveBeenCalledWith(1, 'content.js');
      expect(result).toBe(true);
    });

    it('should handle injection failure and retry', async () => {
      let pingCount = 0;
      const scripting = {
        injectScript: vi.fn(() => {
          throw new Error('Injection failed');
        })
      };
      const tabs = new TabsAPI(mockChromeAPI);

      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          pingCount++;
          // Second ping succeeds after delay
          if (pingCount > 1) {
            mockChromeAPI.runtime.lastError = null;  // Clear error for successful response
            callback!({ status: 'ok' });
          } else {
            mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
            callback?.(null);
          }
        }
      });

      const client = new ContentScriptClient(tabs, scripting as any);
      const result = await client.ensureContentScriptInjected(1);

      expect(result).toBe(true);
    });

    it('should return false if content script still not ready after injection', async () => {
      const scripting = {
        injectScript: vi.fn(async () => {})
      };
      const tabs = new TabsAPI(mockChromeAPI);

      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
          callback?.(null);
        }
      });

      const client = new ContentScriptClient(tabs, scripting as any);
      const result = await client.ensureContentScriptInjected(1);

      expect(result).toBe(false);
    });

    it('should use custom script file parameter', async () => {
      const scripting = {
        injectScript: vi.fn(async () => {})
      };
      const tabs = new TabsAPI(mockChromeAPI);

      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'ping') {
          mockChromeAPI.runtime.lastError = { message: 'Receiving end does not exist' };
          callback?.(null);
        }
      });

      const client = new ContentScriptClient(tabs, scripting as any);
      await client.ensureContentScriptInjected(1, 'custom-content.js');

      expect(scripting.injectScript).toHaveBeenCalledWith(1, 'custom-content.js');
    });
  });

  describe('extractTables', () => {
    it('should send extractTables action', async () => {
      const mockTables = [
        { id: '0', heading: 'Table 1', data: [['A', 'B']] },
        { id: '1', heading: 'Table 2', data: [['C', 'D']] }
      ];

      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'extractTables') {
          callback!({ tables: mockTables });
        }
      });

      const result = await client.extractTables(1);
      expect(result).toEqual({ tables: mockTables });
    });

    it('should forward extract options when provided', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((_tabId, message, callback) => {
        expect(message).toEqual({
          action: 'extractTables',
          options: {
            dropEmptyColumns: true,
            fillMergedCells: true,
            includeHidden: false
          }
        });
        callback!({ tables: [] });
      });

      const result = await client.extractTables(1, 2000, {
        dropEmptyColumns: true,
        fillMergedCells: true,
        includeHidden: false
      });
      expect(result).toEqual({ tables: [] });
    });

    it('should use default timeout', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        setTimeout(() => callback!({ tables: [] }), 50);
      });

      const startTime = Date.now();
      await client.extractTables(1);
      const elapsed = Date.now() - startTime;

      expect(elapsed).toBeLessThan(CONFIG.SEND_MESSAGE_TIMEOUT);
    });
  });

  describe('flashTable', () => {
    it('should send flashTable action with tableId', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'flashTable') {
          expect((message as { tableId?: number }).tableId).toBe(5);
          callback!({ success: true });
        }
      });

      await client.flashTable(1, 5);
      expect(mockChromeAPI.tabs.sendMessage).toHaveBeenCalled();
    });
  });

  describe('unflashTable', () => {
    it('should send unflashTable action with tableId', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'unflashTable') {
          expect((message as { tableId?: number }).tableId).toBe(3);
          callback!({ success: true });
        }
      });

      await client.unflashTable(1, 3);
      expect(mockChromeAPI.tabs.sendMessage).toHaveBeenCalled();
    });
  });

  describe('clearHighlights', () => {
    it('should send clearAllHighlights action', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn((tabId, message, callback) => {
        if ((message as { action?: string }).action === 'clearAllHighlights') {
          callback!({ success: true });
        }
      });

      await client.clearHighlights(1);
      expect(mockChromeAPI.tabs.sendMessage).toHaveBeenCalled();
    });

    it('should respect custom timeout on flashTable, unflashTable, and clearHighlights', async () => {
      mockChromeAPI.tabs.sendMessage = vi.fn(() => {
        // Never invoke callback so timeout triggers
      });

      await expect(client.flashTable(1, 'fp-a', 50)).rejects.toThrow('sendMessage timeout');
      await expect(client.unflashTable(1, 'fp-a', 50)).rejects.toThrow('sendMessage timeout');
      await expect(client.clearHighlights(1, 50)).rejects.toThrow('sendMessage timeout');
    });
  });
});
