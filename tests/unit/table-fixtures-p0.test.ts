/**
 * P0 fixture tests — intentional specs for extract + Markdown export.
 *
 * Specs live in tests/fixtures/p0-registry.ts (hand-authored expectedGrid /
 * expectedMarkdown). These tests exercise existing product logic against that
 * contract. They are not characterization snapshots of whatever the code emits.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildHeadingCache,
  detectFirstRowIsHeader,
  extractTableData,
  resolveTableHeading,
} from '@/content/table-extractor';
import { formatToMarkdown } from '@/popup/utils';
import { P0_FIXTURES, type P0FixtureEntry } from '../fixtures/p0-registry';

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

function loadTable(fixture: P0FixtureEntry): HTMLTableElement {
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
  // Split on unescaped pipes: " | " delimiters after escapeMarkdownCell
  const cells = trimmed.slice(1, -1).split(' | ');
  return cells.length;
}

describe('P0 table fixtures (intentional correctness)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('registry has all 11 P0 ids with non-empty intentional expectations', () => {
    const ids = P0_FIXTURES.map(f => f.id);
    expect(ids).toEqual([
      'multi-row-thead',
      'br-in-headers',
      'whitespace-newlines',
      'colspan-header',
      'rowspan-body',
      'colspan-rowspan-mixed',
      'pipe-in-cells',
      'md-special-chars',
      'empty-cells',
      'ragged-rows',
      'trailing-empty-cols',
    ]);
    for (const f of P0_FIXTURES) {
      expect(f.expectedGrid.length, f.id).toBeGreaterThan(0);
      expect(f.expectedMarkdown.length, f.id).toBeGreaterThan(0);
      expect(f.mustContain.length, f.id).toBeGreaterThan(0);
    }
  });

  for (const fixture of P0_FIXTURES) {
    describe(fixture.id, () => {
      it(`extracts the intentional grid — ${fixture.risk}`, () => {
        const table = loadTable(fixture);
        const data = extractTableData(table);

        assertRectangular(data);
        expect(data).toEqual(fixture.expectedGrid);
      });

      it(`resolves the intentional heading`, () => {
        const table = loadTable(fixture);
        const heading = resolveTableHeading(table, buildHeadingCache());
        expect(heading).toBe(fixture.heading);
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
        const expected = normalizeNewlines(fixture.expectedMarkdown);

        // Full export contract (hand-authored)
        expect(actual).toBe(expected);

        // Failure-mode probes (independent of full equality)
        for (const fragment of fixture.mustContain) {
          expect(actual, `mustContain: ${JSON.stringify(fragment)}`).toContain(
            fragment
          );
        }
        for (const fragment of fixture.mustNotContain) {
          expect(
            actual,
            `mustNotContain: ${JSON.stringify(fragment)}`
          ).not.toContain(fragment);
        }

        // Column count stable across header / separator / body rows
        const tableLines = actual
          .split('\n')
          .filter(line => line.startsWith('|'));
        expect(tableLines.length).toBeGreaterThanOrEqual(2);
        const cols = countMdColumns(tableLines[0]);
        expect(cols).toBe(fixture.expectedGrid[0].length);
        for (const line of tableLines) {
          expect(countMdColumns(line), line).toBe(cols);
        }
      });

      it('keeps expected/*.md golden file in sync with intentional registry MD', () => {
        // Goldens are human-reviewable copies of the registry spec — not the
        // source of truth. If this fails, update expected/<id>.md to match
        // p0-registry expectedMarkdown (or fix the registry if the golden is right).
        const goldenPath = join(EXPECTED_DIR, `${fixture.id}.md`);
        expect(existsSync(goldenPath), goldenPath).toBe(true);
        const golden = normalizeNewlines(readFileSync(goldenPath, 'utf8'));
        expect(golden).toBe(normalizeNewlines(fixture.expectedMarkdown));
      });
    });
  }

  // Explicit "would fail if logic regressed" cases for the highest-risk shapes.
  // These do not depend on the registry loop alone.

  describe('regression probes (wrong logic must fail)', () => {
    it('multi-row-thead must not leave a second header row of unit labels only', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'multi-row-thead')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      // Bug: no merge → 4 rows with second row ['','','Rs.','%','%','']
      expect(data).toHaveLength(3);
      expect(data[0][2]).toBe('CMP Rs.');
      expect(data[0][3]).toBe('OPM %');
      expect(data.some(row => row.join('|') === '||Rs.|%|%|')).toBe(false);
    });

    it('br-in-headers must insert space between stacked labels (not CMPRs.)', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'br-in-headers')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[0][1]).toBe('CMP Rs.');
      expect(data[0][1]).not.toBe('CMPRs.');
      expect(data[0][2]).toBe('OPM %');
      expect(data[0][2]).not.toBe('OPM%');
    });

    it('pipe-in-cells must escape pipes so MD column count stays 2', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'pipe-in-cells')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);
      // Extraction keeps raw pipes
      expect(data[1][0]).toBe('|Pipe|');
      expect(data[1][1]).toBe('a|b|c');

      const md = formatToMarkdown([
        {
          id: '0',
          heading: fixture.heading,
          data,
          firstRowIsHeader: true,
        },
      ]);
      // Table body row (not the "## Pipe in Cells" heading)
      const bodyLine = md
        .split('\n')
        .find(l => l.startsWith('|') && l.includes('Pipe'));
      expect(bodyLine).toBeDefined();
      // Escaped form
      expect(bodyLine).toContain('\\|Pipe\\|');
      // Exactly two cells after split on " | "
      expect(countMdColumns(bodyLine!)).toBe(2);
    });

    it('colspan-header must expand to 3 columns with empty covered cell', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'colspan-header')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[0]).toEqual(['Group A', '', 'Solo']);
      expect(data[0]).not.toEqual(['Group A', 'Solo']); // collapsed colspan bug
      expect(data.every(row => row.length === 3)).toBe(true);
    });

    it('rowspan-body must leave empty covered cell (not shift Banana left)', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'rowspan-body')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      // Bug without rowspan expand: ['Banana','5'] padded → Banana under Category
      expect(data[2]).toEqual(['', 'Banana', '5']);
      expect(data[2][0]).not.toBe('Banana');
      expect(data[2][1]).toBe('Banana');
    });

    it('ragged-rows must pad short rows to max column count', () => {
      const fixture = P0_FIXTURES.find(f => f.id === 'ragged-rows')!;
      const table = loadTable(fixture);
      const data = extractTableData(table);

      expect(data[1]).toEqual(['A', 'B', '']);
      expect(data[2]).toEqual(['C', '', '']);
      expect(data.every(row => row.length === 3)).toBe(true);
    });
  });
});
