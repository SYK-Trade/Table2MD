/**
 * Zero-dependency OOXML (.xlsx) workbook generator for Table2MD.
 * Builds a valid ZIP (STORE method, CRC-32) containing ECMA-376 SpreadsheetML
 * parts with one worksheet per table, styled headers, thin grid borders,
 * optional real cell merges, and alternate row shading grouped by column-0
 * merged spans.
 */

import type { CellMerge, TableData } from './utils.js';

export interface BuildXlsxOptions {
  /** Global override for whether row 0 is a header. Undefined uses each table's flag (default true). */
  firstRowIsHeader?: boolean;
  /** When true, keep repeated values unmerged in Excel while still grouping shading by original col-0 spans. */
  fillMergedCells?: boolean;
}

const EXCEL_MAX_SHEET_NAME_LENGTH = 31;
const MIN_COL_WIDTH = 10;
const MAX_COL_WIDTH = 48;

// ARGB palette matching Table2MD's Swiss Ledger aesthetic
const COLOR_HEADER_FILL = 'FFE4E4E7';
const COLOR_HEADER_TEXT = 'FF09090B';
const COLOR_BODY_TEXT = 'FF18181B';
const COLOR_STRIPE_FILL = 'FFEEF2F6';
const COLOR_BORDER = 'FFE2E8F0';
const COLOR_HEADER_BORDER_BOTTOM = 'FFCBD5E1';

// Style indices inside xl/styles.xml <cellXfs>
const STYLE_HEADER = 1;
const STYLE_BODY_EVEN = 2;
const STYLE_BODY_ODD = 3;

// Deterministic DOS timestamp (2025-01-01 00:00:00)
const ZIP_DOS_DATE = ((2025 - 1980) << 9) | (1 << 5) | 1;
const ZIP_DOS_TIME = 0;

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const textEncoder = new TextEncoder();

// Lazily initialized CRC-32 lookup table (IEEE 802.3 polynomial)
let crc32Table: Uint32Array | null = null;

function getCrc32Table(): Uint32Array {
  if (crc32Table) return crc32Table;
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  crc32Table = table;
  return table;
}

function crc32(data: Uint8Array): number {
  const table = getCrc32Table();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Packages UTF-8 XML entries into a standard uncompressed (STORE) ZIP archive.
 */
function buildZipArchive(entries: ZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true); // signature
    localView.setUint16(4, 20, true); // version needed (2.0)
    localView.setUint16(6, 0x0800, true); // general purpose bit flag (UTF-8)
    localView.setUint16(8, 0, true); // compression method (STORE)
    localView.setUint16(10, ZIP_DOS_TIME, true);
    localView.setUint16(12, ZIP_DOS_DATE, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true); // compressed size
    localView.setUint32(22, data.length, true); // uncompressed size
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true); // extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true); // signature
    centralView.setUint16(4, 20, true); // version made by
    centralView.setUint16(6, 20, true); // version needed
    centralView.setUint16(8, 0x0800, true); // UTF-8 flag
    centralView.setUint16(10, 0, true); // STORE
    centralView.setUint16(12, ZIP_DOS_TIME, true);
    centralView.setUint16(14, ZIP_DOS_DATE, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true); // extra length
    centralView.setUint16(32, 0, true); // comment length
    centralView.setUint16(34, 0, true); // disk number start
    centralView.setUint16(36, 0, true); // internal file attributes
    centralView.setUint32(38, 0, true); // external file attributes
    centralView.setUint32(42, offset, true); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const part of centralParts) {
    centralDirSize += part.length;
  }

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true); // disk number
  eocdView.setUint16(6, 0, true); // disk with central dir
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralDirSize, true);
  eocdView.setUint32(16, centralDirOffset, true);
  eocdView.setUint16(20, 0, true); // comment length

  const totalSize = offset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);
  return output;
}

/**
 * Strips XML 1.0 illegal control characters and escapes special XML entities.
 */
