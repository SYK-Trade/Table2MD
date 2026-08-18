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

  // src/popup/popup.ts
  var extractedTables = [];
  var pageTitle = "";
  var selectedTables = /* @__PURE__ */ new Set();
  var currentDomain = "";
  var currentTabUrl = "";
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
  function setSyncStorage(items) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.set(items, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }
  function getSyncStorage(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(keys, (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(result ?? {});
      });
    });
  }
  function removeSyncStorage(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.remove(keys, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }
  async function savePreferences(domain, selectedIds) {
    if (!domain) return;
    await setSyncStorage({
      [STORAGE_KEYS.PREFS(domain)]: toSavedTableRefs(selectedIds, extractedTables)
    });
  }
  async function loadPreferences(domain) {
    if (!domain) return null;
    const key = STORAGE_KEYS.PREFS(domain);
    const result = await getSyncStorage(key);
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      return result[key] || [];
    }
    return null;
  }
  async function clearPreferences(domain) {
    if (!domain) return;
    await removeSyncStorage(STORAGE_KEYS.PREFS(domain));
  }
  async function getAllPreferences() {
    const result = await getSyncStorage(null);
    const prefs = {};
    Object.keys(result).forEach((key) => {
      if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX)) {
        const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, "");
        prefs[domain] = result[key];
      }
    });
    return prefs;
  }
  async function clearAllPreferences() {
    const result = await getSyncStorage(null);
    const keysToRemove = Object.keys(result).filter((key) => key.startsWith(STORAGE_KEYS.PREFS_PREFIX));
    if (keysToRemove.length > 0) {
      await removeSyncStorage(keysToRemove);
    }
    await clearAllPatternPreferences();
  }
  async function savePrefsEnabled(domain, enabled) {
    if (!domain) return;
    await setSyncStorage({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: enabled });
  }
  async function loadPrefsEnabled(domain) {
    if (!domain) return false;
    const key = STORAGE_KEYS.PREFS_ENABLED(domain);
    const result = await getSyncStorage(key);
    return result[key] === void 0 ? false : result[key];
  }
  async function loadAllPatternPreferences() {
    const result = await getSyncStorage(STORAGE_KEYS.PATTERN_PREFS);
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
    await setSyncStorage({ [STORAGE_KEYS.PATTERN_PREFS]: allPrefs });
  }
  async function deletePatternPreferences(pattern) {
    const allPrefs = await loadAllPatternPreferences();
    const filtered = allPrefs.filter((p) => p.pattern !== pattern);
    await setSyncStorage({ [STORAGE_KEYS.PATTERN_PREFS]: filtered });
  }
  async function clearAllPatternPreferences() {
    await setSyncStorage({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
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
    let domainPrefs;
    let patternPrefs;
    try {
      [domainPrefs, patternPrefs] = await Promise.all([
        getAllPreferences(),
        loadAllPatternPreferences()
      ]);
    } catch (error) {
      const message = error.message || "Could not load preferences.";
      showNotification(`Could not load preferences: ${message}`, "error");
      return;
    }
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
        const item = document.createElement("div");
        item.className = "preference-item";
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
        countSpan.textContent = `${pref.tables.length} table(s)`;
        metaDiv.appendChild(domainSpan);
        metaDiv.appendChild(countSpan);
        const deleteBtn = document.createElement("button");
        deleteBtn.className = "clear-pref-btn";
        deleteBtn.dataset.type = "pattern";
        deleteBtn.dataset.pattern = pref.pattern;
        deleteBtn.textContent = "Delete";
        item.appendChild(patternDiv);
        item.appendChild(metaDiv);
        item.appendChild(deleteBtn);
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
  function sendMessageToTab(tabId, message, timeout = CONFIG.SEND_MESSAGE_TIMEOUT) {
    return new Promise((resolve, reject) => {
      let timer;
      try {
        chrome.tabs.sendMessage(tabId, message, (response) => {
          if (timer) clearTimeout(timer);
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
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
  async function ensureContentScript(tabId) {
    const tryPing = async () => {
      await sendMessageToTab(tabId, { action: "ping" }, CONFIG.PING_TIMEOUT);
      return true;
    };
    const hasListener = await tryPing().catch(() => false);
    if (hasListener) {
      return true;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"]
      });
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, CONFIG.INJECTION_DELAY));
    return await tryPing().catch(() => false);
  }
  function getMarkdownFormatOptions() {
    const checkbox = document.getElementById("firstRowIsHeaderCheckbox");
    if (!checkbox) return void 0;
    return checkbox.checked ? void 0 : { firstRowIsHeader: false };
  }
  function downloadFile(format) {
    if (selectedTables.size === 0) {
      return;
    }
    const selectedTablesData = extractedTables.filter((table) => selectedTables.has(table.id));
    const sanitizedName = sanitizeFilename(pageTitle, CONFIG.MAX_FILENAME_LENGTH);
    let content;
    let mimeType;
    let extension;
    if (format === "markdown") {
      content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
      mimeType = "text/markdown";
      extension = "md";
    } else {
      const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
      content = csvTables.join("\n\n");
      mimeType = "text/csv";
      extension = "csv";
    }
    const blob = new Blob([content], { type: mimeType });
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
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pageTitle = tab.title || "tables";
    currentTabUrl = tab.url || "";
    currentDomain = extractDomain(tab.url || "");
    if (!isValidTabUrl(tab.url)) {
      throw new Error("Cannot extract tables from browser pages");
    }
    const ready = await ensureContentScript(tab.id);
    if (!ready) {
      throw new Error("Content script not available");
    }
    let response;
    try {
      response = await sendMessageToTab(tab.id, { action: "extractTables" });
    } catch (err) {
      const msg = err.message;
      if (msg.includes("Receiving end does not exist") || msg.includes("Could not establish connection") || msg.includes("sendMessage timeout")) {
        const retryReady = await ensureContentScript(tab.id);
        if (!retryReady) throw err;
        response = await sendMessageToTab(tab.id, { action: "extractTables" });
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
    const mergedPreferences = mergePreferenceSources(
      domainPrefs,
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
  function createTablePreviewElement(table, tabId, savedPreferences) {
    const tableDiv = document.createElement("div");
    tableDiv.className = "table-preview";
    tableDiv.dataset.tableId = table.id;
    const label = document.createElement("label");
    label.className = "table-checkbox-label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "table-checkbox";
    checkbox.checked = savedPreferences !== null ? savedPreferences.has(table.id) : true;
    checkbox.dataset.tableId = table.id;
    const checkmark = document.createElement("span");
    checkmark.className = "checkmark";
    label.appendChild(checkbox);
    label.appendChild(checkmark);
    const infoDiv = document.createElement("div");
    infoDiv.className = "table-info";
    const heading = document.createElement("div");
    heading.className = "table-heading";
    heading.textContent = table.heading;
    const rows = document.createElement("div");
    rows.className = "table-rows";
    rows.textContent = `${table.data.length} rows`;
    infoDiv.appendChild(heading);
    infoDiv.appendChild(rows);
    tableDiv.appendChild(label);
    tableDiv.appendChild(infoDiv);
    checkbox.addEventListener("change", (e) => {
      const target = e.currentTarget;
      if (target.checked) {
        selectedTables.add(table.id);
      } else {
        selectedTables.delete(table.id);
      }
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
      sendMessageToTab(tabId, { action: "flashTable", tableId: table.id }, CONFIG.FLASH_TIMEOUT).catch(() => {
        consecutiveHighlightFailures++;
        if (consecutiveHighlightFailures >= 3 && !highlightFailureNotificationShown) {
          showNotification("Table highlighting is not working. Try refreshing the page.", "warning", 5e3);
          highlightFailureNotificationShown = true;
        }
      });
    });
    tableDiv.addEventListener("mouseleave", () => {
      sendMessageToTab(tabId, { action: "unflashTable", tableId: table.id }, CONFIG.FLASH_TIMEOUT).catch(() => {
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
        setTimeout(() => {
          btn.textContent = "Save domain";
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
      if (refreshBtnEl) refreshBtnEl.disabled = false;
      if (tables.length === 0) {
        statusDiv.textContent = "No tables found on this page.";
        statusDiv.className = "status warning";
        tableList.classList.add("visible");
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
    counter.textContent = `tables selected: ${count}/${total}`;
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
    await extractTables();
    const copyBtn = getElementByIdTyped("copyBtn");
    const copyDropdown = getElementById("copyDropdown");
    const copyMarkdownBtn = getElementByIdTyped("copyMarkdownBtn");
    const copyCsvBtn = getElementByIdTyped("copyCsvBtn");
    const downloadBtn = getElementByIdTyped("downloadBtn");
    const downloadDropdown = getElementById("downloadDropdown");
    const downloadMarkdownBtn = getElementByIdTyped("downloadMarkdownBtn");
    const downloadCsvBtn = getElementByIdTyped("downloadCsvBtn");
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
      getElementById("domainPrefsTab").classList.add("active");
      getElementById("patternPrefsTab").classList.remove("active");
      getElementById("domainPrefsList").style.display = "block";
      getElementById("patternPrefsList").style.display = "none";
    });
    getElementById("patternPrefsTab").addEventListener("click", () => {
      getElementById("patternPrefsTab").classList.add("active");
      getElementById("domainPrefsTab").classList.remove("active");
      getElementById("patternPrefsList").style.display = "block";
      getElementById("domainPrefsList").style.display = "none";
    });
    window.addEventListener("beforeunload", () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]?.id && tabs[0].url && isValidTabUrl(tabs[0].url)) {
          chrome.tabs.sendMessage(tabs[0].id, { action: "clearAllHighlights" }, () => {
            if (chrome.runtime.lastError) {
            }
          });
        }
      });
    });
  });
})();
//# sourceMappingURL=popup.js.map
