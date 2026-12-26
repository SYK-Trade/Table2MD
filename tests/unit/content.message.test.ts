/**
 * Regression tests for content script hover-dwell highlighting message handling.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CONFIG } from '../../src/content/table-extractor';

type MessageListener = (
  request: { action?: string; tableId?: string },
  sender: unknown,
  sendResponse: (response?: unknown) => void
) => boolean;

describe('content script hover-dwell highlighting', () => {
  let listener: MessageListener;
  let tableAId: string;
  let tableBId: string;
  let tableA: HTMLTableElement;
  let tableB: HTMLTableElement;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();

    document.body.innerHTML = `
      <table id="a"><thead><tr><th>Name</th><th>Val</th></tr></thead><tbody><tr><td>A</td><td>1</td></tr></tbody></table>
      <table id="b"><thead><tr><th>Name</th><th>Val</th></tr></thead><tbody><tr><td>B</td><td>2</td></tr></tbody></table>
    `;
    tableA = document.getElementById('a') as HTMLTableElement;
    tableB = document.getElementById('b') as HTMLTableElement;
    window.scrollTo = vi.fn();

    const addListener = vi.mocked(chrome.runtime.onMessage.addListener);
    addListener.mockClear();

    await import('../../src/content/content');
    listener = addListener.mock.calls[addListener.mock.calls.length - 1][0] as MessageListener;

    const extracted = await new Promise<{ tables: Array<{ id: string }> }>((resolve) => {
      listener({ action: 'extractTables' }, {}, (res) => resolve(res as { tables: Array<{ id: string }> }));
    });
    tableAId = extracted.tables[0].id;
    tableBId = extracted.tables[1].id;
  });

  afterEach(() => {
    listener({ action: 'clearAllHighlights' }, {}, vi.fn());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not flash or scroll when sweeping across tables without stopping', () => {
    listener({ action: 'flashTable', tableId: tableAId }, {}, vi.fn());
    vi.advanceTimersByTime(100);
    listener({ action: 'unflashTable', tableId: tableAId }, {}, vi.fn());

    listener({ action: 'flashTable', tableId: tableBId }, {}, vi.fn());
    vi.advanceTimersByTime(100);
    listener({ action: 'unflashTable', tableId: tableBId }, {}, vi.fn());

    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY * 2);

    expect(tableA.classList.contains('table2md-flash')).toBe(false);
    expect(tableB.classList.contains('table2md-flash')).toBe(false);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('flashes and scrolls only after dwelling on a table for the full debounce delay', () => {
    listener({ action: 'flashTable', tableId: tableAId }, {}, vi.fn());
    vi.advanceTimersByTime(100);
    listener({ action: 'unflashTable', tableId: tableAId }, {}, vi.fn());

    listener({ action: 'flashTable', tableId: tableBId }, {}, vi.fn());
    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY - 1);
    expect(tableB.classList.contains('table2md-flash')).toBe(false);

    vi.advanceTimersByTime(1);
    expect(tableA.classList.contains('table2md-flash')).toBe(false);
    expect(tableB.classList.contains('table2md-flash')).toBe(true);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('keeps pending flash when a late unflash arrives for a different table', () => {
    listener({ action: 'flashTable', tableId: tableAId }, {}, vi.fn());
    listener({ action: 'flashTable', tableId: tableBId }, {}, vi.fn());
    listener({ action: 'unflashTable', tableId: tableAId }, {}, vi.fn());

    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY);

    expect(tableA.classList.contains('table2md-flash')).toBe(false);
    expect(tableB.classList.contains('table2md-flash')).toBe(true);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('cancels pending unflash immediately when re-entering an already-flashed table', () => {
    listener({ action: 'flashTable', tableId: tableAId }, {}, vi.fn());
    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY);
    expect(tableA.classList.contains('table2md-flash')).toBe(true);

    listener({ action: 'unflashTable', tableId: tableAId }, {}, vi.fn());
    vi.advanceTimersByTime(100);
    listener({ action: 'flashTable', tableId: tableAId }, {}, vi.fn());

    // Past the original unflash deadline, highlight should remain active
    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY - 100);
    expect(tableA.classList.contains('table2md-flash')).toBe(true);
  });
});
