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
  resolveFilename,
  DEFAULT_FILENAME_TEMPLATE,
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
let exportFormat: DownloadFormat = 'markdown';
let headerMode: HeaderMode = 'auto';
let filenamePreset: FilenamePreset = DEFAULT_FILENAME_TEMPLATE;
let domainPrefMatched = false;
let patternPrefMatched = false;

const FILENAME_PRESETS = ['{title}', '{table}', '{title}-{table}', '{title}-{date}'] as const;
type FilenamePreset = (typeof FILENAME_PRESETS)[number];

function isFilenamePreset(value: unknown): value is FilenamePreset {
  return typeof value === 'string' && (FILENAME_PRESETS as readonly string[]).includes(value);
}

const EXPORT_FORMAT_META: Record<DownloadFormat, { ext: string; label: string; canCopy: boolean }> = {
  markdown: { ext: '.md', label: 'Markdown', canCopy: true },
  csv: { ext: '.csv', label: 'CSV', canCopy: true },
  xlsx: { ext: '.xlsx', label: 'Excel', canCopy: false }
};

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
    patternPrefMatched = true;
    updateSaveStatusLabel();
    hidePatternBuilderPanel();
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
 * Shows the options modal sheet.
 */
function showOptionsPanel(): void {
  const panel = document.getElementById('optionsPanel');
  const btn = document.getElementById('openOptionsBtn');
  panel?.classList.add('visible');
  btn?.setAttribute('aria-expanded', 'true');
}

/**
 * Hides the options modal sheet.
 */
function hideOptionsPanel(): void {
  const panel = document.getElementById('optionsPanel');
  const btn = document.getElementById('openOptionsBtn');
  panel?.classList.remove('visible');
  btn?.setAttribute('aria-expanded', 'false');
}

/**
 * Shows the URL pattern builder modal sheet.
 */
function showPatternBuilderPanel(): void {
  const panel = document.getElementById('patternBuilderContent');
  panel?.classList.add('visible');
}

/**
 * Hides the URL pattern builder modal sheet.
 */
function hidePatternBuilderPanel(): void {
  const panel = document.getElementById('patternBuilderContent');
  panel?.classList.remove('visible');
}

/**
 * Updates the subtle Remember / Saved status label under the table list.
 */
