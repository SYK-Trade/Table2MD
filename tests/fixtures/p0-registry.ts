/**
 * P0 table fixture registry — structural / Markdown grid risks.
 * See tests/TABLE_FIXTURES.md for the full taxonomy.
 *
 * IMPORTANT — these expected values are the intentional specification:
 * they are written from the HTML fixtures and the desired export behavior,
 * NOT captured from a live run of extractTableData / formatToMarkdown.
 *
 * If a test fails, fix the product (or correct a mistaken expectation).
 * Do not "fix" by overwriting expected* from a buggy run.
 */

export interface P0FixtureEntry {
  /** Stable table id (HTML id + golden filename stem) */
  id: string;
  /** Gallery HTML file under tests/fixtures/gallery/ */
  file: string;
  /** Why this fixture exists (failure mode) */
  risk: string;
  /** Expected page heading (from nearby h2) */
  heading: string;
  /**
   * Intentional rectangular grid after extraction (incl. multi-row header merge).
   * Primary contract for extractTableData.
   */
  expectedGrid: string[][];
  /**
   * Intentional full Markdown export string (hand-written).
   * Primary contract for formatToMarkdown(heading + grid).
   */
  expectedMarkdown: string;
  /**
   * Failure-mode probes that MUST appear if the risk is handled correctly.
   * Catches partial/wrong goldens that still "almost" match.
   */
  mustContain: string[];
  /**
   * Classic bug shapes that MUST NOT appear.
   */
  mustNotContain: string[];
}

