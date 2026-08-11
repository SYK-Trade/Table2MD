/**
 * P1 table fixture registry — semantic / selection quality.
 * See tests/TABLE_FIXTURES.md for the full taxonomy.
 *
 * IMPORTANT — these expected values are the intentional specification:
 * they are written from the HTML fixtures and the desired export behavior,
 * NOT captured from a live run of extractTableData / formatToMarkdown.
 *
 * If a test fails, fix the product (or correct a mistaken expectation).
 * Do not "fix" by overwriting expected* from a buggy run.
 */

export interface P1DocumentTableSpec {
  /** HTML id of the table element */
  tableId: string;
  heading: string;
  expectedGrid: string[][];
  expectedFirstRowIsHeader?: boolean;
}

export interface P1FixtureEntry {
  /** Stable table id (HTML id + golden filename stem when exported) */
  id: string;
  /** Gallery HTML file under tests/fixtures/gallery/ */
  file: string;
  /** Why this fixture exists (failure mode) */
  risk: string;
  /** Expected page heading from resolveTableHeading */
  heading?: string;
  /**
   * Intentional rectangular grid after extraction.
   * Primary contract for extractTableData (export fixtures).
   */
  expectedGrid?: string[][];
  /**
   * Intentional full Markdown export string (hand-written).
   * Primary contract for formatToMarkdown(heading + grid + firstRowIsHeader).
   */
  expectedMarkdown?: string;
  /** Failure-mode probes that MUST appear if the risk is handled correctly. */
  mustContain?: string[];
  /** Classic bug shapes that MUST NOT appear. */
  mustNotContain?: string[];
  /** Auto header flag contract from detectFirstRowIsHeader */
  expectedFirstRowIsHeader?: boolean;
  /**
   * When true: table must not appear in extractTablesFromDocument results.
   * Used for role-presentation / tiny-1x1.
   */
  shouldExclude?: boolean;
  /**
   * Document-level multi-table cases (nested): expected extracted tables by HTML id.
   */
  expectedDocumentTables?: P1DocumentTableSpec[];
}