function updateSaveStatusLabel(): void {
  const label = document.getElementById('saveStatusLabel');
  if (!label) return;

  if (domainPrefMatched && patternPrefMatched) {
    label.textContent = 'Saved · domain & pattern';
    label.classList.add('is-saved');
  } else if (domainPrefMatched) {
    label.textContent = 'Saved · domain';
    label.classList.add('is-saved');
  } else if (patternPrefMatched) {
    label.textContent = 'Saved · pattern';
    label.classList.add('is-saved');
  } else {
    label.textContent = 'Remember';
    label.classList.remove('is-saved');
  }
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
          if (domain === currentDomain) {
            domainPrefMatched = nextEnabled;
            updateSaveStatusLabel();
          }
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
          const clearedDomain = target.dataset.domain!;
          await clearPreferences(clearedDomain);
          if (clearedDomain === currentDomain) {
            domainPrefMatched = false;
            updateSaveStatusLabel();
          }
        } else {
          await deletePatternPreferences(target.dataset.pattern!);
          const updatedPatterns = await loadAllPatternPreferences();
          patternPrefMatched = matchPatternPreferences(currentTabUrl, updatedPatterns).matched;
          updateSaveStatusLabel();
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
 * Returns the heading of the single selected table, or empty string when 0 or 2+ are selected.
 */
function getSingleSelectedTableHeading(selectedData: TableData[]): string {
  return selectedData.length === 1 ? (selectedData[0].heading || '') : '';
}

function isTableScopedPreset(preset: FilenamePreset): boolean {
  return preset.includes('{table}');
}

function getEffectiveFilenamePreset(selectedCount: number): FilenamePreset {
  if (selectedCount > 1 && isTableScopedPreset(filenamePreset)) {
    return DEFAULT_FILENAME_TEMPLATE;
  }
  return filenamePreset;
}

/**
 * Resolves the full export filename (with extension) for the current selection and preset.
 */
function buildExportFilename(format: DownloadFormat, selectedData: TableData[], preset?: FilenamePreset): string {
  const effectivePreset = preset ?? getEffectiveFilenamePreset(selectedData.length);
  const stem = resolveFilename(effectivePreset, {
    pageTitle: pageTitle || 'tables',
    tableHeading: getSingleSelectedTableHeading(selectedData),
    domain: currentDomain,
    maxLength: CONFIG.MAX_FILENAME_LENGTH
  });
  const ext = format === 'markdown' ? 'md' : format === 'csv' ? 'csv' : 'xlsx';
  return `${stem}.${ext}`;
}

/**
 * Updates the filename preset buttons, disabled states, tooltips, and live preview on the main screen.
 */
function syncFilenameControls(): void {
  const selectedData = extractedTables.filter(table => selectedTables.has(table.id));
  const isMultiTable = selectedData.length > 1;
  const effectivePreset = getEffectiveFilenamePreset(selectedData.length);
  const resolved = buildExportFilename(exportFormat, selectedData, effectivePreset);

  const preview = document.getElementById('filenamePreview');
  if (preview) {
    preview.textContent = resolved;
    preview.title = resolved;
  }

  document.querySelectorAll<HTMLButtonElement>('#filenamePresets .segmented-btn').forEach(btn => {
    const preset = btn.dataset.filenamePreset;
    if (!isFilenamePreset(preset)) return;
    const isDisabled = isMultiTable && isTableScopedPreset(preset);
    const isActive = !isDisabled && preset === effectivePreset;
    btn.disabled = isDisabled;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.title = isDisabled
      ? 'Available when 1 table is selected'
      : buildExportFilename(exportFormat, selectedData, preset);
  });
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
  const filename = buildExportFilename(format, selectedTablesData);

  let blob: Blob;

  if (format === 'markdown') {
    const content = formatToMarkdown(selectedTablesData, getMarkdownFormatOptions());
    blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  } else if (format === 'csv') {
    const csvTables = formatToCSV(selectedTablesData, getMarkdownFormatOptions());
    // Prepend UTF-8 BOM so Excel opens CJK/RTL/accented text cleanly.
    const content = '\uFEFF' + csvTables.join('\n\n');
    blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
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
  }

  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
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
 * Loads persisted export format and header row mode from storage.
 */
async function loadExportSettings(): Promise<void> {
  try {
    const result = await storageApi.get([
      STORAGE_KEYS.EXPORT_FORMAT,
      STORAGE_KEYS.HEADER_MODE,
      STORAGE_KEYS.FILENAME_TEMPLATE
    ]);
    const savedFormat = result[STORAGE_KEYS.EXPORT_FORMAT];
    if (savedFormat === 'markdown' || savedFormat === 'csv' || savedFormat === 'xlsx') {
      exportFormat = savedFormat;
    }
    const savedHeader = result[STORAGE_KEYS.HEADER_MODE];
    if (savedHeader === 'auto' || savedHeader === 'always' || savedHeader === 'never') {
      headerMode = savedHeader;
    }
    const savedPreset = result[STORAGE_KEYS.FILENAME_TEMPLATE];
    if (isFilenamePreset(savedPreset)) {
      filenamePreset = savedPreset;
    }
  } catch (error) {
    console.warn('Could not load saved export settings:', error);
  }
}

/**
 * Syncs segmented controls, action badges, tooltips, and Copy/Download enabled states.
 */
function syncExportControls(): void {
  const meta = EXPORT_FORMAT_META[exportFormat];

  const formatButtons = document.querySelectorAll<HTMLButtonElement>('#exportFormatGroup .segmented-btn');
  formatButtons.forEach(btn => {
    const isActive = btn.dataset.exportFormat === exportFormat;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  const headerButtons = document.querySelectorAll<HTMLButtonElement>('#headerModeGroup .segmented-btn');
  headerButtons.forEach(btn => {
    const isActive = btn.dataset.headerMode === headerMode;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  const copyBadge = document.getElementById('copyFormatBadge');
  if (copyBadge) {
    copyBadge.textContent = meta.ext;
    copyBadge.hidden = !meta.canCopy;
  }

  const downloadBadge = document.getElementById('downloadFormatBadge');
  if (downloadBadge) {
    downloadBadge.textContent = meta.ext;
  }

  const hasSelection = selectedTables.size > 0;
  const copyBtn = document.getElementById('copyBtn') as HTMLButtonElement | null;
  if (copyBtn) {
    copyBtn.title = meta.canCopy
      ? `Copy selected tables as ${meta.label} (${meta.ext})`
      : 'Excel (.xlsx) is download-only';
    copyBtn.setAttribute(
      'aria-label',
      meta.canCopy ? `Copy selected tables as ${meta.label}` : 'Copy unavailable for Excel format'
    );
    if (!copyBtn.classList.contains('copied')) {
      copyBtn.disabled = !hasSelection || !meta.canCopy;
    }
  }

  const downloadBtn = document.getElementById('downloadBtn') as HTMLButtonElement | null;
  if (downloadBtn) {
    const selectedData = extractedTables.filter(table => selectedTables.has(table.id));
    downloadBtn.title = hasSelection
      ? `Download ${buildExportFilename(exportFormat, selectedData)}`
      : `Download selected tables as ${meta.label} (${meta.ext})`;
    downloadBtn.setAttribute('aria-label', `Download selected tables as ${meta.label}`);
    downloadBtn.disabled = !hasSelection;
  }

  syncFilenameControls();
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
    syncExportControls();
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
  domainMatched: boolean;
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
    domainMatched: effectiveDomainPrefs !== null,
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
      domainPrefMatched = true;
      updateSaveStatusLabel();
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
 * When `preserveLayout` is true and rows are already rendered, keeps the current
 * UI mounted while re-extracting to avoid popup resizing/flicker behind open sheets.
 */
async function extractTables(options?: { preserveLayout?: boolean }): Promise<void> {
  const statusDiv = getElementById('status');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const previewDiv = getElementById('preview');
  const tableList = getElementById('tableList');
  const selectAllCheckbox = getElementByIdTyped<HTMLInputElement>('selectAllCheckbox');
  const savePreferenceSection = getElementById('savePreferenceSection');
  const saveDomainBtn = getElementByIdTyped<HTMLButtonElement>('saveDomainBtn');
  const refreshBtnEl = document.getElementById('refreshTablesBtn') as HTMLButtonElement | null;
  const footer = document.querySelector('.footer') as HTMLElement;

  const preserveLayout = Boolean(options?.preserveLayout && extractedTables.length > 0);

  if (!preserveLayout) {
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
    domainPrefMatched = false;
    patternPrefMatched = false;
    updateSaveStatusLabel();
    saveDomainBtn.disabled = true;
  }

  if (refreshBtnEl) refreshBtnEl.disabled = true;

  try {
    const { tab, tables } = await loadTableData();
    extractedTables = tables;
    updateDomainBadge();

    if (refreshBtnEl) refreshBtnEl.disabled = false;

    if (tables.length === 0) {
      previewDiv.innerHTML = '';
      selectedTables.clear();
      downloadBtn.disabled = true;
      copyBtn.disabled = true;
      domainPrefMatched = false;
      patternPrefMatched = false;
      updateSaveStatusLabel();
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status warning';
      tableList.classList.add('visible');
      footer.classList.remove('visible');
      savePreferenceSection.hidden = true;
      saveDomainBtn.disabled = true;
      return;
    }

    savePreferenceSection.hidden = false;
    saveDomainBtn.disabled = !currentDomain;

    let savedPreferences: Set<string> | null = null;
    try {
      const loaded = await loadSavedPreferences(currentDomain, tables);
      savedPreferences = loaded.savedPreferences;
      domainPrefMatched = loaded.domainMatched;
      patternPrefMatched = loaded.patternMatched;
      updateSaveStatusLabel();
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
    footer.classList.add('visible');

    selectedTables.clear();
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
        showPatternBuilderPanel();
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
    previewDiv.innerHTML = '';
    selectedTables.clear();
    downloadBtn.disabled = true;
    copyBtn.disabled = true;
    tableList.classList.remove('visible');
    footer.classList.remove('visible');
    savePreferenceSection.hidden = true;
    domainPrefMatched = false;
    patternPrefMatched = false;
    updateSaveStatusLabel();
    saveDomainBtn.disabled = true;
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

  syncExportControls();
}

/**
 * DOM content loaded event handler.
 */
document.addEventListener('DOMContentLoaded', async () => {
  // Setup save domain button once (before extractTables)
  setupSaveDomainButton();

  // Setup options modal sheet and live re-extract toggles
  document.getElementById('openOptionsBtn')?.addEventListener('click', showOptionsPanel);
  document.getElementById('closeOptionsBtn')?.addEventListener('click', hideOptionsPanel);
  document.getElementById('optionsPanel')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      hideOptionsPanel();
    }
  });

  // Setup pattern builder modal sheet close handlers
  document.getElementById('closePatternBtn')?.addEventListener('click', hidePatternBuilderPanel);
  document.getElementById('patternBuilderContent')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      hidePatternBuilderPanel();
    }
  });

  // Allow Escape to dismiss open modal sheets (unless confirm dialog is active)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const confirmDialog = document.getElementById('confirmDialog');
    if (confirmDialog?.classList.contains('visible')) return;
    hideOptionsPanel();
    hidePatternBuilderPanel();
    hidePreferencesPanel();
  });

  ['dropEmptyColumnsCheckbox', 'fillMergedCellsCheckbox', 'includeHiddenCheckbox'].forEach(id => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (input) {
      input.addEventListener('change', () => {
        void extractTables({ preserveLayout: true });
      });
    }
  });

  // Setup persisted filename preset options on the main screen
  document.querySelectorAll<HTMLButtonElement>('#filenamePresets .segmented-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.filenamePreset;
      if (btn.disabled || !isFilenamePreset(preset)) return;
      filenamePreset = preset;
      syncExportControls();
      void storageApi.set({ [STORAGE_KEYS.FILENAME_TEMPLATE]: preset }).catch(error => {
        console.warn('Could not save filename preset:', error);
      });
    });
  });

  // Setup persisted export format toggle (MD / CSV / Excel)
  const formatButtons = document.querySelectorAll<HTMLButtonElement>('#exportFormatGroup .segmented-btn');
  formatButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const format = btn.dataset.exportFormat as DownloadFormat | undefined;
      if (format !== 'markdown' && format !== 'csv' && format !== 'xlsx') return;
      exportFormat = format;
      syncExportControls();
      void storageApi.set({ [STORAGE_KEYS.EXPORT_FORMAT]: format }).catch(error => {
        console.warn('Could not save export format:', error);
      });
    });
  });

  // Setup persisted 3-state header row mode control
  const headerButtons = document.querySelectorAll<HTMLButtonElement>('#headerModeGroup .segmented-btn');
  headerButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.headerMode as HeaderMode | undefined;
      if (mode !== 'auto' && mode !== 'always' && mode !== 'never') return;
      headerMode = mode;
      syncExportControls();
      void storageApi.set({ [STORAGE_KEYS.HEADER_MODE]: mode }).catch(error => {
        console.warn('Could not save header mode:', error);
      });
    });
  });

  await loadExportSettings();
  syncExportControls();

  await extractTables();

  // Instant Copy & Download buttons using the selected export format
  const copyBtn = getElementByIdTyped<HTMLButtonElement>('copyBtn');
  const downloadBtn = getElementByIdTyped<HTMLButtonElement>('downloadBtn');

  copyBtn.addEventListener('click', async () => {
    if (copyBtn.disabled || selectedTables.size === 0 || exportFormat === 'xlsx') return;
    await copyToClipboard(exportFormat);
  });

  downloadBtn.addEventListener('click', () => {
    if (downloadBtn.disabled || selectedTables.size === 0) return;
    downloadFile(exportFormat);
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
        await extractTables({ preserveLayout: true });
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
        domainPrefMatched = false;
        patternPrefMatched = false;
        updateSaveStatusLabel();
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
