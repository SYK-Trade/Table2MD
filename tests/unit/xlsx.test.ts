import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildXlsx,
  colIndexToLetter,
  computeRowBands,
  sanitizeSheetName
} from '../../src/popup/xlsx';
import {
  extractTableDataWithMerges,
  extractTablesFromDocument
} from '../../src/content/table-extractor';

interface ParsedZipEntry {
  name: string;
  content: string;
  crc32: number;
  method: number;
}

function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Minimal ZIP reader validating local headers, central directory, EOCD, and CRC-32.
 */
function parseZip(bytes: Uint8Array): Map<string, ParsedZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, ParsedZipEntry>();

  const eocdOffset = bytes.length - 22;
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  let cdCursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    expect(view.getUint32(cdCursor, true)).toBe(0x02014b50);
    const method = view.getUint16(cdCursor + 10, true);
    const crc = view.getUint32(cdCursor + 16, true);
    const compSize = view.getUint32(cdCursor + 20, true);
    const uncompSize = view.getUint32(cdCursor + 24, true);
    const nameLen = view.getUint16(cdCursor + 28, true);
    const extraLen = view.getUint16(cdCursor + 30, true);
    const commentLen = view.getUint16(cdCursor + 32, true);
    const localOffset = view.getUint32(cdCursor + 42, true);
    const name = decoder.decode(bytes.subarray(cdCursor + 46, cdCursor + 46 + nameLen));

    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawData = bytes.subarray(dataStart, dataStart + compSize);

    expect(compSize).toBe(uncompSize);
    expect(method).toBe(0);
    expect(computeCrc32(rawData)).toBe(crc);

    entries.set(name, {
      name,
      content: decoder.decode(rawData),
      crc32: crc,
      method
    });

    cdCursor += 46 + nameLen + extraLen + commentLen;
  }

  expect(entries.size).toBe(totalEntries);
  return entries;
}

function getRowCellStyles(sheetXml: string, rowNumber: number): string[] {
  const rowMatch = sheetXml.match(new RegExp(`<row r="${rowNumber}">(.*?)</row>`));
  if (!rowMatch) return [];
  const styles: string[] = [];
  const cellRegex = /<c r="[^"]+" s="(\d+)"/g;
  let match: RegExpExecArray | null;
  while ((match = cellRegex.exec(rowMatch[1])) !== null) {
    styles.push(match[1]);
  }
  return styles;
}

describe('xlsx helpers', () => {
  it('converts column indices to Excel letters', () => {
    expect(colIndexToLetter(0)).toBe('A');
    expect(colIndexToLetter(25)).toBe('Z');
    expect(colIndexToLetter(26)).toBe('AA');
    expect(colIndexToLetter(51)).toBe('AZ');
    expect(colIndexToLetter(52)).toBe('BA');
    expect(colIndexToLetter(701)).toBe('ZZ');
    expect(colIndexToLetter(702)).toBe('AAA');
  });

  it('sanitizes, truncates, and deduplicates Excel sheet names', () => {
    const used = new Set<string>();
    expect(sanitizeSheetName(" 'Q1: Revenue/Profit? [2026]*\\ ", used, 1)).toBe(
      'Q1 Revenue Profit 2026'
    );
    expect(sanitizeSheetName('', used, 2)).toBe('Table 2');

    const longName = 'Very Long Financial Calendar Summary Sheet Title';
    const first = sanitizeSheetName(longName, used, 3);
    const second = sanitizeSheetName(longName.toLowerCase(), used, 4);
    expect(first.length).toBeLessThanOrEqual(31);
    expect(second.length).toBeLessThanOrEqual(31);
    expect(second).toMatch(/ \(2\)$/);
    expect(first.toLowerCase()).not.toBe(second.toLowerCase());
  });

  it('computes alternating row bands grouped by col-0 merged rows', () => {
    // Plain table with header
    expect(computeRowBands(5, 1, [])).toEqual([-1, 0, 1, 0, 1]);
    // Plain table without header
    expect(computeRowBands(4, 0, [])).toEqual([0, 1, 0, 1]);

    // Col-0 rowspan groups: [1..3], [4..5], [6], [7]
    const merges = [
      { s: { r: 1, c: 0 }, e: { r: 3, c: 0 } },
      { s: { r: 4, c: 0 }, e: { r: 5, c: 0 } },
      // Non-col-0 merge must not group rows together
      { s: { r: 6, c: 1 }, e: { r: 7, c: 1 } }
    ];
    expect(computeRowBands(8, 1, merges)).toEqual([-1, 0, 0, 0, 1, 1, 0, 1]);
  });

  it('groups col-0 colspan+rowspan and chained overlapping col-0 spans', () => {
    const merges = [
      { s: { r: 1, c: 0 }, e: { r: 2, c: 1 } },
      { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } }
    ];
    expect(computeRowBands(5, 1, merges)).toEqual([-1, 0, 0, 0, 1]);
  });
});

