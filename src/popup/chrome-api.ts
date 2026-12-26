/**
 * Chrome API wrapper with dependency injection for testability.
 * Provides abstractions over chrome.storage, chrome.tabs, and chrome.runtime.
 */

/**
 * Chrome storage interface for dependency injection
 */
export interface ChromeStorage {
  get(
    keys: string | string[] | null | Record<string, unknown>,
    callback: (result: Record<string, unknown>) => void
  ): void;
  set(items: Record<string, unknown>, callback?: () => void): void;
  remove(keys: string | string[], callback?: () => void): void;
  // Test helper methods (optional, only available in mocks)
  _clear?: () => void;
  _setData?: (data: Record<string, unknown>) => void;
  _getData?: () => Record<string, unknown>;
}

/**
 * Chrome tabs interface for dependency injection
 */
export interface ChromeTabs {
  query(query: { active: boolean; currentWindow: boolean }, callback: (tabs: chrome.tabs.Tab[]) => void): void;
  sendMessage(tabId: number, message: unknown, callback?: (response: unknown) => void): void;
}

/**
 * Chrome scripting interface for dependency injection
 */
export interface ChromeScripting {
  executeScript(
    injection: chrome.scripting.ScriptInjection<[string], any>,
    callback?: () => void
  ): void;
}

/**
 * Chrome runtime interface for dependency injection
 */
export interface ChromeRuntime {
  lastError: { message: string } | null;
  onMessage: chrome.events.Event<
    (
      message: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void
    ) => boolean | void
  >;
}

/**
 * Real Chrome API implementation.
 * Methods call chrome.* at invocation time (not construction time) so
 * module import succeeds in test environments before mocks are fully wired.
 */
class RealChromeStorage implements ChromeStorage {
  get(
    keys: string | string[] | null | Record<string, unknown>,
    callback: (result: Record<string, unknown>) => void
  ): void {
    chrome.storage.sync.get(keys, callback);
  }

  set(items: Record<string, unknown>, callback?: () => void): void {
    chrome.storage.sync.set(items, callback ?? (() => {}));
  }

  remove(keys: string | string[], callback?: () => void): void {
    chrome.storage.sync.remove(keys, callback ?? (() => {}));
  }
}

class RealChromeTabs implements ChromeTabs {
  query(
    query: { active: boolean; currentWindow: boolean },
    callback: (tabs: chrome.tabs.Tab[]) => void
  ): void {
    chrome.tabs.query(query, callback);
  }

  sendMessage(tabId: number, message: unknown, callback?: (response: unknown) => void): void {
    chrome.tabs.sendMessage(tabId, message, callback as (response: unknown) => void);
  }
}

class RealChromeScripting implements ChromeScripting {
  executeScript(
    injection: chrome.scripting.ScriptInjection<[string], any>,
    callback?: () => void
  ): void {
    chrome.scripting.executeScript(injection, () => {
      callback?.();
    });
  }
}

class RealChromeRuntime implements ChromeRuntime {
  get lastError() {
    const error = chrome.runtime.lastError;
    if (!error?.message) return null;
    // Chrome's LastError may have additional properties, but we only need message
    return { message: error.message };
  }

  get onMessage() {
    return chrome.runtime.onMessage;
  }
}

/**
 * Chrome API container for dependency injection
 */
export interface ChromeAPI {
  storage: ChromeStorage;
  tabs: ChromeTabs;
  scripting: ChromeScripting;
  runtime: ChromeRuntime;
}

/**
 * Default Chrome API implementation using real browser APIs
 */
export const defaultChromeAPI: ChromeAPI = {
  storage: new RealChromeStorage(),
  tabs: new RealChromeTabs(),
  scripting: new RealChromeScripting(),
  runtime: new RealChromeRuntime()
};

/**
 * Promisified storage operations
 */
export class StorageAPI {
  constructor(private chrome: ChromeAPI = defaultChromeAPI) {}

