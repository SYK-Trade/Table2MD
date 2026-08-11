/**
 * P1 fixture tests — intentional specs for semantic / selection quality.
 *
 * Specs live in tests/fixtures/p1-registry.ts (hand-authored expectedGrid /
 * expectedMarkdown / exclude contracts). These tests exercise product logic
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
import { P1_FIXTURES, type P1FixtureEntry } from '../fixtures/p1-registry';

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

function loadTable(fixture: P1FixtureEntry): HTMLTableElement {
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
  const cells = trimmed.slice(1, -1).split(' | ');
  return cells.length;
}

const exportFixtures = P1_FIXTURES.filter(f => !f.shouldExclude);
const excludeFixtures = P1_FIXTURES.filter(f => f.shouldExclude);

describe('P1 table fixtures (intentional correctness)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('registry has all 13 P1 ids', () => {
    const ids = P1_FIXTURES.map(f => f.id);
    expect(ids).toEqual([
      'no-thead-all-td',
      'first-row-not-header',
      'th-in-first-column',
      'caption',
      'aria-label-table',
      'nearby-heading',
      'untitled',
      'nested-tables',
      'role-presentation',
      'tiny-1x1',
      'pure-link-nav',
      'summary-footer-row',
      'tfoot',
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

  for (const fixture of excludeFixtures) {
    describe(fixture.id, () => {
      it(`is excluded from document extract — ${fixture.risk}`, () => {
        document.body.innerHTML = loadGalleryHtml(fixture.file);
        const domTable = document.getElementById(fixture.id);
        expect(domTable).not.toBeNull();

        const extracted = extractTablesFromDocument();
        const idSet = new Set(extracted.map(t => t.id));
        const extractedDomIds = Array.from(document.querySelectorAll('table'))
          .filter(t => {
            const fp = t.dataset.table2mdId || t.dataset.tableId;
            return fp != null && idSet.has(fp);
          })
          .map(t => t.id);

        expect(extractedDomIds).not.toContain(fixture.id);
        // Sibling real table still present in layout gallery
        if (fixture.file === '06-layout-noise.html') {
          expect(extractedDomIds).toContain('layout-noise-keep');
        }
      });
    });
  }

  describe('regression probes (wrong logic must fail)', () => {
    it('no-thead-all-td uses synthetic columns; Alice stays in body', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'no-thead-all-td')!;
      const table = loadTable(fixture);
      expect(detectFirstRowIsHeader(table)).toBe(false);

      const md = formatToMarkdown([
        {
          id: '0',
          heading: fixture.heading!,
          data: extractTableData(table),
          firstRowIsHeader: false,
        },
      ]);
      expect(md).toContain('| Column 1 | Column 2 |');
      expect(md).toContain('| Alice | 30 |');
      // Alice must not be the only content of the header row
      const lines = md.split('\n');
      const headerLine = lines.find(l => l.startsWith('| Column'));
      expect(headerLine).toBeDefined();
      expect(headerLine).not.toContain('Alice');
    });

    it('th-in-first-column does not promote Name|Alice to MD header', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'th-in-first-column')!;
      const table = loadTable(fixture);
      expect(detectFirstRowIsHeader(table)).toBe(false);

      const data = extractTableData(table);
      expect(data[0]).toEqual(['Name', 'Alice']);

      const md = formatToMarkdown([
        {
          id: '0',
          heading: fixture.heading!,
          data,
          firstRowIsHeader: false,
        },
      ]);
      expect(md).toContain('| Column 1 | Column 2 |');
      expect(md).toMatch(/\| Name \| Alice \|/);
      // Header row is synthetic, not Name|Alice
      const headerLine = md
        .split('\n')
        .find(l => l.startsWith('|') && l.includes('---') === false);
      expect(headerLine).toContain('Column 1');
    });

    it('caption wins over nearby Section Title heading', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'caption')!;
      const table = loadTable(fixture);
      const heading = resolveTableHeading(table, buildHeadingCache());
      expect(heading).toBe('Sales Q1');
      expect(heading).not.toBe('Section Title');
    });

    it('nested-tables: outer cell empty of nested text; both tables extracted', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'nested-tables')!;
      document.body.innerHTML = loadGalleryHtml(fixture.file);

      const outer = document.getElementById('nested-tables') as HTMLTableElement;
      const outerData = extractTableData(outer);
      expect(outerData).toEqual([
        ['Label', 'Details'],
        ['Outer row', ''],
      ]);
      const flat = outerData.flat().join(' ');
      expect(flat).not.toContain('Inner A');
      expect(flat).not.toContain('x y');

      const extracted = extractTablesFromDocument();
      const idSet = new Set(extracted.map(t => t.id));
      const ids = Array.from(document.querySelectorAll('table'))
        .filter(t => {
          const fp = t.dataset.table2mdId || t.dataset.tableId;
          return fp != null && idSet.has(fp);
        })
        .map(t => t.id);
      expect(ids).toContain('nested-tables');
      expect(ids).toContain('nested-tables-inner');

      for (const spec of fixture.expectedDocumentTables ?? []) {
        const el = document.getElementById(spec.tableId) as HTMLTableElement;
        expect(extractTableData(el)).toEqual(spec.expectedGrid);
        expect(resolveTableHeading(el, buildHeadingCache())).toBe(spec.heading);
        expect(detectFirstRowIsHeader(el)).toBe(
          spec.expectedFirstRowIsHeader ?? true
        );
      }
    });

    it('summary-footer-row keeps Median row in export', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'summary-footer-row')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);
      expect(data[data.length - 1][0]).toBe('Median: 14 Co.');

      const md = formatToMarkdown([
        {
          id: '0',
          heading: fixture.heading!,
          data,
          firstRowIsHeader: true,
        },
      ]);
      expect(md).toContain('Median: 14 Co.');
    });

    it('tfoot Total row appears after body rows', () => {
      const fixture = P1_FIXTURES.find(f => f.id === 'tfoot')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);
      expect(data).toEqual([
        ['Item', 'Qty'],
        ['Apples', '3'],
        ['Bananas', '5'],
        ['Total', '8'],
      ]);
    });
  });
});
