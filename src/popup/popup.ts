/**
 * Popup script for Table2MD browser extension.
 * Handles table extraction, preferences, and download functionality.
 */

import {
  defaultChromeAPI,
  StorageAPI,
  TabsAPI,
  ScriptingAPI,
  ContentScriptClient,
  type ExtractOptions
} from './chrome-api.js';
import {
  CONFIG,
  STORAGE_KEYS,
  extractDomain,
  isValidTabUrl,
  parseUrlIntoSegments,
  buildPatternFromSegments,
  formatToMarkdown,
  sanitizeFilename,
  matchPatternPreferences,
  mergePreferenceSources,
  formatToCSV,
  calculateDataSize,
  formatFileSize,
  canPersistDomainSelection,
  toSavedTableRefs,
  type UrlSegment,
  type PatternPreference,
  type SavedTableId,
  type TableData
} from './utils.js';
import { buildXlsx } from './xlsx.js';

const storageApi = new StorageAPI(defaultChromeAPI);
const tabsApi = new TabsAPI(defaultChromeAPI);
const scriptingApi = new ScriptingAPI(defaultChromeAPI);
const contentScriptClient = new ContentScriptClient(tabsApi, scriptingApi);

type CopyFormat = 'markdown' | 'csv';
type DownloadFormat = 'markdown' | 'csv' | 'xlsx';
type HeaderMode = 'auto' | 'always' | 'never';

// Global state
let extractedTables: TableData[] = [];
let pageTitle = '';
let selectedTables = new Set<string>();
let currentDomain = '';
let currentTabUrl = '';
let headerMode: HeaderMode = 'auto';

// Highlight failure tracking for error visibility
let consecutiveHighlightFailures = 0;
let highlightFailureNotificationShown = false;

// Pattern builder event listener references for cleanup
let togglePatternBtnHandler: ((e: Event) => void) | null = null;
let resetPatternBtnHandler: ((e: Event) => void) | null = null;
let savePatternBtnHandler: ((e: Event) => void) | null = null;

/**
 * Toast notification types
 */
type ToastType = 'info' | 'success' | 'warning' | 'error';

/**
 * Safely gets a DOM element by ID, throwing a descriptive error if not found.
 * @param id - The element ID to retrieve
 * @returns The DOM element
 * @throws Error if the element is not found
 */
function getElementById(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required element #${id} not found in DOM`);
  }
  return el;
}

/**
 * Type-safe helper for getting specific element types.
 * @template T - The expected element type
 * @param id - The element ID to retrieve
 * @returns The typed DOM element
 * @throws Error if the element is not found
 */
function getElementByIdTyped<T extends HTMLElement>(id: string): T {
  const el = getElementById(id);
  return el as T;
}

/**
 * Shows a toast notification to the user.
 * @param message - The message to display
 * @param type - The type of toast (info, success, warning, error)
 * @param duration - How long to show the toast in milliseconds
 */
function showNotification(message: string, type: ToastType = 'info', duration = 3000): void {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icons: Record<ToastType, string> = {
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

  const removeBtnEl = toast.querySelector('.toast-remove') as HTMLButtonElement;
  removeBtnEl.addEventListener('click', () => {
    toast.remove();
  });

  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentElement) {
      toast.remove();
    }
  }, duration);
}

/**
 * Shows a custom confirm dialog.
 * @param message - The message to display
 * @returns Promise that resolves to true if OK was clicked, false otherwise
 */
function showConfirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = getElementById('confirmDialog');
    const messageEl = getElementById('confirmMessage');
    const okBtn = getElementByIdTyped<HTMLButtonElement>('confirmOk');
    const cancelBtn = getElementByIdTyped<HTMLButtonElement>('confirmCancel');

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

    const onBackdrop = (e: Event) => {
      if (e.target === dialog) {
        onCancel();
      }
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    dialog.addEventListener('click', onBackdrop);
  });
}

/**
 * Saves preferences for a domain (fingerprint + heading + extract-order index).
 * @param domain - The domain to save preferences for
 * @param selectedIds - Set of selected table fingerprints
 */
async function savePreferences(domain: string, selectedIds: Set<string>): Promise<void> {
  if (!domain) return;
  await storageApi.set({
    [STORAGE_KEYS.PREFS(domain)]: toSavedTableRefs(selectedIds, extractedTables)
  });
}

/**
 * Loads preferences for a domain.
 * @param domain - The domain to load preferences for
 * @returns Raw stored ids (refs, fingerprints, or legacy numbers), or null
 */
async function loadPreferences(domain: string): Promise<SavedTableId[] | null> {
  if (!domain) return null;

  const key = STORAGE_KEYS.PREFS(domain);
  const result = await storageApi.get(key);
  if (Object.prototype.hasOwnProperty.call(result, key)) {
    return (result[key] as SavedTableId[]) || [];
  }
  return null;
}

/**
 * Clears preferences (and enabled flag) for a domain.
 * @param domain - The domain to clear preferences for
 */
async function clearPreferences(domain: string): Promise<void> {
  if (!domain) return;
  await storageApi.remove([
    STORAGE_KEYS.PREFS(domain),
    STORAGE_KEYS.PREFS_ENABLED(domain)
  ]);
}

/**
 * Clears all preferences (domain, enabled flags, and pattern).
 */
