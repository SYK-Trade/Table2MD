/**
 * Unit tests for content script table extraction functions.
 * Tests from src/content/table-extractor.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildHeadingCache,
  findClosestHeading,
  extractTableData,
  extractTablesFromDocument,
  extractTablesFromDocumentWithMap,
  resolveTableHeading,
  detectFirstRowIsHeader,
  countHeaderRows,
  mergeHeaderRows,
  dropEmptyColumnsFromGrid,
  isElementOrAncestorHidden,
  tryStitchSplitPaneTable,
  getTableById,
  getTableByFingerprint,
  collectTablesFromDocument,
  computeTableFingerprint,
  injectFlashStyles,
  flashTable,
  unflashTable,
  clearAllHighlights,
  createDebouncedHighlight,
  createPerTableDebouncedHighlight,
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
    if (doc.defaultView) {
      doc.defaultView.scrollTo = vi.fn();
    }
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
    // Mock scroll APIs since JSDOM doesn't implement them
    window.scrollTo = vi.fn();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 500, configurable: true });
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

  it('should scroll table top to the start of the 2nd viewport quarter (25% offset)', () => {
    const table = document.querySelector('table') as HTMLTableElement;
    vi.spyOn(table, 'getBoundingClientRect').mockReturnValue({
      top: 1200,
      bottom: 1600,
      left: 0,
      right: 500,
      width: 500,
      height: 400,
      x: 0,
      y: 1200,
      toJSON: () => ({})
    });
    flashTable(table);
    // 500 (scrollY) + 1200 (rect.top) - 200 (25% of 800) = 1500
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 1500, behavior: 'smooth' });
  });

  it('should clamp scroll target to 0 when table is near top of page', () => {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    const table = document.querySelector('table') as HTMLTableElement;
    vi.spyOn(table, 'getBoundingClientRect').mockReturnValue({
      top: 80,
      bottom: 300,
      left: 0,
      right: 500,
      width: 500,
      height: 220,
      x: 0,
      y: 80,
      toJSON: () => ({})
    });
    flashTable(table);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('should scroll the nearest vertically scrollable container to 25% height', () => {
    document.body.innerHTML = `
      <div id="scroller" style="overflow-y: auto;">
        <table id="inner"><tr><td>Cell</td></tr></table>
      </div>
    `;
    const scroller = document.getElementById('scroller') as HTMLElement;
    const table = document.getElementById('inner') as HTMLTableElement;
    Object.defineProperty(scroller, 'scrollHeight', { value: 1200, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(scroller, 'scrollTop', { value: 100, configurable: true });
    scroller.scrollTo = vi.fn();
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({
      top: 50,
      bottom: 450,
      left: 0,
      right: 600,
      width: 600,
      height: 400,
      x: 0,
      y: 50,
      toJSON: () => ({})
    });
    vi.spyOn(table, 'getBoundingClientRect').mockReturnValue({
      top: 650,
      bottom: 850,
      left: 0,
      right: 500,
      width: 500,
      height: 200,
      x: 0,
      y: 650,
      toJSON: () => ({})
    });

    flashTable(table);
    // 100 (scrollTop) + (650 - 50) - 100 (25% of 400) = 600
    expect(scroller.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: 'smooth' });
    expect(window.scrollTo).not.toHaveBeenCalled();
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

  it('should clear only when the specified tableId matches the pending call', () => {
    const callback = vi.fn();
    const debounced = createDebouncedHighlight(callback, 100);

    debounced('1');
    debounced.clear('2');
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('1');

    callback.mockClear();
    debounced('1');
    debounced.clear('1');
    vi.advanceTimersByTime(100);
    expect(callback).not.toHaveBeenCalled();

    // Sweeping from '1' to '2' then receiving a late leave for '1' must keep '2'
    debounced('1');
    debounced('2');
    debounced.clear('1');
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('2');
  });
});

describe('createPerTableDebouncedHighlight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should keep independent timers for different table IDs', () => {
    const callback = vi.fn();
    const debounced = createPerTableDebouncedHighlight(callback, 100);

    debounced('a');
    vi.advanceTimersByTime(50);
    debounced('b');

    vi.advanceTimersByTime(50);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('a');

    vi.advanceTimersByTime(50);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback).toHaveBeenCalledWith('b');
  });

  it('should coalesce rapid calls for the same table ID', () => {
    const callback = vi.fn();
    const debounced = createPerTableDebouncedHighlight(callback, 100);

    debounced('a');
    vi.advanceTimersByTime(50);
    debounced('a');
    vi.advanceTimersByTime(50);

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(50);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('a');
  });

  it('should clear only the specified table ID', () => {
    const callback = vi.fn();
    const debounced = createPerTableDebouncedHighlight(callback, 100);

    debounced('a');
    debounced('b');
    debounced.clear('a');

    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith('b');
  });

  it('should clear all pending timers when called without an ID', () => {
    const callback = vi.fn();
    const debounced = createPerTableDebouncedHighlight(callback, 100);

    debounced('a');
    debounced('b');
    debounced.clear();

    vi.advanceTimersByTime(100);
    expect(callback).not.toHaveBeenCalled();
  });
});

describe('complex layout & Forex Factory generalized fixes', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  describe('visibility filtering (table, tr, td, ancestors)', () => {
    it('excludes tables hidden directly or via ancestor display:none / hidden / aria-hidden', () => {
      document.body.innerHTML = `
        <div style="display:none"><table id="t1"><tr><td>A</td><td>B</td></tr></table></div>
        <div hidden><table id="t2"><tr><td>C</td><td>D</td></tr></table></div>
        <div aria-hidden="true"><table id="t3"><tr><td>E</td><td>F</td></tr></table></div>
        <table id="t4" style="visibility:hidden"><tr><td>G</td><td>H</td></tr></table>
        <table id="keep"><tr><td>Live</td><td>1</td></tr></table>
      `;

      const defaultTables = extractTablesFromDocument();
      expect(defaultTables).toHaveLength(1);
      expect(defaultTables[0].data).toEqual([['Live', '1']]);

      expect(isElementOrAncestorHidden(document.getElementById('t1')!)).toBe(true);
      expect(isElementOrAncestorHidden(document.getElementById('keep')!)).toBe(false);

      const withHidden = extractTablesFromDocument(document, { includeHidden: true });
      expect(withHidden).toHaveLength(5);
    });

    it('skips hidden responsive duplicate thead rows and syncs countHeaderRows + detectFirstRowIsHeader', () => {
      document.body.innerHTML = `
        <table>
          <thead>
            <tr><th>Date</th><th>Time</th><th>Currency</th><th>Event</th><th>Actual</th></tr>
            <tr style="display:none"><th colspan="4">5:41pm</th><th>Actual</th></tr>
          </thead>
          <tbody>
            <tr style="display:none"><td colspan="5">Day Breaker</td></tr>
            <tr><td>Mon</td><td>9am</td><td>USD</td><td>CPI</td><td>3.0%</td></tr>
          </tbody>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(countHeaderRows(table)).toBe(1);
      expect(detectFirstRowIsHeader(table)).toBe(true);
      expect(extractTableData(table)).toEqual([
        ['Date', 'Time', 'Currency', 'Event', 'Actual'],
        ['Mon', '9am', 'USD', 'CPI', '3.0%']
      ]);
    });

    it('skips hidden cells within visible rows', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Name</th><th style="display:none">Mobile</th><th>Score</th></tr></thead>
          <tbody><tr><td>Alice</td><td style="display:none">M1</td><td>95</td></tr></tbody>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Name', 'Score'],
        ['Alice', '95']
      ]);
    });
  });

  describe('form action button filtering', () => {
    it('ignores button/submit/reset/image inputs while keeping text inputs and th buttons', () => {
      document.body.innerHTML = `
        <table id="overlay-controls">
          <tfoot><tr><td colspan="3"></td></tr></tfoot>
          <tbody><tr><td>
            <input type="submit" value="Log In">
            <input type="button" value="Exit">
            <input type="reset" value="Reset">
          </td></tr></tbody>
        </table>
        <table id="data-table">
          <thead><tr><th><button type="button">Metric</button></th><th>Input</th></tr></thead>
          <tbody><tr><td>Rate</td><td><input type="text" value="4.25%"></td></tr></tbody>
        </table>
      `;

      const extracted = extractTablesFromDocument();
      expect(extracted).toHaveLength(1);
      expect(extracted[0].data).toEqual([
        ['Metric', 'Input'],
        ['Rate', '4.25%']
      ]);
    });
  });

  describe('empty spacer / borderfix row dropping', () => {
    it('drops leading and interior all-empty rows without breaking header detection or rowspan', () => {
      document.body.innerHTML = `
        <table>
          <thead>
            <tr><td></td><td></td><td></td></tr>
            <tr><th>Group</th><th>Item</th><th>Qty</th></tr>
          </thead>
          <tbody>
            <tr class="borderfix"><td></td></tr>
            <tr><td rowspan="2">Fruit</td><td>Apple</td><td>3</td></tr>
            <tr><td>Banana</td><td>5</td></tr>
            <tr><td></td><td></td><td></td></tr>
            <tr><td>Veg</td><td>Carrot</td><td>2</td></tr>
          </tbody>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(detectFirstRowIsHeader(table)).toBe(true);
      expect(extractTableData(table)).toEqual([
        ['Group', 'Item', 'Qty'],
        ['Fruit', 'Apple', '3'],
        ['', 'Banana', '5'],
        ['Veg', 'Carrot', '2']
      ]);
    });

    it('skips leading blank spacer tr with empty tds in all-td header detection', () => {
      document.body.innerHTML = `
        <table>
          <tr><td></td><td></td></tr>
          <tr><th>A</th><th>B</th></tr>
          <tr><td>1</td><td>2</td></tr>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(detectFirstRowIsHeader(table)).toBe(true);
      expect(extractTableData(table)).toEqual([
        ['A', 'B'],
        ['1', '2']
      ]);
    });
  });

  describe('heading scoping boundaries', () => {
    it('does not leak page heading into a dialog/popover table without its own heading', () => {
      document.body.innerHTML = `
        <h2>Jul 1, 2024 - Aug 31, 2024</h2>
        <div role="dialog">
          <table id="modal-table"><tr><td>A</td><td>B</td></tr></table>
        </div>
        <div role="dialog">
          <h3>Filter Options</h3>
          <table id="titled-modal"><tr><td>C</td><td>D</td></tr></table>
        </div>
        <table id="page-table"><tr><td>E</td><td>F</td></tr></table>
      `;

      const headings = buildHeadingCache();
      expect(resolveTableHeading(document.getElementById('modal-table') as HTMLTableElement, headings))
        .toBe('Untitled Table');
      expect(resolveTableHeading(document.getElementById('titled-modal') as HTMLTableElement, headings))
        .toBe('Filter Options');
      // Regular page table must NOT steal "Filter Options" from inside the dialog above it
      expect(resolveTableHeading(document.getElementById('page-table') as HTMLTableElement, headings))
        .toBe('Jul 1, 2024 - Aug 31, 2024');
    });

    it('skips hidden headings and bounds hidden tables when includeHidden is true', () => {
      document.body.innerHTML = `
        <h2>Visible Section</h2>
        <h2 style="display:none">Hidden Heading</h2>
        <table id="visible"><tr><td>1</td><td>2</td></tr></table>
        <div style="display:none">
          <table id="hidden-no-heading"><tr><td>3</td><td>4</td></tr></table>
        </div>
      `;

      const headings = buildHeadingCache();
      expect(resolveTableHeading(document.getElementById('visible') as HTMLTableElement, headings))
        .toBe('Visible Section');
      expect(
        resolveTableHeading(
          document.getElementById('hidden-no-heading') as HTMLTableElement,
          headings,
          { includeHidden: true }
        )
      ).toBe('Untitled Table');
    });
  });

  describe('accessible labels for icons', () => {
    it('reads svg aria-label, svg title, and empty role=img aria-label without polluting a[title]', () => {
      document.body.innerHTML = `
        <table>
          <tr>
            <td><svg aria-label="Alert icon"></svg></td>
            <td><svg><title>Chart</title></svg></td>
            <td><span role="img" aria-label="High"></span></td>
            <td><a title="Open Detail"><img src="icon.svg"></a></td>
          </tr>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Alert icon', 'Chart', 'High', '']
      ]);
    });
  });

  describe('fillMergedCells and dropEmptyColumns', () => {
    it('repeats origin values across rowspan and colspan when fillMergedCells is true', () => {
      document.body.innerHTML = `
        <table>
          <thead>
            <tr><th rowspan="2">Day</th><th colspan="2">Metrics</th></tr>
            <tr><th>Actual</th><th>Forecast</th></tr>
          </thead>
          <tbody>
            <tr><td rowspan="2">Mon</td><td>1%</td><td>2%</td></tr>
            <tr><td>3%</td><td>4%</td></tr>
          </tbody>
        </table>
      `;

      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table, { fillMergedCells: true })).toEqual([
        ['Day', 'Metrics Actual', 'Metrics Forecast'],
        ['Mon', '1%', '2%'],
        ['Mon', '3%', '4%']
      ]);
      // Default remains origin-only
      expect(extractTableData(table)).toEqual([
        ['Day', 'Metrics Actual', 'Forecast'],
        ['Mon', '1%', '2%'],
        ['', '3%', '4%']
      ]);
    });

    it('drops columns empty across every row, and empty-body icon columns when skipFirstRow is true', () => {
      expect(
        dropEmptyColumnsFromGrid([
          ['Date', '', 'Event', ''],
          ['Mon', '', 'CPI', '']
        ])
      ).toEqual([
        ['Date', 'Event'],
        ['Mon', 'CPI']
      ]);
      expect(
        dropEmptyColumnsFromGrid(
          [
            ['Date', 'Alerts', '', 'Detail', 'Actual'],
            ['Mon', '', 'CPI', '', '3.0%']
          ],
          true
        )
      ).toEqual([
        ['Date', '', 'Actual'],
        ['Mon', 'CPI', '3.0%']
      ]);
      expect(dropEmptyColumnsFromGrid([['', ''], [' ', '']])).toEqual([]);
    });
  });

  describe('tryStitchSplitPaneTable', () => {
    it('stitches a 1x2 wrapper holding a row-label table and matching data table (with blank corner row)', () => {
      document.body.innerHTML = `
        <h2>Scanner</h2>
        <table id="outer">
          <tbody>
            <tr>
              <td>
                <table id="labels">
                  <tbody>
                    <tr><td></td></tr>
                    <tr><td>Bid</td></tr>
                    <tr><td>Pip Chg</td></tr>
                  </tbody>
                </table>
              </td>
              <td>
                <table id="values">
                  <tbody>
                    <tr><td>EUR/USD</td><td>GBP/USD</td></tr>
                    <tr><td>1.07007</td><td>1.27861</td></tr>
                    <tr><td>+12</td><td>-5</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      `;

      const outer = document.getElementById('outer') as HTMLTableElement;
      const stitched = tryStitchSplitPaneTable(outer);
      expect(stitched).not.toBeNull();
      expect(stitched!.data).toEqual([
        ['', 'EUR/USD', 'GBP/USD'],
        ['Bid', '1.07007', '1.27861'],
        ['Pip Chg', '+12', '-5']
      ]);

      const extracted = extractTablesFromDocument();
      expect(extracted).toHaveLength(1);
      expect(extracted[0].heading).toBe('Scanner');
      expect(extracted[0].data).toEqual(stitched!.data);

      // Opt-out emits the two inner tables separately
      const unstitched = extractTablesFromDocument(document, { stitchSplitTables: false });
      expect(unstitched).toHaveLength(2);
    });

    it('does not stitch mismatched row counts or wide left panes', () => {
      document.body.innerHTML = `
        <table id="mismatch">
          <tr>
            <td><table><tr><td>A</td></tr><tr><td>B</td></tr></table></td>
            <td><table><tr><td>1</td><td>2</td></tr></table></td>
          </tr>
        </table>
        <table id="wide-left">
          <tr>
            <td><table><tr><td>A</td><td>B</td><td>C</td></tr><tr><td>D</td><td>E</td><td>F</td></tr></table></td>
            <td><table><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table></td>
          </tr>
        </table>
      `;

      expect(tryStitchSplitPaneTable(document.getElementById('mismatch') as HTMLTableElement)).toBeNull();
      expect(tryStitchSplitPaneTable(document.getElementById('wide-left') as HTMLTableElement)).toBeNull();
    });
  });

  describe('Forex Factory HTML regression', () => {
    const htmlPath = join(
      process.cwd(),
      'Forex Factory _ Global markets for the smart money..html'
    );

    it.skipIf(!existsSync(htmlPath))('excludes hidden overlays, fixes responsive thead merge, drops borderfix, stitches Scanner, and fills rowspans', () => {
      const html = readFileSync(htmlPath, 'utf8');
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      document.body.innerHTML = parsed.body.innerHTML;

      // Simulate the external stylesheet rules (ff.css) that hide responsive duplicates & overlays
      document
        .querySelectorAll<HTMLElement>('.hidden, .calendar__header--mobile, .calendar__row--day-breaker')
        .forEach(el => {
          el.style.display = 'none';
        });

      const tables = extractTablesFromDocument();
      // Overlay button bars (search-overlay, account-overlay) must not appear
      expect(tables.some(t => t.data.flat().includes('Log In'))).toBe(false);
      expect(tables.some(t => t.data.flat().includes('Exit'))).toBe(false);

      // Scanner 1x2 wrapper stitches both inner tables into a single entry
      const scannerTables = tables.filter(t => t.heading === 'Scanner');
      expect(scannerTables).toHaveLength(1);
      expect(scannerTables[0].data[0]).toEqual([
        '',
        'EUR/USD',
        'GBP/USD',
        'USD/JPY',
        'USD/CHF',
        'USD/CAD',
        'AUD/USD',
        'NZD/USD',
        'Gold/USD'
      ]);

      const yesterday = tables.find(t => t.heading === 'Yesterday: Dec 25');
      expect(yesterday).toBeDefined();
      // Desktop header must NOT merge the hidden mobile header ("Date 5:41pm" / duplicate "Actual")
      expect(yesterday!.data[0]).toEqual([
        'Date',
        '5:41pm',
        'Currency',
        'Impact',
        '',
        'Alerts',
        'Detail',
        'Actual',
        'Forecast',
        'Previous',
        'Graph'
      ]);
      // No all-empty borderfix row and no day-breaker row; header + 13 events = 14 rows
      expect(yesterday!.data).toHaveLength(14);
      expect(yesterday!.data[1][0]).toBe('Fri Dec 25');
      expect(yesterday!.data[1][3]).toBe('gra');
      expect(yesterday!.data[2][0]).toBe('');
      expect(yesterday!.data[3][3]).toBe('ora');
      expect(yesterday!.data[3][4]).toBe('Tokyo Core CPI y/y');
      expect(yesterday!.data[3][7]).toBe('3.1%');
      // Col-0 rowspan="13" is preserved for grouped Excel row shading & merges
      expect(yesterday!.merges).toContainEqual({ s: { r: 1, c: 0 }, e: { r: 13, c: 0 } });

      // Re-extract the calendar table element directly for span-fill & empty-column options
      const allDomTables = Array.from(document.querySelectorAll<HTMLTableElement>('table'));
      const yesterdayEl = allDomTables.find(t => t.dataset.table2mdId === yesterday!.id);
      expect(yesterdayEl).toBeDefined();

      // With fillMergedCells, Fri Dec 25 repeats across all 13 event rows
      const filled = extractTableData(yesterdayEl!, { fillMergedCells: true });
      expect(filled).toHaveLength(14);
      expect(filled.slice(1).every(row => row[0] === 'Fri Dec 25')).toBe(true);

      // With dropEmptyColumns, blank-body Alerts / Detail / Graph columns are removed
      // while inferred Impact and the untitled populated Event column are preserved
      const compact = extractTableData(yesterdayEl!, { dropEmptyColumns: true });
      expect(compact[0]).toEqual([
        'Date',
        '5:41pm',
        'Currency',
        'Impact',
        '',
        'Actual',
        'Forecast',
        'Previous'
      ]);

      // Opting out of icon inference drops Impact again
      const compactNoIcons = extractTableData(yesterdayEl!, {
        dropEmptyColumns: true,
        inferIconColumns: false
      });
      expect(compactNoIcons[0]).toEqual([
        'Date',
        '5:41pm',
        'Currency',
        '',
        'Actual',
        'Forecast',
        'Previous'
      ]);
    }, 20000);
  });

  describe('zero-risk optimization guardrails', () => {
    it('preserves role="img" aria-label on zero-child td cells', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Status</th><th>Item</th></tr></thead>
          <tbody><tr><td role="img" aria-label="Verified"></td><td>A</td></tr></tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Status', 'Item'],
        ['Verified', 'A']
      ]);
    });

    it('uses checkVisibility() === true fast path and falls back on false for display:contents', () => {
      document.body.innerHTML = `
        <table>
          <tr>
            <td id="vis">Visible</td>
            <td id="contents" style="display: contents">Contents</td>
            <td id="hidden" style="display: none">Hidden</td>
          </tr>
        </table>
      `;
      const visCell = document.getElementById('vis') as HTMLElement;
      const contentsCell = document.getElementById('contents') as HTMLElement;
      const hiddenCell = document.getElementById('hidden') as HTMLElement;

      const visFn = vi.fn().mockReturnValue(true);
      const contentsFn = vi.fn().mockReturnValue(false);
      const hiddenFn = vi.fn().mockReturnValue(false);

      Object.defineProperty(visCell, 'checkVisibility', { value: visFn, configurable: true });
      Object.defineProperty(contentsCell, 'checkVisibility', { value: contentsFn, configurable: true });
      Object.defineProperty(hiddenCell, 'checkVisibility', { value: hiddenFn, configurable: true });

      const styleSpy = vi.spyOn(window, 'getComputedStyle');
      try {
        const table = document.querySelector('table') as HTMLTableElement;
        expect(extractTableData(table)).toEqual([['Visible', 'Contents']]);
        expect(visFn).toHaveBeenCalled();
        expect(contentsFn).toHaveBeenCalled();
        expect(styleSpy).not.toHaveBeenCalledWith(visCell);
      } finally {
        styleSpy.mockRestore();
      }
    });

    it('handles nested tables and inline spans inside links in non-cloning isPureLinkRowTable', () => {
      document.body.innerHTML = `
        <table id="nav">
          <tr><td><a href="/a"><span>Home</span></a></td><td><a href="/b">Docs</a></td></tr>
        </table>
        <table id="mixed">
          <tr><td>Label</td><td><a href="/b">Docs</a></td></tr>
        </table>
        <table id="wrapper">
          <tr><td><table><tr><td><a href="/x">Link</a></td></tr></table></td><td><table><tr><td>1</td></tr></table></td></tr>
        </table>
      `;
      expect(isPureLinkRowTable(document.getElementById('nav') as HTMLTableElement)).toBe(true);
      expect(isPureLinkRowTable(document.getElementById('mixed') as HTMLTableElement)).toBe(false);
      expect(isPureLinkRowTable(document.getElementById('wrapper') as HTMLTableElement)).toBe(false);
    });

    it('returns matching tableMap and skips role=presentation early in extractTablesFromDocumentWithMap', () => {
      document.body.innerHTML = `
        <table role="presentation" id="layout"><tr><td>A</td><td>B</td></tr></table>
        <table id="real"><tr><th>Col</th><th>Val</th></tr><tr><td>X</td><td>1</td></tr></table>
      `;
      const { tables, tableMap } = extractTablesFromDocumentWithMap(document);
      expect(tables).toHaveLength(1);
      expect(tableMap.size).toBe(1);
      expect(tableMap.get(tables[0].id)).toBe(document.getElementById('real'));
    });
  });

  describe('empty-text icon column inference', () => {
    it('never runs inference when any body cell in the column has extracted text', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Status</th><th>Item</th></tr></thead>
          <tbody>
            <tr><td data-status="high"><span class="icon icon--red" title="High">OK</span></td><td>A</td></tr>
            <tr><td data-status="low"><span class="icon icon--green" title="Low"></span></td><td>B</td></tr>
          </tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Status', 'Item'],
        ['OK', 'A'],
        ['', 'B']
      ]);
    });

    it('infers Tier 1 title/aria-label on empty leaf elements when varying across column', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Impact</th><th>Event</th></tr></thead>
          <tbody>
            <tr><td><span class="dot" title="High Impact"></span></td><td>CPI</td></tr>
            <tr><td><span class="dot" aria-label="Low Impact"></span></td><td>PMI</td></tr>
          </tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Impact', 'Event'],
        ['High Impact', 'CPI'],
        ['Low Impact', 'PMI']
      ]);
    });

    it('infers Tier 2 semantic data-* attributes while ignoring data-id', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Ignored</th><th>State</th><th>Name</th></tr></thead>
          <tbody>
            <tr><td data-id="1"><span class="x"></span></td><td data-status="pass"><span class="x"></span></td><td>T1</td></tr>
            <tr><td data-id="2"><span class="x"></span></td><td data-status="fail"><span class="x"></span></td><td>T2</td></tr>
          </tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Ignored', 'State', 'Name'],
        ['', 'pass', 'T1'],
        ['', 'fail', 'T2']
      ]);
    });

    it('diffs class tokens with separator-aware prefix stripping and guards uniform/link/multi-leaf cells', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Impact</th><th>Color</th><th>Uniform</th><th>LinkAction</th><th>Multi</th><th>Name</th></tr></thead>
          <tbody>
            <tr>
              <td><span class="icon icon--ff-impact-gra"></span></td>
              <td><span class="dot green"></span></td>
              <td><span class="icon icon--bell"></span></td>
              <td><a href="/1" title="Open"><span class="icon icon--a"></span></a></td>
              <td><i class="star on"></i><i class="star on"></i></td>
              <td>R1</td>
            </tr>
            <tr>
              <td><span class="icon icon--ff-impact-ora"></span></td>
              <td><span class="dot gray"></span></td>
              <td></td>
              <td><a href="/2" title="Open"><span class="icon icon--b"></span></a></td>
              <td><i class="star on"></i><i class="star off"></i></td>
              <td>R2</td>
            </tr>
          </tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Impact', 'Color', 'Uniform', 'LinkAction', 'Multi', 'Name'],
        ['gra', 'green', '', '', '', 'R1'],
        ['ora', 'gray', '', '', '', 'R2']
      ]);
      expect(extractTableData(table, { inferIconColumns: false })).toEqual([
        ['Impact', 'Color', 'Uniform', 'LinkAction', 'Multi', 'Name'],
        ['', '', '', '', '', 'R1'],
        ['', '', '', '', '', 'R2']
      ]);
    });

    it('infers Tier 4 SVG <use> fragment and img src filename stems', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Trend</th><th>Badge</th><th>Row</th></tr></thead>
          <tbody>
            <tr><td><svg><use href="icons.svg#arrow-up"></use></svg></td><td><img src="/assets/status-ok.png?v=1"></td><td>A</td></tr>
            <tr><td><svg><use href="icons.svg#arrow-down"></use></svg></td><td><img src="/assets/status-err.png?v=1"></td><td>B</td></tr>
          </tbody>
        </table>
      `;
      const table = document.querySelector('table') as HTMLTableElement;
      expect(extractTableData(table)).toEqual([
        ['Trend', 'Badge', 'Row'],
        ['up', 'ok', 'A'],
        ['down', 'err', 'B']
      ]);
    });

    it('infers Tier 5 computed pseudo content, background colors, and sprite positions', () => {
      document.body.innerHTML = `
        <table>
          <thead><tr><th>Glyph</th><th>Color</th><th>Sprite</th><th>Row</th></tr></thead>
          <tbody>
            <tr>
              <td><span class="glyph" data-row="1"></span></td>
              <td><span style="background-color: rgb(239, 68, 68)"></span></td>
              <td><span style="background-image: url(s.png); background-position: 0px 0px"></span></td>
              <td>A</td>
            </tr>
            <tr>
              <td><span class="glyph" data-row="2"></span></td>
              <td><span style="background-color: rgb(34, 197, 94)"></span></td>
              <td><span style="background-image: url(s.png); background-position: -16px 0px"></span></td>
              <td>B</td>
            </tr>
          </tbody>
        </table>
      `;
      const origGetComputedStyle = window.getComputedStyle.bind(window);
      const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
        if (pseudo === '::before') {
          if (el.getAttribute('data-row') === '1') {
            return { content: '"▲"' } as CSSStyleDeclaration;
          }
          if (el.getAttribute('data-row') === '2') {
            return { content: '"▼"' } as CSSStyleDeclaration;
          }
          return { content: 'none' } as CSSStyleDeclaration;
        }
        return origGetComputedStyle(el, pseudo);
      });

      try {
        const table = document.querySelector('table') as HTMLTableElement;
        const rows = extractTableData(table);
        expect(rows).toEqual([
          ['Glyph', 'Color', 'Sprite', 'Row'],
          ['▲', '#ef4444', 'icon-1', 'A'],
          ['▼', '#22c55e', 'icon-2', 'B']
        ]);
      } finally {
        spy.mockRestore();
      }
    });
  });
});