function escapeXml(value: string): string {
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Converts a 0-based column index to Excel column letters (0 -> A, 25 -> Z, 26 -> AA).
 */
export function colIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

/**
 * Sanitizes and deduplicates an Excel worksheet name (<= 31 chars, unique case-insensitively).
 */
export function sanitizeSheetName(
  rawName: string,
  usedLowerNames: Set<string>,
  fallbackIndex: number
): string {
  let cleaned = (rawName || '')
    .replace(/[\x00-\x1F\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '');

  if (!cleaned) {
    cleaned = `Table ${fallbackIndex}`;
  }

  let base = cleaned.slice(0, EXCEL_MAX_SHEET_NAME_LENGTH).replace(/'+$/g, '').trim();
  if (!base) {
    base = `Table ${fallbackIndex}`;
  }

  let candidate = base;
  let suffixNum = 2;
  while (usedLowerNames.has(candidate.toLowerCase())) {
    const suffix = ` (${suffixNum})`;
    const maxBaseLen = EXCEL_MAX_SHEET_NAME_LENGTH - suffix.length;
    const trimmedBase = base.slice(0, maxBaseLen).trimEnd().replace(/'+$/g, '');
    candidate = `${trimmedBase || 'Table'}${suffix}`;
    suffixNum += 1;
  }

  usedLowerNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Computes alternating stripe bands (`-1` header, `0` even, `1` odd) per row.
 * When column 0 has merged rows (`s.c === 0`), every row in that merged span
 * receives the same band across all columns before the stripe flips.
 */
export function computeRowBands(
  rowCount: number,
  bodyStartRow: number,
  merges: CellMerge[] = []
): number[] {
  const bands = new Array<number>(rowCount).fill(-1);
  const clampedStart = Math.max(0, Math.min(bodyStartRow, rowCount));

  const col0Spans: Array<{ start: number; end: number }> = [];
  for (const merge of merges) {
    if (merge.s.c !== 0) continue;
    if (merge.e.r < clampedStart || merge.s.r >= rowCount) continue;
    const start = Math.max(clampedStart, merge.s.r);
    const end = Math.min(rowCount - 1, merge.e.r);
    if (end > start) {
      col0Spans.push({ start, end });
    }
  }

  let r = clampedStart;
  let band = 0;

  while (r < rowCount) {
    let groupEnd = r;
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const span of col0Spans) {
        if (span.start <= groupEnd && span.end > groupEnd) {
          groupEnd = span.end;
          expanded = true;
        }
      }
    }

    for (let i = r; i <= groupEnd; i++) {
      bands[i] = band;
    }
    band = band === 0 ? 1 : 0;
    r = groupEnd + 1;
  }

  return bands;
}

/**
 * Validates merges against sheet bounds, header boundary, and overlaps so
 * Excel never emits a repair warning on messy HTML tables.
 */
function filterValidMerges(
  merges: CellMerge[],
  rowCount: number,
  colCount: number,
  bodyStartRow: number
): CellMerge[] {
  if (merges.length === 0 || rowCount === 0 || colCount === 0) return [];

  const claimed = new Set<string>();
  const valid: CellMerge[] = [];

  for (const merge of merges) {
    const sr = Math.max(0, merge.s.r);
    const er = Math.min(rowCount - 1, merge.e.r);
    const sc = Math.max(0, merge.s.c);
    const ec = Math.min(colCount - 1, merge.e.c);

    if (sr > er || sc > ec) continue;
    if (sr === er && sc === ec) continue;
    // Do not merge header row 0 with body rows (keeps frozen header valid)
    if (sr < bodyStartRow && er >= bodyStartRow) continue;

    let overlaps = false;
    for (let r = sr; r <= er && !overlaps; r++) {
      for (let c = sc; c <= ec; c++) {
        if (claimed.has(`${r}:${c}`)) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps) continue;

    for (let r = sr; r <= er; r++) {
      for (let c = sc; c <= ec; c++) {
        claimed.add(`${r}:${c}`);
      }
    }
    valid.push({ s: { r: sr, c: sc }, e: { r: er, c: ec } });
  }

  return valid;
}

function computeColumnWidths(
  rows: string[][],
  colCount: number,
  mergesToEmit: CellMerge[]
): number[] {
  const multiColOrigins = new Set<string>();
  for (const merge of mergesToEmit) {
    if (merge.e.c > merge.s.c) {
      multiColOrigins.add(`${merge.s.r}:${merge.s.c}`);
    }
  }

  const widths = new Array<number>(colCount).fill(MIN_COL_WIDTH);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < colCount; c++) {
      if (multiColOrigins.has(`${r}:${c}`)) continue;
      const val = row[c] ?? '';
      if (!val) continue;
      const longestLine = val.split(/\r?\n/).reduce((max, line) => Math.max(max, line.length), 0);
      const suggested = Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, longestLine + 3));
      if (suggested > widths[c]) {
        widths[c] = suggested;
      }
    }
  }
  return widths;
}

function buildStylesXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
      '<font><sz val="11"/><color rgb="' + COLOR_BODY_TEXT + '"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="' + COLOR_HEADER_TEXT + '"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="' + COLOR_HEADER_FILL + '"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="' + COLOR_STRIPE_FILL + '"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="3">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border>' +
        '<left style="thin"><color rgb="' + COLOR_BORDER + '"/></left>' +
        '<right style="thin"><color rgb="' + COLOR_BORDER + '"/></right>' +
        '<top style="thin"><color rgb="' + COLOR_BORDER + '"/></top>' +
        '<bottom style="thin"><color rgb="' + COLOR_BORDER + '"/></bottom>' +
        '<diagonal/>' +
      '</border>' +
      '<border>' +
        '<left style="thin"><color rgb="' + COLOR_BORDER + '"/></left>' +
        '<right style="thin"><color rgb="' + COLOR_BORDER + '"/></right>' +
        '<top style="thin"><color rgb="' + COLOR_BORDER + '"/></top>' +
        '<bottom style="thin"><color rgb="' + COLOR_HEADER_BORDER_BOTTOM + '"/></bottom>' +
        '<diagonal/>' +
      '</border>' +
    '</borders>' +
    '<cellStyleXfs count="1">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
    '</cellStyleXfs>' +
    '<cellXfs count="4">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="center" wrapText="1"/>' +
      '</xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="center" wrapText="1"/>' +
      '</xf>' +
      '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="center" wrapText="1"/>' +
      '</xf>' +
    '</cellXfs>' +
    '<cellStyles count="1">' +
      '<cellStyle name="Normal" xfId="0" builtinId="0"/>' +
    '</cellStyles>' +
    '</styleSheet>'
  );
}