describe('buildXlsx', () => {
  it('generates a valid multi-sheet OOXML package with grouped shading and merges', () => {
    const bytes = buildXlsx([
      {
        id: 't1',
        heading: 'Economic Calendar',
        firstRowIsHeader: true,
        data: [
          ['Date', 'Time', 'Currency', 'Event'],
          ['Fri Dec 25', '8:30am', 'USD', 'Event A'],
          ['', '10:00am', 'EUR', ''],
          ['', '11:00am', 'GBP', 'Event C'],
          ['Sat Dec 26', '9:00am', 'JPY', 'Event D'],
          ['Sun Dec 27', '1:00pm', 'CAD', 'Event E']
        ],
        merges: [{ s: { r: 1, c: 0 }, e: { r: 3, c: 0 } }]
      },
      {
        id: 't2',
        heading: 'Economic Calendar',
        firstRowIsHeader: false,
        data: [
          ['A & B', '<tag>', '=SUM(A1:A2)'],
          ['"q"', "'a'", 'x\u0007y']
        ]
      }
    ]);

    const zip = parseZip(bytes);
    expect(zip.has('[Content_Types].xml')).toBe(true);
    expect(zip.has('_rels/.rels')).toBe(true);
    expect(zip.has('xl/workbook.xml')).toBe(true);
    expect(zip.has('xl/_rels/workbook.xml.rels')).toBe(true);
    expect(zip.has('xl/styles.xml')).toBe(true);
    expect(zip.has('xl/worksheets/sheet1.xml')).toBe(true);
    expect(zip.has('xl/worksheets/sheet2.xml')).toBe(true);

    const workbook = zip.get('xl/workbook.xml')!.content;
    expect(workbook).toContain('name="Economic Calendar"');
    expect(workbook).toContain('name="Economic Calendar (2)"');

    const styles = zip.get('xl/styles.xml')!.content;
    expect(styles).toContain('patternType="none"');
    expect(styles).toContain('patternType="gray125"');
    expect(styles).toContain('FFEEF2F6');
    expect(styles).toContain('FFE4E4E7');

    const sheet1 = zip.get('xl/worksheets/sheet1.xml')!.content;
    // Frozen header row enabled for sheet 1
    expect(sheet1).toContain('<pane ySplit="1"');
    // Header style 1; rows 2-4 share band 0 (style 2) including empty D3; row 5 band 1 (style 3); row 6 band 0 (style 2)
    expect(getRowCellStyles(sheet1, 1)).toEqual(['1', '1', '1', '1']);
    expect(getRowCellStyles(sheet1, 2)).toEqual(['2', '2', '2', '2']);
    expect(getRowCellStyles(sheet1, 3)).toEqual(['2', '2', '2', '2']);
    expect(getRowCellStyles(sheet1, 4)).toEqual(['2', '2', '2', '2']);
    expect(getRowCellStyles(sheet1, 5)).toEqual(['3', '3', '3', '3']);
    expect(getRowCellStyles(sheet1, 6)).toEqual(['2', '2', '2', '2']);

    // <mergeCells> must appear after <sheetData>
    const sheetDataEnd = sheet1.indexOf('</sheetData>');
    const mergeStart = sheet1.indexOf('<mergeCells count="1"><mergeCell ref="A2:A4"/></mergeCells>');
    expect(mergeStart).toBeGreaterThan(sheetDataEnd);

    const sheet2 = zip.get('xl/worksheets/sheet2.xml')!.content;
    // No header freeze pane when firstRowIsHeader is false
    expect(sheet2).not.toContain('<pane ');
    expect(getRowCellStyles(sheet2, 1)).toEqual(['2', '2', '2']);
    expect(getRowCellStyles(sheet2, 2)).toEqual(['3', '3', '3']);
    // XML entities escaped, illegal control char stripped, formula kept as inlineStr
    expect(sheet2).toContain('A &amp; B');
    expect(sheet2).toContain('&lt;tag&gt;');
    expect(sheet2).toContain('t="inlineStr"><is><t xml:space="preserve">=SUM(A1:A2)</t></is>');
    expect(sheet2).toContain('&quot;q&quot;');
    expect(sheet2).toContain('&apos;a&apos;');
    expect(sheet2).toContain('xy');
  });

  it('keeps grouped row shading when fillMergedCells omits Excel <mergeCells>', () => {
    const bytes = buildXlsx(
      [
        {
          id: 't1',
          heading: 'Filled',
          firstRowIsHeader: true,
          data: [
            ['Day', 'Item'],
            ['Mon', 'A'],
            ['Mon', 'B'],
            ['Tue', 'C']
          ],
          merges: [{ s: { r: 1, c: 0 }, e: { r: 2, c: 0 } }]
        }
      ],
      { fillMergedCells: true }
    );

    const sheet1 = parseZip(bytes).get('xl/worksheets/sheet1.xml')!.content;
    expect(sheet1).not.toContain('<mergeCells');
    expect(getRowCellStyles(sheet1, 1)).toEqual(['1', '1']);
    expect(getRowCellStyles(sheet1, 2)).toEqual(['2', '2']);
    expect(getRowCellStyles(sheet1, 3)).toEqual(['2', '2']);
    expect(getRowCellStyles(sheet1, 4)).toEqual(['3', '3']);
  });

  it('filters out overlapping and header-crossing merges and handles empty workbook', () => {
    const bytes = buildXlsx([
      {
        id: 't1',
        heading: 'Messy',
        firstRowIsHeader: true,
        data: [
          ['H1', 'H2'],
          ['A', 'B'],
          ['C', 'D'],
          ['E', 'F']
        ],
        merges: [
          { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } }, // crosses header boundary -> dropped
          { s: { r: 1, c: 0 }, e: { r: 2, c: 0 } }, // kept
          { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } }  // overlaps previous -> dropped
        ]
      }
    ]);

    const sheet1 = parseZip(bytes).get('xl/worksheets/sheet1.xml')!.content;
    expect(sheet1).toContain('<mergeCells count="1"><mergeCell ref="A2:A3"/></mergeCells>');

    const emptyZip = parseZip(buildXlsx([]));
    expect(emptyZip.get('xl/worksheets/sheet1.xml')!.content).toContain('<dimension ref="A1"/>');
  });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('remaps merge spans through empty rows, multi-row headers, empty columns, and split-pane stitching', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr><th>Date</th><th>Icon</th><th>Event</th></tr>
          <tr><th></th><th></th><th>Name</th></tr>
        </thead>
        <tbody>
          <tr><td></td><td></td><td></td></tr>
          <tr><td rowspan="3">Fri</td><td></td><td>E1</td></tr>
          <tr><td></td><td></td></tr>
          <tr><td></td><td>E2</td></tr>
          <tr><td>Sat</td><td></td><td>E3</td></tr>
        </tbody>
      </table>
    `;
    const table = document.querySelector('table') as HTMLTableElement;
    const extracted = extractTableDataWithMerges(table, { dropEmptyColumns: true });

    expect(extracted.data).toEqual([
      ['Date', 'Event Name'],
      ['Fri', 'E1'],
      ['', 'E2'],
      ['Sat', 'E3']
    ]);
    // Blank row between E1 and E2 is dropped, collapsing Fri's rowspan="3" to rows 1..2
    expect(extracted.merges).toEqual([{ s: { r: 1, c: 0 }, e: { r: 2, c: 0 } }]);

    document.body.innerHTML = `
      <table>
        <tbody>
          <tr>
            <td><table><tr><th>Pair</th></tr><tr><td>EUR/USD</td></tr><tr><td>GBP/USD</td></tr></table></td>
            <td><table><tr><th>Price</th><th>Change</th></tr><tr><td rowspan="2">1.10</td><td>+1</td></tr><tr><td>+2</td></tr></table></td>
          </tr>
        </tbody>
      </table>
    `;
    const tables = extractTablesFromDocument(document);
    expect(tables).toHaveLength(1);
    expect(tables[0].data).toEqual([
      ['Pair', 'Price', 'Change'],
      ['EUR/USD', '1.10', '+1'],
      ['GBP/USD', '', '+2']
    ]);
    // Right pane col 0 merge shifts by +leftCols (1) -> c: 1
    expect(tables[0].merges).toEqual([{ s: { r: 1, c: 1 }, e: { r: 2, c: 1 } }]);
  });
});
