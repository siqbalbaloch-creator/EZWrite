import type { SourceSnapshot, SourceColumn } from './types';

export const createSourceSnapshot = (
  sourceId: string,
  columns: Array<{ name: string; unit?: string }>,
  rows: Array<Record<string, number>>,
): SourceSnapshot => ({
  sourceId,
  schemaHash: `${sourceId}:${rows.length}`,
  columns: columns.map((column) => ({ name: column.name, unit: column.unit })),
  rows: rows.map((row) => ({ ...row })),
});
