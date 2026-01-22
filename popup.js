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
  PREFS_PREFIX: 'prefs_'
};

let extractedTables = [];
let pageTitle = '';
let selectedTables = new Set();
let currentDomain = '';

function extractDomain(url) {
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
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (result) => {
      const keysToRemove = Object.keys(result).filter(key => key.startsWith(STORAGE_KEYS.PREFS_PREFIX));
      if (keysToRemove.length > 0) {
        chrome.storage.local.remove(keysToRemove, resolve);
      } else {
        resolve();
      }
    });
  });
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
  const list = document.getElementById('preferencesList');
  const prefs = await getAllPreferences();
  const domains = Object.keys(prefs);
  
  if (domains.length === 0) {
    list.innerHTML = '<p class="no-prefs">No saved preferences found.</p>';
    return;
  }
  
  list.innerHTML = domains.map(domain => {
    const count = prefs[domain].length;
    return `
      <div class="preference-item">
        <span class="domain-name">${domain}</span>
        <span class="prefs-count">${count} table(s)</span>
        <button class="clear-pref-btn" data-domain="${domain}">Clear</button>
      </div>
    `;
  }).join('');
  
  list.querySelectorAll('.clear-pref-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const domain = e.target.dataset.domain;
      await clearPreferences(domain);
      loadPreferencesList();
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
      const headerRow = table.data[0];
      markdown += `| ${headerRow.join(' | ')} |\n`;
      markdown += `| ${headerRow.map(() => '---').join(' | ')} |\n`;
      
      for (let i = 1; i < table.data.length; i++) {
        markdown += `| ${table.data[i].join(' | ')} |\n`;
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
  const [savedPreferences, prefsEnabled] = await Promise.all([
    loadPreferences(domain),
    loadPrefsEnabled(domain)
  ]);
  return { savedPreferences, prefsEnabled };
}

function createTablePreviewElement(table, tabId, savedPreferences, prefsToggle) {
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
    if (currentDomain && prefsToggle.checked) {
      savePreferences(currentDomain, selectedTables);
    }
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

function setupPreferencesToggle(prefsToggle, prefsEnabled) {
  prefsToggle.checked = prefsEnabled;
  prefsToggle.addEventListener('change', async (e) => {
    if (currentDomain) {
      await savePrefsEnabled(currentDomain, e.target.checked);
      if (!e.target.checked) {
        await clearPreferences(currentDomain);
      } else {
        savePreferences(currentDomain, selectedTables);
      }
    }
  });
}

function renderTableList(tables, tabId, savedPreferences) {
  const previewDiv = document.getElementById('preview');
  const prefsToggle = document.getElementById('prefsToggle');
  previewDiv.innerHTML = '';

  tables.forEach((table) => {
    const { tableDiv, checkbox } = createTablePreviewElement(
      table,
      tabId,
      savedPreferences,
      prefsToggle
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
  const prefsToggleContainer = document.getElementById('prefsToggleContainer');

  statusDiv.textContent = 'Extracting tables...';
  statusDiv.className = 'status loading';
  previewDiv.innerHTML = '';
  downloadBtn.disabled = true;
  selectedTables.clear();
  tableList.classList.remove('visible');
  prefsToggleContainer.classList.remove('visible');

  try {
    const { tab, tables } = await loadTableData();
    extractedTables = tables;

    if (tables.length === 0) {
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status warning';
      return;
    }

    const { savedPreferences, prefsEnabled } = await loadSavedPreferences(currentDomain);

    prefsToggleContainer.classList.add('visible');
    const prefsToggle = document.getElementById('prefsToggle');
    setupPreferencesToggle(prefsToggle, prefsEnabled);

    statusDiv.textContent = '';
    statusDiv.className = 'status success';
    downloadBtn.disabled = false;
    tableList.classList.add('visible');

    renderTableList(tables, tab.id, savedPreferences);

    selectAllCheckbox.checked = selectedTables.size === extractedTables.length;
    updateSelectionCounter();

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
    
    if (currentDomain && document.getElementById('prefsToggle').checked) {
      savePreferences(currentDomain, selectedTables);
    }
  });
  
  document.getElementById('managePrefsBtn').addEventListener('click', showPreferencesPanel);
  
  document.getElementById('closePrefsBtn').addEventListener('click', hidePreferencesPanel);
  
  document.getElementById('preferencesPanel').addEventListener('click', (e) => {
    if (e.target.id === 'preferencesPanel') {
      hidePreferencesPanel();
    }
  });
  
  document.getElementById('clearAllPrefsBtn').addEventListener('click', async () => {
    if (confirm('Clear all saved preferences?')) {
      await clearAllPreferences();
      loadPreferencesList();
    }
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