async function clearAllPreferences(): Promise<void> {
  const result = await storageApi.getAll();
  const keysToRemove = Object.keys(result).filter(
    key =>
      key.startsWith(STORAGE_KEYS.PREFS_PREFIX) ||
      key.startsWith(STORAGE_KEYS.PREFS_ENABLED_PREFIX)
  );
  if (keysToRemove.length > 0) {
    await storageApi.remove(keysToRemove);
  }
  await clearAllPatternPreferences();
}

/**
 * Saves whether preferences are enabled for a domain.
 * @param domain - The domain
 * @param enabled - Whether preferences are enabled
 */
async function savePrefsEnabled(domain: string, enabled: boolean): Promise<void> {
  if (!domain) return;
  await storageApi.set({ [STORAGE_KEYS.PREFS_ENABLED(domain)]: enabled });
}

/**
 * Loads whether preferences are enabled for a domain.
 * Defaults to true when unset so saved domain prefs without an explicit flag remain active.
 * @param domain - The domain
 * @returns Whether preferences are enabled
 */
async function loadPrefsEnabled(domain: string): Promise<boolean> {
  if (!domain) return false;

  const key = STORAGE_KEYS.PREFS_ENABLED(domain);
  const result = await storageApi.get(key);
  return result[key] === undefined ? true : Boolean(result[key]);
}

// ===== URL Pattern Preference Functions =====

/**
 * Loads all pattern preferences.
 * @returns Array of pattern preferences
 */
async function loadAllPatternPreferences(): Promise<PatternPreference[]> {
  const result = await storageApi.get(STORAGE_KEYS.PATTERN_PREFS);
  return (result[STORAGE_KEYS.PATTERN_PREFS] as PatternPreference[]) || [];
}

/**
 * Saves pattern preferences.
 * @param pattern - The pattern string
 * @param domain - The domain
 * @param tableIds - Set of table fingerprints
 */
async function savePatternPreferences(pattern: string, domain: string, tableIds: Set<string>): Promise<void> {
  const allPrefs = await loadAllPatternPreferences();
  const existingIndex = allPrefs.findIndex(p => p.pattern === pattern);

  const prefData: PatternPreference = {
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

/**
 * Deletes pattern preferences.
 * @param pattern - The pattern to delete
 */
async function deletePatternPreferences(pattern: string): Promise<void> {
  const allPrefs = await loadAllPatternPreferences();
  const filtered = allPrefs.filter(p => p.pattern !== pattern);
  await storageApi.set({ [STORAGE_KEYS.PATTERN_PREFS]: filtered });
}

/**
 * Clears all pattern preferences.
 */
async function clearAllPatternPreferences(): Promise<void> {
  await storageApi.set({ [STORAGE_KEYS.PATTERN_PREFS]: [] });
}

// ===== Pattern Builder UI Functions =====

let currentUrlSegments: UrlSegment[] = [];
let wildcardSegments = new Set<number>();

/**
 * Initializes pattern builder with current URL.
 * @param currentUrl - The current page URL
 */
function setupPatternBuilder(currentUrl: string): void {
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

/**
 * Renders clickable URL segments.
 */
function renderUrlSegments(): void {
  const container = getElementById('urlSegments');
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

/**
 * Updates pattern preview.
 */
function updatePatternDisplay(): void {
  const display = getElementById('patternDisplay');
  const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);
  display.textContent = pattern || currentUrlSegments.map(s => s.text).join('');
}

/**
 * Resets pattern to original URL.
 */
function resetPattern(): void {
  wildcardSegments.clear();
  renderUrlSegments();
  updatePatternDisplay();
}

/**
 * Saves current pattern with selected tables.
 */
async function saveCurrentPattern(): Promise<void> {
  const pattern = buildPatternFromSegments(currentUrlSegments, wildcardSegments);

  if (wildcardSegments.size === 0) {
    showNotification('Please select at least one segment to wildcard.', 'warning');
    return;
  }

  try {
    await savePatternPreferences(pattern, currentDomain, selectedTables);
    showNotification(`Pattern saved: ${pattern}`, 'success');
  } catch (error) {
    const message = (error as Error).message || 'Could not save pattern.';
    showNotification(`Could not save pattern: ${message}`, 'error');
  }
}

/**
 * Shows the preferences panel.
 */
function showPreferencesPanel(): void {
  const panel = getElementById('preferencesPanel');
  panel.classList.add('visible');
  loadPreferencesList();
}

/**
 * Hides the preferences panel.
 */
function hidePreferencesPanel(): void {
  const panel = getElementById('preferencesPanel');
  panel.classList.remove('visible');
}

/**
 * Loads and displays preferences in the preferences panel.
 */
async function loadPreferencesList(): Promise<void> {
  const domainList = getElementById('domainPrefsList');
  const patternList = getElementById('patternPrefsList');

  let allStorage: Record<string, unknown>;
  try {
    allStorage = await storageApi.getAll();
  } catch (error) {
    const message = (error as Error).message || 'Could not load preferences.';
    showNotification(`Could not load preferences: ${message}`, 'error');
    return;
  }

  const domainPrefs: Record<string, SavedTableId[]> = {};
  Object.keys(allStorage).forEach(key => {
    if (key.startsWith(STORAGE_KEYS.PREFS_PREFIX)) {
      const domain = key.replace(STORAGE_KEYS.PREFS_PREFIX, '');
      domainPrefs[domain] = allStorage[key] as SavedTableId[];
    }
  });
  const patternPrefs = (allStorage[STORAGE_KEYS.PATTERN_PREFS] as PatternPreference[]) || [];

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
      const enabledKey = STORAGE_KEYS.PREFS_ENABLED(domain);
      const isEnabled = allStorage[enabledKey] === undefined ? true : Boolean(allStorage[enabledKey]);

      const item = document.createElement('div');
      item.className = isEnabled ? 'preference-item' : 'preference-item preference-item--disabled';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'checkbox-label pref-toggle-label';
      toggleLabel.title = isEnabled ? 'Disable saved preferences for this domain' : 'Enable saved preferences for this domain';

      const toggleInput = document.createElement('input');
      toggleInput.type = 'checkbox';
      toggleInput.checked = isEnabled;
      toggleInput.setAttribute('aria-label', `Enable preferences for ${domain}`);

      const toggleCheckmark = document.createElement('span');
      toggleCheckmark.className = 'checkmark';

      toggleInput.addEventListener('change', async () => {
        const nextEnabled = toggleInput.checked;
        try {
          await savePrefsEnabled(domain, nextEnabled);
          item.classList.toggle('preference-item--disabled', !nextEnabled);
          toggleLabel.title = nextEnabled
            ? 'Disable saved preferences for this domain'
            : 'Enable saved preferences for this domain';
        } catch (error) {
          toggleInput.checked = !nextEnabled;
          const message = (error as Error).message || 'Could not update preference.';
          showNotification(`Could not update preference: ${message}`, 'error');
        }
      });

      toggleLabel.appendChild(toggleInput);
      toggleLabel.appendChild(toggleCheckmark);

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

      item.appendChild(toggleLabel);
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
      countSpan.className = 'prefs-count';
      countSpan.textContent = `${pref.tables.length} table(s)`;

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'clear-pref-btn';
      deleteBtn.dataset.type = 'pattern';
      deleteBtn.dataset.pattern = pref.pattern;
      deleteBtn.textContent = 'Delete';

      metaDiv.appendChild(domainSpan);
      metaDiv.appendChild(countSpan);
      metaDiv.appendChild(deleteBtn);

      item.appendChild(patternDiv);
      item.appendChild(metaDiv);
      patternList.appendChild(item);
    });
  }

  // Setup clear buttons for both types
  document.querySelectorAll('.clear-pref-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const target = e.currentTarget as HTMLButtonElement;
      const type = target.dataset.type;
      try {
        if (type === 'domain') {
          await clearPreferences(target.dataset.domain!);
        } else {
          await deletePatternPreferences(target.dataset.pattern!);
        }
        await loadPreferencesList();
      } catch (error) {
        const message = (error as Error).message || 'Could not clear preference.';
        showNotification(`Could not clear preference: ${message}`, 'error');
      }
    });
  });
}