function buildWorksheetXml(table: TableData, options?: BuildXlsxOptions): string {
  const rows = table.data;
  const rowCount = rows.length;
  const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);

  if (rowCount === 0 || colCount === 0) {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="A1"/>' +
      '<sheetData/>' +
      '</worksheet>'
    );
  }

  const hasHeader = options?.firstRowIsHeader !== undefined
    ? options.firstRowIsHeader
    : table.firstRowIsHeader !== false;
  const bodyStartRow = hasHeader ? 1 : 0;

  const rawMerges = table.merges ?? [];
  const rowBands = computeRowBands(rowCount, bodyStartRow, rawMerges);
  const mergesToEmit = options?.fillMergedCells
    ? []
    : filterValidMerges(rawMerges, rowCount, colCount, bodyStartRow);

  const colLetters: string[] = [];
  for (let c = 0; c < colCount; c++) {
    colLetters.push(colIndexToLetter(c));
  }

  const dimensionRef = `A1:${colLetters[colCount - 1]}${rowCount}`;
  const sheetViewsXml = hasHeader && rowCount > 1
    ? '<sheetViews><sheetView workbookViewId="0">' +
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '</sheetView></sheetViews>'
    : '';

  const widths = computeColumnWidths(rows, colCount, mergesToEmit);
  const colsXml = '<cols>' + widths.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
  ).join('') + '</cols>';

  const rowXmlParts: string[] = [];
  for (let r = 0; r < rowCount; r++) {
    const row = rows[r];
    const band = rowBands[r];
    const styleId = band === -1
      ? STYLE_HEADER
      : (band === 1 ? STYLE_BODY_ODD : STYLE_BODY_EVEN);
    const excelRow = r + 1;
    const cellParts: string[] = [];

    for (let c = 0; c < colCount; c++) {
      const ref = `${colLetters[c]}${excelRow}`;
      const val = row[c] ?? '';
      if (val.length === 0) {
        // Emit empty styled cells so row shading & borders cover the full width
        cellParts.push(`<c r="${ref}" s="${styleId}"/>`);
      } else {
        cellParts.push(
          `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`
        );
      }
    }

    rowXmlParts.push(`<row r="${excelRow}">${cellParts.join('')}</row>`);
  }

  const mergeCellsXml = mergesToEmit.length > 0
    ? `<mergeCells count="${mergesToEmit.length}">` +
      mergesToEmit.map(m =>
        `<mergeCell ref="${colLetters[m.s.c]}${m.s.r + 1}:${colLetters[m.e.c]}${m.e.r + 1}"/>`
      ).join('') +
      '</mergeCells>'
    : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<dimension ref="${dimensionRef}"/>` +
    sheetViewsXml +
    colsXml +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    mergeCellsXml +
    '</worksheet>'
  );
}

/**
 * Builds a complete `.xlsx` workbook as raw bytes (one worksheet per table).
 */
export function buildXlsx(
  tables: TableData[],
  options?: BuildXlsxOptions
): Uint8Array {
  const effectiveTables: TableData[] = tables.length > 0
    ? tables
    : [{ id: 'empty', heading: 'Sheet1', data: [] }];

  const usedNames = new Set<string>();
  const sheetEntries: Array<{ name: string; sheetId: number; rId: string; xml: string }> =
    effectiveTables.map((table, idx) => {
      const sheetId = idx + 1;
      return {
        name: sanitizeSheetName(table.heading, usedNames, sheetId),
        sheetId,
        rId: `rId${sheetId}`,
        xml: buildWorksheetXml(table, options)
      };
    });

  const stylesRelId = `rId${sheetEntries.length + 1}`;

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheetEntries.map(s =>
        `<Override PartName="/xl/worksheets/sheet${s.sheetId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      ).join('') +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets>' +
        sheetEntries.map(s =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${s.sheetId}" r:id="${s.rId}"/>`
        ).join('') +
      '</sheets>' +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheetEntries.map(s =>
        `<Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.sheetId}.xml"/>`
      ).join('') +
      `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: textEncoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: textEncoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: textEncoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: textEncoder.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: textEncoder.encode(buildStylesXml()) },
    ...sheetEntries.map(s => ({
      name: `xl/worksheets/sheet${s.sheetId}.xml`,
      data: textEncoder.encode(s.xml)
    }))
  ];

  return buildZipArchive(entries);
}
