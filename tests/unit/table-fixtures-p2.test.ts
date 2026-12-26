/**
 * P2 fixture tests — completeness and scale (current product behavior).
 *
 * Specs live in tests/fixtures/p2-registry.ts (hand-authored expectedGrid /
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
  P2_FIXTURES,
  TALL_BODY_ROWS,
  WIDE_COL_COUNT,
  type P2FixtureEntry,
} from '../fixtures/p2-registry';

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

function loadTable(fixture: P2FixtureEntry): HTMLTableElement {
  if (!fixture.file) {
    throw new Error(`Fixture ${fixture.id} has no gallery file`);
  }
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

function extractedDomIds(options?: { includeHidden?: boolean }): string[] {
  const extracted = extractTablesFromDocument(document, options);
  const idSet = new Set(extracted.map(t => t.id));
  return Array.from(document.querySelectorAll('table'))
    .filter(t => {
      const fp = t.dataset.table2mdId || t.dataset.tableId;
      return fp != null && idSet.has(fp);
    })
    .map(t => t.id)
    .filter(Boolean);
}

const exportFixtures = P2_FIXTURES.filter(f => f.kind === 'export');
const spaFixture = P2_FIXTURES.find(f => f.kind === 'spa-inject')!;
const iframeFixture = P2_FIXTURES.find(f => f.kind === 'iframe-gap')!;

describe('P2 table fixtures (completeness and scale)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('registry has all 5 P2 ids', () => {
    const ids = P2_FIXTURES.map(f => f.id);
    expect(ids).toEqual([
      'wide-many-columns',
      'tall-many-rows',
      'display-none',
      'late-spa-inject',
      'same-origin-iframe',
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

  describe('display-none visibility filter', () => {
    it('is excluded by default and included when includeHidden is true', () => {
      const fixture = P2_FIXTURES.find(f => f.id === 'display-none')!;
      document.body.innerHTML = loadGalleryHtml(fixture.file!);

      const domTable = document.getElementById('display-none');
      expect(domTable).not.toBeNull();
      // Ancestor is the hidden panel
      expect(
        (domTable!.closest('#hidden-panel') as HTMLElement | null)?.style
          .display
      ).toBe('none');

      const defaultIds = extractedDomIds();
      expect(defaultIds).not.toContain('display-none');
      expect(defaultIds).toContain('completeness-keep');

      const withHiddenIds = extractedDomIds({ includeHidden: true });
      expect(withHiddenIds).toContain('display-none');
      expect(withHiddenIds).toContain('completeness-keep');
    });
  });

  describe('late-spa-inject', () => {
    it(`finds table only after DOM append — ${spaFixture.risk}`, () => {
      document.body.innerHTML = loadGalleryHtml(spaFixture.file!);

      // Before inject: host empty, no table id
      expect(document.getElementById('late-spa-inject')).toBeNull();
      expect(extractedDomIds()).not.toContain('late-spa-inject');

      // Inject intentional table (matches registry formula)
      const host = document.getElementById('spa-host');
      expect(host).not.toBeNull();
      host!.innerHTML = `
        <h2>Late Spa Inject</h2>
        <table id="late-spa-inject">
          <thead>
            <tr><th>Item</th><th>Qty</th></tr>
          </thead>
          <tbody>
            <tr><td>Injected</td><td>7</td></tr>
          </tbody>
        </table>
      `;

      const table = document.getElementById(
        'late-spa-inject'
      ) as HTMLTableElement;
      expect(table).not.toBeNull();

      const data = extractTableData(table);
      expect(data).toEqual(spaFixture.expectedGrid);

      const heading = resolveTableHeading(table, buildHeadingCache());
      expect(heading).toBe(spaFixture.heading);

      const ids = extractedDomIds();
      expect(ids).toContain('late-spa-inject');

      const markdown = formatToMarkdown([
        {
          id: '0',
          heading,
          data,
          firstRowIsHeader: detectFirstRowIsHeader(table),
        },
      ]);
      expect(normalizeNewlines(markdown)).toBe(
        normalizeNewlines(spaFixture.expectedMarkdown ?? '')
      );
    });
  });

  describe('same-origin-iframe', () => {
    it(`is found via same-origin iframe walk — ${iframeFixture.risk}`, () => {
      document.body.innerHTML = loadGalleryHtml(iframeFixture.file!);

      const iframe = document.getElementById(
        'iframe-host'
      ) as HTMLIFrameElement | null;
      expect(iframe).not.toBeNull();

      // Populate same-origin iframe document with a real data table
      const doc = iframe!.contentDocument;
      expect(doc).not.toBeNull();
      doc!.open();
      doc!.write(`<!DOCTYPE html><html><body>
        <h2>Iframe Table</h2>
        <table id="same-origin-iframe">
          <thead>
            <tr><th>Frame Col</th><th>Frame Val</th></tr>
          </thead>
          <tbody>
            <tr><td>Inside</td><td>99</td></tr>
          </tbody>
        </table>
      </body></html>`);
      doc!.close();

      const iframeTable = doc!.getElementById(
        'same-origin-iframe'
      ) as HTMLTableElement | null;
      expect(iframeTable).not.toBeNull();

      // Direct extract on the iframe table still works (data is valid)
      const iframeData = extractTableData(iframeTable!);
      expect(iframeData).toEqual(iframeFixture.expectedGrid);

      // Extract walks same-origin iframes
      expect(document.getElementById('same-origin-iframe')).toBeNull();
      const all = extractTablesFromDocument();
      const frameEntry = all.find(t =>
        t.data.some(row => row.includes('Inside') && row.includes('99'))
      );
      expect(frameEntry).toBeDefined();
      expect(frameEntry!.heading).toBe('Iframe Table');
      expect(frameEntry!.data).toEqual(iframeFixture.expectedGrid);
      // Sibling keep table still present
      expect(extractedDomIds()).toContain('completeness-keep');
    });
  });

  describe('regression probes (wrong logic must fail)', () => {
    it('wide-many-columns keeps 16 columns end-to-end', () => {
      const fixture = P2_FIXTURES.find(f => f.id === 'wide-many-columns')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[0]).toHaveLength(WIDE_COL_COUNT);
      expect(data[0][0]).toBe('C01');
      expect(data[0][WIDE_COL_COUNT - 1]).toBe('C16');
      expect(data.every(row => row.length === WIDE_COL_COUNT)).toBe(true);

      const md = formatToMarkdown([
        {
          id: '0',
          heading: fixture.heading!,
          data,
          firstRowIsHeader: true,
        },
      ]);
      const headerLine = md.split('\n').find(l => l.startsWith('| C01'));
      expect(headerLine).toBeDefined();
      expect(countMdColumns(headerLine!)).toBe(WIDE_COL_COUNT);
    });

    it('tall-many-rows keeps all 50 body rows plus header', () => {
      const fixture = P2_FIXTURES.find(f => f.id === 'tall-many-rows')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data).toHaveLength(TALL_BODY_ROWS + 1);
      expect(data[1]).toEqual(['R1', 'B1', 'C1', '1']);
      expect(data[TALL_BODY_ROWS]).toEqual(['R50', 'B50', 'C50', '50']);
      expect(data.every(row => row.length === 4)).toBe(true);
    });

    it('display-none is hidden by default and opt-in with includeHidden', () => {
      document.body.innerHTML = loadGalleryHtml('08-completeness.html');
      expect(extractedDomIds()).not.toContain('display-none');
      expect(extractedDomIds({ includeHidden: true })).toContain('display-none');
    });
  });
});
