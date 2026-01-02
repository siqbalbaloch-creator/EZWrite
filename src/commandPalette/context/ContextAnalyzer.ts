export type SelectionShape =
  | 'single_cell'
  | 'single_row'
  | 'single_column'
  | 'rectangular';

export type ColumnDataType = 'number' | 'text' | 'mixed' | 'empty';

export interface ColumnStats {
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
}

export interface ColumnProfile {
  index: number;
  type: ColumnDataType;
  stats: ColumnStats | null;
}

export interface ContextSnapshot {
  selection: {
    startRow: number;
    endRow: number;
    startCol: number;
    endCol: number;
    rowCount: number;
    colCount: number;
    shape: SelectionShape;
    hasHeader: boolean;
  };
  columns: ColumnProfile[];
}

export interface ContextAnalyzerInput {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
  values: Array<Array<string | number | null | undefined>>;
  headerHint?: boolean;
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const detectHeaderRow = (values: Array<Array<string | number | null | undefined>>): boolean => {
  if (values.length < 2) return false;
  const firstRow = values[0] ?? [];
  const rest = values.slice(1);
  if (firstRow.length === 0) return false;

  const firstRowTextCount = firstRow.filter(isNonEmptyText).length;
  if (firstRowTextCount === 0) return false;

  const restNumericCount = rest.flat().filter(isNumber).length;
  return restNumericCount > 0 && firstRowTextCount >= Math.ceil(firstRow.length / 2);
};

const classifyColumn = (values: Array<Array<string | number | null | undefined>>, colIndex: number, startRow: number): ColumnProfile => {
  const columnValues: Array<string | number | null | undefined> = [];
  for (let r = startRow; r < values.length; r += 1) {
    columnValues.push(values[r]?.[colIndex]);
  }

  const numericValues = columnValues.filter(isNumber) as number[];
  const textValues = columnValues.filter(isNonEmptyText);
  const hasNumeric = numericValues.length > 0;
  const hasText = textValues.length > 0;

  let type: ColumnDataType = 'empty';
  if (hasNumeric && hasText) {
    type = 'mixed';
  } else if (hasNumeric) {
    type = 'number';
  } else if (hasText) {
    type = 'text';
  }

  let stats: ColumnStats | null = null;
  if (hasNumeric) {
    const count = numericValues.length;
    const min = Math.min(...numericValues);
    const max = Math.max(...numericValues);
    const mean = numericValues.reduce((sum, val) => sum + val, 0) / count;
    stats = { count, min, max, mean };
  }

  return { index: colIndex, type, stats };
};

export const ContextAnalyzer = (input: ContextAnalyzerInput): ContextSnapshot => {
  const startRow = Math.min(input.startRow, input.endRow);
  const endRow = Math.max(input.startRow, input.endRow);
  const startCol = Math.min(input.startCol, input.endCol);
  const endCol = Math.max(input.startCol, input.endCol);

  const rowCount = endRow - startRow + 1;
  const colCount = endCol - startCol + 1;

  const shape: SelectionShape =
    rowCount === 1 && colCount === 1
      ? 'single_cell'
      : rowCount === 1
        ? 'single_row'
        : colCount === 1
          ? 'single_column'
          : 'rectangular';

  const selectionValues = input.values.slice(0, rowCount).map((row) =>
    row ? row.slice(0, colCount) : new Array(colCount).fill(null),
  );

  const hasHeader =
    typeof input.headerHint === 'boolean'
      ? input.headerHint
      : detectHeaderRow(selectionValues);

  const dataStartRow = hasHeader ? 1 : 0;
  const columns: ColumnProfile[] = [];
  for (let c = 0; c < colCount; c += 1) {
    columns.push(classifyColumn(selectionValues, c, dataStartRow));
  }

  return {
    selection: {
      startRow,
      endRow,
      startCol,
      endCol,
      rowCount,
      colCount,
      shape,
      hasHeader,
    },
    columns,
  };
};
