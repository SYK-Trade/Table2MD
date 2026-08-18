/**
 * P3 fixture tests — edge locales / out-of-scope (current product behavior).
 *
 * Specs live in tests/fixtures/p3-registry.ts (hand-authored expectedGrid /
 * expectedMarkdown / behavioral contracts). These tests exercise product logic
 * against that contract. They are not characterization snapshots.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildHeadingCache,
  detectFirstRowIsHeader,
  extractTableData,
  extractTablesFromDocument,
  resolveTableHeading,
} from '@/content/table-extractor';
import { formatToMarkdown } from '@/popup/utils';
import {
  COMBINING_CAFE,
  COMBINING_NINO,
  P3_FIXTURES,
  PRECOMPOSED_CAFE,
  type P3FixtureEntry,
} from '../fixtures/p3-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_ROOT = join(__dirname, '..', 'fixtures');
const GALLERY_DIR = join(FIXTURES_ROOT, 'gallery');
const EXPECTED_DIR = join(FIXTURES_ROOT, 'expected');

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function loadGalleryHtml(file: string): string {
  return readFileSync(join(GALLERY_DIR, file), 'utf8');
}

function loadTable(fixture: P3FixtureEntry): HTMLTableElement {
  document.body.innerHTML = loadGalleryHtml(fixture.file);
  const table = document.getElementById(fixture.id) as HTMLTableElement | null;
  if (!table || table.tagName !== 'TABLE') {
    throw new Error(`Table #${fixture.id} not found in ${fixture.file}`);
  }
  return table;
}

function assertRectangular(grid: string[][]): void {
  expect(grid.length).toBeGreaterThan(0);
  const colCount = grid[0].length;
  expect(colCount).toBeGreaterThan(0);
  for (const row of grid) {
    expect(row).toHaveLength(colCount);
  }
}

/** Count GFM table columns on a pipe row (rough; sufficient for bug detection). */
function countMdColumns(line: string): number {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return 0;
  return trimmed.slice(1, -1).split(' | ').length;
}

function extractedDomIds(): string[] {
  const extracted = extractTablesFromDocument();
  return extracted.map(t => {
    const el = document.querySelector(
      `table[data-table2md-id="${t.id}"]`
    ) as HTMLTableElement | null;
    return el?.id ?? '';
  });
}

const exportFixtures = P3_FIXTURES.filter(f => f.kind === 'export');
const ariaGridFixture = P3_FIXTURES.find(f => f.id === 'aria-grid-div')!;

