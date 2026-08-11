/**
 * P2 table fixture registry — completeness and scale.
 * See tests/TABLE_FIXTURES.md for the full taxonomy.
 *
 * IMPORTANT — these expected values are the intentional specification:
 * they are written from the HTML fixtures and the desired export behavior,
 * NOT captured from a live run of extractTableData / formatToMarkdown.
 *
 * Scope: lock **current product behavior** (tests only).
 * - display-none tables are included (no visibility filter)
 * - SPA inject is found when extract is re-run after DOM append
 * - same-origin iframe tables are NOT found on the main document (known gap)
 *
 * If a test fails, fix the product (or correct a mistaken expectation).
 * Do not "fix" by overwriting expected* from a buggy run.
 */

export type P2FixtureKind = 'export' | 'spa-inject' | 'iframe-gap';

export interface P2FixtureEntry {
  /** Stable table id (HTML id + golden filename stem when exported) */
  id: string;
  /** Gallery HTML file under tests/fixtures/gallery/ (static fixtures) */
  file?: string;
  /** Why this fixture exists (failure mode) */
  risk: string;
  /** Fixture kind — drives which assertions run */
  kind: P2FixtureKind;
  /** Expected page heading from resolveTableHeading */
  heading?: string;
  /**
   * Intentional rectangular grid after extraction.
   * Primary contract for extractTableData (export / spa fixtures).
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
  /** Must appear in extractTablesFromDocument results (e.g. display-none) */
  mustIncludeInDocument?: boolean;
  /** Must NOT appear in main-document extract (e.g. iframe-gap) */
  mustNotIncludeInDocument?: boolean;
}

/** Intentional wide header labels: C01 … C16 */
export const WIDE_COL_COUNT = 16;

export function wideColLabel(index1Based: number): string {
  return `C${String(index1Based).padStart(2, '0')}`;
}

/** Intentional wide grid: header + 2 data rows (matches 07-scale.html). */
export function buildWideManyColumnsGrid(): string[][] {
  const header = Array.from({ length: WIDE_COL_COUNT }, (_, i) =>
    wideColLabel(i + 1)
  );
  const row = (r: number) =>
    Array.from(
      { length: WIDE_COL_COUNT },
      (_, i) => `R${r}${wideColLabel(i + 1)}`
    );
  return [header, row(1), row(2)];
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

/** Intentional tall grid: header + 50 body rows × 4 cols (matches 07-scale.html). */
export const TALL_BODY_ROWS = 50;

export function buildTallManyRowsGrid(): string[][] {
  const header = ['Col A', 'Col B', 'Col C', 'Col D'];
  const body = Array.from({ length: TALL_BODY_ROWS }, (_, i) => {
    const n = i + 1;
    return [`R${n}`, `B${n}`, `C${n}`, String(n)];
  });
  return [header, ...body];
}

/** Intentional SPA-injected table grid (appended at runtime in tests). */
export function buildLateSpaInjectGrid(): string[][] {
  return [
    ['Item', 'Qty'],
    ['Injected', '7'],
  ];
}

/** Intentional iframe table grid (lives only inside iframe contentDocument). */
export function buildSameOriginIframeGrid(): string[][] {
  return [
    ['Frame Col', 'Frame Val'],
    ['Inside', '99'],
  ];
}

const wideGrid = buildWideManyColumnsGrid();
const wideHeading = 'Wide Many Columns';
const wideMarkdown = buildMarkdownFromGrid(wideHeading, wideGrid);

const tallGrid = buildTallManyRowsGrid();
const tallHeading = 'Tall Many Rows';
const tallMarkdown = buildMarkdownFromGrid(tallHeading, tallGrid);

const displayNoneGrid: string[][] = [
  ['Metric', 'Value'],
  ['Hidden Alpha', '11'],
  ['Hidden Beta', '22'],
];
const displayNoneHeading = 'Display None Panel';
const displayNoneMarkdown = buildMarkdownFromGrid(
  displayNoneHeading,
  displayNoneGrid
);

const spaGrid = buildLateSpaInjectGrid();
const spaHeading = 'Late Spa Inject';
const spaMarkdown = buildMarkdownFromGrid(spaHeading, spaGrid);

export const P2_FIXTURES: readonly P2FixtureEntry[] = [
  {
    id: 'wide-many-columns',
    file: '07-scale.html',
    kind: 'export',
    risk: '15+ columns — wrong col count or MD pipe drift',
    heading: wideHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: wideGrid,
    expectedMarkdown: wideMarkdown,
    mustContain: [
      '| C01 | C02 |',
      '| C15 | C16 |',
      '| R1C01 |',
      '| R2C16 |',
    ],
    mustNotContain: [
      // Collapsed last columns
      '| C01 | C02 | C03 | C04 | C05 | C06 | C07 | C08 | C09 | C10 | C11 | C12 | C13 | C14 | C15 |\n',
    ],
  },
  {
    id: 'tall-many-rows',
    file: '07-scale.html',
    kind: 'export',
    risk: 'Large body — row drop / memory / incomplete MD',
    heading: tallHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: tallGrid,
    expectedMarkdown: tallMarkdown,
    mustContain: [
      '| Col A | Col B | Col C | Col D |',
      '| R1 | B1 | C1 | 1 |',
      '| R50 | B50 | C50 | 50 |',
    ],
    mustNotContain: [
      // Must not stop early
      '| R51 |',
    ],
  },
  {
    id: 'display-none',
    file: '08-completeness.html',
    kind: 'export',
    risk: 'Table in display:none panel — currently still exported (no visibility filter)',
    heading: displayNoneHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: displayNoneGrid,
    expectedMarkdown: displayNoneMarkdown,
    mustIncludeInDocument: true,
    mustContain: [
      '| Metric | Value |',
      '| Hidden Alpha | 11 |',
      '| Hidden Beta | 22 |',
    ],
    mustNotContain: [],
  },
  {
    id: 'late-spa-inject',
    file: '08-completeness.html',
    kind: 'spa-inject',
    risk: 'Table added after load — re-call extract finds it (UI rescan still a product gap)',
    heading: spaHeading,
    expectedFirstRowIsHeader: true,
    expectedGrid: spaGrid,
    expectedMarkdown: spaMarkdown,
    mustContain: ['| Item | Qty |', '| Injected | 7 |'],
    mustNotContain: [],
  },
  {
    id: 'same-origin-iframe',
    file: '08-completeness.html',
    kind: 'iframe-gap',
    risk: 'Table inside iframe is invisible to main-document extract (known product gap)',
    heading: 'Iframe Table',
    expectedFirstRowIsHeader: true,
    expectedGrid: buildSameOriginIframeGrid(),
    mustNotIncludeInDocument: true,
  },
];