/**
 * Reads the active extraction option checkboxes for the content script.
 */
function getExtractOptions(): ExtractOptions {
  const dropEmptyColumns = (
    document.getElementById('dropEmptyColumnsCheckbox') as HTMLInputElement | null
  )?.checked ?? false;
  const fillMergedCells = (
    document.getElementById('fillMergedCellsCheckbox') as HTMLInputElement | null
  )?.checked ?? false;
  const includeHidden = (
    document.getElementById('includeHiddenCheckbox') as HTMLInputElement | null
  )?.checked ?? false;

  return {
    dropEmptyColumns,
    fillMergedCells,
    includeHidden,
    stitchSplitTables: true
  };
}

/**
 * Reads the 3-state "Header row" mode control (Auto / Always / Never).
 * - 'auto': use each table's detected `firstRowIsHeader`
 * - 'always': force every table to treat its first row as a header
 * - 'never': force every table to treat its first row as data
 */
function getMarkdownFormatOptions(): { firstRowIsHeader?: boolean } | undefined {
  if (headerMode === 'always') return { firstRowIsHeader: true };
  if (headerMode === 'never') return { firstRowIsHeader: false };
  return undefined;
}

/**
 * Downloads the selected tables as a file in the specified format.
 * @param format - The format to download (markdown, csv, or xlsx)
 */