  get(keys: string | string[] | null): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      this.chrome.storage.get(keys, (result) => {
        if (this.chrome.runtime.lastError) {
          reject(new Error(this.chrome.runtime.lastError.message));
          return;
        }
        resolve(result ?? {});
      });
    });
  }

  set(items: Record<string, unknown>): Promise<void> {
    return new Promise((resolve, reject) => {
      this.chrome.storage.set(items, () => {
        if (this.chrome.runtime.lastError) {
          reject(new Error(this.chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  remove(keys: string | string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      this.chrome.storage.remove(keys, () => {
        if (this.chrome.runtime.lastError) {
          reject(new Error(this.chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  /**
   * Gets all stored items
   */
  getAll(): Promise<Record<string, unknown>> {
    return this.get(null);
  }
}

import { CONFIG } from './utils.js';

/**
 * Promisified tabs operations
 */
export class TabsAPI {
  constructor(private chrome: ChromeAPI = defaultChromeAPI) {}

  /**
   * Gets the active tab in the current window
   */
  getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
    return new Promise((resolve) => {
      this.chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0]);
      });
    });
  }

  /**
   * Sends a message to a tab with optional timeout
   */
  async sendMessage(
    tabId: number,
    message: unknown,
    timeout: number = CONFIG.SEND_MESSAGE_TIMEOUT
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        this.chrome.tabs.sendMessage(tabId, message, (response) => {
          if (timer) clearTimeout(timer);

          if (this.chrome.runtime.lastError) {
            reject(new Error(this.chrome.runtime.lastError.message));
          } else {
            resolve(response);
          }
        });
      } catch (err) {
        if (timer) clearTimeout(timer);
        reject(err);
      }

      if (timeout > 0) {
        timer = setTimeout(() => reject(new Error('sendMessage timeout')), timeout);
      }
    });
  }
}

/**
 * Promisified scripting operations
 */
export class ScriptingAPI {
  constructor(private chrome: ChromeAPI = defaultChromeAPI) {}

  /**
   * Injects a script file into a tab
   */
  injectScript(tabId: number, file: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.chrome.scripting.executeScript(
        { target: { tabId }, files: [file] },
        () => {
          if (this.chrome.runtime.lastError) {
            reject(new Error(this.chrome.runtime.lastError.message));
          } else {
            resolve();
          }
        }
      );
    });
  }
}

/**
 * Message types for content script communication
 */
export interface PingMessage {
  action: 'ping';
}

export interface ExtractOptions {
  includeHidden?: boolean;
  fillMergedCells?: boolean;
  dropEmptyColumns?: boolean;
  stitchSplitTables?: boolean;
  inferIconColumns?: boolean;
}

export interface ExtractTablesMessage {
  action: 'extractTables';
  options?: ExtractOptions;
}

export interface FlashTableMessage {
  action: 'flashTable';
  tableId: string;
}

export interface UnflashTableMessage {
  action: 'unflashTable';
  tableId: string;
}

export interface ClearHighlightsMessage {
  action: 'clearAllHighlights';
}

export type ContentScriptMessage =
  | PingMessage
  | ExtractTablesMessage
  | FlashTableMessage
  | UnflashTableMessage
  | ClearHighlightsMessage;

export interface ExtractTablesResponse {
  tables: unknown[];
}

/**
 * Content script communication helper
 */
export class ContentScriptClient {
  constructor(
    private tabs: TabsAPI,
    private scripting: ScriptingAPI
  ) {}

  /**
   * Checks if content script is loaded by sending a ping
   */
  async isContentScriptReady(tabId: number, timeout = 800): Promise<boolean> {
    try {
      await this.tabs.sendMessage(tabId, { action: 'ping' }, timeout);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Ensures content script is injected, returns true if ready
   */
  async ensureContentScriptInjected(
    tabId: number,
    scriptFile = 'content.js',
    pingTimeout = 800,
    injectionDelay = 300
  ): Promise<boolean> {
    // Try pinging first
    if (await this.isContentScriptReady(tabId, pingTimeout)) {
      return true;
    }

    // Inject the script
    try {
      await this.scripting.injectScript(tabId, scriptFile);
    } catch {
      // Ignore injection errors, we'll re-ping
    }

    // Wait for injection to complete
    await new Promise((resolve) => setTimeout(resolve, injectionDelay));

    // Ping again to verify
    return await this.isContentScriptReady(tabId, pingTimeout);
  }

  /**
   * Extracts tables from the content script
   */
  async extractTables(
    tabId: number,
    timeout: number = CONFIG.SEND_MESSAGE_TIMEOUT,
    options?: ExtractOptions
  ): Promise<ExtractTablesResponse> {
    const message: ExtractTablesMessage = options
      ? { action: 'extractTables', options }
      : { action: 'extractTables' };
    const response = await this.tabs.sendMessage(tabId, message, timeout);
    return response as ExtractTablesResponse;
  }

  /**
   * Flashes a table in the content page
   */
  async flashTable(
    tabId: number,
    tableId: string,
    timeout: number = CONFIG.SEND_MESSAGE_TIMEOUT
  ): Promise<void> {
    await this.tabs.sendMessage(tabId, { action: 'flashTable', tableId }, timeout);
  }

  /**
   * Unflashes a table in the content page
   */
  async unflashTable(
    tabId: number,
    tableId: string,
    timeout: number = CONFIG.SEND_MESSAGE_TIMEOUT
  ): Promise<void> {
    await this.tabs.sendMessage(tabId, { action: 'unflashTable', tableId }, timeout);
  }

  /**
   * Clears all highlights in the content page
   */
  async clearHighlights(
    tabId: number,
    timeout: number = CONFIG.SEND_MESSAGE_TIMEOUT
  ): Promise<void> {
    await this.tabs.sendMessage(tabId, { action: 'clearAllHighlights' }, timeout);
  }
}
