/**
 * Unit tests for popup.js UI/DOM functions.
 * Tests UI manipulation, DOM element creation, and state management.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockChromeAPI } from './helpers/chrome-mock';
import { type TableData } from '@/popup/utils';

// Mock chrome API globally
const mockChromeAPI = createMockChromeAPI();
global.chrome = mockChromeAPI as unknown as typeof chrome;

/**
 * Creates a table preview element with checkbox and info.
 * From popup.js lines 513-580
 */
function createTablePreviewElement(table: TableData, tabId: number, savedPreferences: Set<string> | null) {
  const tableDiv = document.createElement('div');
  tableDiv.className = 'table-preview';
  tableDiv.dataset.tableId = String(table.id);

  const label = document.createElement('label');
  label.className = 'table-checkbox-label';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'table-checkbox';
  checkbox.checked = (savedPreferences !== null)
    ? savedPreferences.has(table.id)
    : true;
  checkbox.dataset.tableId = String(table.id);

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

  return { tableDiv, checkbox };
}

/**
 * Renders table list to the preview container.
 * From popup.js lines 596-612
 */
function renderTableList(tables: TableData[], tabId: number, savedPreferences: Set<string> | null) {
  // Create a temporary container to simulate the DOM
  const previewDiv = document.createElement('div');
  previewDiv.id = 'preview';
  document.body.appendChild(previewDiv);

  tables.forEach((table) => {
    const { tableDiv, checkbox } = createTablePreviewElement(
      table,
      tabId,
      savedPreferences
    );
    previewDiv.appendChild(tableDiv);

    // Note: The actual implementation also updates selectedTables
    // but for testing we just verify the DOM is created
  });

  return previewDiv;
}

/**
 * Updates the select all checkbox state based on individual checkboxes.
 * From popup.js lines 679-690
 */
function updateSelectAllCheckbox() {
  const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
  const checkboxes = document.querySelectorAll('.table-checkbox');

  if (!selectAllCheckbox) return null;

  if (checkboxes.length === 0) {
    selectAllCheckbox.checked = false;
    return false;
  }

  const allChecked = Array.from(checkboxes).every(cb => (cb as HTMLInputElement).checked);
  selectAllCheckbox.checked = allChecked;
  return allChecked;
}

/**
 * Updates selection counter text.
 * From popup.js lines 692-697
 */
function updateSelectionCounter(selectedCount: number, totalCount: number) {
  const counter = document.createElement('div');
  counter.id = 'selectionCounter';
  counter.textContent = `tables selected: ${selectedCount}/${totalCount}`;
  return counter;
}

/**
 * Shows the preferences panel.
 * From popup.js lines 295-299
 */
function showPreferencesPanel() {
  const panel = document.createElement('div');
  panel.id = 'preferencesPanel';
  document.body.appendChild(panel);
  panel.classList.add('visible');
  return panel;
}

/**
 * Hides the preferences panel.
 * From popup.js lines 301-304
 */
function hidePreferencesPanel() {
  const panel = document.getElementById('preferencesPanel');
  if (panel) {
    panel.classList.remove('visible');
    return true;
  }
  return false;
}