function downloadFile(format: DownloadFormat): void {
  if (selectedTables.size === 0) {
    return;
  }

  const selectedTablesData = extractedTables.filter(table => selectedTables.has(table.id));
  const sanitizedName = sanitizeFilename(pageTitle, CONFIG.MAX_FILENAME_LENGTH);

  let blob: Blob;
  let extension: string;

  if (format === 'markdown') {
    const content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
    blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    extension = 'md';
  } else if (format === 'csv') {
    const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
    // Prepend UTF-8 BOM so Excel opens CJK/RTL/accented text cleanly.
    const content = '\uFEFF' + csvTables.join('\n\n');
    blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    extension = 'csv';
  } else {
    const extractOpts = getExtractOptions();
    const bytes = buildXlsx(selectedTablesData, {
      ...getMarkdownFormatOptions(),
      fillMergedCells: extractOpts.fillMergedCells
    });
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    blob = new Blob([arrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    extension = 'xlsx';
  }

  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizedName}.${extension}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Copies the selected tables to the clipboard in the specified format.
 * @param format - The format to copy (markdown or csv)
 */
async function copyToClipboard(format: CopyFormat): Promise<void> {
  if (selectedTables.size === 0) return;

  const selectedTablesData = extractedTables.filter(table =>
    selectedTables.has(table.id)
  );

  try {
    if (!navigator.clipboard) {
      throw new Error('Clipboard API not supported');
    }

    let dataSize: number;
    let content: string;

    if (format === 'markdown') {
      content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
      dataSize = calculateDataSize(content);
    } else {
      const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
      // Combine all CSV tables with double newline separator
      content = csvTables.join('\n\n');
      dataSize = calculateDataSize(content);
    }

    if (dataSize > 1024 * 1024) {
      const confirmed = await showConfirmDialog(
        `The selected tables contain approximately ${formatFileSize(dataSize)} of data. ` +
        `This may take a moment to copy. Continue?`
      );
      if (!confirmed) return;
    }

    await navigator.clipboard.writeText(content);

    const tableCount = selectedTablesData.length;
    const formatName = format === 'markdown' ? 'Markdown' : 'CSV';
    const message = `Copied ${tableCount} table${tableCount !== 1 ? 's' : ''} as ${formatName} to clipboard`;

    showNotification(message, 'success');
    announceToScreenReader(message);
    setCopyButtonCopiedState();

  } catch (error) {
    let errorMessage = 'Could not copy to clipboard. Please try again.';

    if (error instanceof Error) {
      if (error.name === 'NotAllowedError' || error.message.includes('Permission')) {
        errorMessage = 'Could not copy to clipboard. The browser denied access. Please check clipboard permissions.';
      } else if (error.message.includes('Clipboard API not supported')) {
        errorMessage = 'Copy to clipboard is not supported in this browser.';
      }
    }

    showNotification(errorMessage, 'error');
    announceToScreenReader(`Copy failed: ${errorMessage}`);
    console.error('Clipboard error:', error);
  }
}

/**
 * Toggles the copy dropdown menu visibility.
 */
function toggleCopyDropdown(): void {
  const dropdown = getElementById('copyDropdown');
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const isVisible = dropdown.classList.contains('visible');

  if (isVisible) {
    dropdown.classList.remove('visible');
    copyBtn.setAttribute('aria-expanded', 'false');
  } else {
    dropdown.classList.add('visible');
    copyBtn.setAttribute('aria-expanded', 'true');
  }
}

/**
 * Closes the copy dropdown menu.
 */
function closeCopyDropdown(): void {
  const dropdown = getElementById('copyDropdown');
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  dropdown.classList.remove('visible');
  copyBtn.setAttribute('aria-expanded', 'false');
}

/**
 * Toggles the download dropdown menu visibility.
 */
function toggleDownloadDropdown(): void {
  const dropdown = getElementById('downloadDropdown');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  const isVisible = dropdown.classList.contains('visible');

  if (isVisible) {
    dropdown.classList.remove('visible');
    downloadBtn.setAttribute('aria-expanded', 'false');
  } else {
    dropdown.classList.add('visible');
    downloadBtn.setAttribute('aria-expanded', 'true');
  }
}

/**
 * Closes the download dropdown menu.
 */
function closeDownloadDropdown(): void {
  const dropdown = getElementById('downloadDropdown');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  dropdown.classList.remove('visible');
  downloadBtn.setAttribute('aria-expanded', 'false');
}

/**
 * Closes all dropdown menus.
 */
function closeAllDropdowns(): void {
  closeCopyDropdown();
  closeDownloadDropdown();
}

/**
 * Sets the copy button to the "Copied!" state for 2 seconds.
 */
function setCopyButtonCopiedState(): void {
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const btnText = copyBtn.querySelector('.btn-text') as HTMLElement;

  const originalText = btnText.textContent;
  btnText.textContent = 'Copied!';
  copyBtn.classList.add('copied');
  copyBtn.disabled = true;

  setTimeout(() => {
    btnText.textContent = originalText;
    copyBtn.classList.remove('copied');
    copyBtn.disabled = selectedTables.size === 0;
  }, 2000);
}

/**
 * Announces a message to screen readers via ARIA live region.
 * @param message - The message to announce
 */
function announceToScreenReader(message: string): void {
  const liveRegion = getElementById('ariaLiveRegion');
  liveRegion.textContent = message;
  setTimeout(() => { liveRegion.textContent = ''; }, 1000);
}

/**
 * Loads table data from the current tab.
 * @returns Object containing the tab and extracted tables
 */
async function loadTableData(): Promise<{ tab: chrome.tabs.Tab; tables: TableData[] }> {
  const tab = await tabsApi.getActiveTab();
  if (!tab) {
    throw new Error('No active tab found');
  }
  pageTitle = tab.title || 'tables';
  currentTabUrl = tab.url || '';
  currentDomain = extractDomain(tab.url || '');

  if (!isValidTabUrl(tab.url)) {
    throw new Error('Cannot extract tables from browser pages');
  }

  const ensureReady = () =>
    contentScriptClient.ensureContentScriptInjected(
      tab.id!,
      'content.js',
      CONFIG.PING_TIMEOUT,
      CONFIG.INJECTION_DELAY
    );

  const ready = await ensureReady();
  if (!ready) {
    throw new Error('Content script not available');
  }

  const extractOptions = getExtractOptions();
  let response: { tables: unknown[] };
  try {
    response = await contentScriptClient.extractTables(
      tab.id!,
      CONFIG.SEND_MESSAGE_TIMEOUT,
      extractOptions
    );
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.includes('Receiving end does not exist') ||
        msg.includes('Could not establish connection') ||
        msg.includes('sendMessage timeout')) {
      const retryReady = await ensureReady();
      if (!retryReady) throw err;
      response = await contentScriptClient.extractTables(
        tab.id!,
        CONFIG.SEND_MESSAGE_TIMEOUT,
        extractOptions
      );
    } else {
      throw err;
    }
  }

  return { tab, tables: (response.tables as TableData[]) || [] };
}

/**
 * Loads saved preferences for a domain and maps them onto current table fingerprints.
 * @param domain - The domain
 * @param currentTables - Tables just extracted (for fingerprint / legacy index mapping)
 * @returns Resolved fingerprint set (null when no prefs stored) and enabled flag
 */
async function loadSavedPreferences(
  domain: string,
  currentTables: TableData[] = extractedTables
): Promise<{
  savedPreferences: Set<string> | null;
  prefsEnabled: boolean;
  patternMatched: boolean;
  patternIdCount: number;
}> {
  // Pattern prefs are global — still apply when the page has no hostname
  // (file://, etc.). Domain prefs require a domain key.
  const [domainPrefs, prefsEnabled, patternPrefs] = await Promise.all([
    domain ? loadPreferences(domain) : Promise.resolve(null),
    domain ? loadPrefsEnabled(domain) : Promise.resolve(true),
    loadAllPatternPreferences()
  ]);

  const patternMatch = matchPatternPreferences(currentTabUrl, patternPrefs);
  const effectiveDomainPrefs = prefsEnabled ? domainPrefs : null;

  // Resolve domain and pattern sources separately, then union. Concatenating
  // first used to drop legacy numeric ids when mixed with fingerprints.
  // A matching pattern with tables: [] is select-none, not "no pattern."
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

/**
 * Updates the compact domain/source badge in the popup header.
 */
function updateDomainBadge(): void {
  const badge = document.getElementById('currentDomainBadge');
  if (!badge) return;

  if (currentDomain) {
    badge.textContent = currentDomain;
    badge.title = currentDomain;
    badge.hidden = false;
  } else if (currentTabUrl.toLowerCase().startsWith('file://')) {
    badge.textContent = 'local file';
    badge.title = currentTabUrl;
    badge.hidden = false;
  } else {
    badge.textContent = '';
    badge.hidden = true;
  }
}

/**
 * Creates a table preview element.
 * @param table - The table data
 * @param tabId - The tab ID for message handling
 * @param savedPreferences - Set of saved table fingerprints (null = default all selected)
 * @returns Object containing the table div and checkbox
 */
function createTablePreviewElement(table: TableData, tabId: number, savedPreferences: Set<string> | null): { tableDiv: HTMLDivElement; checkbox: HTMLInputElement } {
  const isChecked = (savedPreferences !== null)
    ? savedPreferences.has(table.id)
    : true;

  const tableDiv = document.createElement('div');
  tableDiv.className = isChecked ? 'table-preview' : 'table-preview table-preview--unchecked';
  tableDiv.dataset.tableId = table.id;

  const label = document.createElement('label');
  label.className = 'table-checkbox-label';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'table-checkbox';
  checkbox.checked = isChecked;
  checkbox.dataset.tableId = table.id;
  checkbox.setAttribute('aria-label', `Select ${table.heading}`);

  const checkmark = document.createElement('span');
  checkmark.className = 'checkmark';

  label.appendChild(checkbox);
  label.appendChild(checkmark);

  const infoDiv = document.createElement('div');
  infoDiv.className = 'table-info';

  const heading = document.createElement('div');
  heading.className = 'table-heading';
  heading.textContent = table.heading;
  heading.title = table.heading;

  const rowCount = table.data.length;
  const colCount = rowCount > 0 ? Math.max(...table.data.map(r => r.length), 0) : 0;
  const dims = document.createElement('div');
  dims.className = 'table-rows';
  dims.textContent = `${rowCount}×${colCount}`;
  dims.title = `${rowCount} row${rowCount !== 1 ? 's' : ''}, ${colCount} column${colCount !== 1 ? 's' : ''}`;
  dims.setAttribute('aria-label', dims.title);

  infoDiv.appendChild(heading);
  infoDiv.appendChild(dims);

  tableDiv.appendChild(label);
  tableDiv.appendChild(infoDiv);

  checkbox.addEventListener('change', (e) => {
    const target = e.currentTarget as HTMLInputElement;
    if (target.checked) {
      selectedTables.add(table.id);
    } else {
      selectedTables.delete(table.id);
    }
    tableDiv.classList.toggle('table-preview--unchecked', !target.checked);
    updateSelectAllCheckbox();
    updateSelectionCounter();
  });

  tableDiv.addEventListener('click', (e) => {
    if (!(e.target as Element)?.closest('.table-checkbox-label')) {
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change'));
    }
  });

  tableDiv.addEventListener('mouseenter', () => {
    contentScriptClient.flashTable(tabId, table.id, CONFIG.FLASH_TIMEOUT)
      .catch(() => {
        consecutiveHighlightFailures++;
        if (consecutiveHighlightFailures >= 3 && !highlightFailureNotificationShown) {
          showNotification('Table highlighting is not working. Try refreshing the page.', 'warning', 5000);
          highlightFailureNotificationShown = true;
        }
      });
  });

  tableDiv.addEventListener('mouseleave', () => {
    contentScriptClient.unflashTable(tabId, table.id, CONFIG.FLASH_TIMEOUT)
      .catch(() => {
        consecutiveHighlightFailures++;
        if (consecutiveHighlightFailures >= 3 && !highlightFailureNotificationShown) {
          showNotification('Table highlighting is not working. Try refreshing the page.', 'warning', 5000);
          highlightFailureNotificationShown = true;
        }
      });
  });

  return { tableDiv, checkbox };
}

/**
 * Sets up the save domain button.
 */
function setupSaveDomainButton(): void {
  const btn = getElementByIdTyped<HTMLButtonElement>('saveDomainBtn');
  const defaultLabel = btn.textContent?.trim() || 'This domain';
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  btn.addEventListener('click', async () => {
    if (!currentDomain) return;
    if (!canPersistDomainSelection(extractedTables.length)) {
      showNotification('No tables on this page to save for this domain.', 'warning');
      return;
    }
    try {
      await savePrefsEnabled(currentDomain, true);
      await savePreferences(currentDomain, selectedTables);
      btn.textContent = 'Saved!';
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        btn.textContent = defaultLabel;
        resetTimer = undefined;
      }, 1500);
    } catch (error) {
      const message = (error as Error).message || 'Could not save preferences.';
      showNotification(`Could not save preferences: ${message}`, 'error');
    }
  });
}

