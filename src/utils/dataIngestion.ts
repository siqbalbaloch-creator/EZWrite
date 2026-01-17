import * as XLSX from 'xlsx';

export type SourceFileType = 'csv' | 'tsv' | 'xlsx';

export type RawImportSheet = {
  name: string;
  rows: string[][];
};

const normalizeValue = (value: unknown) => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return String(value);
};

export const normalizeSourceKey = (fileName: string) =>
  fileName.trim().toLowerCase();

export const computeFileHash = async (buffer: ArrayBuffer) => {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
};

export const parseDelimited = (text: string, delimiter: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const next = i + 1 < text.length ? text[i + 1] : '';

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i += 1;
      continue;
    }

    if (!inQuotes && char === delimiter) {
      row.push(current);
      current = '';
      i += 1;
      continue;
    }

    if (!inQuotes && (char === '\n' || char === '\r')) {
      if (char === '\r' && next === '\n') {
        i += 1;
      }
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      i += 1;
      continue;
    }

    current += char;
    i += 1;
  }

  row.push(current);
  rows.push(row);

  return rows;
};

const normalizeRows = (rows: unknown[][]) =>
  rows.map((row) => row.map((cell) => normalizeValue(cell)));

export const parseSourceFile = async (file: File) => {
  const fileName = file.name || 'source';
  const extension = fileName.split('.').pop()?.toLowerCase() || '';
  const fileType: SourceFileType =
    extension === 'tsv' ? 'tsv' : extension === 'xlsx' ? 'xlsx' : 'csv';
  const buffer = await file.arrayBuffer();
  const hash = await computeFileHash(buffer);
  let sheets: RawImportSheet[] = [];

  if (fileType === 'xlsx') {
    const workbook = XLSX.read(buffer, { type: 'array' });
    sheets = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true }) as unknown[][];
      return {
        name: sheetName,
        rows: normalizeRows(rawRows),
      };
    });
  } else {
    const text = new TextDecoder().decode(buffer);
    const delimiter = fileType === 'tsv' ? '\t' : ',';
    sheets = [
      {
        name: 'Sheet 1',
        rows: parseDelimited(text, delimiter),
      },
    ];
  }

  return {
    fileType,
    fileName,
    fileSize: file.size,
    lastModified: file.lastModified,
    hash,
    sheets,
  };
};