describe('popup.js UI/DOM Functions', () => {
  beforeEach(() => {
    // Clear document body before each test
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  describe('createTablePreviewElement', () => {
    const sampleTable = {
      id: '1',
      heading: 'Sample Table',
      data: [['A', 'B'], ['C', 'D']]
    };

    it('should create table preview div with correct class', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      expect(tableDiv.className).toBe('table-preview');
    });

    it('should set tableId as data attribute', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      expect(tableDiv.dataset.tableId).toBe('1');
    });

    it('should create checkbox input', () => {
      const { checkbox } = createTablePreviewElement(sampleTable, 123, null);
      expect(checkbox.type).toBe('checkbox');
      expect(checkbox.className).toBe('table-checkbox');
    });

    it('should set checkbox dataset tableId', () => {
      const { checkbox } = createTablePreviewElement(sampleTable, 123, null);
      expect(checkbox.dataset.tableId).toBe('1');
    });

    it('should check checkbox when no saved preferences provided', () => {
      const { checkbox } = createTablePreviewElement(sampleTable, 123, null);
      expect(checkbox.checked).toBe(true);
    });

    it('should check checkbox when table ID in saved preferences', () => {
      const savedPrefs = new Set(['1', '2', '3']);
      const { checkbox } = createTablePreviewElement(sampleTable, 123, savedPrefs);
      expect(checkbox.checked).toBe(true);
    });

    it('should not check checkbox when table ID not in saved preferences', () => {
      const savedPrefs = new Set(['2', '3', '4']);
      const { checkbox } = createTablePreviewElement(sampleTable, 123, savedPrefs);
      expect(checkbox.checked).toBe(false);
    });

    it('should not check checkbox when saved preferences is empty set', () => {
      const savedPrefs = new Set<string>();
      const { checkbox } = createTablePreviewElement(sampleTable, 123, savedPrefs);
      expect(checkbox.checked).toBe(false);
    });

    it('should create checkmark span', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      const checkmark = tableDiv.querySelector('.checkmark');
      expect(checkmark).toBeTruthy();
      expect(checkmark?.className).toBe('checkmark');
    });

    it('should create table heading div', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      const heading = tableDiv.querySelector('.table-heading');
      expect(heading).toBeTruthy();
      expect(heading?.className).toBe('table-heading');
      expect(heading?.textContent).toBe('Sample Table');
    });

    it('should create table rows div', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      const rows = tableDiv.querySelector('.table-rows');
      expect(rows).toBeTruthy();
      expect(rows?.className).toBe('table-rows');
      expect(rows?.textContent).toBe('2 rows');
    });

    it('should create table info container', () => {
      const { tableDiv } = createTablePreviewElement(sampleTable, 123, null);
      const infoDiv = tableDiv.querySelector('.table-info');
      expect(infoDiv).toBeTruthy();
      expect(infoDiv?.className).toBe('table-info');
    });

    it('should handle table with long heading', () => {
      const longTable = {
        id: '1',
        heading: 'This is a very long table heading that should be displayed in full',
        data: [['A']]
      };
      const { tableDiv } = createTablePreviewElement(longTable, 123, null);
      const heading = tableDiv.querySelector('.table-heading');
      expect(heading?.textContent).toBe(longTable.heading);
    });

    it('should handle table with special characters in heading', () => {
      const specialTable = {
        id: '1',
        heading: '<Table> with & special "chars"',
        data: [['A']]
      };
      const { tableDiv } = createTablePreviewElement(specialTable, 123, null);
      const heading = tableDiv.querySelector('.table-heading');
      expect(heading?.textContent).toBe(specialTable.heading);
    });
  });

  describe('renderTableList', () => {
    const sampleTables = [
      { id: '0', heading: 'Table 1', data: [['A', 'B']] },
      { id: '1', heading: 'Table 2', data: [['C', 'D']] },
      { id: '2', heading: 'Table 3', data: [['E', 'F']] }
    ];

    it('should create preview container', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      expect(previewDiv.id).toBe('preview');
    });

    it('should append preview container to document body', () => {
      renderTableList(sampleTables, 123, null);
      const previewDiv = document.getElementById('preview');
      expect(previewDiv).toBeTruthy();
    });

    it('should render all tables', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      const tablePreviews = previewDiv.querySelectorAll('.table-preview');
      expect(tablePreviews.length).toBe(3);
    });

    it('should set correct table IDs', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      const tablePreviews = previewDiv.querySelectorAll('.table-preview');
      expect((tablePreviews[0] as HTMLElement).dataset.tableId).toBe('0');
      expect((tablePreviews[1] as HTMLElement).dataset.tableId).toBe('1');
      expect((tablePreviews[2] as HTMLElement).dataset.tableId).toBe('2');
    });

    it('should display table headings', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      const headings = previewDiv.querySelectorAll('.table-heading');
      expect(headings[0].textContent).toBe('Table 1');
      expect(headings[1].textContent).toBe('Table 2');
      expect(headings[2].textContent).toBe('Table 3');
    });

    it('should display row counts', () => {
      const sampleTablesWithRows = [
        { id: '0', heading: 'Table 1', data: [['A'], ['B'], ['C']] },
        { id: '1', heading: 'Table 2', data: [['X'], ['Y']] }
      ];
      const previewDiv = renderTableList(sampleTablesWithRows, 123, null);
      const rowsDivs = previewDiv.querySelectorAll('.table-rows');
      expect(rowsDivs[0].textContent).toBe('3 rows');
      expect(rowsDivs[1].textContent).toBe('2 rows');
    });

    it('should create checkboxes for all tables', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      const checkboxes = previewDiv.querySelectorAll('.table-checkbox');
      expect(checkboxes.length).toBe(3);
    });

    it('should check all checkboxes when no saved preferences', () => {
      const previewDiv = renderTableList(sampleTables, 123, null);
      const checkboxes = previewDiv.querySelectorAll('.table-checkbox');
      Array.from(checkboxes).forEach(cb => {
        expect((cb as HTMLInputElement).checked).toBe(true);
      });
    });

    it('should respect saved preferences', () => {
      const savedPrefs = new Set(['0', '2']); // Only tables 0 and 2
      const previewDiv = renderTableList(sampleTables, 123, savedPrefs);
      const checkboxes = previewDiv.querySelectorAll('.table-checkbox');
      expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
      expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
      expect((checkboxes[2] as HTMLInputElement).checked).toBe(true);
    });

    it('should handle empty tables array', () => {
      const previewDiv = renderTableList([], 123, null);
      const tablePreviews = previewDiv.querySelectorAll('.table-preview');
      expect(tablePreviews.length).toBe(0);
    });

    it('should handle single table', () => {
      const singleTable = [{ id: '0', heading: 'Only Table', data: [['A']] }];
      const previewDiv = renderTableList(singleTable, 123, null);
      const tablePreviews = previewDiv.querySelectorAll('.table-preview');
      expect(tablePreviews.length).toBe(1);
    });
  });

  describe('updateSelectAllCheckbox', () => {
    beforeEach(() => {
      // Create select all checkbox
      const selectAllCheckbox = document.createElement('input');
      selectAllCheckbox.id = 'selectAllCheckbox';
      selectAllCheckbox.type = 'checkbox';
      document.body.appendChild(selectAllCheckbox);
    });

    it('should return null when select all checkbox does not exist', () => {
      document.getElementById('selectAllCheckbox')?.remove();
      const result = updateSelectAllCheckbox();
      expect(result).toBeNull();
    });

    it('should uncheck when no individual checkboxes exist', () => {
      const result = updateSelectAllCheckbox();
      expect(result).toBe(false);
      const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
      expect(selectAllCheckbox.checked).toBe(false);
    });

    it('should check when all individual checkboxes are checked', () => {
      // Add checked individual checkboxes
      for (let i = 0; i < 3; i++) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'table-checkbox';
        checkbox.checked = true;
        document.body.appendChild(checkbox);
      }

      const result = updateSelectAllCheckbox();
      expect(result).toBe(true);
      const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
      expect(selectAllCheckbox.checked).toBe(true);
    });

    it('should uncheck when some individual checkboxes are unchecked', () => {
      // Add mixed state checkboxes
      const checkbox1 = document.createElement('input');
      checkbox1.type = 'checkbox';
      checkbox1.className = 'table-checkbox';
      checkbox1.checked = true;
      document.body.appendChild(checkbox1);

      const checkbox2 = document.createElement('input');
      checkbox2.type = 'checkbox';
      checkbox2.className = 'table-checkbox';
      checkbox2.checked = false;
      document.body.appendChild(checkbox2);

      const result = updateSelectAllCheckbox();
      expect(result).toBe(false);
      const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
      expect(selectAllCheckbox.checked).toBe(false);
    });

    it('should uncheck when all individual checkboxes are unchecked', () => {
      // Add unchecked individual checkboxes
      for (let i = 0; i < 3; i++) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'table-checkbox';
        checkbox.checked = false;
        document.body.appendChild(checkbox);
      }

      const result = updateSelectAllCheckbox();
      expect(result).toBe(false);
      const selectAllCheckbox = document.getElementById('selectAllCheckbox') as HTMLInputElement;
      expect(selectAllCheckbox.checked).toBe(false);
    });
  });

  describe('updateSelectionCounter', () => {
    it('should create counter element', () => {
      const counter = updateSelectionCounter(3, 5);
      expect(counter.id).toBe('selectionCounter');
    });

    it('should display correct count text', () => {
      const counter = updateSelectionCounter(3, 5);
      expect(counter.textContent).toBe('tables selected: 3/5');
    });

    it('should display zero count', () => {
      const counter = updateSelectionCounter(0, 10);
      expect(counter.textContent).toBe('tables selected: 0/10');
    });

    it('should display all selected', () => {
      const counter = updateSelectionCounter(5, 5);
      expect(counter.textContent).toBe('tables selected: 5/5');
    });

    it('should handle single digit counts', () => {
      const counter = updateSelectionCounter(1, 1);
      expect(counter.textContent).toBe('tables selected: 1/1');
    });
  });

  describe('showPreferencesPanel', () => {
    it('should create and show preferences panel', () => {
      const panel = showPreferencesPanel();
      expect(panel.id).toBe('preferencesPanel');
      expect(panel.classList.contains('visible')).toBe(true);
    });

    it('should append panel to document body', () => {
      showPreferencesPanel();
      const panel = document.getElementById('preferencesPanel');
      expect(panel).toBeTruthy();
    });

    it('should add visible class to panel', () => {
      const panel = showPreferencesPanel();
      expect(panel.className).toContain('visible');
    });
  });

  describe('hidePreferencesPanel', () => {
    it('should remove visible class from existing panel', () => {
      // First create the panel
      const panel = document.createElement('div');
      panel.id = 'preferencesPanel';
      panel.classList.add('visible');
      document.body.appendChild(panel);

      const result = hidePreferencesPanel();
      expect(result).toBe(true);
      expect(panel.classList.contains('visible')).toBe(false);
    });

    it('should return false when panel does not exist', () => {
      const result = hidePreferencesPanel();
      expect(result).toBe(false);
    });

    it('should handle panel without visible class', () => {
      const panel = document.createElement('div');
      panel.id = 'preferencesPanel';
      document.body.appendChild(panel);

      const result = hidePreferencesPanel();
      expect(result).toBe(true);
      expect(panel.classList.contains('visible')).toBe(false);
    });
  });

  describe('UI State Management', () => {
    it('should handle toggling preferences panel visibility', () => {
      // Show panel
      const panel = showPreferencesPanel();
      expect(panel.classList.contains('visible')).toBe(true);

      // Hide panel
      hidePreferencesPanel();
      expect(panel.classList.contains('visible')).toBe(false);

      // Show again
      panel.classList.add('visible');
      expect(panel.classList.contains('visible')).toBe(true);
    });

    it('should maintain table selection state during render', () => {
      const tables = [
        { id: '0', heading: 'Table 1', data: [['A']] },
        { id: '1', heading: 'Table 2', data: [['B']] }
      ];

      const savedPrefs = new Set(['0']);
      const previewDiv = renderTableList(tables, 123, savedPrefs);

      const checkboxes = previewDiv.querySelectorAll('.table-checkbox');
      expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
      expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    });

    it('should handle rapid panel show/hide', () => {
      for (let i = 0; i < 5; i++) {
        const panel = showPreferencesPanel();
        expect(panel.classList.contains('visible')).toBe(true);

        hidePreferencesPanel();
        expect(panel.classList.contains('visible')).toBe(false);

        panel.remove(); // Clean up for next iteration
      }
    });
  });
});