/**
 * Renders the table list.
 * @param tables - Array of table data
 * @param tabId - The tab ID
 * @param savedPreferences - Set of saved table fingerprints
 */
function renderTableList(tables: TableData[], tabId: number, savedPreferences: Set<string> | null): void {
  const previewDiv = getElementById('preview');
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

/**
 * Extracts tables from the current page.
 */
async function extractTables(): Promise<void> {
  const statusDiv = getElementById('status');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const previewDiv = getElementById('preview');
  const tableList = getElementById('tableList');
  const selectAllCheckbox = getElementByIdTyped<HTMLInputElement>('selectAllCheckbox');
  const savePreferenceSection = getElementById('savePreferenceSection');

  statusDiv.textContent = 'Extracting tables...';
  statusDiv.className = 'status loading';
  previewDiv.innerHTML = '';
  downloadBtn.disabled = true;
  copyBtn.disabled = true;
  selectedTables.clear();
  tableList.classList.remove('visible');
  // Don't offer domain/pattern save until this page has tables (empty
  // prefs_<domain> means "select none" site-wide).
  savePreferenceSection.hidden = true;
  savePreferenceSection.classList.remove('visible');
  const saveDomainBtn = getElementByIdTyped<HTMLButtonElement>('saveDomainBtn');
  saveDomainBtn.disabled = true;

  const refreshBtnEl = document.getElementById('refreshTablesBtn') as HTMLButtonElement | null;
  if (refreshBtnEl) refreshBtnEl.disabled = true;

  try {
    const { tab, tables } = await loadTableData();
    extractedTables = tables;
    updateDomainBadge();

    if (refreshBtnEl) refreshBtnEl.disabled = false;

    if (tables.length === 0) {
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status warning';
      tableList.classList.add('visible');
      (document.querySelector('.footer') as HTMLElement).classList.remove('visible');
      savePreferenceSection.hidden = true;
      saveDomainBtn.disabled = true;
      return;
    }

    savePreferenceSection.hidden = false;
    saveDomainBtn.disabled = false;

    let savedPreferences: Set<string> | null = null;
    try {
      const loaded = await loadSavedPreferences(currentDomain, tables);
      savedPreferences = loaded.savedPreferences;
      // Pattern matched the URL but no current table could be resolved
      // (stale fingerprints from another page, or the layout changed).
      if (
        loaded.patternMatched &&
        loaded.patternIdCount > 0 &&
        loaded.savedPreferences !== null &&
        loaded.savedPreferences.size === 0 &&
        tables.length > 0
      ) {
        showNotification(
          'A saved URL pattern matches this page, but the tables have changed. Select the tables you want and save the pattern again.',
          'warning',
          5000
        );
      }
    } catch (error) {
      const message = (error as Error).message || 'Could not load preferences.';
      showNotification(`Could not load preferences: ${message}`, 'warning');
    }

    statusDiv.textContent = '';
    statusDiv.className = 'status';
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
    tableList.classList.add('visible');
    (document.querySelector('.footer') as HTMLElement).classList.add('visible');

    renderTableList(tables, tab.id!, savedPreferences);

    selectAllCheckbox.checked = selectedTables.size === extractedTables.length;
    updateSelectionCounter();

    // Initialize pattern builder
    setupPatternBuilder(currentTabUrl);

    // Setup pattern builder event listeners
    const togglePatternBtn = document.getElementById('togglePatternBuilder');
    const patternContent = document.getElementById('patternBuilderContent');
    const resetBtn = document.getElementById('resetPatternBtn');
    const saveBtn = document.getElementById('savePatternBtn');

    // Remove old event listeners if they exist
    if (togglePatternBtn && togglePatternBtnHandler) {
      togglePatternBtn.removeEventListener('click', togglePatternBtnHandler);
    }
    if (resetBtn && resetPatternBtnHandler) {
      resetBtn.removeEventListener('click', resetPatternBtnHandler);
    }
    if (saveBtn && savePatternBtnHandler) {
      saveBtn.removeEventListener('click', savePatternBtnHandler);
    }

    // Create new handler functions
    if (togglePatternBtn && patternContent) {
      togglePatternBtnHandler = () => {
        patternContent.classList.toggle('visible');
        togglePatternBtn.classList.toggle('expanded');
      };
      togglePatternBtn.addEventListener('click', togglePatternBtnHandler);
    }

    if (resetBtn) {
      resetPatternBtnHandler = () => resetPattern();
      resetBtn.addEventListener('click', resetPatternBtnHandler);
    }

    if (saveBtn) {
      savePatternBtnHandler = () => saveCurrentPattern();
      saveBtn.addEventListener('click', savePatternBtnHandler);
    }

  } catch (error) {
    updateDomainBadge();
    const msg = (error as Error).message || '';
    const isExtractTransport =
      msg.includes('Receiving end does not exist') ||
      msg.includes('Could not establish connection') ||
      msg.includes('sendMessage timeout');
    statusDiv.textContent = isExtractTransport
      ? 'Could not extract tables (timeout or connection). Refresh the page and try again.'
      : 'Error: Please refresh the page and try again.';
    statusDiv.className = 'status error';
    console.error('Extraction error:', error);
    if (refreshBtnEl) refreshBtnEl.disabled = false;
  }
}

/**
 * Updates the select all checkbox state.
 */
function updateSelectAllCheckbox(): void {
  const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
  const checkboxes = document.querySelectorAll('.table-checkbox');

  if (checkboxes.length === 0) {
    selectAllCheckbox.checked = false;
    return;
  }

  const allChecked = Array.from(checkboxes).every(cb => (cb as HTMLInputElement).checked);
  selectAllCheckbox.checked = allChecked;
}

/**
 * Updates the selection counter display.
 */
function updateSelectionCounter(): void {
  const counter = getElementById('selectionCounter');
  const count = selectedTables.size;
  const total = extractedTables.length;
  counter.textContent = `${count} / ${total}`;
  counter.title = `${count} of ${total} tables selected`;

  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  const hasSelection = count > 0;

  copyBtn.disabled = !hasSelection;
  downloadBtn.disabled = !hasSelection;
}

/**
 * DOM content loaded event handler.
 */
document.addEventListener('DOMContentLoaded', async () => {
  // Setup save domain button once (before extractTables)
  setupSaveDomainButton();

  // Setup clickable heading for save preference section
  const savePrefHeading = getElementById('savePrefHeading');
  savePrefHeading.addEventListener('click', () => {
    const savePreferenceSection = getElementById('savePreferenceSection');
    savePreferenceSection.classList.toggle('visible');
  });

  // Setup collapsible extraction options section and live re-extract toggles
  const optionsHeading = document.getElementById('optionsHeading');
  const optionsSection = document.getElementById('optionsSection');
  if (optionsHeading && optionsSection) {
    optionsHeading.addEventListener('click', () => {
      const isVisible = optionsSection.classList.toggle('visible');
      optionsHeading.setAttribute('aria-expanded', String(isVisible));
    });
  }

  ['dropEmptyColumnsCheckbox', 'fillMergedCellsCheckbox', 'includeHiddenCheckbox'].forEach(id => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (input) {
      input.addEventListener('change', () => {
        void extractTables();
      });
    }
  });

  // Setup 3-state header row mode control
  const headerButtons = document.querySelectorAll<HTMLButtonElement>('#headerModeGroup .segmented-btn');
  headerButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.headerMode as HeaderMode | undefined;
      if (mode !== 'auto' && mode !== 'always' && mode !== 'never') return;
      headerMode = mode;
      headerButtons.forEach(other => {
        const isActive = other === btn;
        other.classList.toggle('active', isActive);
        other.setAttribute('aria-pressed', String(isActive));
      });
    });
  });

  await extractTables();

  // Copy button toggle handler
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const copyDropdown = getElementById('copyDropdown');
  const copyMarkdownBtn = getElementByIdTyped<HTMLButtonElement>('copyMarkdownBtn');
  const copyCsvBtn = getElementByIdTyped<HTMLButtonElement>('copyCsvBtn');

  // Download button toggle handler
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  const downloadDropdown = getElementById('downloadDropdown');
  const downloadMarkdownBtn = getElementByIdTyped<HTMLButtonElement>('downloadMarkdownBtn');
  const downloadCsvBtn = getElementByIdTyped<HTMLButtonElement>('downloadCsvBtn');
  const downloadXlsxBtn = getElementByIdTyped<HTMLButtonElement>('downloadXlsxBtn');

  copyBtn.addEventListener('click', () => {
    if (copyBtn.disabled) return;
    closeDownloadDropdown();
    toggleCopyDropdown();
  });

  downloadBtn.addEventListener('click', () => {
    if (downloadBtn.disabled) return;
    closeCopyDropdown();
    toggleDownloadDropdown();
  });

  // Copy dropdown item handlers
  copyMarkdownBtn.addEventListener('click', async () => {
    closeCopyDropdown();
    if (selectedTables.size > 0) {
      await copyToClipboard('markdown');
    }
  });

  copyCsvBtn.addEventListener('click', async () => {
    closeCopyDropdown();
    if (selectedTables.size > 0) {
      await copyToClipboard('csv');
    }
  });

  // Download dropdown item handlers
  downloadMarkdownBtn.addEventListener('click', () => {
    closeDownloadDropdown();
    if (selectedTables.size > 0) {
      downloadFile('markdown');
    }
  });

  downloadCsvBtn.addEventListener('click', () => {
    closeDownloadDropdown();
    if (selectedTables.size > 0) {
      downloadFile('csv');
    }
  });

  downloadXlsxBtn.addEventListener('click', () => {
    closeDownloadDropdown();
    if (selectedTables.size > 0) {
      downloadFile('xlsx');
    }
  });

  // Click outside to close dropdowns
  document.addEventListener('click', (e) => {
    const clickInCopyDropdown = copyDropdown.contains(e.target as Node);
    const clickInCopyButton = copyBtn.contains(e.target as Node);
    const clickInDownloadDropdown = downloadDropdown.contains(e.target as Node);
    const clickInDownloadButton = downloadBtn.contains(e.target as Node);

    if (!clickInCopyDropdown && !clickInCopyButton && !clickInDownloadDropdown && !clickInDownloadButton) {
      closeAllDropdowns();
    }
  });

  // Keyboard navigation for copy dropdown
  copyDropdown.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeCopyDropdown();
      copyBtn.focus();
    }
  });

  // Keyboard navigation for download dropdown
  downloadDropdown.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDownloadDropdown();
      downloadBtn.focus();
    }
  });

  getElementByIdTyped<HTMLInputElement>('selectAllCheckbox').addEventListener('change', (e) => {
    const checkboxes = document.querySelectorAll('.table-checkbox');
    const checked = (e.currentTarget as HTMLInputElement).checked;

    checkboxes.forEach(checkboxEl => {
      const checkbox = checkboxEl as HTMLInputElement;
      const tableId = checkbox.dataset.tableId!;
      checkbox.checked = checked;
      checkbox.closest('.table-preview')?.classList.toggle('table-preview--unchecked', !checked);
      if (checked) {
        selectedTables.add(tableId);
      } else {
        selectedTables.delete(tableId);
      }
    });

    updateSelectionCounter();
  });

  const refreshBtn = document.getElementById('refreshTablesBtn') as HTMLButtonElement | null;
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      refreshBtn.disabled = true;
      try {
        await extractTables();
      } finally {
        // re-enabled inside extractTables on success; keep enabled on empty too
        if (refreshBtn.disabled) {
          refreshBtn.disabled = false;
        }
      }
    });
  }

  getElementById('managePrefsBtn').addEventListener('click', showPreferencesPanel);

  getElementById('closePrefsBtn').addEventListener('click', hidePreferencesPanel);

  getElementById('preferencesPanel').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      hidePreferencesPanel();
    }
  });

  getElementById('clearAllPrefsBtn').addEventListener('click', async () => {
    const confirmed = await showConfirmDialog('Clear all saved preferences?');
    if (confirmed) {
      try {
        await clearAllPreferences();
        await loadPreferencesList();
        showNotification('All preferences cleared', 'success');
      } catch (error) {
        const message = (error as Error).message || 'Could not clear preferences.';
        showNotification(`Could not clear preferences: ${message}`, 'error');
      }
    }
  });

  // Tab switching for preferences panel
  getElementById('domainPrefsTab').addEventListener('click', () => {
    const domainTab = getElementById('domainPrefsTab');
    const patternTab = getElementById('patternPrefsTab');
    domainTab.classList.add('active');
    domainTab.setAttribute('aria-selected', 'true');
    patternTab.classList.remove('active');
    patternTab.setAttribute('aria-selected', 'false');
    getElementById('domainPrefsList').style.display = 'block';
    getElementById('patternPrefsList').style.display = 'none';
  });

  getElementById('patternPrefsTab').addEventListener('click', () => {
    const domainTab = getElementById('domainPrefsTab');
    const patternTab = getElementById('patternPrefsTab');
    patternTab.classList.add('active');
    patternTab.setAttribute('aria-selected', 'true');
    domainTab.classList.remove('active');
    domainTab.setAttribute('aria-selected', 'false');
    getElementById('patternPrefsList').style.display = 'block';
    getElementById('domainPrefsList').style.display = 'none';
  });

  // Use beforeunload for cleanup - it's more reliable than unload for async-unfriendly operations
  // Note: This is a best-effort cleanup. The popup lifecycle is short, and highlights
  // will naturally clear when the user navigates away or interacts with the page.
  window.addEventListener('beforeunload', () => {
    // Best-effort cleanup when the popup closes; suppress closed-channel errors.
    tabsApi.getActiveTab().then((tab) => {
      if (tab?.id && tab.url && isValidTabUrl(tab.url)) {
        contentScriptClient.clearHighlights(tab.id).catch(() => {
          // Ignore - popup is closing anyway
        });
      }
    }).catch(() => {
      // Ignore - popup is closing anyway
    });
  });
});
