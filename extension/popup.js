// Configuration constants
const CONFIG = {
  PING_TIMEOUT: 800,
  INJECTION_DELAY: 300,
  SEND_MESSAGE_TIMEOUT: 2000,
  MAX_FILENAME_LENGTH: 200
};

// Storage key constants
const STORAGE_KEYS = {
  PREFS: (domain) => `prefs_${domain}`,
  PREFS_ENABLED: (domain) => `prefsEnabled_${domain}`,
  PREFS_PREFIX: 'prefs_',
  PATTERN_PREFS: 'patternPrefs'
};

let extractedTables = [];
let pageTitle = '';
let selectedTables = new Set();
let currentDomain = '';
let currentTabUrl = '';

// Toast notification system
function showNotification(message, type = 'info', duration = 3000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icons = {
    info: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
    success: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>'
  };

  // Create toast content using DOM API to prevent XSS
  const iconDiv = document.createElement('div');
  iconDiv.className = 'toast-icon';
  iconDiv.innerHTML = icons[type] || icons.info;

  const messageDiv = document.createElement('div');
  messageDiv.className = 'toast-message';
  messageDiv.textContent = message;

  const removeBtn = document.createElement('button');
  removeBtn.className = 'toast-remove';
  removeBtn.textContent = '\u00D7'; // Multiplication sign (×)

  toast.appendChild(iconDiv);
  toast.appendChild(messageDiv);
  toast.appendChild(removeBtn);

  const removeBtn = toast.querySelector('.toast-remove');
  removeBtn.addEventListener('click', () => {
    toast.remove();
  });

  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentElement) {
      toast.remove();
    }
  }, duration);
}

// Custom confirm dialog (non-blocking)
function showConfirmDialog(message) {
  return new Promise((resolve) => {
    const dialog = document.getElementById('confirmDialog');
    const messageEl = document.getElementById('confirmMessage');
    const okBtn = document.getElementById('confirmOk');
    const cancelBtn = document.getElementById('confirmCancel');

    messageEl.textContent = message;
    dialog.classList.add('visible');

    const cleanup = () => {
      dialog.classList.remove('visible');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      dialog.removeEventListener('click', onBackdrop);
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

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    dialog.addEventListener('click', onBackdrop);
  });
}

function extractDomain(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return '';
  }

  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch (e) {
    return '';
  }
}

function isValidTabUrl(url) {
  if (!url) return false;
  const invalidPrefixes = ['chrome://', 'chrome-extension://', 'edge://', 'about:'];
  return !invalidPrefixes.some(prefix => url.startsWith(prefix));
}

async function savePreferences(domain, selectedIds) {
  if (!domain) return;

  const prefs = {};
  prefs[STORAGE_KEYS.PREFS(domain)] = Array.from(selectedIds);

  return new Promise((resolve) => {
    chrome.storage.local.set(prefs, resolve);
  });
}

async function loadPreferences(domain) {
  if (!domain) return null;

  const key = STORAGE_KEYS.PREFS(domain);
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => {
      if (Object.prototype.hasOwnProperty.call(result, key)) {
        const savedIds = result[key];
        resolve(new Set(savedIds || []));
      } else {
        resolve(null);
      }
    });
  });
}

async function clearPreferences(domain) {
  if (!domain) return;

  const key = STORAGE_KEYS.PREFS(domain);
  return new Promise((resolve) => {
    chrome.storage.local.remove(key, resolve);
  });
}

async function getAllPreferences() {
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (result) => {
      const prefs = {};
      Object.keys(result).forEach(key => {
        if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX)) {
          const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, '');
          prefs[domain] = result[key];
        }
      });
      resolve(prefs);
    });
  });
}

async function clearAllPreferences() {
  await Promise.all([
    new Promise((resolve) => {
      chrome.storage.local.get(null, (result) => {
        const keysToRemove = Object.keys(result).filter(key => key.startsWith(STORAGE_KEYS.PREFS_PREFIX));
        if (keysToRemove.length > 0) {
          chrome.storage.local.remove(keysToRemove, resolve);
        } else {
          resolve();
        }
      });
    }),
    clearAllPatternPreferences()
  ]);
}