describe('P3 table fixtures (edge locales / out-of-scope)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('registry has all 4 P3 ids', () => {
    const ids = P3_FIXTURES.map(f => f.id);
    expect(ids).toEqual([
      'rtl-text',
      'cjk-text',
      'combining-marks',
      'aria-grid-div',
    ]);
  });

  for (const fixture of exportFixtures) {
    describe(fixture.id, () => {
      it(`extracts the intentional grid — ${fixture.risk}`, () => {
        const table = loadTable(fixture);
        const data = extractTableData(table);

        expect(fixture.expectedGrid, fixture.id).toBeDefined();
        assertRectangular(data);
        expect(data).toEqual(fixture.expectedGrid);
      });

      it('resolves the intentional heading', () => {
        const table = loadTable(fixture);
        const heading = resolveTableHeading(table, buildHeadingCache());
        expect(heading).toBe(fixture.heading);
      });

      it('detects firstRowIsHeader per intentional contract', () => {
        const table = loadTable(fixture);
        expect(detectFirstRowIsHeader(table)).toBe(
          fixture.expectedFirstRowIsHeader
        );
      });

      it(`formats intentional Markdown export — ${fixture.risk}`, () => {
        const table = loadTable(fixture);
        const data = extractTableData(table);
        const heading = resolveTableHeading(table, buildHeadingCache());
        const markdown = formatToMarkdown([
          {
            id: '0',
            heading,
            data,
            firstRowIsHeader: detectFirstRowIsHeader(table),
          },
        ]);

        const actual = normalizeNewlines(markdown);
        const expected = normalizeNewlines(fixture.expectedMarkdown ?? '');

        expect(actual).toBe(expected);

        for (const fragment of fixture.mustContain ?? []) {
          expect(actual, `mustContain: ${JSON.stringify(fragment)}`).toContain(
            fragment
          );
        }
        for (const fragment of fixture.mustNotContain ?? []) {
          expect(
            actual,
            `mustNotContain: ${JSON.stringify(fragment)}`
          ).not.toContain(fragment);
        }

        const tableLines = actual
          .split('\n')
          .filter(line => line.startsWith('|'));
        expect(tableLines.length).toBeGreaterThanOrEqual(2);
        const cols = countMdColumns(tableLines[0]);
        expect(cols).toBe(fixture.expectedGrid![0].length);
        for (const line of tableLines) {
          expect(countMdColumns(line), line).toBe(cols);
        }
      });

      it('keeps expected/*.md golden file in sync with intentional registry MD', () => {
        const goldenPath = join(EXPECTED_DIR, `${fixture.id}.md`);
        expect(existsSync(goldenPath), goldenPath).toBe(true);
        const golden = normalizeNewlines(readFileSync(goldenPath, 'utf8'));
        expect(golden).toBe(normalizeNewlines(fixture.expectedMarkdown ?? ''));
      });
    });
  }

  describe('aria-grid-div', () => {
    it(`is not found in document extract — ${ariaGridFixture.risk}`, () => {
      document.body.innerHTML = loadGalleryHtml(ariaGridFixture.file);

      const host = document.getElementById('aria-grid-div');
      expect(host).not.toBeNull();
      expect(host!.getAttribute('role')).toBe('grid');
      // Host is a div, not a real <table>
      expect(host!.tagName).toBe('DIV');
      expect(host!.tagName).not.toBe('TABLE');
      const tableIds = Array.from(document.querySelectorAll('table')).map(
        t => t.id
      );
      expect(tableIds).not.toContain('aria-grid-div');

      const ids = extractedDomIds();
      expect(ids).not.toContain('aria-grid-div');
      // Positive control: sibling real tables still extracted
      expect(ids).toContain('locales-keep');
      expect(ids).toContain('rtl-text');
      expect(ids).toContain('cjk-text');
      expect(ids).toContain('combining-marks');
    });
  });

  describe('regression probes (wrong logic must fail)', () => {
    it('rtl-text keeps mixed LTR+RTL in a single cell', () => {
      const fixture = P3_FIXTURES.find(f => f.id === 'rtl-text')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[2][0]).toBe('Hello مرحبا');
      expect(data[2][0]).toContain('Hello');
      expect(data[2][0]).toContain('مرحبا');
      expect(data[1][0]).toBe('أحمد');
    });

    it('cjk-text keeps unspaced CJK runs intact', () => {
      const fixture = P3_FIXTURES.find(f => f.id === 'cjk-text')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[1][0]).toBe('東京駅');
      expect(data[2][0]).toBe('中华人民共和国');
      expect(data[1][0]).not.toMatch(/\s/);
      expect(data[2][0]).not.toMatch(/\s/);
    });

    it('combining-marks preserves combining sequences (not NFC-forced away)', () => {
      const fixture = P3_FIXTURES.find(f => f.id === 'combining-marks')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      // Exact intentional sequences (string equality, not NFC normalize)
      expect(data[1][1]).toBe(COMBINING_CAFE);
      expect(data[1][1]).toContain('\u0301');
      expect(data[2][1]).toBe(COMBINING_NINO);
      expect(data[2][1]).toContain('\u0303');
      expect(data[3][1]).toBe(PRECOMPOSED_CAFE);
      expect(data[3][1]).toContain('\u00e9');

      // Mark loss would equal bare base letters
      expect(data[1][1]).not.toBe('cafe');
      expect(data[2][1]).not.toBe('nino');
    });
  });
});
