/**
 * Unit tests for content script table extraction functions.
 * Tests from src/content/table-extractor.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  buildHeadingCache,
  findClosestHeading,
  extractTableData,
  extractTablesFromDocument,
  resolveTableHeading,
  detectFirstRowIsHeader,
  countHeaderRows,
  mergeHeaderRows,
  getTableById,
  getTableByFingerprint,
  collectTablesFromDocument,
  computeTableFingerprint,
  injectFlashStyles,
  flashTable,
  unflashTable,
  clearAllHighlights,
  createDebouncedHighlight,
  shouldIncludeTable,
  isPureLinkRowTable,
  CONFIG,
  MAX_CELL_SPAN
} from '@/content/table-extractor';

describe('buildHeadingCache', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should return empty array when no headings exist', () => {
    const result = buildHeadingCache();
    expect(result).toEqual([]);
  });

  it('should find all h1 headings', () => {
    document.body.innerHTML = '<h1>Heading 1</h1><h1>Heading 2</h1>';
    const result = buildHeadingCache();
    expect(result).toHaveLength(2);
    expect(result[0].textContent).toBe('Heading 1');
    expect(result[1].textContent).toBe('Heading 2');
  });

  it('should find all heading levels h1-h6', () => {
    document.body.innerHTML = `
      <h1>H1</h1>
      <h2>H2</h2>
      <h3>H3</h3>
      <h4>H4</h4>
      <h5>H5</h5>
      <h6>H6</h6>
    `;
    const result = buildHeadingCache();
    expect(result).toHaveLength(6);
    expect(result.map(h => h.textContent)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  });

  it('should preserve document order', () => {
    document.body.innerHTML = `
      <h2>Section 1</h2>
      <h3>Subsection 1.1</h3>
      <h2>Section 2</h2>
      <h1>Title</h1>
    `;
    const result = buildHeadingCache();
    expect(result.map(h => h.textContent)).toEqual(['Section 1', 'Subsection 1.1', 'Section 2', 'Title']);
  });

  it('should handle nested headings', () => {
    document.body.innerHTML = `
      <div>
        <h1>Main</h1>
        <section>
          <h2>Sub</h2>
        </section>
      </div>
    `;
    const result = buildHeadingCache();
    expect(result).toHaveLength(2);
  });

  it('should return Array instance', () => {
    document.body.innerHTML = '<h1>Test</h1>';
    const result = buildHeadingCache();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe('findClosestHeading', () => {
  let headings: Element[];

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should return null when headings array is empty', () => {
    document.body.innerHTML = '<table><tr><td>Cell</td></tr></table>';
    const table = document.querySelector('table') as HTMLTableElement;
    const result = findClosestHeading(table, []);
    expect(result).toBeNull();
  });

  it('should find preceding heading', () => {
    document.body.innerHTML = `
      <h1>Before Table</h1>
      <table><tr><td>Cell</td></tr></table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Before Table');
  });

  it('should find parent heading that contains table', () => {
    document.body.innerHTML = `
      <section>
        <h2>Section Heading</h2>
        <table><tr><td>Cell</td></tr></table>
      </section>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Section Heading');
  });

  it('should skip heading inside table', () => {
    document.body.innerHTML = `
      <h1>Before</h1>
      <table>
        <tr><th><h2>Inside Table</h2></th></tr>
        <tr><td>Cell</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Before');
  });

  it('should ignore a heading that lives inside a previous table', () => {
    document.body.innerHTML = `
      <h1>Annual Report</h1>
      <table id="t1">
        <tr><th><h2>Q1 breakdown</h2></th><th>x</th></tr>
        <tr><td>a</td><td>b</td></tr>
      </table>
      <table id="t2">
        <tr><td>c</td><td>d</td></tr>
      </table>
    `;
    const t2 = document.getElementById('t2') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(t2, headings);
    expect(result?.textContent).toBe('Annual Report');
  });

  it('should prefer parent containing heading over preceding heading', () => {
    document.body.innerHTML = `
      <h1>Before Section</h1>
      <section>
        <h2>Section Heading</h2>
        <table><tr><td>Cell</td></tr></table>
      </section>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Section Heading');
  });

  it('should return the closest preceding heading when multiple exist', () => {
    document.body.innerHTML = `
      <h1>First</h1>
      <h2>Second</h2>
      <table><tr><td>Cell</td></tr></table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Second');
  });

  it('should return null when no heading precedes table', () => {
    document.body.innerHTML = `
      <table><tr><td>Cell</td></tr></table>
      <h1>After Table</h1>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result).toBeNull();
  });

  it('should handle deeply nested structures', () => {
    document.body.innerHTML = `
      <h1>Level 1</h1>
      <div>
        <div>
          <div>
            <h2>Level 2</h2>
            <article>
              <table><tr><td>Cell</td></tr></table>
            </article>
          </div>
        </div>
      </div>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    headings = buildHeadingCache();
    const result = findClosestHeading(table, headings);
    expect(result?.textContent).toBe('Level 2');
  });
});

describe('extractTableData', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should extract simple table with td cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['A', 'B'], ['C', 'D']]);
  });

  it('should extract table with th elements', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Name</th><th>Age</th></tr>
        <tr><td>Alice</td><td>30</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['Name', 'Age'], ['Alice', '30']]);
  });

  it('should extract table with mixed th and td', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Header</th><td>Data</td></tr>
        <tr><td>More</td><th>More Header</th></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['Header', 'Data'], ['More', 'More Header']]);
  });

  it('should trim whitespace from cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>  A  </td><td>  B  </td></tr>
        <tr><td>  C  </td><td>  D  </td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['A', 'B'], ['C', 'D']]);
  });

  it('should handle tables with newlines in cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>Line 1
        Line 2</td><td>Cell 2</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result[0][0]).toContain('Line 1');
    expect(result[0][0]).toContain('Line 2');
  });

  it('should handle tables with empty cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>A</td><td></td></tr>
        <tr><td></td><td>D</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['A', ''], ['', 'D']]);
  });

  it('should skip completely empty rows', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>A</td><td>B</td></tr>
        <tr></tr>
        <tr><td>C</td><td>D</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['A', 'B'], ['C', 'D']]);
  });

  it('should pad rows with different column counts to a rectangle', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>A</td><td>B</td><td>C</td></tr>
        <tr><td>D</td><td>E</td></tr>
        <tr><td>F</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['A', 'B', 'C'], ['D', 'E', ''], ['F', '', '']]);
  });

  it('should handle single cell table', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>Only</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['Only']]);
  });

  it('should handle tables with special characters', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>&lt;Test&gt;</td><td>"Quote"</td></tr>
        <tr><td>Amp&amp;</td><td>'apos'</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([['<Test>', '"Quote"'], ['Amp&', "'apos'"]]);
  });

  it('should expand colspan into empty covered cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td colspan="2">A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td><td>E</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([
      ['A', '', 'B'],
      ['C', 'D', 'E']
    ]);
  });

  it('should expand rowspan into empty covered cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td rowspan="2">A</td><td>B</td></tr>
        <tr><td>C</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([
      ['A', 'B'],
      ['', 'C']
    ]);
  });

  it('should expand combined colspan and rowspan', () => {
    document.body.innerHTML = `
      <table>
        <tr><td colspan="2" rowspan="2">A</td><td>B</td></tr>
        <tr><td>C</td></tr>
        <tr><td>D</td><td>E</td><td>F</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toEqual([
      ['A', '', 'B'],
      ['', '', 'C'],
      ['D', 'E', 'F']
    ]);
  });

  it('should clamp excess rowspan to existing table rows (no phantom rows)', () => {
    document.body.innerHTML = `
      <table>
        <tr><td rowspan="10">A</td><td>B</td></tr>
        <tr><td>C</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toHaveLength(2);
    expect(result).toEqual([
      ['A', 'B'],
      ['', 'C']
    ]);
  });

  it('should clamp huge colspan/rowspan so extract does not hang', () => {
    document.body.innerHTML = `
      <table>
        <tr><td colspan="9999999" rowspan="9999999">A</td></tr>
        <tr><td>B</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const started = Date.now();
    const result = extractTableData(table);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result).toHaveLength(2);
    // colspan clamps to 1000; row 2's real cell lands after the covered span
    expect(result[0].length).toBe(MAX_CELL_SPAN + 1);
    expect(result[0][0]).toBe('A');
    expect(result[1][MAX_CELL_SPAN]).toBe('B');
  });

  it('should collapse newlines from multi-line header cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>CMP<br>Rs.</th><th>OPM<br>%</th></tr>
        <tr><td>100</td><td>20</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result[0][0]).toBe('CMP Rs.');
    expect(result[0][1]).toBe('OPM %');
    expect(result[1]).toEqual(['100', '20']);
  });

  it('should separate stacked block labels the same way as br', () => {
    document.body.innerHTML = `
      <table>
        <tr><th><div>CMP</div><div>Rs.</div></th><td>1</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0][0]).toBe('CMP Rs.');
  });

  it('should ignore script and style text inside cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>Price<script>void(0)</script><style>.x{}</style></td><td>2</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0][0]).toBe('Price');
  });

  it('should use form control values and image alt text', () => {
    document.body.innerHTML = `
      <table>
        <tr>
          <td><input value="98"></td>
          <td><img alt="Yes"></td>
        </tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0]).toEqual(['98', 'Yes']);
  });

  it('should export checkbox and radio values only when checked', () => {
    document.body.innerHTML = `
      <table>
        <tr>
          <td><input type="checkbox" checked></td>
          <td><input type="checkbox"></td>
          <td><input type="radio" name="g" value="yes" checked></td>
          <td><input type="radio" name="g" value="no"></td>
        </tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0]).toEqual(['on', '', 'yes', '']);
  });

  it('should skip hidden siblings inside a cell', () => {
    document.body.innerHTML = `
      <table>
        <tr>
          <td>Visible<span hidden>mobile</span><span aria-hidden="true">aria</span></td>
          <td>ok</td>
        </tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0][0]).toBe('Visible');
  });

  it('should keep ZWJ emoji sequences and strip other zero-width chars', () => {
    const family = '👨\u200D👩\u200D👧';
    document.body.innerHTML = `
      <table>
        <tr><td>${family}</td><td>a\u200Bb</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result[0][0]).toBe(family);
    expect(result[0][1]).toBe('ab');
  });

  it('should keep ZWNJ so conjuncts are not split', () => {
    const indic = 'क्ष';
    const withZwnj = `क\u200Cष`;
    document.body.innerHTML = `
      <table>
        <tr><td>${withZwnj}</td><td>${indic}</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(extractTableData(table)[0][0]).toBe(withZwnj);
  });

  it('should merge multi-row thead labels into one header row', () => {
    // Financial-site style: stacked unit labels under metric names
    document.body.innerHTML = `
      <table>
        <thead>
          <tr>
            <th rowspan="2">S.No.</th>
            <th rowspan="2">Name</th>
            <th>CMP</th>
            <th>OPM</th>
            <th>EPS Var 3Yrs</th>
            <th rowspan="2">Debt / Eq</th>
          </tr>
          <tr>
            <th>Rs.</th>
            <th>%</th>
            <th>%</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1.</td>
            <td>Dr Lal Pathlabs</td>
            <td>1949.90</td>
            <td>28.98</td>
            <td>29.64</td>
            <td>0.08</td>
          </tr>
        </tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const result = extractTableData(table);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual([
      'S.No.',
      'Name',
      'CMP Rs.',
      'OPM %',
      'EPS Var 3Yrs %',
      'Debt / Eq'
    ]);
    expect(result[1]).toEqual([
      '1.',
      'Dr Lal Pathlabs',
      '1949.90',
      '28.98',
      '29.64',
      '0.08'
    ]);
  });
});

describe('countHeaderRows / mergeHeaderRows', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should count thead rows', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr><th>A</th></tr>
          <tr><th>B</th></tr>
        </thead>
        <tbody><tr><td>1</td></tr></tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(countHeaderRows(table)).toBe(2);
  });

  it('should merge stacked header labels without duplicating rowspan text', () => {
    const rows = [
      ['Name', 'CMP', 'Debt'],
      ['', 'Rs.', '']
    ];
    expect(mergeHeaderRows(rows, 2)).toEqual([
      ['Name', 'CMP Rs.', 'Debt']
    ]);
  });

  it('should ignore empty thead rows so body rows are not merged into the header', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr></tr>
          <tr><th>Name</th><th>Age</th></tr>
        </thead>
        <tbody>
          <tr><td>Alice</td><td>30</td></tr>
          <tr><td>Bob</td><td>25</td></tr>
        </tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(countHeaderRows(table)).toBe(1);
    const result = extractTableData(table);
    expect(result).toEqual([
      ['Name', 'Age'],
      ['Alice', '30'],
      ['Bob', '25']
    ]);
  });

  it('should not collapse an all-th list into a single excluded cell', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Apple</th></tr>
        <tr><th>Banana</th></tr>
        <tr><th>Cherry</th></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(countHeaderRows(table)).toBe(1);
    const result = extractTableData(table);
    expect(result).toEqual([['Apple'], ['Banana'], ['Cherry']]);
    expect(shouldIncludeTable(table, result)).toBe(true);
  });

  it('should not collapse a thead-wrapped all-th list into a single excluded cell', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr><th>Apple</th></tr>
          <tr><th>Banana</th></tr>
          <tr><th>Cherry</th></tr>
        </thead>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(countHeaderRows(table)).toBe(1);
    const result = extractTableData(table);
    expect(result).toEqual([['Apple'], ['Banana'], ['Cherry']]);
    expect(shouldIncludeTable(table, result)).toBe(true);
  });
});

describe('resolveTableHeading', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should prefer caption over nearby heading', () => {
    document.body.innerHTML = `
      <h1>Section Title</h1>
      <table>
        <caption>Sales Q1</caption>
        <tr><td>A</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const headings = buildHeadingCache();
    expect(resolveTableHeading(table, headings)).toBe('Sales Q1');
  });

  it('should use aria-label when no caption', () => {
    document.body.innerHTML = `
      <table aria-label="Pricing table">
        <tr><td>A</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(resolveTableHeading(table, [])).toBe('Pricing table');
  });

  it('should use aria-labelledby target text', () => {
    document.body.innerHTML = `
      <span id="tbl-label">Inventory</span>
      <table aria-labelledby="tbl-label">
        <tr><td>A</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(resolveTableHeading(table, [])).toBe('Inventory');
  });

  it('should fall through empty caption to heading', () => {
    document.body.innerHTML = `
      <h2>Fallback Heading</h2>
      <table>
        <caption>   </caption>
        <tr><td>A</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const headings = buildHeadingCache();
    expect(resolveTableHeading(table, headings)).toBe('Fallback Heading');
  });

  it('should return Untitled Table when nothing matches', () => {
    document.body.innerHTML = `
      <table><tr><td>A</td></tr></table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(resolveTableHeading(table, [])).toBe('Untitled Table');
  });
});

describe('detectFirstRowIsHeader', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should return true when table has thead', () => {
    document.body.innerHTML = `
      <table>
        <thead><tr><th>Name</th><th>Age</th></tr></thead>
        <tbody><tr><td>Alice</td><td>30</td></tr></tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(true);
  });

  it('should return true when every cell in first row is th', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Name</th><th>Age</th></tr>
        <tr><td>Alice</td><td>30</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(true);
  });

  it('should return false when first row is only td cells', () => {
    document.body.innerHTML = `
      <table>
        <tr><td>Alice</td><td>30</td></tr>
        <tr><td>Bob</td><td>25</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(false);
  });

  it('should return false for mixed th/td first row (row headers)', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Name</th><td>Alice</td></tr>
        <tr><th>Age</th><td>30</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(false);
  });

  it('should not treat an empty leading tr as a header', () => {
    document.body.innerHTML = `
      <table>
        <tr></tr>
        <tr><td>Alice</td><td>30</td></tr>
        <tr><td>Bob</td><td>25</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(false);
    const extracted = extractTablesFromDocument();
    expect(extracted).toHaveLength(1);
    expect(extracted[0].firstRowIsHeader).toBe(false);
    expect(extracted[0].data).toEqual([
      ['Alice', '30'],
      ['Bob', '25']
    ]);
  });

  it('should ignore a thead that only has empty rows', () => {
    document.body.innerHTML = `
      <table>
        <thead><tr></tr></thead>
        <tbody>
          <tr><td>Alice</td><td>30</td></tr>
          <tr><td>Bob</td><td>25</td></tr>
        </tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(false);
  });

  it('should still treat a thead with a real header row as a header', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr></tr>
          <tr><th>Name</th><th>Age</th></tr>
        </thead>
        <tbody>
          <tr><td>Alice</td><td>30</td></tr>
        </tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(detectFirstRowIsHeader(table)).toBe(true);
  });
});

describe('shouldIncludeTable', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should exclude role=presentation', () => {
    document.body.innerHTML = `
      <table role="presentation">
        <tr><td>A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(shouldIncludeTable(table, [['A', 'B'], ['C', 'D']])).toBe(false);
  });

  it('should exclude role=none', () => {
    document.body.innerHTML = `
      <table role="none">
        <tr><td>A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(shouldIncludeTable(table, [['A', 'B'], ['C', 'D']])).toBe(false);
  });

  it('should exclude 1x1 tables', () => {
    document.body.innerHTML = `<table><tr><td>•</td></tr></table>`;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(shouldIncludeTable(table, [['•']])).toBe(false);
  });

  it('should include normal multi-cell tables', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>A</th><th>B</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(shouldIncludeTable(table, [['A', 'B'], ['1', '2']])).toBe(true);
  });

  it('should exclude all-empty grids', () => {
    document.body.innerHTML = `
      <table>
        <tr><td></td><td></td></tr>
        <tr><td></td><td></td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(shouldIncludeTable(table, [['', ''], ['', '']])).toBe(false);
  });

  it('should exclude single-row pure-link nav tables', () => {
    document.body.innerHTML = `
      <table>
        <tr>
          <td><a href="/">Home</a></td>
          <td><a href="/about">About</a></td>
          <td><a href="/contact">Contact</a></td>
        </tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(isPureLinkRowTable(table)).toBe(true);
    expect(shouldIncludeTable(table, [['Home', 'About', 'Contact']])).toBe(false);
  });

  it('should include multi-row tables that contain links', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>Name</th><th>Link</th></tr>
        <tr><td>Docs</td><td><a href="/docs">Open</a></td></tr>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    expect(isPureLinkRowTable(table)).toBe(false);
    expect(shouldIncludeTable(table, [['Name', 'Link'], ['Docs', 'Open']])).toBe(true);
  });
});

describe('extractTablesFromDocument', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should return empty array when no tables exist', () => {
    const result = extractTablesFromDocument();
    expect(result).toEqual([]);
  });

  it('should extract single table without heading', () => {
    document.body.innerHTML = `
      <table><tr><td>A</td><td>B</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].heading).toBe('Untitled Table');
    expect(result[0].data).toEqual([['A', 'B']]);
    expect(result[0].firstRowIsHeader).toBe(false);
  });

  it('should extract table with preceding heading', () => {
    document.body.innerHTML = `
      <h1>Data Table</h1>
      <table><tr><td>A</td><td>B</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].heading).toBe('Data Table');
  });

  it('should use caption as heading when present', () => {
    document.body.innerHTML = `
      <h1>Ignored Section</h1>
      <table>
        <caption>Employee List</caption>
        <tr><th>Name</th></tr>
        <tr><td>Alice</td></tr>
      </table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].heading).toBe('Employee List');
    expect(result[0].firstRowIsHeader).toBe(true);
  });

  it('should set firstRowIsHeader from th presence', () => {
    document.body.innerHTML = `
      <table>
        <tr><th>A</th><th>B</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `;
    const result = extractTablesFromDocument();
    expect(result[0].firstRowIsHeader).toBe(true);
  });

  it('should assign stable string fingerprint ids', () => {
    document.body.innerHTML = `
      <table><tr><td>A</td><td>1</td></tr></table>
      <table><tr><td>B</td><td>2</td></tr></table>
      <table><tr><td>C</td><td>3</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(3);
    expect(typeof result[0].id).toBe('string');
    expect(result[0].id.length).toBeGreaterThan(0);
    // Distinct content → distinct fingerprints
    expect(new Set(result.map(t => t.id)).size).toBe(3);
  });

  it('should keep fingerprint stable across DOM order shifts', () => {
    document.body.innerHTML = `
      <table id="keep"><tr><td>Keep</td><td>Me</td></tr></table>
    `;
    const first = extractTablesFromDocument();
    const keepId = first[0].id;

    // Insert layout noise before the data table
    document.body.innerHTML = `
      <table role="presentation"><tr><td>Nav</td><td>Home</td></tr></table>
      <table id="keep"><tr><td>Keep</td><td>Me</td></tr></table>
    `;
    const second = extractTablesFromDocument();
    expect(second).toHaveLength(1);
    expect(second[0].id).toBe(keepId);
  });

  it('should store fingerprint in dataset', () => {
    document.body.innerHTML = `
      <table><tr><td>A</td><td>1</td></tr></table>
      <table><tr><td>B</td><td>2</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    const tables = document.querySelectorAll('table');
    expect(tables[0].dataset.table2mdId).toBe(result[0].id);
    expect(tables[0].dataset.tableId).toBeUndefined();
    expect(tables[1].dataset.table2mdId).toBe(result[1].id);
    expect(tables[1].dataset.tableId).toBeUndefined();
  });

  it('should not overwrite or delete a page-owned data-table-id', () => {
    document.body.innerHTML = `
      <table data-table-id="users-table"><tr><td>Keep</td><td>Me</td></tr></table>
      <table data-table-id="nav-table" role="presentation"><tr><td>Nav</td><td>Home</td></tr></table>
      <table data-table-id="dot"><tr><td>•</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    const [kept, nav, decorative] = Array.from(document.querySelectorAll('table'));
    expect(kept.dataset.tableId).toBe('users-table');
    expect(kept.dataset.table2mdId).toBe(result[0].id);
    expect(nav.dataset.tableId).toBe('nav-table');
    expect(nav.dataset.table2mdId).toBeUndefined();
    expect(decorative.dataset.tableId).toBe('dot');
    expect(decorative.dataset.table2mdId).toBeUndefined();
  });

  it('should skip role=presentation and 1x1 decorative tables', () => {
    document.body.innerHTML = `
      <table role="presentation"><tr><td>Nav</td><td>Home</td></tr></table>
      <table><tr><td>•</td></tr></table>
      <table><tr><td>Keep</td><td>Me</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].data).toEqual([['Keep', 'Me']]);
  });

  it('should skip pure-link single-row nav tables', () => {
    document.body.innerHTML = `
      <table>
        <tr>
          <td><a href="/">Home</a></td>
          <td><a href="/x">More</a></td>
        </tr>
      </table>
      <table><tr><td>Keep</td><td>Me</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].data).toEqual([['Keep', 'Me']]);
  });

  it('should extract tables from same-origin iframes', () => {
    document.body.innerHTML = `
      <table id="main"><tr><td>Main</td><td>1</td></tr></table>
      <iframe id="frame"></iframe>
    `;
    const iframe = document.getElementById('frame') as HTMLIFrameElement;
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(`<!DOCTYPE html><html><body>
      <h2>Iframe Table</h2>
      <table id="frame-table"><tr><th>Col</th><th>Val</th></tr><tr><td>Inside</td><td>99</td></tr></table>
    </body></html>`);
    doc.close();

    const result = extractTablesFromDocument();
    expect(result.length).toBeGreaterThanOrEqual(2);
    const frameTable = result.find(t => t.data.some(row => row.includes('Inside')));
    expect(frameTable).toBeDefined();
    expect(frameTable!.heading).toBe('Iframe Table');
    expect(frameTable!.data).toEqual([
      ['Col', 'Val'],
      ['Inside', '99'],
    ]);

    const frameEl = doc.querySelector('table') as HTMLTableElement;
    expect(doc.getElementById('table2md-flash-styles')).not.toBeNull();
    frameEl.scrollIntoView = vi.fn();
    flashTable(frameEl);
    expect(frameEl.classList.contains('table2md-flash')).toBe(true);
  });

  it('should skip tables with no data rows', () => {
    document.body.innerHTML = `
      <h1>Empty Table</h1>
      <table></table>
      <h1>Valid Table</h1>
      <table><tr><td>Data</td><td>1</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].heading).toBe('Valid Table');
  });

  it('should extract multiple tables with their headings', () => {
    document.body.innerHTML = `
      <h1>First Table</h1>
      <table><tr><td>A</td><td>1</td></tr></table>
      <h2>Second Table</h2>
      <table><tr><td>B</td><td>2</td></tr></table>
      <h3>Third Table</h3>
      <table><tr><td>C</td><td>3</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(3);
    expect(result.map(t => t.heading)).toEqual(['First Table', 'Second Table', 'Third Table']);
  });

  it('should trim whitespace from headings', () => {
    document.body.innerHTML = `
      <h1>  Heading with spaces  </h1>
      <table><tr><td>Data</td><td>1</td></tr></table>
    `;
    const result = extractTablesFromDocument();
    expect(result[0].heading).toBe('Heading with spaces');
  });

  it('should handle tables in deeply nested structures', () => {
    document.body.innerHTML = `
      <h1>Main Section</h1>
      <div>
        <section>
          <article>
            <table><tr><td>Nested</td><td>Cell</td></tr></table>
          </article>
        </section>
      </div>
    `;
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(1);
    expect(result[0].heading).toBe('Main Section');
  });

  it('should not smash nested table text into parent cell', () => {
    document.body.innerHTML = `
      <h1>Outer</h1>
      <table id="outer">
        <tr><th>L</th><th>D</th></tr>
        <tr>
          <td>Row</td>
          <td>
            <table id="inner">
              <tr><th>A</th><th>B</th></tr>
              <tr><td>1</td><td>2</td></tr>
            </table>
          </td>
        </tr>
      </table>
    `;
    const outer = document.getElementById('outer') as HTMLTableElement;
    expect(extractTableData(outer)).toEqual([
      ['L', 'D'],
      ['Row', ''],
    ]);
    const result = extractTablesFromDocument();
    expect(result).toHaveLength(2);
  });

  it('should handle tables with headings inside the table', () => {
    document.body.innerHTML = `
      <h1>Real Heading</h1>
      <table>
        <tr><th><h2>False Heading</h2></th></tr>
        <tr><td>Data</td></tr>
      </table>
    `;
    const result = extractTablesFromDocument();
    expect(result[0].heading).toBe('Real Heading');
  });
});

describe('getTableById / getTableByFingerprint', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <table id="first"><tr><td>A</td><td>1</td></tr></table>
      <table id="second"><tr><td>B</td><td>2</td></tr></table>
      <table id="third"><tr><td>C</td><td>3</td></tr></table>
    `;
  });

  it('should get table from cache by numeric index (legacy)', () => {
    const cachedTables = Array.from(document.querySelectorAll<HTMLTableElement>('table'));
    const result = getTableById(1, cachedTables);
    expect(result?.id).toBe('second');
  });

  it('should fallback to querySelector when cache is empty (legacy index)', () => {
    const result = getTableById(2, []);
    expect(result?.id).toBe('third');
  });

  it('should return undefined for out of range ID with cache', () => {
    const cachedTables = Array.from(document.querySelectorAll<HTMLTableElement>('table'));
    const result = getTableById(10, cachedTables);
    expect(result).toBeUndefined();
  });

  it('should handle negative IDs', () => {
    const result = getTableById(-1, []);
    expect(result).toBeUndefined();
  });

  it('should resolve fingerprint after extract', () => {
    const extracted = extractTablesFromDocument();
    expect(extracted.length).toBe(3);
    const fp = extracted[1].id;
    const found = getTableByFingerprint(fp);
    expect(found?.id).toBe('second');
  });

  it('should resolve fingerprint from Map cache', () => {
    const extracted = extractTablesFromDocument();
    const map = new Map<string, HTMLTableElement>();
    for (const { table } of collectTablesFromDocument()) {
      const id = table.dataset.table2mdId;
      if (id) map.set(id, table);
    }
    const found = getTableByFingerprint(extracted[0].id, map);
    expect(found?.id).toBe('first');
  });
});

describe('computeTableFingerprint', () => {
  it('is stable for same inputs', () => {
    document.body.innerHTML = `<table id="t1"><tr><td>A</td><td>B</td></tr></table>`;
    const table = document.querySelector('table') as HTMLTableElement;
    const data = [['A', 'B']];
    const a = computeTableFingerprint(table, 'H', data);
    const b = computeTableFingerprint(table, 'H', data);
    expect(a).toBe(b);
  });

  it('changes when heading or first row changes', () => {
    document.body.innerHTML = `<table><tr><td>A</td><td>B</td></tr></table>`;
    const table = document.querySelector('table') as HTMLTableElement;
    const base = computeTableFingerprint(table, 'H1', [['A', 'B']]);
    const otherHeading = computeTableFingerprint(table, 'H2', [['A', 'B']]);
    const otherRow = computeTableFingerprint(table, 'H1', [['X', 'Y']]);
    expect(base).not.toBe(otherHeading);
    expect(base).not.toBe(otherRow);
  });
});

describe('injectFlashStyles', () => {
  beforeEach(() => {
    // Remove any existing styles
    const existing = document.getElementById('table2md-flash-styles');
    if (existing) existing.remove();
  });

  afterEach(() => {
    const existing = document.getElementById('table2md-flash-styles');
    if (existing) existing.remove();
  });

  it('should inject style element into head', () => {
    injectFlashStyles();
    const style = document.getElementById('table2md-flash-styles');
    expect(style).not.toBeNull();
    expect(document.head.contains(style)).toBe(true);
  });

  it('should not inject twice', () => {
    injectFlashStyles();
    injectFlashStyles();
    const styles = document.querySelectorAll('#table2md-flash-styles');
    expect(styles).toHaveLength(1);
  });

  it('should contain flash animation keyframes', () => {
    injectFlashStyles();
    const style = document.getElementById('table2md-flash-styles');
    const content = style?.textContent ?? '';
    expect(content).toContain('@keyframes table2md-flash-animation');
    expect(content).toContain('.table2md-flash');
  });

  it('should have correct animation properties', () => {
    injectFlashStyles();
    const style = document.getElementById('table2md-flash-styles');
    const content = style?.textContent ?? '';
    expect(content).toContain('outline:');
    expect(content).toContain('outline-offset:');
    expect(content).toContain('box-shadow:');
    expect(content).toContain('background-color:');
  });

  it('should use yellow color scheme', () => {
    injectFlashStyles();
    const style = document.getElementById('table2md-flash-styles');
    const content = style?.textContent ?? '';
    expect(content).toContain('#ffeb3b');
    expect(content).toContain('#ffc107');
  });
});

describe('flashTable', () => {
  beforeEach(() => {
    document.body.innerHTML = '<table><tr><td>Cell</td></tr></table>';
    injectFlashStyles();
    // Mock scrollIntoView since JSDOM doesn't implement it
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('should add flash class to table', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    flashTable(table);
    expect(table.classList.contains('table2md-flash')).toBe(true);
  });

  it('should re-trigger animation by removing and adding class', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    table.classList.add('table2md-flash');
    flashTable(table);
    expect(table.classList.contains('table2md-flash')).toBe(true);
  });

  it('should scroll table into view', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    flashTable(table);
    expect(table.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });
});

describe('unflashTable', () => {
  beforeEach(() => {
    document.body.innerHTML = '<table><tr><td>Cell</td></tr></table>';
  });

  it('should remove flash class from table', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    table.classList.add('table2md-flash');
    unflashTable(table);
    expect(table.classList.contains('table2md-flash')).toBe(false);
  });

  it('should do nothing if class not present', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    unflashTable(table);
    expect(table.classList.contains('table2md-flash')).toBe(false);
  });
});

describe('clearAllHighlights', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <table><tr><td>A</td></tr></table>
      <table><tr><td>B</td></tr></table>
    `;
  });

  it('should clear outline styles from all tables', () => {
    const tables = document.querySelectorAll<HTMLTableElement>('table');
    tables.forEach(t => {
      t.style.outline = '2px solid red';
      t.style.outlineOffset = '2px';
    });
    clearAllHighlights();
    tables.forEach(t => {
      expect(t.style.outline).toBe('');
      expect(t.style.outlineOffset).toBe('');
    });
  });

  it('should remove flash class from all tables', () => {
    const tables = document.querySelectorAll<HTMLTableElement>('table');
    tables.forEach(t => t.classList.add('table2md-flash'));
    clearAllHighlights();
    tables.forEach(t => {
      expect(t.classList.contains('table2md-flash')).toBe(false);
    });
  });

  it('should clear box shadow from all tables', () => {
    const tables = document.querySelectorAll<HTMLTableElement>('table');
    tables.forEach(t => {
      t.style.boxShadow = '0 0 10px red';
    });
    clearAllHighlights();
    tables.forEach(t => {
      expect(t.style.boxShadow).toBe('');
    });
  });

  it('should clear animation from all tables', () => {
    const tables = document.querySelectorAll<HTMLTableElement>('table');
    tables.forEach(t => {
      t.style.animation = 'flash 1s';
    });
    clearAllHighlights();
    tables.forEach(t => {
      expect(t.style.animation).toBe('');
    });
  });

  it('should use cached tables when provided', () => {
    const cachedTables = Array.from(document.querySelectorAll<HTMLTableElement>('table'));
    cachedTables.forEach(t => {
      t.style.outline = '2px solid red';
    });
    clearAllHighlights(cachedTables);
    cachedTables.forEach(t => {
      expect(t.style.outline).toBe('');
    });
  });

  it('should handle empty cache', () => {
    clearAllHighlights([]);
    const tables = document.querySelectorAll<HTMLTableElement>('table');
    expect(tables).toHaveLength(2);
  });
});

describe('createDebouncedHighlight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should debounce function calls', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced('1');
    debounced('2');
    debounced('3');

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('3');
  });

  it('should use default delay when not specified', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback);

    debounced('1');
    debounced('2');

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(CONFIG.HIGHLIGHT_DEBOUNCE_DELAY);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should clear previous timeout', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced('1');
    vi.advanceTimersByTime(50);
    debounced('2');
    vi.advanceTimersByTime(50);

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(50);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('2');
  });

  it('should provide clear method', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced('1');
    debounced.clear();

    vi.advanceTimersByTime(100);

    expect(callback).not.toHaveBeenCalled();
  });

  it('should allow calling after clear', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced('1');
    debounced.clear();
    debounced('2');

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('2');
  });

  it('should handle multiple clears', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced.clear();
    debounced.clear();
    debounced('1');
    debounced.clear();

    vi.advanceTimersByTime(100);

    expect(callback).not.toHaveBeenCalled();
  });
});