async function savePrefsEnabled(domain, enabled) {
  if (!domain) return;

  const key = STORAGE_KEYS.PREFS_ENABLED(domain);
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: enabled }, resolve);
  });
}

async function loadPrefsEnabled(domain) {
  if (!domain) return false;

  const key = STORAGE_KEYS.PREFS_ENABLED(domain);
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => {
      if (result[key] === undefined) {
        resolve(false);
      } else {
        resolve(result[key]);
      }
    });
  });
}

// ===== URL Pattern Preference Functions =====

// Parse URL into clickable segments
function parseUrlIntoSegments(url) {
  // Type checking: ensure url is a string
  if (typeof url !== 'string') {
    console.warn('parseUrlIntoSegments: url must be a string, got', typeof url);
    return [];
  }

  // Handle empty or falsy URLs
  if (!url || url.trim() === '') {
    console.warn('parseUrlIntoSegments: url is empty or whitespace');
    return [];
  }

  let urlObj;
  try {
    urlObj = new URL(url);
  } catch (e) {
    // Invalid URL format
    console.warn('parseUrlIntoSegments: invalid URL format:', url, e);
    return [];
  }

  const segments = [];

  segments.push({ text: urlObj.protocol + '//', type: 'protocol' });

  const hostParts = urlObj.hostname.split('.').filter(Boolean);
  if (hostParts.length <= 1) {
    segments.push({ text: `${urlObj.hostname}/`, type: 'host' });
  } else if (hostParts.length === 2) {
    segments.push({ text: `${urlObj.hostname}/`, type: 'host' });
  } else {
    const mainDomain = hostParts.slice(-2).join('.');
    hostParts.slice(0, -2).forEach(part => {
      segments.push({ text: `${part}.`, type: 'host' });
    });
    segments.push({ text: `${mainDomain}/`, type: 'host' });
  }

  const pathParts = urlObj.pathname.split('/').filter(p => p);
  pathParts.forEach(part => {
    segments.push({ text: part + '/', type: 'path' });
  });

  if (urlObj.search) {
    segments.push({ text: urlObj.search, type: 'query' });
  }

  if (urlObj.hash) {
    segments.push({ text: urlObj.hash, type: 'query' });
  }

  return segments;
}

// Build pattern string from segments with wildcards
function buildPatternFromSegments(segments, wildcardIndices) {
  if (segments.length === 0) return '';

  const allWildcards = segments.every((_, idx) => wildcardIndices.has(idx));
  if (allWildcards) return '*';

  return segments.map((seg, idx) => {
    if (!wildcardIndices.has(idx)) {
      return seg.text;
    }

    const isLast = idx === segments.length - 1;

    if (seg.type === 'protocol') {
      return isLast ? '*' : '*/';
    }

    if (seg.text.endsWith('/') && !isLast) {
      return '*/';
    }

    if (seg.text.endsWith('.') && !isLast) {
      return '*.';
    }

    return '*';
  }).join('');
}