export const P0_FIXTURES: readonly P0FixtureEntry[] = [
  {
    id: 'multi-row-thead',
    file: '02-headers.html',
    risk: 'Merged/misaligned header cells in MD',
    heading: 'Multi-row Thead',
    // 2-row thead → one merged label row (units joined with a space)
    expectedGrid: [
      ['S.No.', 'Name', 'CMP Rs.', 'OPM %', 'EPS Var 3Yrs %', 'Debt / Eq'],
      ['1.', 'Example Labs', '1949.90', '28.98', '29.64', '0.08'],
      ['2.', 'Sample Corp', '512.00', '15.10', '8.22', '0.41'],
    ],
    expectedMarkdown: `## Multi-row Thead

| S.No. | Name | CMP Rs. | OPM % | EPS Var 3Yrs % | Debt / Eq |
| --- | --- | --- | --- | --- | --- |
| 1. | Example Labs | 1949.90 | 28.98 | 29.64 | 0.08 |
| 2. | Sample Corp | 512.00 | 15.10 | 8.22 | 0.41 |
`,
    mustContain: [
      '| S.No. | Name | CMP Rs. | OPM % | EPS Var 3Yrs % | Debt / Eq |',
      '| 1. | Example Labs | 1949.90 | 28.98 | 29.64 | 0.08 |',
    ],
    mustNotContain: [
      '| Rs. | % | % |', // unmerged second header row
      'CMPRs.',
      'OPM%',
    ],
  },
  {
    id: 'br-in-headers',
    file: '02-headers.html',
    risk: 'Newlines / smashed labels (CMP / Rs.)',
    heading: 'BR in Headers',
    expectedGrid: [
      ['Name', 'CMP Rs.', 'OPM %'],
      ['Widget Co', '100.50', '20'],
      ['Gadget Inc', '45.00', '12'],
    ],
    expectedMarkdown: `## BR in Headers

| Name | CMP Rs. | OPM % |
| --- | --- | --- |
| Widget Co | 100.50 | 20 |
| Gadget Inc | 45.00 | 12 |
`,
    mustContain: ['| Name | CMP Rs. | OPM % |', '| Widget Co | 100.50 | 20 |'],
    mustNotContain: ['CMPRs.', 'OPM%'],
  },
  {
    id: 'whitespace-newlines',
    file: '04-messy-text.html',
    risk: 'Broken pipes or ragged rows from whitespace',
    heading: 'Whitespace Newlines',
    expectedGrid: [
      ['Label', 'Value'],
      ['padded', 'line1 line2'],
      ['multi space', 'ok'],
    ],
    expectedMarkdown: `## Whitespace Newlines

| Label | Value |
| --- | --- |
| padded | line1 line2 |
| multi space | ok |
`,
    mustContain: ['| padded | line1 line2 |', '| multi space | ok |'],
    mustNotContain: ['line1\n'],
  },
  {
    id: 'colspan-header',
    file: '03-spans.html',
    risk: 'Wrong column count from header colspan',
    heading: 'Colspan Header',
    // colspan=2 → value at origin, empty covered cell; 3 columns total
    expectedGrid: [
      ['Group A', '', 'Solo'],
      ['A1', 'A2', 'B'],
      ['C1', 'C2', 'D'],
    ],
    expectedMarkdown: `## Colspan Header

| Group A |  | Solo |
| --- | --- | --- |
| A1 | A2 | B |
| C1 | C2 | D |
`,
    mustContain: [
      '| Group A |  | Solo |',
      '| A1 | A2 | B |',
      '| --- | --- | --- |',
    ],
    mustNotContain: [],
  },
  {
    id: 'rowspan-body',
    file: '03-spans.html',
    risk: 'Wrong grid → wrong pipes from body rowspan',
    heading: 'Rowspan Body',
    // Covered cell under rowspan is empty so pipes stay aligned
    expectedGrid: [
      ['Category', 'Item', 'Qty'],
      ['Fruit', 'Apple', '3'],
      ['', 'Banana', '5'],
      ['Veg', 'Carrot', '2'],
    ],
    expectedMarkdown: `## Rowspan Body

| Category | Item | Qty |
| --- | --- | --- |
| Fruit | Apple | 3 |
|  | Banana | 5 |
| Veg | Carrot | 2 |
`,
    mustContain: [
      '| Fruit | Apple | 3 |',
      '|  | Banana | 5 |',
      '| Veg | Carrot | 2 |',
    ],
    mustNotContain: [],
  },
  {
    id: 'colspan-rowspan-mixed',
    file: '03-spans.html',
    risk: 'Compound expand bugs with mixed spans',
    heading: 'Colspan Rowspan Mixed',
    // 2-row thead merges to: Corner | (empty cover) | Top Sub
    expectedGrid: [
      ['Corner', '', 'Top Sub'],
      ['D', 'E', 'F'],
    ],
    expectedMarkdown: `## Colspan Rowspan Mixed

| Corner |  | Top Sub |
| --- | --- | --- |
| D | E | F |
`,
    mustContain: ['| Corner |  | Top Sub |', '| D | E | F |'],
    // Unmerged thead rows would leave these as separate header lines
    mustNotContain: ['| Top |', '| Sub |'],
  },
  {
    id: 'pipe-in-cells',
    file: '04-messy-text.html',
    risk: 'Unescaped MD table break from | in cells',
    heading: 'Pipe in Cells',
    // Grid keeps raw pipes; Markdown must escape them
    expectedGrid: [
      ['Text', 'Note'],
      ['|Pipe|', 'a|b|c'],
      ['plain', 'end|'],
    ],
    expectedMarkdown: `## Pipe in Cells

| Text | Note |
| --- | --- |
| \\|Pipe\\| | a\\|b\\|c |
| plain | end\\| |
`,
    mustContain: [
      '| \\|Pipe\\| | a\\|b\\|c |',
      '| plain | end\\| |',
      '| --- | --- |',
    ],
    // Unescaped pipes would invent extra columns
    mustNotContain: ['| |Pipe| |', '| a|b|c |'],
  },
  {
    id: 'md-special-chars',
    file: '04-messy-text.html',
    risk: 'Wrong text or broken emphasis from special chars',
    heading: 'MD Special Chars',
    // Entities decoded via DOM; emphasis markers preserved as cell text
    expectedGrid: [
      ['Kind', 'Value'],
      ['emphasis', '*bold* and _italic_'],
      ['code', '`code`'],
      ['entities', '<tag> & "quote"'],
    ],
    expectedMarkdown: `## MD Special Chars

| Kind | Value |
| --- | --- |
| emphasis | *bold* and _italic_ |
| code | \`code\` |
| entities | <tag> & "quote" |
`,
    mustContain: [
      '| emphasis | *bold* and _italic_ |',
      '| code | `code` |',
      '| entities | <tag> & "quote" |',
    ],
    mustNotContain: ['&lt;tag&gt;', '&amp;', '&quot;'],
  },
  {
    id: 'empty-cells',
    file: '01-basic.html',
    risk: 'Separator or column drift from empty cells',
    heading: 'Empty Cells',
    expectedGrid: [
      ['A', 'B', 'C'],
      ['1', '', '3'],
      ['', '2', ''],
    ],
    expectedMarkdown: `## Empty Cells

| A | B | C |
| --- | --- | --- |
| 1 |  | 3 |
|  | 2 |  |
`,
    mustContain: ['| 1 |  | 3 |', '|  | 2 |  |', '| --- | --- | --- |'],
    mustNotContain: [],
  },
  {
    id: 'ragged-rows',
    file: '01-basic.html',
    risk: 'Trailing empty cols / pad errors on unequal rows',
    heading: 'Ragged Rows',
    // 3 / 2 / 1 physical cells → pad to 3 columns
    expectedGrid: [
      ['Col1', 'Col2', 'Col3'],
      ['A', 'B', ''],
      ['C', '', ''],
    ],
    expectedMarkdown: `## Ragged Rows

| Col1 | Col2 | Col3 |
| --- | --- | --- |
| A | B |  |
| C |  |  |
`,
    mustContain: [
      '| Col1 | Col2 | Col3 |',
      '| A | B |  |',
      '| C |  |  |',
      '| --- | --- | --- |',
    ],
    mustNotContain: [],
  },
  {
    id: 'trailing-empty-cols',
    file: '01-basic.html',
    risk: 'Column count drift from empty last columns',
    heading: 'Trailing Empty Columns',
    // Explicit empty trailing cells must keep 4 columns
    expectedGrid: [
      ['Name', 'Value', '', ''],
      ['Alpha', '10', '', ''],
      ['Beta', '20', '', ''],
    ],
    expectedMarkdown: `## Trailing Empty Columns

| Name | Value |  |  |
| --- | --- | --- | --- |
| Alpha | 10 |  |  |
| Beta | 20 |  |  |
`,
    mustContain: [
      '| Name | Value |  |  |',
      '| Alpha | 10 |  |  |',
      '| --- | --- | --- | --- |',
    ],
    mustNotContain: [],
  },
];