export const P1_FIXTURES: readonly P1FixtureEntry[] = [
  {
    id: 'no-thead-all-td',
    file: '05-semantics.html',
    risk: 'Header detection wrong when no thead and all td',
    heading: 'No Thead All Td',
    expectedFirstRowIsHeader: false,
    expectedGrid: [
      ['Alice', '30'],
      ['Bob', '25'],
    ],
    expectedMarkdown: `## No Thead All Td

| Column 1 | Column 2 |
| --- | --- |
| Alice | 30 |
| Bob | 25 |
`,
    mustContain: [
      '| Column 1 | Column 2 |',
      '| Alice | 30 |',
      '| Bob | 25 |',
    ],
    mustNotContain: [
      // First data row must not be promoted to the header row alone
      '| Alice | 30 |\n| --- |',
    ],
  },
  {
    id: 'first-row-not-header',
    file: '05-semantics.html',
    risk: 'First row is data (label-like but all td) must not become MD header',
    heading: 'First Row Not Header',
    expectedFirstRowIsHeader: false,
    expectedGrid: [
      ['Name', 'Score'],
      ['Widget', '42'],
      ['Gadget', '17'],
    ],
    expectedMarkdown: `## First Row Not Header

| Column 1 | Column 2 |
| --- | --- |
| Name | Score |
| Widget | 42 |
| Gadget | 17 |
`,
    mustContain: [
      '| Column 1 | Column 2 |',
      '| Name | Score |',
      '| Widget | 42 |',
    ],
    mustNotContain: [
      // Bug: treating Name/Score as the GFM header row
      '| Name | Score |\n| --- | --- |',
    ],
  },
  {
    id: 'th-in-first-column',
    file: '05-semantics.html',
    risk: 'Row headers only (mixed th/td first row) — ambiguous header model',
    heading: 'Th In First Column',
    expectedFirstRowIsHeader: false,
    expectedGrid: [
      ['Name', 'Alice'],
      ['Age', '30'],
    ],
    expectedMarkdown: `## Th In First Column

| Column 1 | Column 2 |
| --- | --- |
| Name | Alice |
| Age | 30 |
`,
    mustContain: [
      '| Column 1 | Column 2 |',
      '| Name | Alice |',
      '| Age | 30 |',
    ],
    mustNotContain: [
      // Bug: promoting key/value first row to MD header (Alice becomes a column name)
      '| Name | Alice |\n| --- | --- |',
    ],
  },
  {
    id: 'caption',
    file: '05-semantics.html',
    risk: 'Caption must win over nearby heading',
    heading: 'Sales Q1',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['Product', 'Units'],
      ['Alpha', '12'],
      ['Beta', '8'],
    ],
    expectedMarkdown: `## Sales Q1

| Product | Units |
| --- | --- |
| Alpha | 12 |
| Beta | 8 |
`,
    mustContain: ['## Sales Q1', '| Product | Units |', '| Alpha | 12 |'],
    mustNotContain: ['## Section Title'],
  },
  {
    id: 'aria-label-table',
    file: '05-semantics.html',
    risk: 'aria-label provides heading without nearby h*',
    heading: 'Pricing table',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['Plan', 'Price'],
      ['Basic', '9'],
      ['Pro', '29'],
    ],
    expectedMarkdown: `## Pricing table

| Plan | Price |
| --- | --- |
| Basic | 9 |
| Pro | 29 |
`,
    mustContain: ['## Pricing table', '| Plan | Price |', '| Basic | 9 |'],
    mustNotContain: ['## Untitled Table'],
  },
  {
    id: 'nearby-heading',
    file: '05-semantics.html',
    risk: 'Classic preceding h1–h6 heading pairing',
    heading: 'Nearby Heading Table',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['City', 'Pop'],
      ['Oslo', '700k'],
    ],
    expectedMarkdown: `## Nearby Heading Table

| City | Pop |
| --- | --- |
| Oslo | 700k |
`,
    mustContain: ['## Nearby Heading Table', '| City | Pop |', '| Oslo | 700k |'],
    mustNotContain: [],
  },
  {
    id: 'untitled',
    file: '05-semantics.html',
    risk: 'No caption / aria / heading → Untitled Table fallback',
    heading: 'Untitled Table',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['X', 'Y'],
      ['1', '2'],
    ],
    expectedMarkdown: `## Untitled Table

| X | Y |
| --- | --- |
| 1 | 2 |
`,
    mustContain: ['## Untitled Table', '| X | Y |', '| 1 | 2 |'],
    mustNotContain: [],
  },
  {
    id: 'nested-tables',
    file: '06-layout-noise.html',
    risk: 'Nested table double-count or smash outer cell text',
    // Document-level contract: outer + inner both present; outer cell empty of nested text
    expectedDocumentTables: [
      {
        tableId: 'nested-tables',
        heading: 'Nested Tables',
        expectedFirstRowIsHeader: true,
        expectedGrid: [
          ['Label', 'Details'],
          ['Outer row', ''],
        ],
      },
      {
        tableId: 'nested-tables-inner',
        heading: 'Nested Tables',
        expectedFirstRowIsHeader: true,
        expectedGrid: [
          ['Inner A', 'Inner B'],
          ['x', 'y'],
        ],
      },
    ],
    // Single-table export for outer id (primary registry key)
    heading: 'Nested Tables',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['Label', 'Details'],
      ['Outer row', ''],
    ],
    expectedMarkdown: `## Nested Tables

| Label | Details |
| --- | --- |
| Outer row |  |
`,
    mustContain: ['| Label | Details |', '| Outer row |  |'],
    mustNotContain: [
      // Smashed nested text in outer cell
      'Inner A',
      'Inner B',
      '| x | y |',
    ],
  },
  {
    id: 'role-presentation',
    file: '06-layout-noise.html',
    risk: 'Layout table role=presentation is noise and must be filtered',
    shouldExclude: true,
  },
  {
    id: 'tiny-1x1',
    file: '06-layout-noise.html',
    risk: '1×1 decorative table should be filtered',
    shouldExclude: true,
  },
  {
    id: 'pure-link-nav',
    file: '06-layout-noise.html',
    risk: 'Single-row pure-link nav chrome should be filtered',
    shouldExclude: true,
  },
  {
    id: 'summary-footer-row',
    file: '05-semantics.html',
    risk: 'Median-style footer row looks like noise but is wanted data',
    heading: 'Summary Footer Row',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['Name', 'CMP Rs.', 'Count'],
      ['Example Labs', '1949.90', '1'],
      ['Sample Corp', '512.00', '1'],
      ['Median: 14 Co.', '730.95', ''],
    ],
    expectedMarkdown: `## Summary Footer Row

| Name | CMP Rs. | Count |
| --- | --- | --- |
| Example Labs | 1949.90 | 1 |
| Sample Corp | 512.00 | 1 |
| Median: 14 Co. | 730.95 |  |
`,
    mustContain: [
      '| Median: 14 Co. | 730.95 |  |',
      '| Example Labs | 1949.90 | 1 |',
    ],
    mustNotContain: ['Median:14'],
  },
  {
    id: 'tfoot',
    file: '05-semantics.html',
    risk: 'Explicit tfoot must be included and placed after body',
    heading: 'Tfoot Totals',
    expectedFirstRowIsHeader: true,
    expectedGrid: [
      ['Item', 'Qty'],
      ['Apples', '3'],
      ['Bananas', '5'],
      ['Total', '8'],
    ],
    expectedMarkdown: `## Tfoot Totals

| Item | Qty |
| --- | --- |
| Apples | 3 |
| Bananas | 5 |
| Total | 8 |
`,
    mustContain: ['| Total | 8 |', '| Bananas | 5 |', '| Apples | 3 |'],
    mustNotContain: [],
  },
];