// Test if URL matches pattern
function urlMatchesPattern(url, pattern) {
  if (!pattern) return false;

  let urlObj;
  try {
    urlObj = new URL(url);
  } catch (e) {
    return false;
  }

  const protocolRegex = /^([^:/?#]+):\/\//;
  const patternProtocolMatch = pattern.match(protocolRegex);
  const urlProtocolMatch = url.match(protocolRegex);

  const patternProtocol = (patternProtocolMatch && patternProtocolMatch[1]) || null;
  const urlProtocol = (urlProtocolMatch && urlProtocolMatch[1]) || null;
  const patternRest = patternProtocolMatch ? pattern.slice(patternProtocolMatch[0].length) : pattern;
  const urlRestRaw = urlProtocolMatch ? url.slice(urlProtocolMatch[0].length) : url;

  if (patternProtocol) {
    if (!urlProtocol) return false;
    const normalizedPatternProtocol = patternProtocol.toLowerCase();
    const normalizedUrlProtocol = urlProtocol.toLowerCase();

    if (normalizedPatternProtocol !== '*') {
      if (normalizedPatternProtocol === 'http' || normalizedPatternProtocol === 'https') {
        if (normalizedUrlProtocol !== 'http' && normalizedUrlProtocol !== 'https') {
          return false;
        }
      } else if (normalizedPatternProtocol !== normalizedUrlProtocol) {
        return false;
      }
    }
  }

  const hostOnlyPattern = !/[/?#]/.test(patternRest);

  const greedyTrailingWildcard = patternRest.endsWith('/*');

  const isIpHost = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(urlObj.hostname);
  if (greedyTrailingWildcard && isIpHost && urlObj.pathname === '/' && !urlObj.search && !urlObj.hash) {
    return false;
  }

  const patternToRegex = (value) => {
    let regex = '';
    let inQuery = false;
    let inFragment = false;
    let inHost = true;

    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      const nextChar = value[i + 1];

      if (char === '/') {
        inHost = false;
        regex += '/';
        continue;
      }

      if (char === '?') {
        inQuery = true;
        inHost = false;
        regex += '\\?';
        continue;
      }

      if (char === '#') {
        inFragment = true;
        inHost = false;
        regex += '#';
        continue;
      }

      if (char === '*' && nextChar === '*') {
        regex += '.*';
        i += 1;
        continue;
      }

      if (char === '*') {
        const isLast = i === value.length - 1;

        if (inHost && nextChar === '.') {
          regex += '(?:[^/]*\\.)?';
          i += 1;
          continue;
        }

        if (inQuery && !inFragment) {
          regex += '[^&]*';
        } else if (isLast && greedyTrailingWildcard) {
          regex += '.*';
        } else if (inHost) {
          regex += '[^/]*';
        } else {
          regex += '[^/]+';
        }
        continue;
      }

      if (/[.+^${}()|[\]\\]/.test(char)) {
        regex += `\\${char}`;
      } else {
        regex += char;
      }
    }

    return new RegExp(`^${regex}$`);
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

// Load all pattern preferences
async function loadAllPatternPreferences() {
  return new Promise((resolve) => {
    chrome.storage.local.get(STORAGE_KEYS.PATTERN_PREFS, (result) => {
      resolve(result[STORAGE_KEYS.PATTERN_PREFS] || []);
    });
  });
}

// Save pattern preferences
async function savePatternPreferences(pattern, domain, tableIds) {
  const allPrefs = await loadAllPatternPreferences();
  const existingIndex = allPrefs.findIndex(p => p.pattern === pattern);

  const prefData = {
    id: existingIndex >= 0 ? allPrefs[existingIndex].id : `pattern_${Date.now()}`,
    pattern,
    domain,
    createdAt: existingIndex >= 0 ? allPrefs[existingIndex].createdAt : Date.now(),
    tables: Array.from(tableIds)
  };

  if (existingIndex >= 0) {
    allPrefs[existingIndex] = prefData;
  } else {
    allPrefs.push(prefData);
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.PATTERN_PREFS]: allPrefs });
}

// Delete pattern preferences
async function deletePatternPreferences(pattern) {
  const allPrefs = await loadAllPatternPreferences();
  const filtered = allPrefs.filter(p => p.pattern !== pattern);
  await chrome.storage.local.set({ [STORAGE_KEYS.PATTERN_PREFS]: filtered });
}

// Match current URL against all patterns, return matching table IDs
function getMatchingPatternTables(url, patternPrefs) {
  const matchedIds = new Set();
  for (const pref of patternPrefs) {
    if (urlMatchesPattern(url, pref.pattern)) {
      pref.tables.forEach(id => matchedIds.add(id));
    }
  }
  return matchedIds;
}

// Clear all pattern preferences
async function clearAllPatternPreferences() {
  await chrome.storage.local.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
}

// ===== Pattern Builder UI Functions =====

let currentUrlSegments = [];
let wildcardSegments = new Set();

// Initialize pattern builder with current URL
function setupPatternBuilder(currentUrl) {
  // Validate URL before parsing
  if (typeof currentUrl !== 'string' || !currentUrl.trim()) {
    console.warn('setupPatternBuilder: invalid currentUrl provided');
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

// Render clickable URL segments
function renderUrlSegments() {
  const container = document.getElementById('urlSegments');
  container.innerHTML = '';

  currentUrlSegments.forEach((segment, index) => {
    const span = document.createElement('span');
    span.className = 'url-segment';
    span.textContent = segment.text;

    if (wildcardSegments.has(index)) {
      span.classList.add('wildcard');
    }

    span.addEventListener('click', () => {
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

// Update pattern preview
function updatePatternDisplay() {
  const display = document.getElementById('patternDisplay');
  const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
  display.textContent = pattern || currentUrlSegments.map(s => s.text).join('');
}

// Reset pattern to original URL
function resetPattern() {
  wildcardSegments.clear();
  renderUrlSegments();
  updatePatternDisplay();
}

// Save current pattern with selected tables
async function saveCurrentPattern() {
  const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);

  if (wildcardSegments.size === 0) {
    showNotification('Please select at least one segment to wildcard.', 'warning');
    return;
  }

  await savePatternPreferences(pattern, currentDomain, selectedTables);
  showNotification(`Pattern saved: ${pattern}`, 'success');
}

function showPreferencesPanel() {
  const panel = document.getElementById('preferencesPanel');
  panel.classList.add('visible');
  loadPreferencesList();
}

function hidePreferencesPanel() {
  const panel = document.getElementById('preferencesPanel');
  panel.classList.remove('visible');
}

async function loadPreferencesList() {
  const domainList = document.getElementById('domainPrefsList');
  const patternList = document.getElementById('patternPrefsList');

  const [domainPrefs, patternPrefs] = await Promise.all([
    getAllPreferences(),
    loadAllPatternPreferences()
  ]);

  // Render domain prefs
  const domains = Object.keys(domainPrefs);
  if (domains.length === 0) {
    domainList.textContent = '';
    const noPrefs = document.createElement('p');
    noPrefs.className = 'no-prefs';
    noPrefs.textContent = 'No domain preferences found.';
    domainList.appendChild(noPrefs);
  } else {
    domainList.textContent = '';
    domains.forEach(domain => {
      const count = domainPrefs[domain].length;
      const item = document.createElement('div');
      item.className = 'preference-item';

      const domainSpan = document.createElement('span');
      domainSpan.className = 'domain-name';
      domainSpan.textContent = domain;

      const countSpan = document.createElement('span');
      countSpan.className = 'prefs-count';
      countSpan.textContent = `${count} table(s)`;

      const clearBtn = document.createElement('button');
      clearBtn.className = 'clear-pref-btn';
      clearBtn.dataset.type = 'domain';
      clearBtn.dataset.domain = domain;
      clearBtn.textContent = 'Clear';

      item.appendChild(domainSpan);
      item.appendChild(countSpan);
      item.appendChild(clearBtn);
      domainList.appendChild(item);
    });
  }

  // Render pattern prefs
  if (patternPrefs.length === 0) {
    patternList.textContent = '';
    const noPrefs = document.createElement('p');
    noPrefs.className = 'no-prefs';
    noPrefs.textContent = 'No pattern preferences found.';
    patternList.appendChild(noPrefs);
  } else {
    patternList.textContent = '';
    patternPrefs.forEach(pref => {
      const item = document.createElement('div');
      item.className = 'pattern-pref-item';

      const patternDiv = document.createElement('div');
      patternDiv.className = 'pattern-pref-pattern';
      patternDiv.textContent = pref.pattern;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'pattern-pref-meta';

      const domainSpan = document.createElement('span');
      domainSpan.textContent = pref.domain;

      const countSpan = document.createElement('span');
      countSpan.textContent = `${pref.tables.length} table(s)`;

      metaDiv.appendChild(domainSpan);
      metaDiv.appendChild(countSpan);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'clear-pref-btn';
      deleteBtn.dataset.type = 'pattern';
      deleteBtn.dataset.pattern = pref.pattern;
      deleteBtn.textContent = 'Delete';

      item.appendChild(patternDiv);
      item.appendChild(metaDiv);
      item.appendChild(deleteBtn);
      patternList.appendChild(item);
    });
  }

  // Setup clear buttons for both types
  document.querySelectorAll('.clear-pref-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const type = e.target.dataset.type;
      if (type === 'domain') {
        await clearPreferences(e.target.dataset.domain);
      } else {
        await deletePatternPreferences(e.target.dataset.pattern);
      }
      loadPreferencesList();
    });
  });
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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
    // optional timeout
    if (timeout > 0) {
      timer = setTimeout(() => reject(new Error('sendMessage timeout')), timeout);
    }
  });
}

async function ensureContentScript(tabId) {
  const tryPing = async () => {
    await sendMessageToTab(tabId, { action: 'ping' }, CONFIG.PING_TIMEOUT);
    return true;
  };

  const hasListener = await tryPing().catch(() => false);
  if (hasListener) {
    return true;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
  } catch (err) {
    // ignore; we'll re-ping below
  }

  await new Promise(resolve => setTimeout(resolve, CONFIG.INJECTION_DELAY));
  return await tryPing().catch(() => false);
}

function formatToMarkdown(tables) {
  let markdown = '';
  
  tables.forEach((table, index) => {
    if (index > 0) {
      markdown += '\n\n';
    }
    
    markdown += `## ${table.heading}\n\n`;
    
    if (table.data.length > 0) {
      const headerRow = table.data[0].map(cell => String(cell).trim());
      markdown += `| ${headerRow.join(' | ')} |\n`;
      markdown += `| ${headerRow.map(() => '---').join(' | ')} |\n`;
      
      for (let i = 1; i < table.data.length; i++) {
        const row = table.data[i].map(cell => String(cell).trim());
        markdown += `| ${row.join(' | ')} |\n`;
      }
    }
  });
  
  return markdown;
}

function downloadMarkdown() {
  if (selectedTables.size === 0) {
    return;
  }

  const selectedTablesData = extractedTables.filter(table => selectedTables.has(table.id));
  const markdown = formatToMarkdown(selectedTablesData);
  const blob = new Blob([markdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);

  const sanitizedName = pageTitle.replace(/[<>:"/\\|?*]/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, CONFIG.MAX_FILENAME_LENGTH);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizedName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function loadTableData() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  pageTitle = tab.title || 'tables';
  currentTabUrl = tab.url;
  currentDomain = extractDomain(tab.url);

  if (!isValidTabUrl(tab.url)) {
    throw new Error('Cannot extract tables from browser pages');
  }

  const ready = await ensureContentScript(tab.id);
  if (!ready) {
    throw new Error('Content script not available');
  }

  let response;
  try {
    response = await sendMessageToTab(tab.id, { action: 'extractTables' });
  } catch (err) {
    const msg = (err && err.message) ? err.message : '';
    if (msg.includes('Receiving end does not exist') ||
        msg.includes('Could not establish connection') ||
        msg.includes('sendMessage timeout')) {
      const retryReady = await ensureContentScript(tab.id);
      if (!retryReady) throw err;
      response = await sendMessageToTab(tab.id, { action: 'extractTables' })
        .catch(() => ({ tables: [] }));
    } else {
      throw err;
    }
  }

  return { tab, tables: response.tables || [] };
}

async function loadSavedPreferences(domain) {
  if (!domain) return { savedPreferences: null, prefsEnabled: true };
  const [domainPrefs, prefsEnabled, patternPrefs] = await Promise.all([
    loadPreferences(domain),
    loadPrefsEnabled(domain),
    loadAllPatternPreferences()
  ]);

  // Merge domain + pattern preferences
  const patternTables = getMatchingPatternTables(currentTabUrl, patternPrefs);
  const mergedPreferences = new Set([
    ...(domainPrefs || []),
    ...patternTables
  ]);

  return { savedPreferences: mergedPreferences, prefsEnabled };
}

function createTablePreviewElement(table, tabId, savedPreferences) {
  const tableDiv = document.createElement('div');
  tableDiv.className = 'table-preview';
  tableDiv.dataset.tableId = table.id;

  const label = document.createElement('label');
  label.className = 'table-checkbox-label';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'table-checkbox';
  checkbox.checked = (savedPreferences !== null)
    ? savedPreferences.has(table.id)
    : true;
  checkbox.dataset.tableId = table.id;

  const checkmark = document.createElement('span');
  checkmark.className = 'checkmark';

  label.appendChild(checkbox);
  label.appendChild(checkmark);

  const infoDiv = document.createElement('div');
  infoDiv.className = 'table-info';

  const heading = document.createElement('div');
  heading.className = 'table-heading';
  heading.textContent = table.heading;

  const rows = document.createElement('div');
  rows.className = 'table-rows';
  rows.textContent = `${table.data.length} rows`;

  infoDiv.appendChild(heading);
  infoDiv.appendChild(rows);

  tableDiv.appendChild(label);
  tableDiv.appendChild(infoDiv);

  checkbox.addEventListener('change', (e) => {
    if (e.target.checked) {
      selectedTables.add(table.id);
    } else {
      selectedTables.delete(table.id);
    }
    updateSelectAllCheckbox();
    updateSelectionCounter();
  });

  tableDiv.addEventListener('click', (e) => {
    if (!e.target.closest('.table-checkbox-label')) {
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change'));
    }
  });

  tableDiv.addEventListener('mouseenter', () => {
    sendMessageToTab(tabId, { action: 'flashTable', tableId: table.id })
      .catch(err => console.debug('Flash failed (non-critical):', err.message));
  });

  tableDiv.addEventListener('mouseleave', () => {
    sendMessageToTab(tabId, { action: 'unflashTable', tableId: table.id })
      .catch(err => console.debug('Unflash failed (non-critical):', err.message));
  });

  return { tableDiv, checkbox };
}

function setupSaveDomainButton() {
  const btn = document.getElementById('saveDomainBtn');
  btn.addEventListener('click', async () => {
    if (currentDomain) {
      await savePrefsEnabled(currentDomain, true);
      await savePreferences(currentDomain, selectedTables);
      btn.textContent = 'Saved!';
      setTimeout(() => {
        btn.textContent = 'Save domain';
      }, 1500);
    }
  });
}

function renderTableList(tables, tabId, savedPreferences) {
  const previewDiv = document.getElementById('preview');
  previewDiv.innerHTML = '';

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
  const statusDiv = document.getElementById('status');
  const downloadBtn = document.getElementById('downloadBtn');
  const previewDiv = document.getElementById('preview');
  const tableList = document.getElementById('tableList');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const prefsButtons = document.querySelector('.prefs-buttons');

  statusDiv.textContent = 'Extracting tables...';
  statusDiv.className = 'status loading';
  previewDiv.innerHTML = '';
  downloadBtn.disabled = true;
  selectedTables.clear();
  tableList.classList.remove('visible');
  if (prefsButtons) prefsButtons.classList.remove('visible');

  try {
    const { tab, tables } = await loadTableData();
    extractedTables = tables;

    if (tables.length === 0) {
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status warning';
      return;
    }

    const { savedPreferences } = await loadSavedPreferences(currentDomain);

    prefsButtons.classList.add('visible');
    setupSaveDomainButton();

    statusDiv.textContent = '';
    statusDiv.className = 'status success';
    downloadBtn.disabled = false;
    tableList.classList.add('visible');

    renderTableList(tables, tab.id, savedPreferences);

    selectAllCheckbox.checked = selectedTables.size === extractedTables.length;
    updateSelectionCounter();

    // Initialize pattern builder
    const patternBuilderContainer = document.getElementById('patternBuilderContainer');
    patternBuilderContainer.classList.add('visible');
    setupPatternBuilder(currentTabUrl);

    // Setup pattern builder event listeners
    document.getElementById('togglePatternBuilder').addEventListener('click', () => {
      const content = document.getElementById('patternBuilderContent');
      const btn = document.getElementById('togglePatternBuilder');
      content.classList.toggle('visible');
      btn.classList.toggle('expanded');
    });

    document.getElementById('resetPatternBtn').addEventListener('click', resetPattern);

    document.getElementById('savePatternBtn').addEventListener('click', saveCurrentPattern);

  } catch (error) {
    statusDiv.textContent = 'Error: Please refresh the page and try again.';
    statusDiv.className = 'status error';
    console.error('Extraction error:', error);
  }
}

function updateSelectAllCheckbox() {
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const checkboxes = document.querySelectorAll('.table-checkbox');
  
  if (checkboxes.length === 0) {
    selectAllCheckbox.checked = false;
    return;
  }
  
  const allChecked = Array.from(checkboxes).every(cb => cb.checked);
  selectAllCheckbox.checked = allChecked;
}

function updateSelectionCounter() {
  const counter = document.getElementById('selectionCounter');
  const count = selectedTables.size;
  const total = extractedTables.length;
  counter.textContent = `tables selected: ${count}/${total}`;
}

document.addEventListener('DOMContentLoaded', async () => {
  await extractTables();
  
  document.getElementById('downloadBtn').addEventListener('click', downloadMarkdown);
  
  document.getElementById('selectAllCheckbox').addEventListener('change', (e) => {
    const checkboxes = document.querySelectorAll('.table-checkbox');
    const checked = e.target.checked;
    
    checkboxes.forEach(checkbox => {
      const tableId = parseInt(checkbox.dataset.tableId);
      checkbox.checked = checked;
      if (checked) {
        selectedTables.add(tableId);
      } else {
        selectedTables.delete(tableId);
      }
    });
    
    updateSelectionCounter();
  });
  
  document.getElementById('managePrefsBtn').addEventListener('click', showPreferencesPanel);
  
  document.getElementById('closePrefsBtn').addEventListener('click', hidePreferencesPanel);
  
  document.getElementById('preferencesPanel').addEventListener('click', (e) => {
    if (e.target.id === 'preferencesPanel') {
      hidePreferencesPanel();
    }
  });
  
  document.getElementById('clearAllPrefsBtn').addEventListener('click', async () => {
    const confirmed = await showConfirmDialog('Clear all saved preferences?');
    if (confirmed) {
      await clearAllPreferences();
      loadPreferencesList();
      showNotification('All preferences cleared', 'success');
    }
  });

  // Tab switching for preferences panel
  document.getElementById('domainPrefsTab').addEventListener('click', () => {
    document.getElementById('domainPrefsTab').classList.add('active');
    document.getElementById('patternPrefsTab').classList.remove('active');
    document.getElementById('domainPrefsList').style.display = 'block';
    document.getElementById('patternPrefsList').style.display = 'none';
  });

  document.getElementById('patternPrefsTab').addEventListener('click', () => {
    document.getElementById('patternPrefsTab').classList.add('active');
    document.getElementById('domainPrefsTab').classList.remove('active');
    document.getElementById('patternPrefsList').style.display = 'block';
    document.getElementById('domainPrefsList').style.display = 'none';
  });

  window.addEventListener('unload', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && isValidTabUrl(tab.url)) {
        await sendMessageToTab(tab.id, { action: 'clearAllHighlights' })
          .catch(err => console.debug('Clear highlights failed (non-critical):', err.message));
      }
    } catch (err) {
      console.debug('Unload handler error:', err.message);
    }
  });
});
