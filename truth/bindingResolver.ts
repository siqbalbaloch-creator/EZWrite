import type {
  CanvasSection,
  DerivedTableBlock,
  SpreadsheetViewBlock,
} from '../canvas/blockTypes';
import type { AssertionBinding, AssertionGrammar } from './types';
import type { TableData } from '../models/dataStore';

interface TableCandidate {
  blockId: string;
  tableId?: string;
  type: 'spreadsheet' | 'derived_table';
  columns: string[];
  rows: number[][];
}

export interface AssertionBinding {
  blockId: string;
  tableId?: string;
  columnName: string;
  rowSelection: string;
}

const normalizeColumn = (value: string) => value.trim().toLowerCase();

const toNumberRow = (row: Array<number | string | null | undefined>): number[] =>
  row.map((cell) => (typeof cell === 'number' ? cell : Number(cell ?? 0)));

const extractRowData = (block: DerivedTableBlock): { columns: string[]; rows: number[][] } | null => {
  const columns = block.resolvedData?.columns ?? [];
  const rowsRaw = block.resolvedData?.rows ?? [];
  if (!columns.length || !rowsRaw.length) return null;
  const rows = rowsRaw.map((row) => toNumberRow(row.map((value) => (value as number | string | null))));
  return { columns, rows };
};

const buildSpreadsheetCandidate = (
  block: SpreadsheetViewBlock,
  tableData?: TableData,
): TableCandidate | null => {
  if (!tableData) return null;
  const columns = tableData.columns?.map((col) => col.name ?? '') ?? [];
  if (!columns.length) return null;
  const rows = tableData.rowData?.map((row) =>
    columns.map((col) => {
      const value = row.values[col.id];
      return typeof value === 'number' ? value : Number(value ?? 0);
    }),
  );
  if (!rows || rows.length === 0) return null;
  return {
    blockId: block.id,
    tableId: tableData.id,
    type: 'spreadsheet',
    columns,
    rows,
  };
};

const buildDerivedCandidate = (block: DerivedTableBlock): TableCandidate | null => {
  const data = extractRowData(block);
  if (!data) return null;
  return {
    blockId: block.id,
    tableId: block.sourceTableId,
    type: 'derived_table',
    columns: data.columns,
    rows: data.rows,
  };
};

export const resolveBindings = (
  assertions: AssertionGrammar[],
  canvasSections: CanvasSection[],
  tableDataMap: Record<string, TableData> = {},
): Array<{ assertion: AssertionGrammar; binding: AssertionBinding | null; columnValues: number[] }> => {
  const tables: TableCandidate[] = [];
  canvasSections.forEach((section) => {
    section.blocks.forEach((block) => {
      if (block.type === 'derived_table') {
        const candidate = buildDerivedCandidate(block as DerivedTableBlock);
        if (candidate) tables.push(candidate);
      }
      if (block.type === 'spreadsheet') {
        const spreadsheet = block as SpreadsheetViewBlock;
        const tableData = spreadsheet.tableId ? tableDataMap[spreadsheet.tableId] : undefined;
        const candidate = buildSpreadsheetCandidate(spreadsheet, tableData);
        if (candidate) tables.push(candidate);
      }
    });
  });

  if (tables.length !== 1) {
    return assertions.map((assertion) => ({ assertion, binding: null }));
  }

  const table = tables[0];
  const columnMap = new Map<string, number>();
  table.columns.forEach((column, index) => {
    columnMap.set(normalizeColumn(column), index);
  });

  return assertions.map((assertion) => {
    const columnIndex = columnMap.get(normalizeColumn(assertion.metric));
    if (columnIndex === undefined) {
      return { assertion, binding: null };
    }
    const lastRowIndex = table.rows.length - 1;
    const priorIndex = table.rows.length - 2;
  const binding: AssertionBinding = {
    blockId: table.blockId,
    tableId: table.tableId,
    columnName: table.columns[columnIndex],
    columnIndex,
    rowSelection: table.rows.length >= 2 ? 'last two rows' : 'last row',
  };
  const columnValues = table.rows.map((row) => row[columnIndex]);
  return { assertion, binding, columnValues };
});
};
