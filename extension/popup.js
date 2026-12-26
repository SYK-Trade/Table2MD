"use strict";
(() => {
  // src/popup/utils.ts
  function extractDomain(url) {
    if (!url || !/^https?:\/\//i.test(url)) {
      return "";
    }
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch {
      return "";
    }
  }
  function isValidTabUrl(url) {
    if (!url) return false;
    const lowerUrl = url.toLowerCase();
    const invalidPrefixes = ["chrome://", "chrome-extension://", "edge://", "about:"];
    return !invalidPrefixes.some((prefix) => lowerUrl.startsWith(prefix));
  }
  function urlMatchesPattern(url, pattern) {
    if (!pattern) return false;
    let urlObj;
    try {
      urlObj = new URL(url);
    } catch {
      return false;
    }
    const protocolRegex = /^([^:/?#]+):\/\//;
    const patternProtocolMatch = pattern.match(protocolRegex);
    const urlProtocolMatch = url.match(protocolRegex);
    const patternProtocol = patternProtocolMatch?.[1] ?? null;
    const urlProtocol = urlProtocolMatch?.[1] ?? null;
    const patternRest = patternProtocolMatch ? pattern.slice(patternProtocolMatch[0].length) : pattern;
    const urlRestRaw = urlProtocolMatch ? url.slice(urlProtocolMatch[0].length) : url;
    if (patternProtocol) {
      if (!urlProtocol) return false;
      const normalizedPatternProtocol = patternProtocol.toLowerCase();
      const normalizedUrlProtocol = urlProtocol.toLowerCase();
      if (normalizedPatternProtocol !== "*") {
        if (normalizedPatternProtocol === "http" || normalizedPatternProtocol === "https") {
          if (normalizedUrlProtocol !== "http" && normalizedUrlProtocol !== "https") {
            return false;
          }
        } else if (normalizedPatternProtocol !== normalizedUrlProtocol) {
          return false;
        }
      }
    }
    const hostOnlyPattern = !/[/?#]/.test(patternRest);
    const slashWildcardPattern = patternRest.endsWith("/*");
    const greedyTrailingWildcard = slashWildcardPattern || !/[/?#]/.test(patternRest) && patternRest.endsWith("*");
    if (slashWildcardPattern && urlObj.pathname === "/" && !urlObj.search && !urlObj.hash) {
      return false;
    }
    const patternToRegex = (value) => {
      let regex2 = "";
      let inQuery = false;
      let inFragment = false;
      let inHost = true;
      for (let i = 0; i < value.length; i += 1) {
        const char = value[i];
        const nextChar = value[i + 1];
        if (char === "/") {
          inHost = false;
          regex2 += "/";
          continue;
        }
        if (char === "?") {
          inQuery = true;
          inHost = false;
          regex2 += "\\?";
          continue;
        }
        if (char === "#") {
          inFragment = true;
          inHost = false;
          regex2 += "#";
          continue;
        }
        if (char === "*" && nextChar === "*") {
          regex2 += ".*";
          i += 1;
          continue;
        }
        if (char === "*") {
          const isLast = i === value.length - 1;
          if (inHost && nextChar === ".") {
            regex2 += "(?:[^/]+\\.)";
            i += 1;
            continue;
          }
          if (inQuery && !inFragment) {
            regex2 += "[^&]*";
          } else if (isLast && greedyTrailingWildcard) {
            regex2 += ".*";
          } else if (!greedyTrailingWildcard && inHost) {
            regex2 += "[^/]+";
          } else {
            regex2 += "[^/]+";
          }
          continue;
        }
        if (/[.+^${}()|[\]\\]/.test(char)) {
          regex2 += `\\${char}`;
        } else {
          regex2 += char;
        }
      }
      return new RegExp(`^${regex2}$`);
    };
    const regex = patternToRegex(patternRest);
    if (hostOnlyPattern) {
      return regex.test(urlObj.host);
    }
    const normalizedRest = `${urlObj.host}${urlObj.pathname}${urlObj.search}${urlObj.hash}`;
    if (regex.test(urlRestRaw)) return true;
    if (urlRestRaw !== normalizedRest && regex.test(normalizedRest)) return true;
    return false;
  }
  function parseUrlIntoSegments(url) {
    if (typeof url !== "string") {
      console.warn("parseUrlIntoSegments: url must be a string, got", typeof url);
      return [];
    }
    if (!url || url.trim() === "") {
      console.warn("parseUrlIntoSegments: url is empty or whitespace");
      return [];
    }
    let urlObj;
    try {
      urlObj = new URL(url);
    } catch (e) {
      console.warn("parseUrlIntoSegments: invalid URL format:", url, e);
      return [];
    }
    const segments = [];
    segments.push({ text: urlObj.protocol + "//", type: "protocol" });
    const portSuffix = urlObj.port ? `:${urlObj.port}` : "";
    const hostParts = urlObj.hostname.split(".").filter(Boolean);
    const isIPv6 = urlObj.hostname.includes(":");
    const isIPv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(urlObj.hostname);
    if (isIPv4 || isIPv6 || hostParts.length <= 2) {
      segments.push({ text: `${urlObj.host}/`, type: "host" });
    } else {
      const mainDomain = hostParts.slice(-2).join(".");
      hostParts.slice(0, -2).forEach((part) => {
        segments.push({ text: `${part}.`, type: "host" });
      });
      segments.push({ text: `${mainDomain}${portSuffix}/`, type: "host" });
    }
    const pathParts = urlObj.pathname.split("/").filter((p) => p);
    const pathnameEndsWithSlash = urlObj.pathname.endsWith("/");
    pathParts.forEach((part, i) => {
      const isLastPath = i === pathParts.length - 1;
      if (isLastPath && !pathnameEndsWithSlash) {
        segments.push({ text: part, type: "path" });
      } else {
        segments.push({ text: part + "/", type: "path" });
      }
    });
    if (urlObj.search) {
      segments.push({ text: urlObj.search, type: "query" });
    }
    if (urlObj.hash) {
      segments.push({ text: urlObj.hash, type: "query" });
    }
    return segments;
  }
  function buildPatternFromSegments(segments, wildcardIndices) {
    if (segments.length === 0) return "";
    const allWildcards = segments.every((_, idx) => wildcardIndices.has(idx));
    if (allWildcards) return "*";
    return segments.map((seg, idx) => {
      if (!wildcardIndices.has(idx)) {
        return seg.text;
      }
      const isLast = idx === segments.length - 1;
      if (seg.type === "protocol") {
        return "*://";
      }
      if (seg.text.endsWith("/") && !isLast) {
        return "*/";
      }
      if (seg.text.endsWith(".") && !isLast) {
        return "*.";
      }
      return "*";
    }).join("");
  }
  function escapeMarkdownCell(cell) {
    return String(cell).replace(/[\r\n\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
  }
  function padRow(row, colCount) {
    if (row.length >= colCount) return row.slice(0, colCount);
    return [...row, ...Array(colCount - row.length).fill("")];
  }
  function formatToMarkdown(tables, options) {
    let markdown = "";
    tables.forEach((table, index) => {
      if (index > 0) {
        markdown += "\n\n";
      }
      markdown += `## ${table.heading}

`;
      if (table.data.length > 0) {
        const useFirstRowAsHeader = options?.firstRowIsHeader ?? table.firstRowIsHeader ?? true;
        const colCount = Math.max(...table.data.map((row) => row.length), 0);
        let headerRow;
        let bodyStartIndex;
        if (useFirstRowAsHeader) {
          headerRow = padRow(
            table.data[0].map((cell) => escapeMarkdownCell(cell)),
            colCount
          );
          bodyStartIndex = 1;
        } else {
          headerRow = Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
          bodyStartIndex = 0;
        }
        markdown += `| ${headerRow.join(" | ")} |
`;
        markdown += `| ${headerRow.map(() => "---").join(" | ")} |
`;
        for (let i = bodyStartIndex; i < table.data.length; i++) {
          const row = padRow(
            table.data[i].map((cell) => escapeMarkdownCell(cell)),
            colCount
          );
          markdown += `| ${row.join(" | ")} |
`;
        }
      }
    });
    return markdown;
  }
  function escapeCsvField(value) {
    const cellText = String(value).trim();
    if (cellText.includes(",") || cellText.includes('"') || cellText.includes("\n") || cellText.includes("\r")) {
      return `"${cellText.replace(/"/g, '""')}"`;
    }
    return cellText;
  }
  function formatToCSV(tables, options) {
    return tables.map((table) => {
      const headingLine = escapeCsvField(table.heading);
      const useFirstRowAsHeader = options?.firstRowIsHeader ?? table.firstRowIsHeader ?? true;
      const colCount = table.data.length > 0 ? Math.max(...table.data.map((row) => row.length), 0) : 0;
      const bodyRows = table.data.map(
        (row) => row.map((cell) => escapeCsvField(cell)).join(",")
      );
      if (!useFirstRowAsHeader && colCount > 0) {
        const synthetic = Array.from(
          { length: colCount },
          (_, i) => escapeCsvField(`Column ${i + 1}`)
        ).join(",");
        return `${headingLine}
${synthetic}
${bodyRows.join("\n")}`;
      }
      return `${headingLine}
${bodyRows.join("\n")}`;
    });
  }
  function calculateDataSize(data) {
    if (Array.isArray(data)) {
      return data.reduce((total, str) => total + new Blob([str]).size, 0);
    }
    return new Blob([data]).size;
  }
  function formatFileSize(bytes) {
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    const kb = bytes / 1024;
    if (kb >= 1) return `${kb.toFixed(1)} KB`;
    return `${bytes} bytes`;
  }
  function sanitizeFilename(name, maxLength = 200) {
    return name.replace(/[<>:"/\\|?*]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, maxLength);
  }
  var STORAGE_KEYS = {
    PREFS: (domain) => `prefs_${domain}`,
    PREFS_ENABLED: (domain) => `prefsEnabled_${domain}`,
    PREFS_PREFIX: "prefs_",
    PREFS_ENABLED_PREFIX: "prefsEnabled_",
    PATTERN_PREFS: "patternPrefs"
  };
  function canPersistDomainSelection(extractedTableCount) {
    return extractedTableCount > 0;
  }
  var CONFIG = {
    PING_TIMEOUT: 800,
    INJECTION_DELAY: 300,
    SEND_MESSAGE_TIMEOUT: 2e3,
    FLASH_TIMEOUT: 1e3,
    MAX_FILENAME_LENGTH: 200
  };
  var MAX_SAVED_HEADING_LENGTH = 200;
  function isSavedTableRef(value) {
    if (typeof value !== "object" || value === null) return false;
    const rec = value;
    return typeof rec.id === "string" && typeof rec.heading === "string" && typeof rec.index === "number" && Number.isInteger(rec.index);
  }
  function headingKey(heading) {
    return heading.slice(0, MAX_SAVED_HEADING_LENGTH);
  }
  function toSavedTableRefs(selectedIds, currentTables) {
    const refs = [];
    currentTables.forEach((table, index) => {
      if (!selectedIds.has(table.id)) return;
      refs.push({
        id: table.id,
        heading: headingKey(table.heading),
        index
      });
    });
    return refs;
  }
  function resolveSavedTableIds(saved, currentTables) {
    const resolved = /* @__PURE__ */ new Set();
    if (!saved || saved.length === 0) return resolved;
    const currentIds = new Set(currentTables.map((t) => t.id));
    const headingToIndexes = /* @__PURE__ */ new Map();
    currentTables.forEach((table, index) => {
      const key = headingKey(table.heading ?? "");
      if (!key) return;
      const list = headingToIndexes.get(key);
      if (list) {
        list.push(index);
      } else {
        headingToIndexes.set(key, [index]);
      }
    });
    const claim = (index) => {
      if (index >= 0 && index < currentTables.length) {
        resolved.add(currentTables[index].id);
      }
    };
    for (const id of saved) {
      if (typeof id === "number" && Number.isInteger(id)) {
        claim(id);
        continue;
      }
      if (typeof id === "string") {
        if (id.length > 0 && currentIds.has(id)) {
          resolved.add(id);
        }
        continue;
      }
      if (!isSavedTableRef(id)) continue;
      if (id.id && currentIds.has(id.id)) {
        resolved.add(id.id);
        continue;
      }
      const headingHits = id.heading ? headingToIndexes.get(headingKey(id.heading)) : void 0;
      if (headingHits && headingHits.length === 1) {
        claim(headingHits[0]);
        continue;
      }
      claim(id.index);
    }
    return resolved;
  }
  function mergePreferenceSources(domainPrefs, patternSource, currentTables) {
    const patternList = Array.from(patternSource.ids);
    if (domainPrefs === null && !patternSource.matched) {
      return null;
    }
    const merged = /* @__PURE__ */ new Set();
    for (const id of resolveSavedTableIds(domainPrefs, currentTables)) {
      merged.add(id);
    }
    for (const id of resolveSavedTableIds(patternList, currentTables)) {
      merged.add(id);
    }
    return merged;
  }
  function matchPatternPreferences(url, patternPrefs) {
    const tables = /* @__PURE__ */ new Set();
    let matched = false;
    for (const pref of patternPrefs) {
      if (urlMatchesPattern(url, pref.pattern)) {
        matched = true;
        pref.tables.forEach((id) => tables.add(id));
      }
    }
    return { matched, tables };
  }

  // src/popup/chrome-api.ts
  var RealChromeStorage = class {
    get(keys, callback) {
      chrome.storage.sync.get(keys, callback);
    }
    set(items, callback) {
      chrome.storage.sync.set(items, callback ?? (() => {
      }));
    }
    remove(keys, callback) {
      chrome.storage.sync.remove(keys, callback ?? (() => {
      }));
    }
  };
  var RealChromeTabs = class {
    query(query, callback) {
      chrome.tabs.query(query, callback);
    }
    sendMessage(tabId, message, callback) {
      chrome.tabs.sendMessage(tabId, message, callback);
    }
  };
  var RealChromeScripting = class {
    executeScript(injection, callback) {
      chrome.scripting.executeScript(injection, () => {
        callback?.();
      });
    }
  };
  var RealChromeRuntime = class {
    get lastError() {
      const error = chrome.runtime.lastError;
      if (!error?.message) return null;
      return { message: error.message };
    }
    get onMessage() {
      return chrome.runtime.onMessage;
    }
  };
  var defaultChromeAPI = {
    storage: new RealChromeStorage(),
    tabs: new RealChromeTabs(),
    scripting: new RealChromeScripting(),
    runtime: new RealChromeRuntime()
  };
  var StorageAPI = class {
    constructor(chrome2 = defaultChromeAPI) {
      this.chrome = chrome2;
    }
    get(keys) {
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
    set(items) {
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
    remove(keys) {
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
    getAll() {
      return this.get(null);
    }
  };
  var TabsAPI = class {
    constructor(chrome2 = defaultChromeAPI) {
      this.chrome = chrome2;
    }
    /**
     * Gets the active tab in the current window
     */
    getActiveTab() {
      return new Promise((resolve) => {
        this.chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          resolve(tabs[0]);
        });
      });
    }
    /**
     * Sends a message to a tab with optional timeout
     */
    async sendMessage(tabId, message, timeout = CONFIG.SEND_MESSAGE_TIMEOUT) {
      return new Promise((resolve, reject) => {
        let timer;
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
          timer = setTimeout(() => reject(new Error("sendMessage timeout")), timeout);
        }
      });
    }
  };
  var ScriptingAPI = class {
    constructor(chrome2 = defaultChromeAPI) {
      this.chrome = chrome2;
    }
    /**
     * Injects a script file into a tab
     */
    injectScript(tabId, file) {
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
  };
  var ContentScriptClient = class {
    constructor(tabs, scripting) {
      this.tabs = tabs;
      this.scripting = scripting;
    }
    /**
     * Checks if content script is loaded by sending a ping
     */
    async isContentScriptReady(tabId, timeout = 800) {
      try {
        await this.tabs.sendMessage(tabId, { action: "ping" }, timeout);
        return true;
      } catch {
        return false;
      }
    }
    /**
     * Ensures content script is injected, returns true if ready
     */
    async ensureContentScriptInjected(tabId, scriptFile = "content.js", pingTimeout = 800, injectionDelay = 300) {
      if (await this.isContentScriptReady(tabId, pingTimeout)) {
        return true;
      }
      try {
        await this.scripting.injectScript(tabId, scriptFile);
      } catch {
      }
      await new Promise((resolve) => setTimeout(resolve, injectionDelay));
      return await this.isContentScriptReady(tabId, pingTimeout);
    }
    /**
     * Extracts tables from the content script
     */
    async extractTables(tabId, timeout = CONFIG.SEND_MESSAGE_TIMEOUT, options) {
      const message = options ? { action: "extractTables", options } : { action: "extractTables" };
      const response = await this.tabs.sendMessage(tabId, message, timeout);
      return response;
    }
    /**
     * Flashes a table in the content page
     */
    async flashTable(tabId, tableId, timeout = CONFIG.SEND_MESSAGE_TIMEOUT) {
      await this.tabs.sendMessage(tabId, { action: "flashTable", tableId }, timeout);
    }
    /**
     * Unflashes a table in the content page
     */
    async unflashTable(tabId, tableId, timeout = CONFIG.SEND_MESSAGE_TIMEOUT) {
      await this.tabs.sendMessage(tabId, { action: "unflashTable", tableId }, timeout);
    }
    /**
     * Clears all highlights in the content page
     */
    async clearHighlights(tabId, timeout = CONFIG.SEND_MESSAGE_TIMEOUT) {
      await this.tabs.sendMessage(tabId, { action: "clearAllHighlights" }, timeout);
    }
  };

  // src/popup/xlsx.ts
  var EXCEL_MAX_SHEET_NAME_LENGTH = 31;
  var MIN_COL_WIDTH = 10;
  var MAX_COL_WIDTH = 48;
  var COLOR_HEADER_FILL = "FFE4E4E7";
  var COLOR_HEADER_TEXT = "FF09090B";
  var COLOR_BODY_TEXT = "FF18181B";
  var COLOR_STRIPE_FILL = "FFEEF2F6";
  var COLOR_BORDER = "FFE2E8F0";
  var COLOR_HEADER_BORDER_BOTTOM = "FFCBD5E1";
  var STYLE_HEADER = 1;
  var STYLE_BODY_EVEN = 2;
  var STYLE_BODY_ODD = 3;
  var ZIP_DOS_DATE = 2025 - 1980 << 9 | 1 << 5 | 1;
  var ZIP_DOS_TIME = 0;
  var textEncoder = new TextEncoder();
  var crc32Table = null;
  function getCrc32Table() {
    if (crc32Table) return crc32Table;
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    crc32Table = table;
    return table;
  }
  function crc32(data) {
    const table = getCrc32Table();
    let crc = 4294967295;
    for (let i = 0; i < data.length; i++) {
      crc = table[(crc ^ data[i]) & 255] ^ crc >>> 8;
    }
    return (crc ^ 4294967295) >>> 0;
  }
  function buildZipArchive(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of entries) {
      const nameBytes = textEncoder.encode(entry.name);
      const data = entry.data;
      const checksum = crc32(data);
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 67324752, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 2048, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(10, ZIP_DOS_TIME, true);
      localView.setUint16(12, ZIP_DOS_DATE, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, data.length, true);
      localView.setUint32(22, data.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);
      localParts.push(localHeader, data);
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(centralHeader.buffer);
      centralView.setUint32(0, 33639248, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 2048, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint16(12, ZIP_DOS_TIME, true);
      centralView.setUint16(14, ZIP_DOS_DATE, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, data.length, true);
      centralView.setUint32(24, data.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);
      centralParts.push(centralHeader);
      offset += localHeader.length + data.length;
    }
    const centralDirOffset = offset;
    let centralDirSize = 0;
    for (const part of centralParts) {
      centralDirSize += part.length;
    }
    const eocd = new Uint8Array(22);
    const eocdView = new DataView(eocd.buffer);
    eocdView.setUint32(0, 101010256, true);
    eocdView.setUint16(4, 0, true);
    eocdView.setUint16(6, 0, true);
    eocdView.setUint16(8, entries.length, true);
    eocdView.setUint16(10, entries.length, true);
    eocdView.setUint32(12, centralDirSize, true);
    eocdView.setUint32(16, centralDirOffset, true);
    eocdView.setUint16(20, 0, true);
    const totalSize = offset + centralDirSize + eocd.length;
    const output = new Uint8Array(totalSize);
    let cursor = 0;
    for (const part of localParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    for (const part of centralParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    output.set(eocd, cursor);
    return output;
  }
  function escapeXml(value) {
    return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }
  function colIndexToLetter(index) {
    let n = index + 1;
    let result = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      result = String.fromCharCode(65 + rem) + result;
      n = Math.floor((n - 1) / 26);
    }
    return result;
  }
  function sanitizeSheetName(rawName, usedLowerNames, fallbackIndex) {
    let cleaned = (rawName || "").replace(/[\x00-\x1F\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "");
    if (!cleaned) {
      cleaned = `Table ${fallbackIndex}`;
    }
    let base = cleaned.slice(0, EXCEL_MAX_SHEET_NAME_LENGTH).replace(/'+$/g, "").trim();
    if (!base) {
      base = `Table ${fallbackIndex}`;
    }
    let candidate = base;
    let suffixNum = 2;
    while (usedLowerNames.has(candidate.toLowerCase())) {
      const suffix = ` (${suffixNum})`;
      const maxBaseLen = EXCEL_MAX_SHEET_NAME_LENGTH - suffix.length;
      const trimmedBase = base.slice(0, maxBaseLen).trimEnd().replace(/'+$/g, "");
      candidate = `${trimmedBase || "Table"}${suffix}`;
      suffixNum += 1;
    }
    usedLowerNames.add(candidate.toLowerCase());
    return candidate;
  }
  function computeRowBands(rowCount, bodyStartRow, merges = []) {
    const bands = new Array(rowCount).fill(-1);
    const clampedStart = Math.max(0, Math.min(bodyStartRow, rowCount));
    const col0Spans = [];
    for (const merge of merges) {
      if (merge.s.c !== 0) continue;
      if (merge.e.r < clampedStart || merge.s.r >= rowCount) continue;
      const start = Math.max(clampedStart, merge.s.r);
      const end = Math.min(rowCount - 1, merge.e.r);
      if (end > start) {
        col0Spans.push({ start, end });
      }
    }
    let r = clampedStart;
    let band = 0;
    while (r < rowCount) {
      let groupEnd = r;
      let expanded = true;
      while (expanded) {
        expanded = false;
        for (const span of col0Spans) {
          if (span.start <= groupEnd && span.end > groupEnd) {
            groupEnd = span.end;
            expanded = true;
          }
        }
      }
      for (let i = r; i <= groupEnd; i++) {
        bands[i] = band;
      }
      band = band === 0 ? 1 : 0;
      r = groupEnd + 1;
    }
    return bands;
  }
  function filterValidMerges(merges, rowCount, colCount, bodyStartRow) {
    if (merges.length === 0 || rowCount === 0 || colCount === 0) return [];
    const claimed = /* @__PURE__ */ new Set();
    const valid = [];
    for (const merge of merges) {
      const sr = Math.max(0, merge.s.r);
      const er = Math.min(rowCount - 1, merge.e.r);
      const sc = Math.max(0, merge.s.c);
      const ec = Math.min(colCount - 1, merge.e.c);
      if (sr > er || sc > ec) continue;
      if (sr === er && sc === ec) continue;
      if (sr < bodyStartRow && er >= bodyStartRow) continue;
      let overlaps = false;
      for (let r = sr; r <= er && !overlaps; r++) {
        for (let c = sc; c <= ec; c++) {
          if (claimed.has(`${r}:${c}`)) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) continue;
      for (let r = sr; r <= er; r++) {
        for (let c = sc; c <= ec; c++) {
          claimed.add(`${r}:${c}`);
        }
      }
      valid.push({ s: { r: sr, c: sc }, e: { r: er, c: ec } });
    }
    return valid;
  }
  function computeColumnWidths(rows, colCount, mergesToEmit) {
    const multiColOrigins = /* @__PURE__ */ new Set();
    for (const merge of mergesToEmit) {
      if (merge.e.c > merge.s.c) {
        multiColOrigins.add(`${merge.s.r}:${merge.s.c}`);
      }
    }
    const widths = new Array(colCount).fill(MIN_COL_WIDTH);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < colCount; c++) {
        if (multiColOrigins.has(`${r}:${c}`)) continue;
        const val = row[c] ?? "";
        if (!val) continue;
        const longestLine = val.split(/\r?\n/).reduce((max, line) => Math.max(max, line.length), 0);
        const suggested = Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, longestLine + 3));
        if (suggested > widths[c]) {
          widths[c] = suggested;
        }
      }
    }
    return widths;
  }
  function buildStylesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><color rgb="' + COLOR_BODY_TEXT + '"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="' + COLOR_HEADER_TEXT + '"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="' + COLOR_HEADER_FILL + '"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="' + COLOR_STRIPE_FILL + '"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="' + COLOR_BORDER + '"/></left><right style="thin"><color rgb="' + COLOR_BORDER + '"/></right><top style="thin"><color rgb="' + COLOR_BORDER + '"/></top><bottom style="thin"><color rgb="' + COLOR_BORDER + '"/></bottom><diagonal/></border><border><left style="thin"><color rgb="' + COLOR_BORDER + '"/></left><right style="thin"><color rgb="' + COLOR_BORDER + '"/></right><top style="thin"><color rgb="' + COLOR_BORDER + '"/></top><bottom style="thin"><color rgb="' + COLOR_HEADER_BORDER_BOTTOM + '"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  function buildWorksheetXml(table, options) {
    const rows = table.data;
    const rowCount = rows.length;
    const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (rowCount === 0 || colCount === 0) {
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1"/><sheetData/></worksheet>';
    }
    const hasHeader = options?.firstRowIsHeader !== void 0 ? options.firstRowIsHeader : table.firstRowIsHeader !== false;
    const bodyStartRow = hasHeader ? 1 : 0;
    const rawMerges = table.merges ?? [];
    const rowBands = computeRowBands(rowCount, bodyStartRow, rawMerges);
    const mergesToEmit = options?.fillMergedCells ? [] : filterValidMerges(rawMerges, rowCount, colCount, bodyStartRow);
    const colLetters = [];
    for (let c = 0; c < colCount; c++) {
      colLetters.push(colIndexToLetter(c));
    }
    const dimensionRef = `A1:${colLetters[colCount - 1]}${rowCount}`;
    const sheetViewsXml = hasHeader && rowCount > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : "";
    const widths = computeColumnWidths(rows, colCount, mergesToEmit);
    const colsXml = "<cols>" + widths.map(
      (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
    ).join("") + "</cols>";
    const rowXmlParts = [];
    for (let r = 0; r < rowCount; r++) {
      const row = rows[r];
      const band = rowBands[r];
      const styleId = band === -1 ? STYLE_HEADER : band === 1 ? STYLE_BODY_ODD : STYLE_BODY_EVEN;
      const excelRow = r + 1;
      const cellParts = [];
      for (let c = 0; c < colCount; c++) {
        const ref = `${colLetters[c]}${excelRow}`;
        const val = row[c] ?? "";
        if (val.length === 0) {
          cellParts.push(`<c r="${ref}" s="${styleId}"/>`);
        } else {
          cellParts.push(
            `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`
          );
        }
      }
      rowXmlParts.push(`<row r="${excelRow}">${cellParts.join("")}</row>`);
    }
    const mergeCellsXml = mergesToEmit.length > 0 ? `<mergeCells count="${mergesToEmit.length}">` + mergesToEmit.map(
      (m) => `<mergeCell ref="${colLetters[m.s.c]}${m.s.r + 1}:${colLetters[m.e.c]}${m.e.r + 1}"/>`
    ).join("") + "</mergeCells>" : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dimensionRef}"/>` + sheetViewsXml + colsXml + `<sheetData>${rowXmlParts.join("")}</sheetData>` + mergeCellsXml + "</worksheet>";
  }
  function buildXlsx(tables, options) {
    const effectiveTables = tables.length > 0 ? tables : [{ id: "empty", heading: "Sheet1", data: [] }];
    const usedNames = /* @__PURE__ */ new Set();
    const sheetEntries = effectiveTables.map((table, idx) => {
      const sheetId = idx + 1;
      return {
        name: sanitizeSheetName(table.heading, usedNames, sheetId),
        sheetId,
        rId: `rId${sheetId}`,
        xml: buildWorksheetXml(table, options)
      };
    });
    const stylesRelId = `rId${sheetEntries.length + 1}`;
    const contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheetEntries.map(
      (s) => `<Override PartName="/xl/worksheets/sheet${s.sheetId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join("") + "</Types>";
    const rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetEntries.map(
      (s) => `<sheet name="${escapeXml(s.name)}" sheetId="${s.sheetId}" r:id="${s.rId}"/>`
    ).join("") + "</sheets></workbook>";
    const workbookRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheetEntries.map(
      (s) => `<Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.sheetId}.xml"/>`
    ).join("") + `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const entries = [
      { name: "[Content_Types].xml", data: textEncoder.encode(contentTypesXml) },
      { name: "_rels/.rels", data: textEncoder.encode(rootRelsXml) },
      { name: "xl/workbook.xml", data: textEncoder.encode(workbookXml) },
      { name: "xl/_rels/workbook.xml.rels", data: textEncoder.encode(workbookRelsXml) },
      { name: "xl/styles.xml", data: textEncoder.encode(buildStylesXml()) },
      ...sheetEntries.map((s) => ({
        name: `xl/worksheets/sheet${s.sheetId}.xml`,
        data: textEncoder.encode(s.xml)
      }))
    ];
    return buildZipArchive(entries);
  }

  // src/popup/popup.ts
  var storageApi = new StorageAPI(defaultChromeAPI);
  var tabsApi = new TabsAPI(defaultChromeAPI);
  var scriptingApi = new ScriptingAPI(defaultChromeAPI);
  var contentScriptClient = new ContentScriptClient(tabsApi, scriptingApi);
  var extractedTables = [];
  var pageTitle = "";
  var selectedTables = /* @__PURE__ */ new Set();
  var currentDomain = "";
  var currentTabUrl = "";
  var headerMode = "auto";
  var consecutiveHighlightFailures = 0;
  var highlightFailureNotificationShown = false;
  var togglePatternBtnHandler = null;
  var resetPatternBtnHandler = null;
  var savePatternBtnHandler = null;
  function getElementById(id) {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Required element #${id} not found in DOM`);
    }
    return el;
  }
  function getElementByIdTyped(id) {
    const el = getElementById(id);
    return el;
  }
  function showNotification(message, type = "info", duration = 3e3) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    const icons = {
      info: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
      success: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>',
      error: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>'
    };
    const iconDiv = document.createElement("div");
    iconDiv.className = "toast-icon";
    iconDiv.innerHTML = icons[type] || icons.info;
    const messageDiv = document.createElement("div");
    messageDiv.className = "toast-message";
    messageDiv.textContent = message;
    const removeBtn = document.createElement("button");
    removeBtn.className = "toast-remove";
    removeBtn.textContent = "\xD7";
    toast.appendChild(iconDiv);
    toast.appendChild(messageDiv);
    toast.appendChild(removeBtn);
    const removeBtnEl = toast.querySelector(".toast-remove");
    removeBtnEl.addEventListener("click", () => {
      toast.remove();
    });
    container.appendChild(toast);
    setTimeout(() => {
      if (toast.parentElement) {
        toast.remove();
      }
    }, duration);
  }
  function showConfirmDialog(message) {
    return new Promise((resolve) => {
      const dialog = getElementById("confirmDialog");
      const messageEl = getElementById("confirmMessage");
      const okBtn = getElementByIdTyped("confirmOk");
      const cancelBtn = getElementByIdTyped("confirmCancel");
      messageEl.textContent = message;
      dialog.classList.add("visible");
      const cleanup = () => {
        dialog.classList.remove("visible");
        okBtn.removeEventListener("click", onOk);
        cancelBtn.removeEventListener("click", onCancel);
        dialog.removeEventListener("click", onBackdrop);
      };
      const onOk = () => {
        cleanup();
        resolve(true);
      };
      const onCancel = () => {
        cleanup();
        resolve(false);
      };
      const onBackdrop = (e) => {
        if (e.target === dialog) {
          onCancel();
        }
      };
      okBtn.addEventListener("click", onOk);
      cancelBtn.addEventListener("click", onCancel);
      dialog.addEventListener("click", onBackdrop);
    });
  }
  async function savePreferences(domain, selectedIds) {
    if (!domain) return;
    await storageApi.set({
      [STORAGE_KEYS.PREFS(domain)]: toSavedTableRefs(selectedIds, extractedTables)
    });
  }
  async function loadPreferences(domain) {
    if (!domain) return null;
    const key = STORAGE_KEYS.PREFS(domain);
    const result = await storageApi.get(key);
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      return result[key] || [];
    }
    return null;
  }
  async function clearPreferences(domain) {
    if (!domain) return;
    await storageApi.remove([
      STORAGE_KEYS.PREFS(domain),
      STORAGE_KEYS.PREFS_ENABLED(domain)
    ]);
  }
  async function clearAllPreferences() {
    const result = await storageApi.getAll();
    const keysToRemove = Object.keys(result).filter(
      (key) => key.startsWith(STORAGE_KEYS.PREFS_PREFIX) || key.startsWith(STORAGE_KEYS.PREFS_ENABLED_PREFIX)
    );
    if (keysToRemove.length > 0) {
      await storageApi.remove(keysToRemove);
    }
    await clearAllPatternPreferences();
  }
  async function savePrefsEnabled(domain, enabled) {
    if (!domain) return;
    await storageApi.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: enabled });
  }
  async function loadPrefsEnabled(domain) {
    if (!domain) return false;
    const key = STORAGE_KEYS.PREFS_ENABLED(domain);
    const result = await storageApi.get(key);
    return result[key] === void 0 ? true : Boolean(result[key]);
  }
  async function loadAllPatternPreferences() {
    const result = await storageApi.get(STORAGE_KEYS.PATTERN_PREFS);
    return result[STORAGE_KEYS.PATTERN_PREFS] || [];
  }
  async function savePatternPreferences(pattern, domain, tableIds) {
    const allPrefs = await loadAllPatternPreferences();
    const existingIndex = allPrefs.findIndex((p) => p.pattern === pattern);
    const prefData = {
      id: existingIndex >= 0 ? allPrefs[existingIndex].id : `pattern_${Date.now()}`,
      pattern,
      domain,
      createdAt: existingIndex >= 0 ? allPrefs[existingIndex].createdAt : Date.now(),
      tables: toSavedTableRefs(tableIds, extractedTables)
    };
    if (existingIndex >= 0) {
      allPrefs[existingIndex] = prefData;
    } else {
      allPrefs.push(prefData);
    }
    await storageApi.set({ [STORAGE_KEYS.PATTERN_PREFS]: allPrefs });
  }
  async function deletePatternPreferences(pattern) {
    const allPrefs = await loadAllPatternPreferences();
    const filtered = allPrefs.filter((p) => p.pattern !== pattern);
    await storageApi.set({ [STORAGE_KEYS.PATTERN_PREFS]: filtered });
  }
  async function clearAllPatternPreferences() {
    await storageApi.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
  }
  var currentUrlSegments = [];
  var wildcardSegments = /* @__PURE__ */ new Set();
  function setupPatternBuilder(currentUrl) {
    if (typeof currentUrl !== "string" || !currentUrl.trim()) {
      console.warn("setupPatternBuilder: invalid currentUrl provided");
      currentUrlSegments = [];
      wildcardSegments.clear();
      renderUrlSegments();
      updatePatternDisplay();
      return;
    }
    currentUrlSegments = parseUrlIntoSegments(currentUrl);
    wildcardSegments.clear();
    renderUrlSegments();
    updatePatternDisplay();
  }
  function renderUrlSegments() {
    const container = getElementById("urlSegments");
    container.innerHTML = "";
    currentUrlSegments.forEach((segment, index) => {
      const span = document.createElement("span");
      span.className = "url-segment";
      span.textContent = segment.text;
      if (wildcardSegments.has(index)) {
        span.classList.add("wildcard");
      }
      span.addEventListener("click", () => {
        if (wildcardSegments.has(index)) {
          wildcardSegments.delete(index);
        } else {
          wildcardSegments.add(index);
        }
        renderUrlSegments();
        updatePatternDisplay();
      });
      container.appendChild(span);
    });
  }
  function updatePatternDisplay() {
    const display = getElementById("patternDisplay");
    const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
    display.textContent = pattern || currentUrlSegments.map((s) => s.text).join("");
  }
  function resetPattern() {
    wildcardSegments.clear();
    renderUrlSegments();
    updatePatternDisplay();
  }
  async function saveCurrentPattern() {
    const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
    if (wildcardSegments.size === 0) {
      showNotification("Please select at least one segment to wildcard.", "warning");
      return;
    }
    try {
      await savePatternPreferences(pattern, currentDomain, selectedTables);
      showNotification(`Pattern saved: ${pattern}`, "success");
    } catch (error) {
      const message = error.message || "Could not save pattern.";
      showNotification(`Could not save pattern: ${message}`, "error");
    }
  }
  function showPreferencesPanel() {
    const panel = getElementById("preferencesPanel");
    panel.classList.add("visible");
    loadPreferencesList();
  }
  function hidePreferencesPanel() {
    const panel = getElementById("preferencesPanel");
    panel.classList.remove("visible");
  }
  async function loadPreferencesList() {
    const domainList = getElementById("domainPrefsList");
    const patternList = getElementById("patternPrefsList");
    let allStorage;
    try {
      allStorage = await storageApi.getAll();
    } catch (error) {
      const message = error.message || "Could not load preferences.";
      showNotification(`Could not load preferences: ${message}`, "error");
      return;
    }
    const domainPrefs = {};
    Object.keys(allStorage).forEach((key) => {
      if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX)) {
        const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, "");
        domainPrefs[domain] = allStorage[key];
      }
    });
    const patternPrefs = allStorage[STORAGE_KEYS.PATTERN_PREFS] || [];
    const domains = Object.keys(domainPrefs);
    if (domains.length === 0) {
      domainList.textContent = "";
      const noPrefs = document.createElement("p");
      noPrefs.className = "no-prefs";
      noPrefs.textContent = "No domain preferences found.";
      domainList.appendChild(noPrefs);
    } else {
      domainList.textContent = "";
      domains.forEach((domain) => {
        const count = domainPrefs[domain].length;
        const enabledKey = STORAGE_KEYS.PREFS_ENABLED(domain);
        const isEnabled = allStorage[enabledKey] === void 0 ? true : Boolean(allStorage[enabledKey]);
        const item = document.createElement("div");
        item.className = isEnabled ? "preference-item" : "preference-item preference-item--disabled";
        const toggleLabel = document.createElement("label");
        toggleLabel.className = "checkbox-label pref-toggle-label";
        toggleLabel.title = isEnabled ? "Disable saved preferences for this domain" : "Enable saved preferences for this domain";
        const toggleInput = document.createElement("input");
        toggleInput.type = "checkbox";
        toggleInput.checked = isEnabled;
        toggleInput.setAttribute("aria-label", `Enable preferences for ${domain}`);
        const toggleCheckmark = document.createElement("span");
        toggleCheckmark.className = "checkmark";
        toggleInput.addEventListener("change", async () => {
          const nextEnabled = toggleInput.checked;
          try {
            await savePrefsEnabled(domain, nextEnabled);
            item.classList.toggle("preference-item--disabled", !nextEnabled);
            toggleLabel.title = nextEnabled ? "Disable saved preferences for this domain" : "Enable saved preferences for this domain";
          } catch (error) {
            toggleInput.checked = !nextEnabled;
            const message = error.message || "Could not update preference.";
            showNotification(`Could not update preference: ${message}`, "error");
          }
        });
        toggleLabel.appendChild(toggleInput);
        toggleLabel.appendChild(toggleCheckmark);
        const domainSpan = document.createElement("span");
        domainSpan.className = "domain-name";
        domainSpan.textContent = domain;
        const countSpan = document.createElement("span");
        countSpan.className = "prefs-count";
        countSpan.textContent = `${count} table(s)`;
        const clearBtn = document.createElement("button");
        clearBtn.className = "clear-pref-btn";
        clearBtn.dataset.type = "domain";
        clearBtn.dataset.domain = domain;
        clearBtn.textContent = "Clear";
        item.appendChild(toggleLabel);
        item.appendChild(domainSpan);
        item.appendChild(countSpan);
        item.appendChild(clearBtn);
        domainList.appendChild(item);
      });
    }
    if (patternPrefs.length === 0) {
      patternList.textContent = "";
      const noPrefs = document.createElement("p");
      noPrefs.className = "no-prefs";
      noPrefs.textContent = "No pattern preferences found.";
      patternList.appendChild(noPrefs);
    } else {
      patternList.textContent = "";
      patternPrefs.forEach((pref) => {
        const item = document.createElement("div");
        item.className = "pattern-pref-item";
        const patternDiv = document.createElement("div");
        patternDiv.className = "pattern-pref-pattern";
        patternDiv.textContent = pref.pattern;
        const metaDiv = document.createElement("div");
        metaDiv.className = "pattern-pref-meta";
        const domainSpan = document.createElement("span");
        domainSpan.textContent = pref.domain;
        const countSpan = document.createElement("span");
        countSpan.className = "prefs-count";
        countSpan.textContent = `${pref.tables.length} table(s)`;
        const deleteBtn = document.createElement("button");
        deleteBtn.className = "clear-pref-btn";
        deleteBtn.dataset.type = "pattern";
        deleteBtn.dataset.pattern = pref.pattern;
        deleteBtn.textContent = "Delete";
        metaDiv.appendChild(domainSpan);
        metaDiv.appendChild(countSpan);
        metaDiv.appendChild(deleteBtn);
        item.appendChild(patternDiv);
        item.appendChild(metaDiv);
        patternList.appendChild(item);
      });
    }
    document.querySelectorAll(".clear-pref-btn").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        const target = e.currentTarget;
        const type = target.dataset.type;
        try {
          if (type === "domain") {
            await clearPreferences(target.dataset.domain);
          } else {
            await deletePatternPreferences(target.dataset.pattern);
          }
          await loadPreferencesList();
        } catch (error) {
          const message = error.message || "Could not clear preference.";
          showNotification(`Could not clear preference: ${message}`, "error");
        }
      });
    });
  }
  function getExtractOptions() {
    const dropEmptyColumns = document.getElementById("dropEmptyColumnsCheckbox")?.checked ?? false;
    const fillMergedCells = document.getElementById("fillMergedCellsCheckbox")?.checked ?? false;
    const includeHidden = document.getElementById("includeHiddenCheckbox")?.checked ?? false;
    return {
      dropEmptyColumns,
      fillMergedCells,
      includeHidden,
      stitchSplitTables: true
    };
  }
  function getMarkdownFormatOptions() {
    if (headerMode === "always") return { firstRowIsHeader: true };
    if (headerMode === "never") return { firstRowIsHeader: false };
    return void 0;
  }
  function downloadFile(format) {
    if (selectedTables.size === 0) {
      return;
    }
    const selectedTablesData = extractedTables.filter((table) => selectedTables.has(table.id));
    const sanitizedName = sanitizeFilename(pageTitle, CONFIG.MAX_FILENAME_LENGTH);
    let blob;
    let extension;
    if (format === "markdown") {
      const content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
      blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
      extension = "md";
    } else if (format === "csv") {
      const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
      const content = "\uFEFF" + csvTables.join("\n\n");
      blob = new Blob([content], { type: "text/csv;charset=utf-8" });
      extension = "csv";
    } else {
      const extractOpts = getExtractOptions();
      const bytes = buildXlsx(selectedTablesData, {
        ...getMarkdownFormatOptions(),
        fillMergedCells: extractOpts.fillMergedCells
      });
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      );
      blob = new Blob([arrayBuffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });
      extension = "xlsx";
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sanitizedName}.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  async function copyToClipboard(format) {
    if (selectedTables.size === 0) return;
    const selectedTablesData = extractedTables.filter(
      (table) => selectedTables.has(table.id)
    );
    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard API not supported");
      }
      let dataSize;
      let content;
      if (format === "markdown") {
        content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
        dataSize = calculateDataSize(content);
      } else {
        const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
        content = csvTables.join("\n\n");
        dataSize = calculateDataSize(content);
      }
      if (dataSize > 1024 * 1024) {
        const confirmed = await showConfirmDialog(
          `The selected tables contain approximately ${formatFileSize(dataSize)} of data. This may take a moment to copy. Continue?`
        );
        if (!confirmed) return;
      }
      await navigator.clipboard.writeText(content);
      const tableCount = selectedTablesData.length;
      const formatName = format === "markdown" ? "Markdown" : "CSV";
      const message = `Copied ${tableCount} table${tableCount !== 1 ? "s" : ""} as ${formatName} to clipboard`;
      showNotification(message, "success");
      announceToScreenReader(message);
      setCopyButtonCopiedState();
    } catch (error) {
      let errorMessage = "Could not copy to clipboard. Please try again.";
      if (error instanceof Error) {
        if (error.name === "NotAllowedError" || error.message.includes("Permission")) {
          errorMessage = "Could not copy to clipboard. The browser denied access. Please check clipboard permissions.";
        } else if (error.message.includes("Clipboard API not supported")) {
          errorMessage = "Copy to clipboard is not supported in this browser.";
        }
      }
      showNotification(errorMessage, "error");
      announceToScreenReader(`Copy failed: ${errorMessage}`);
      console.error("Clipboard error:", error);
    }
  }
  function toggleCopyDropdown() {
    const dropdown = getElementById("copyDropdown");
    const copyBtn = getElementByIdTyped("copyBtn");
    const isVisible = dropdown.classList.contains("visible");
    if (isVisible) {
      dropdown.classList.remove("visible");
      copyBtn.setAttribute("aria-expanded", "false");
    } else {
      dropdown.classList.add("visible");
      copyBtn.setAttribute("aria-expanded", "true");
    }
  }
  function closeCopyDropdown() {
    const dropdown = getElementById("copyDropdown");
    const copyBtn = getElementByIdTyped("copyBtn");
    dropdown.classList.remove("visible");
    copyBtn.setAttribute("aria-expanded", "false");
  }
  function toggleDownloadDropdown() {
    const dropdown = getElementById("downloadDropdown");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    const isVisible = dropdown.classList.contains("visible");
    if (isVisible) {
      dropdown.classList.remove("visible");
      downloadBtn.setAttribute("aria-expanded", "false");
    } else {
      dropdown.classList.add("visible");
      downloadBtn.setAttribute("aria-expanded", "true");
    }
  }
  function closeDownloadDropdown() {
    const dropdown = getElementById("downloadDropdown");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    dropdown.classList.remove("visible");
    downloadBtn.setAttribute("aria-expanded", "false");
  }
  function closeAllDropdowns() {
    closeCopyDropdown();
    closeDownloadDropdown();
  }
  function setCopyButtonCopiedState() {
    const copyBtn = getElementByIdTyped("copyBtn");
    const btnText = copyBtn.querySelector(".btn-text");
    const originalText = btnText.textContent;
    btnText.textContent = "Copied!";
    copyBtn.classList.add("copied");
    copyBtn.disabled = true;
    setTimeout(() => {
      btnText.textContent = originalText;
      copyBtn.classList.remove("copied");
      copyBtn.disabled = selectedTables.size === 0;
    }, 2e3);
  }
  function announceToScreenReader(message) {
    const liveRegion = getElementById("ariaLiveRegion");
    liveRegion.textContent = message;
    setTimeout(() => {
      liveRegion.textContent = "";
    }, 1e3);
  }
  async function loadTableData() {
    const tab = await tabsApi.getActiveTab();
    if (!tab) {
      throw new Error("No active tab found");
    }
    pageTitle = tab.title || "tables";
    currentTabUrl = tab.url || "";
    currentDomain = extractDomain(tab.url || "");
    if (!isValidTabUrl(tab.url)) {
      throw new Error("Cannot extract tables from browser pages");
    }
    const ensureReady = () => contentScriptClient.ensureContentScriptInjected(
      tab.id,
      "content.js",
      CONFIG.PING_TIMEOUT,
      CONFIG.INJECTION_DELAY
    );
    const ready = await ensureReady();
    if (!ready) {
      throw new Error("Content script not available");
    }
    const extractOptions = getExtractOptions();
    let response;
    try {
      response = await contentScriptClient.extractTables(
        tab.id,
        CONFIG.SEND_MESSAGE_TIMEOUT,
        extractOptions
      );
    } catch (err) {
      const msg = err.message;
      if (msg.includes("Receiving end does not exist") || msg.includes("Could not establish connection") || msg.includes("sendMessage timeout")) {
        const retryReady = await ensureReady();
        if (!retryReady) throw err;
        response = await contentScriptClient.extractTables(
          tab.id,
          CONFIG.SEND_MESSAGE_TIMEOUT,
          extractOptions
        );
      } else {
        throw err;
      }
    }
    return { tab, tables: response.tables || [] };
  }
  async function loadSavedPreferences(domain, currentTables = extractedTables) {
    const [domainPrefs, prefsEnabled, patternPrefs] = await Promise.all([
      domain ? loadPreferences(domain) : Promise.resolve(null),
      domain ? loadPrefsEnabled(domain) : Promise.resolve(true),
      loadAllPatternPreferences()
    ]);
    const patternMatch = matchPatternPreferences(currentTabUrl, patternPrefs);
    const effectiveDomainPrefs = prefsEnabled ? domainPrefs : null;
    const mergedPreferences = mergePreferenceSources(
      effectiveDomainPrefs,
      { matched: patternMatch.matched, ids: patternMatch.tables },
      currentTables
    );
    return {
      savedPreferences: mergedPreferences,
      prefsEnabled,
      patternMatched: patternMatch.matched,
      patternIdCount: patternMatch.tables.size
    };
  }
  function updateDomainBadge() {
    const badge = document.getElementById("currentDomainBadge");
    if (!badge) return;
    if (currentDomain) {
      badge.textContent = currentDomain;
      badge.title = currentDomain;
      badge.hidden = false;
    } else if (currentTabUrl.toLowerCase().startsWith("file://")) {
      badge.textContent = "local file";
      badge.title = currentTabUrl;
      badge.hidden = false;
    } else {
      badge.textContent = "";
      badge.hidden = true;
    }
  }
  function createTablePreviewElement(table, tabId, savedPreferences) {
    const isChecked = savedPreferences !== null ? savedPreferences.has(table.id) : true;
    const tableDiv = document.createElement("div");
    tableDiv.className = isChecked ? "table-preview" : "table-preview table-preview--unchecked";
    tableDiv.dataset.tableId = table.id;
    const label = document.createElement("label");
    label.className = "table-checkbox-label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "table-checkbox";
    checkbox.checked = isChecked;
    checkbox.dataset.tableId = table.id;
    checkbox.setAttribute("aria-label", `Select ${table.heading}`);
    const checkmark = document.createElement("span");
    checkmark.className = "checkmark";
    label.appendChild(checkbox);
    label.appendChild(checkmark);
    const infoDiv = document.createElement("div");
    infoDiv.className = "table-info";
    const heading = document.createElement("div");
    heading.className = "table-heading";
    heading.textContent = table.heading;
    heading.title = table.heading;
    const rowCount = table.data.length;
    const colCount = rowCount > 0 ? Math.max(...table.data.map((r) => r.length), 0) : 0;
    const dims = document.createElement("div");
    dims.className = "table-rows";
    dims.textContent = `${rowCount}\xD7${colCount}`;
    dims.title = `${rowCount} row${rowCount !== 1 ? "s" : ""}, ${colCount} column${colCount !== 1 ? "s" : ""}`;
    dims.setAttribute("aria-label", dims.title);
    infoDiv.appendChild(heading);
    infoDiv.appendChild(dims);
    tableDiv.appendChild(label);
    tableDiv.appendChild(infoDiv);
    checkbox.addEventListener("change", (e) => {
      const target = e.currentTarget;
      if (target.checked) {
        selectedTables.add(table.id);
      } else {
        selectedTables.delete(table.id);
      }
      tableDiv.classList.toggle("table-preview--unchecked", !target.checked);
      updateSelectAllCheckbox();
      updateSelectionCounter();
    });
    tableDiv.addEventListener("click", (e) => {
      if (!e.target?.closest(".table-checkbox-label")) {
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change"));
      }
    });
    tableDiv.addEventListener("mouseenter", () => {
      contentScriptClient.flashTable(tabId, table.id, CONFIG.FLASH_TIMEOUT).catch(() => {
        consecutiveHighlightFailures++;
        if (consecutiveHighlightFailures >= 3 && !highlightFailureNotificationShown) {
          showNotification("Table highlighting is not working. Try refreshing the page.", "warning", 5e3);
          highlightFailureNotificationShown = true;
        }
      });
    });
    tableDiv.addEventListener("mouseleave", () => {
      contentScriptClient.unflashTable(tabId, table.id, CONFIG.FLASH_TIMEOUT).catch(() => {
        consecutiveHighlightFailures++;
        if (consecutiveHighlightFailures >= 3 && !highlightFailureNotificationShown) {
          showNotification("Table highlighting is not working. Try refreshing the page.", "warning", 5e3);
          highlightFailureNotificationShown = true;
        }
      });
    });
    return { tableDiv, checkbox };
  }
  function setupSaveDomainButton() {
    const btn = getElementByIdTyped("saveDomainBtn");
    const defaultLabel = btn.textContent?.trim() || "This domain";
    let resetTimer;
    btn.addEventListener("click", async () => {
      if (!currentDomain) return;
      if (!canPersistDomainSelection(extractedTables.length)) {
        showNotification("No tables on this page to save for this domain.", "warning");
        return;
      }
      try {
        await savePrefsEnabled(currentDomain, true);
        await savePreferences(currentDomain, selectedTables);
        btn.textContent = "Saved!";
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          btn.textContent = defaultLabel;
          resetTimer = void 0;
        }, 1500);
      } catch (error) {
        const message = error.message || "Could not save preferences.";
        showNotification(`Could not save preferences: ${message}`, "error");
      }
    });
  }
  function renderTableList(tables, tabId, savedPreferences) {
    const previewDiv = getElementById("preview");
    previewDiv.innerHTML = "";
    tables.forEach((table) => {
      const { tableDiv, checkbox } = createTablePreviewElement(
        table,
        tabId,
        savedPreferences
      );
      previewDiv.appendChild(tableDiv);
      if (checkbox.checked) {
        selectedTables.add(table.id);
      }
    });
  }
  async function extractTables() {
    const statusDiv = getElementById("status");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    const copyBtn = getElementByIdTyped("copyBtn");
    const previewDiv = getElementById("preview");
    const tableList = getElementById("tableList");
    const selectAllCheckbox = getElementByIdTyped("selectAllCheckbox");
    const savePreferenceSection = getElementById("savePreferenceSection");
    statusDiv.textContent = "Extracting tables...";
    statusDiv.className = "status loading";
    previewDiv.innerHTML = "";
    downloadBtn.disabled = true;
    copyBtn.disabled = true;
    selectedTables.clear();
    tableList.classList.remove("visible");
    savePreferenceSection.hidden = true;
    savePreferenceSection.classList.remove("visible");
    const saveDomainBtn = getElementByIdTyped("saveDomainBtn");
    saveDomainBtn.disabled = true;
    const refreshBtnEl = document.getElementById("refreshTablesBtn");
    if (refreshBtnEl) refreshBtnEl.disabled = true;
    try {
      const { tab, tables } = await loadTableData();
      extractedTables = tables;
      updateDomainBadge();
      if (refreshBtnEl) refreshBtnEl.disabled = false;
      if (tables.length === 0) {
        statusDiv.textContent = "No tables found on this page.";
        statusDiv.className = "status warning";
        tableList.classList.add("visible");
        document.querySelector(".footer").classList.remove("visible");
        savePreferenceSection.hidden = true;
        saveDomainBtn.disabled = true;
        return;
      }
      savePreferenceSection.hidden = false;
      saveDomainBtn.disabled = false;
      let savedPreferences = null;
      try {
        const loaded = await loadSavedPreferences(currentDomain, tables);
        savedPreferences = loaded.savedPreferences;
        if (loaded.patternMatched && loaded.patternIdCount > 0 && loaded.savedPreferences !== null && loaded.savedPreferences.size === 0 && tables.length > 0) {
          showNotification(
            "A saved URL pattern matches this page, but the tables have changed. Select the tables you want and save the pattern again.",
            "warning",
            5e3
          );
        }
      } catch (error) {
        const message = error.message || "Could not load preferences.";
        showNotification(`Could not load preferences: ${message}`, "warning");
      }
      statusDiv.textContent = "";
      statusDiv.className = "status";
      downloadBtn.disabled = false;
      copyBtn.disabled = false;
      tableList.classList.add("visible");
      document.querySelector(".footer").classList.add("visible");
      renderTableList(tables, tab.id, savedPreferences);
      selectAllCheckbox.checked = selectedTables.size === extractedTables.length;
      updateSelectionCounter();
      setupPatternBuilder(currentTabUrl);
      const togglePatternBtn = document.getElementById("togglePatternBuilder");
      const patternContent = document.getElementById("patternBuilderContent");
      const resetBtn = document.getElementById("resetPatternBtn");
      const saveBtn = document.getElementById("savePatternBtn");
      if (togglePatternBtn && togglePatternBtnHandler) {
        togglePatternBtn.removeEventListener("click", togglePatternBtnHandler);
      }
      if (resetBtn && resetPatternBtnHandler) {
        resetBtn.removeEventListener("click", resetPatternBtnHandler);
      }
      if (saveBtn && savePatternBtnHandler) {
        saveBtn.removeEventListener("click", savePatternBtnHandler);
      }
      if (togglePatternBtn && patternContent) {
        togglePatternBtnHandler = () => {
          patternContent.classList.toggle("visible");
          togglePatternBtn.classList.toggle("expanded");
        };
        togglePatternBtn.addEventListener("click", togglePatternBtnHandler);
      }
      if (resetBtn) {
        resetPatternBtnHandler = () => resetPattern();
        resetBtn.addEventListener("click", resetPatternBtnHandler);
      }
      if (saveBtn) {
        savePatternBtnHandler = () => saveCurrentPattern();
        saveBtn.addEventListener("click", savePatternBtnHandler);
      }
    } catch (error) {
      updateDomainBadge();
      const msg = error.message || "";
      const isExtractTransport = msg.includes("Receiving end does not exist") || msg.includes("Could not establish connection") || msg.includes("sendMessage timeout");
      statusDiv.textContent = isExtractTransport ? "Could not extract tables (timeout or connection). Refresh the page and try again." : "Error: Please refresh the page and try again.";
      statusDiv.className = "status error";
      console.error("Extraction error:", error);
      if (refreshBtnEl) refreshBtnEl.disabled = false;
    }
  }
  function updateSelectAllCheckbox() {
    const selectAllCheckbox = document.getElementById("selectAllCheckbox");
    const checkboxes = document.querySelectorAll(".table-checkbox");
    if (checkboxes.length === 0) {
      selectAllCheckbox.checked = false;
      return;
    }
    const allChecked = Array.from(checkboxes).every((cb) => cb.checked);
    selectAllCheckbox.checked = allChecked;
  }
  function updateSelectionCounter() {
    const counter = getElementById("selectionCounter");
    const count = selectedTables.size;
    const total = extractedTables.length;
    counter.textContent = `${count} / ${total}`;
    counter.title = `${count} of ${total} tables selected`;
    const copyBtn = getElementByIdTyped("copyBtn");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    const hasSelection = count > 0;
    copyBtn.disabled = !hasSelection;
    downloadBtn.disabled = !hasSelection;
  }
  document.addEventListener("DOMContentLoaded", async () => {
    setupSaveDomainButton();
    const savePrefHeading = getElementById("savePrefHeading");
    savePrefHeading.addEventListener("click", () => {
      const savePreferenceSection = getElementById("savePreferenceSection");
      savePreferenceSection.classList.toggle("visible");
    });
    const optionsHeading = document.getElementById("optionsHeading");
    const optionsSection = document.getElementById("optionsSection");
    if (optionsHeading && optionsSection) {
      optionsHeading.addEventListener("click", () => {
        const isVisible = optionsSection.classList.toggle("visible");
        optionsHeading.setAttribute("aria-expanded", String(isVisible));
      });
    }
    ["dropEmptyColumnsCheckbox", "fillMergedCellsCheckbox", "includeHiddenCheckbox"].forEach((id) => {
      const input = document.getElementById(id);
      if (input) {
        input.addEventListener("change", () => {
          void extractTables();
        });
      }
    });
    const headerButtons = document.querySelectorAll("#headerModeGroup .segmented-btn");
    headerButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.headerMode;
        if (mode !== "auto" && mode !== "always" && mode !== "never") return;
        headerMode = mode;
        headerButtons.forEach((other) => {
          const isActive = other === btn;
          other.classList.toggle("active", isActive);
          other.setAttribute("aria-pressed", String(isActive));
        });
      });
    });
    await extractTables();
    const copyBtn = getElementByIdTyped("copyBtn");
    const copyDropdown = getElementById("copyDropdown");
    const copyMarkdownBtn = getElementByIdTyped("copyMarkdownBtn");
    const copyCsvBtn = getElementByIdTyped("copyCsvBtn");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    const downloadDropdown = getElementById("downloadDropdown");
    const downloadMarkdownBtn = getElementByIdTyped("downloadMarkdownBtn");
    const downloadCsvBtn = getElementByIdTyped("downloadCsvBtn");
    const downloadXlsxBtn = getElementByIdTyped("downloadXlsxBtn");
    copyBtn.addEventListener("click", () => {
      if (copyBtn.disabled) return;
      closeDownloadDropdown();
      toggleCopyDropdown();
    });
    downloadBtn.addEventListener("click", () => {
      if (downloadBtn.disabled) return;
      closeCopyDropdown();
      toggleDownloadDropdown();
    });
    copyMarkdownBtn.addEventListener("click", async () => {
      closeCopyDropdown();
      if (selectedTables.size > 0) {
        await copyToClipboard("markdown");
      }
    });
    copyCsvBtn.addEventListener("click", async () => {
      closeCopyDropdown();
      if (selectedTables.size > 0) {
        await copyToClipboard("csv");
      }
    });
    downloadMarkdownBtn.addEventListener("click", () => {
      closeDownloadDropdown();
      if (selectedTables.size > 0) {
        downloadFile("markdown");
      }
    });
    downloadCsvBtn.addEventListener("click", () => {
      closeDownloadDropdown();
      if (selectedTables.size > 0) {
        downloadFile("csv");
      }
    });
    downloadXlsxBtn.addEventListener("click", () => {
      closeDownloadDropdown();
      if (selectedTables.size > 0) {
        downloadFile("xlsx");
      }
    });
    document.addEventListener("click", (e) => {
      const clickInCopyDropdown = copyDropdown.contains(e.target);
      const clickInCopyButton = copyBtn.contains(e.target);
      const clickInDownloadDropdown = downloadDropdown.contains(e.target);
      const clickInDownloadButton = downloadBtn.contains(e.target);
      if (!clickInCopyDropdown && !clickInCopyButton && !clickInDownloadDropdown && !clickInDownloadButton) {
        closeAllDropdowns();
      }
    });
    copyDropdown.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCopyDropdown();
        copyBtn.focus();
      }
    });
    downloadDropdown.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeDownloadDropdown();
        downloadBtn.focus();
      }
    });
    getElementByIdTyped("selectAllCheckbox").addEventListener("change", (e) => {
      const checkboxes = document.querySelectorAll(".table-checkbox");
      const checked = e.currentTarget.checked;
      checkboxes.forEach((checkboxEl) => {
        const checkbox = checkboxEl;
        const tableId = checkbox.dataset.tableId;
        checkbox.checked = checked;
        checkbox.closest(".table-preview")?.classList.toggle("table-preview--unchecked", !checked);
        if (checked) {
          selectedTables.add(tableId);
        } else {
          selectedTables.delete(tableId);
        }
      });
      updateSelectionCounter();
    });
    const refreshBtn = document.getElementById("refreshTablesBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        refreshBtn.disabled = true;
        try {
          await extractTables();
        } finally {
          if (refreshBtn.disabled) {
            refreshBtn.disabled = false;
          }
        }
      });
    }
    getElementById("managePrefsBtn").addEventListener("click", showPreferencesPanel);
    getElementById("closePrefsBtn").addEventListener("click", hidePreferencesPanel);
    getElementById("preferencesPanel").addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        hidePreferencesPanel();
      }
    });
    getElementById("clearAllPrefsBtn").addEventListener("click", async () => {
      const confirmed = await showConfirmDialog("Clear all saved preferences?");
      if (confirmed) {
        try {
          await clearAllPreferences();
          await loadPreferencesList();
          showNotification("All preferences cleared", "success");
        } catch (error) {
          const message = error.message || "Could not clear preferences.";
          showNotification(`Could not clear preferences: ${message}`, "error");
        }
      }
    });
    getElementById("domainPrefsTab").addEventListener("click", () => {
      const domainTab = getElementById("domainPrefsTab");
      const patternTab = getElementById("patternPrefsTab");
      domainTab.classList.add("active");
      domainTab.setAttribute("aria-selected", "true");
      patternTab.classList.remove("active");
      patternTab.setAttribute("aria-selected", "false");
      getElementById("domainPrefsList").style.display = "block";
      getElementById("patternPrefsList").style.display = "none";
    });
    getElementById("patternPrefsTab").addEventListener("click", () => {
      const domainTab = getElementById("domainPrefsTab");
      const patternTab = getElementById("patternPrefsTab");
      patternTab.classList.add("active");
      patternTab.setAttribute("aria-selected", "true");
      domainTab.classList.remove("active");
      domainTab.setAttribute("aria-selected", "false");
      getElementById("patternPrefsList").style.display = "block";
      getElementById("domainPrefsList").style.display = "none";
    });
    window.addEventListener("beforeunload", () => {
      tabsApi.getActiveTab().then((tab) => {
        if (tab?.id && tab.url && isValidTabUrl(tab.url)) {
          contentScriptClient.clearHighlights(tab.id).catch(() => {
          });
        }
      }).catch(() => {
      });
    });
  });
})();
//# sourceMappingURL=popup.js.map
