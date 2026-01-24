import type { TableData } from '../models/dataStore';

export const columnIndexToLetters = (index: number) => {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

export const buildColumnDeletePayload = (
  table: TableData,
  columnId: string,
  columnIndex: number,
) => {
  if (!table.columns) return null;
  const columnExists = table.columns[columnIndex]?.id === columnId;
  if (!columnExists) return null;

  const nextCols = table.columns.filter((col) => col.id !== columnId);
  const nextRowData = (table.rowData || []).map((row) => {
    const { [columnId]: _removed, ...remaining } = row.values || {};
    return {
      ...row,
      values: remaining,
    };
  });

  const nextCells = { ...(table.cells || {}) };
  const colLetters = columnIndexToLetters(columnIndex);
  const colRegex = new RegExp(`^${colLetters}\\d+$`);
  Object.keys(nextCells).forEach((key) => {
    if (colRegex.test(key)) {
      delete (nextCells as Record<string, unknown>)[key];
    }
  });

  return {
    columns: nextCols,
    cols: nextCols.length,
    rowData: nextRowData,
    cells: nextCells,
    version: (table.version || 1) + 1,
  };
};
