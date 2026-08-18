/**
 * P3 table fixture registry — edge locales / out-of-scope.
 * See tests/TABLE_FIXTURES.md for the full taxonomy.
 *
 * IMPORTANT — these expected values are the intentional specification:
 * they are written from the HTML fixtures and the desired export behavior,
 * NOT captured from a live run of extractTableData / formatToMarkdown.
 *
 * Scope: lock **current product behavior** for Unicode-preserving export.
 * - RTL / CJK / combining marks pass through extract + GFM format intact
 * - Div-based ARIA grids are NOT extracted (tables only; product gap / non-goal)
 *
 * Note: normalizeText keeps ZWJ/ZWNJ intact and strips other zero-width
 * format chars (ZWSP, WJ, BOM). These fixtures stay on locale text; ZWJ
 * sequences are covered in content.extractor unit tests.
 *
 * If a test fails, fix the product (or correct a mistaken expectation).
 * Do not "fix" by overwriting expected* from a buggy run.
 */

export type P3FixtureKind = 'export' | 'out-of-scope';

export interface P3FixtureEntry {
  /** Stable table / host id (HTML id + golden filename stem when exported) */
  id: string;
  /** Gallery HTML file under tests/fixtures/gallery/ */
  file: string;
  /** Why this fixture exists (failure mode) */
  risk: string;
  /** Fixture kind — drives which assertions run */
  kind: P3FixtureKind;
  /** Expected page heading from resolveTableHeading */
  heading?: string;
  /**
   * Intentional rectangular grid after extraction.
   * Primary contract for extractTableData (export fixtures).
   */
  expectedGrid?: string[][];
  /**
   * Intentional full Markdown export string (hand-written / formula-built).
   * Primary contract for formatToMarkdown.
   */
  expectedMarkdown?: string;
  /** Failure-mode probes that MUST appear if the risk is handled correctly. */
  mustContain?: string[];
  /** Classic bug shapes that MUST NOT appear. */
  mustNotContain?: string[];
  /** Auto header flag contract from detectFirstRowIsHeader */
  expectedFirstRowIsHeader?: boolean;
  /** Must NOT appear in main-document extract (out-of-scope hosts) */
  shouldExcludeFromDocument?: boolean;
}

/** Build intentional GFM Markdown for a simple first-row-header table. */
export function buildMarkdownFromGrid(
  heading: string,
  grid: string[][]
): string {
  if (grid.length === 0) {
    return `## ${heading}\n\n`;
  }
  const header = grid[0];
  const body = grid.slice(1);
  const headerLine = `| ${header.join(' | ')} |`;
  const sepLine = `| ${header.map(() => '---').join(' | ')} |`;
  const bodyLines = body.map(row => `| ${row.join(' | ')} |`);
  return [`## ${heading}`, '', headerLine, sepLine, ...bodyLines, ''].join(
    '\n'
  );
}

/** cafe + combining acute (U+0301) — NFD-style, not precomposed U+00E9 */
export const COMBINING_CAFE = 'cafe\u0301';

/** n + combining tilde (U+0303) + "ino" */
export const COMBINING_NINO = 'n\u0303ino';

/** Precomposed café (U+00E9) control */
export const PRECOMPOSED_CAFE = 'caf\u00e9';

const rtlGrid: string[][] = [
  ['الاسم', 'القيمة'],
  ['أحمد', '12'],
  ['Hello مرحبا', 'mixed'],
];
const rtlHeading = 'Rtl Text';
const rtlMarkdown = buildMarkdownFromGrid(rtlHeading, rtlGrid);

const cjkGrid: string[][] = [
  ['名前', '値'],
  ['東京駅', '100'],
  ['中华人民共和国', '北京'],
];
const cjkHeading = 'Cjk Text';
const cjkMarkdown = buildMarkdownFromGrid(cjkHeading, cjkGrid);

const combiningGrid: string[][] = [
  ['Form', 'Text'],
  ['combining', COMBINING_CAFE],
  ['tilde', COMBINING_NINO],
  ['precomposed', PRECOMPOSED_CAFE],
];
const combiningHeading = 'Combining Marks';
const combiningMarkdown = buildMarkdownFromGrid(
  combiningHeading,
  combiningGrid
);

export const P3_FIXTURES: readonly P3FixtureEntry[] = [
  {
    id: 'rtl-text',
    file: '09-locales.html',
    kind: 'export',
    risk: 'RTL cell content — normalize / direction quirks must not mangle logical text',
    heading: rtlHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: rtlGrid,
    expectedMarkdown: rtlMarkdown,
    mustContain: [
      '| الاسم | القيمة |',
      '| أحمد | 12 |',
      '| Hello مرحبا | mixed |',
      'مرحبا',
    ],
    mustNotContain: [
      // Must not drop RTL runs into empty cells
      '|  | 12 |',
      '| Hello  | mixed |',
    ],
  },
  {
    id: 'cjk-text',
    file: '09-locales.html',
    kind: 'export',
    risk: 'CJK without spaces — width / wrapping assumptions must not split runs',
    heading: cjkHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: cjkGrid,
    expectedMarkdown: cjkMarkdown,
    mustContain: [
      '| 名前 | 値 |',
      '| 東京駅 | 100 |',
      '| 中华人民共和国 | 北京 |',
      '東京駅',
      '中华人民共和国',
    ],
    mustNotContain: [
      // Forced spaces between CJK characters
      '東 京 駅',
      '中 华 人 民 共 和 国',
    ],
  },
  {
    id: 'combining-marks',
    file: '09-locales.html',
    kind: 'export',
    risk: 'Unicode combining characters — escape / normalize must not strip marks',
    heading: combiningHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: combiningGrid,
    expectedMarkdown: combiningMarkdown,
    mustContain: [
      '| Form | Text |',
      `| combining | ${COMBINING_CAFE} |`,
      `| tilde | ${COMBINING_NINO} |`,
      `| precomposed | ${PRECOMPOSED_CAFE} |`,
      COMBINING_CAFE,
      COMBINING_NINO,
    ],
    mustNotContain: [
      // Stripped combining acute would leave bare "cafe" in the combining row
      // (precomposed row is caf\u00e9, so "| cafe |" only appears if marks dropped)
      '| combining | cafe |',
      '| tilde | nino |',
    ],
  },
  {
    id: 'aria-grid-div',
    file: '09-locales.html',
    kind: 'out-of-scope',
    risk: 'Div-based ARIA grid is out of scope unless product expands beyond <table>',
    shouldExcludeFromDocument: true,
  },
];
