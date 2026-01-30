import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  Copy,
  CopyPlus,
  Trash2,
  Type,
  Eraser,
  Sigma,
  Columns,
  SortAsc,
  SortDesc,
  Divide,
  Hash,
  Table,
} from 'lucide-react';
import { getSpreadsheetStoreByBlockId } from '../../canvas/SpreadsheetStoreProvider';
import { useSpreadsheetStore, parseCellId, getCellId, type CellFormat } from '../../stores/spreadsheetStore';
import { useEditorStore } from '../../stores/editorStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { useContextActionPaletteController } from '../../components/ContextActionPaletteController';
import type { ContextActionItem } from '../../components/ContextActionPalette';
import { buildColumnDeletePayload } from '../../utils/spreadsheetColumns';
import { createColumnSchema, type ColumnSchema, type Cell, type RowData } from '../../models/dataStore';
import type { Suggestion } from '../../commandPalette/suggestions/AISuggestionGenerator';

type AggregateFn = 'SUM' | 'AVERAGE' | 'COUNT';

interface QuantumSelectionPaletteProps {
  sheetId: string | null;
  tableId?: string | null;
  suggestions?: Suggestion[];
  onRecordUndo?: () => void;
  onRegisterAggregateHandler?: (handler: ((fn: AggregateFn) => boolean) | null) => void;
  onRequestCreateDerivedTable?: (request: DerivedTableRequest) => void;
  sourceMeta?: {
    sourceId: string;
    schemaVersionId: string;
    label?: string;
  } | null;
}

const computeSelectionBounds = (selectedCells: Set<string>, activeCell: string | null) => {
  const ids = selectedCells.size > 0 ? Array.from(selectedCells) : activeCell ? [activeCell] : [];
  if (ids.length === 0) return null;

  let minRow = Infinity;
  let maxRow = -Infinity;
  let minCol = Infinity;
  let maxCol = -Infinity;

  ids.forEach((id) => {
    const { row, col } = parseCellId(id);
    minRow = Math.min(minRow, row);
    maxRow = Math.max(maxRow, row);
    minCol = Math.min(minCol, col);
    maxCol = Math.max(maxCol, col);
  });

  return { minRow, maxRow, minCol, maxCol };
};

const computeRectFromElements = (elements: HTMLElement[]) => {
  if (elements.length === 0) return null;
  const rects = elements.map((el) => el.getBoundingClientRect());
  return rects.reduce(
    (acc, rect) => ({
      left: Math.min(acc.left, rect.left),
      right: Math.max(acc.right, rect.right),
      top: Math.min(acc.top, rect.top),
      bottom: Math.max(acc.bottom, rect.bottom),
    }),
    {
      left: rects[0].left,
      right: rects[0].right,
      top: rects[0].top,
      bottom: rects[0].bottom,
    },
  );
};

const hasValidRect = (rect: ReturnType<typeof computeRectFromElements> | null) =>
  Boolean(rect) &&
  rect.right - rect.left > 0 &&
  rect.bottom - rect.top > 0;

const shiftCellsForColumnInsert = (
  cells: Record<string, Cell> | undefined,
  insertIndex: number,
) => {
  if (!cells) return {};
  const next: Record<string, Cell> = {};
  Object.entries(cells).forEach(([key, cell]) => {
    const { row, col } = parseCellId(key);
    const targetCol = col >= insertIndex ? col + 1 : col;
    const nextKey = getCellId(row, targetCol);
    next[nextKey] = cell;
  });
  return next;
};

const COLOR_PALETTE = [
  { id: 'white', label: 'White', value: '#FFFFFF' },
  { id: 'black', label: 'Black', value: '#111827' },
  { id: 'gray', label: 'Gray', value: '#6B7280' },
  { id: 'red', label: 'Red', value: '#EF4444' },
  { id: 'green', label: 'Green', value: '#10B981' },
  { id: 'blue', label: 'Blue', value: '#3B82F6' },
  { id: 'orange', label: 'Orange', value: '#F97316' },
];

const HEADER_COLOR_OPTIONS = [
  { id: 'slate', label: 'Slate', value: '#e2e8f0' },
  { id: 'sky', label: 'Sky', value: '#e0f2fe' },
  { id: 'sage', label: 'Sage', value: '#ecfdf5' },
  { id: 'amber', label: 'Amber', value: '#fef3c7' },
];

const NUMBER_FORMAT_OPTIONS: Array<{
  id: string;
  label: string;
  format: CellFormat['numberFormat'];
}> = [
  { id: 'general', label: 'Number format: General', format: { type: 'general' } },
  { id: 'percent', label: 'Number format: Percent', format: { type: 'percent', decimals: 0 } },
  { id: 'decimal-0', label: 'Number format: 0 decimals', format: { type: 'decimal', decimals: 0 } },
  { id: 'decimal-1', label: 'Number format: 1 decimal', format: { type: 'decimal', decimals: 1 } },
  { id: 'decimal-2', label: 'Number format: 2 decimals', format: { type: 'decimal', decimals: 2 } },
];

const ALIGNMENT_OPTIONS: Array<{
  id: string;
  label: string;
  align: CellFormat['align'];
  icon: React.ReactNode;
}> = [
  {
    id: 'sheet-overflow-align-left',
    label: 'Align left',
    align: 'left',
    icon: <AlignLeft size={16} aria-hidden="true" />,
  },
  {
    id: 'sheet-overflow-align-center',
    label: 'Align center',
    align: 'center',
    icon: <AlignCenter size={16} aria-hidden="true" />,
  },
  {
    id: 'sheet-overflow-align-right',
    label: 'Align right',
    align: 'right',
    icon: <AlignRight size={16} aria-hidden="true" />,
  },
];

const ColorSwatch: React.FC<{ color: string }> = ({ color }) => (
  <span className="cap-color-swatch" aria-hidden="true" style={{ backgroundColor: color }} />
);

const escapeAttributeValue = (value: string) => value.replace(/(["\\])/g, '\\$1');

export const QuantumSelectionPalette: React.FC<QuantumSelectionPaletteProps> = ({
  sheetId,
  tableId: propTableId,
  onRecordUndo,
  onRegisterAggregateHandler,
  onRequestCreateDerivedTable,
  sourceMeta,
}) => {
  const { showContextActionPalette, hideContextActionPalette, activeSource } =
    useContextActionPaletteController();
  const blockStore = sheetId ? getSpreadsheetStoreByBlockId(sheetId) : null;
  const spreadsheetStore = blockStore ?? useSpreadsheetStore;
  const selectedCells = spreadsheetStore((s) => s.selectedCells);
  const activeCell = spreadsheetStore((s) => s.activeCell);
  const setCellStyle = spreadsheetStore((s) => s.setCellStyle);
  const setCellFormula = spreadsheetStore((s) => s.setCellFormula);
  const setCellValue = spreadsheetStore((s) => s.setCellValue);
  const setCellFormat = spreadsheetStore((s) => s.setCellFormat);
  const getCell = spreadsheetStore((s) => s.getCell);
  const getCellFormat = spreadsheetStore((s) => s.getCellFormat);
  const selectedColumnId = spreadsheetStore((s) => s.selectedColumnId);
  const columnHeaderColors = spreadsheetStore((s) => s.columnHeaderColors);
  const setColumnHeaderColor = spreadsheetStore((s) => s.setColumnHeaderColor);
  const setSelectedColumnId = spreadsheetStore((s) => s.setSelectedColumnId);
  const selectedColumnIds = spreadsheetStore((s) => s.selectedColumnIds);
  const setSelectedColumnIds = spreadsheetStore((s) => s.setSelectedColumnIds);
  const mergeCells = spreadsheetStore((s) => s.mergeCells);
  const cellMergeMap = spreadsheetStore((s) => s.cellMergeMap);
  const setColumnWidth = spreadsheetStore((s) => s.setColumnWidth);
  const activeSheetId = spreadsheetStore((s) => s.activeSheetId);

  const getActiveDocument = useEditorStore((s) => s.getActiveDocument);
  const getTable = useDataStoreStore((s) => s.getTable);
  const addRow = useDataStoreStore((s) => s.addRow);
  const addColumn = useDataStoreStore((s) => s.addColumn);
  const updateCellValue = useDataStoreStore((s) => s.updateCellValue);
  const updateData = useDataStoreStore((s) => s.updateData);

  const selectionBounds = useMemo(
    () => computeSelectionBounds(selectedCells, activeCell),
    [selectedCells, activeCell],
  );
  const selectionCellIds = useMemo(() => {
    if (selectedCells.size > 0) return Array.from(selectedCells);
    if (activeCell) return [activeCell];
    return [];
  }, [selectedCells, activeCell]);
  const sortedSelectionCells = useMemo(
    () =>
      selectionCellIds
        .map((id) => ({ id, ...parseCellId(id) }))
        .sort((a, b) => (a.row - b.row) || (a.col - b.col)),
    [selectionCellIds],
  );
  const selectionIsRange = selectionCellIds.length > 1;
  const selectionHasMerged = useMemo(
    () => selectionCellIds.some((id) => cellMergeMap.has(id)),
    [selectionCellIds, cellMergeMap],
  );
  const selectionHasNumeric = useMemo(
    () =>
      selectionCellIds.some((id) => {
        const cell = getCell(id);
        const value = cell?.value;
        if (typeof value === 'number') return true;
        if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return true;
        return false;
      }),
    [selectionCellIds, getCell],
  );

  const resolvedTableId = propTableId ?? resolveLegacyTableId();
  const resolvedTable = resolvedTableId ? getTable(resolvedTableId) : null;
  const columnModeColumnId = selectedColumnIds[0] ?? selectedColumnId;
  const columnIndex = useMemo(() => {
    if (!resolvedTable || !columnModeColumnId) return -1;
    return resolvedTable.columns?.findIndex((col) => col.id === columnModeColumnId) ?? -1;
  }, [resolvedTable, columnModeColumnId]);
  const isColumnMode = selectedColumnIds.length > 0 && columnIndex >= 0;

  const columnSelection = useMemo(() => {
    if (!resolvedTable || selectedColumnIds.length === 0) return null;
    const columns = resolvedTable.columns ?? [];
    if (columns.length === 0) return null;
    const colIndexById = new Map(columns.map((col, idx) => [col.id, idx]));
    const seen = new Set<number>();
    const orderedIndices: number[] = [];
    const orderedIds: string[] = [];
    selectedColumnIds.forEach((colId) => {
      const idx = colIndexById.get(colId);
      if (typeof idx !== 'number') return;
      if (seen.has(idx)) return;
      seen.add(idx);
      orderedIndices.push(idx);
      orderedIds.push(colId);
    });
    if (orderedIndices.length === 0) return null;

    const rowCount = resolvedTable.rowData?.length ?? resolvedTable.rows ?? 0;
    const values: Array<Array<string | number | boolean | null>> = [];
    for (let row = 0; row < rowCount; row += 1) {
      const rowEntry = resolvedTable.rowData?.[row];
      const rowValues: Array<string | number | boolean | null> = [];
      orderedIndices.forEach((colIdx) => {
        const columnId = columns[colIdx]?.id;
        let cellValue: string | number | boolean | null = null;
        if (rowEntry && columnId) {
          cellValue = rowEntry.values?.[columnId] ?? null;
        }
        if ((cellValue === null || cellValue === undefined) && resolvedTable.cells) {
          const key = getCellId(row, colIdx);
          cellValue = resolvedTable.cells[key]?.value ?? null;
        }
        rowValues.push(cellValue ?? null);
      });
      values.push(rowValues);
    }

    const columnNames = orderedIndices.map((colIdx) => {
      const column = columns[colIdx];
      if (column?.name) return column.name;
      if (column?.id) return column.id;
      return `Column ${colIdx + 1}`;
    });
    const sortedIndices = [...orderedIndices].sort((a, b) => a - b);
    const isContiguous = sortedIndices.every((val, idx) => idx === 0 || val === sortedIndices[idx - 1] + 1);
    const range =
      rowCount > 0 && isContiguous
        ? (() => {
            const start = getCellId(0, sortedIndices[0]);
            const end = getCellId(Math.max(0, rowCount - 1), sortedIndices[sortedIndices.length - 1]);
            return start === end ? start : `${start}:${end}`;
          })()
        : `Columns: ${columnNames.join(', ')}`;

    return {
      range,
      columnNames,
      columnIds: orderedIds,
      values,
    };
  }, [resolvedTable, selectedColumnIds]);

  const selectionMatrix = useMemo(() => {
    if (!resolvedTable || !selectionBounds) return [];
    const values: Array<Array<string | number | boolean | null>> = [];
    for (let row = selectionBounds.minRow; row <= selectionBounds.maxRow; row += 1) {
      const rowEntry = resolvedTable.rowData?.[row];
      const rowValues: Array<string | number | boolean | null> = [];
      for (let col = selectionBounds.minCol; col <= selectionBounds.maxCol; col += 1) {
        const columnId = resolvedTable.columns?.[col]?.id;
        let cellValue: string | number | boolean | null = null;
        if (rowEntry && columnId) {
          cellValue = rowEntry.values?.[columnId] ?? null;
        }
        if ((cellValue === null || cellValue === undefined) && resolvedTable.cells) {
          const key = getCellId(row, col);
          cellValue = resolvedTable.cells[key]?.value ?? null;
        }
        rowValues.push(cellValue ?? null);
      }
      values.push(rowValues);
    }
    return values;
  }, [resolvedTable, selectionBounds]);

  const selectionColumnNames = useMemo(() => {
    if (!resolvedTable || !selectionBounds) return [];
    const names: string[] = [];
    for (let col = selectionBounds.minCol; col <= selectionBounds.maxCol; col += 1) {
      const column = resolvedTable.columns?.[col];
      if (column?.name) {
        names.push(column.name);
        continue;
      }
      if (column?.id) {
        names.push(column.id);
        continue;
      }
      names.push(`Column ${col + 1}`);
    }
    return names;
  }, [resolvedTable, selectionBounds]);

  const selectionRange = useMemo(() => {
    if (!selectionBounds) return null;
    const start = getCellId(selectionBounds.minRow, selectionBounds.minCol);
    const end = getCellId(selectionBounds.maxRow, selectionBounds.maxCol);
    return start === end ? start : `${start}:${end}`;
  }, [selectionBounds]);

  const derivedSelection = useMemo(() => {
    if (columnSelection) {
      return {
        range: columnSelection.range,
        columnNames: columnSelection.columnNames,
        values: columnSelection.values,
        columnIds: columnSelection.columnIds,
        mode: 'columns' as const,
      };
    }
    if (!selectionRange) return null;
    return {
      range: selectionRange,
      columnNames: selectionColumnNames,
      values: selectionMatrix,
      mode: 'cells' as const,
    };
  }, [columnSelection, selectionColumnNames, selectionMatrix, selectionRange]);

  const canCreateDerivedTable =
    Boolean(onRequestCreateDerivedTable) &&
    Boolean(resolvedTableId) &&
    Boolean(derivedSelection?.range) &&
    Boolean(derivedSelection?.columnNames?.length) &&
    (derivedSelection?.values?.length ?? 0) > 0 &&
    Boolean(sourceMeta?.sourceId);

  const handleCreateDerivedTable = useCallback(() => {
    if (!canCreateDerivedTable || !derivedSelection) return;
    onRequestCreateDerivedTable?.({
      blockId: sheetId,
      tableId: resolvedTableId,
      range: derivedSelection.range,
      columnNames: derivedSelection.columnNames,
      values: derivedSelection.values,
      selectedColumnIds:
        derivedSelection.mode === 'columns' ? derivedSelection.columnIds : undefined,
      selectionMode: derivedSelection.mode,
    });
  }, [
    canCreateDerivedTable,
    derivedSelection,
    onRequestCreateDerivedTable,
    resolvedTableId,
    sheetId,
  ]);

  const applyStyleToSelection = useCallback(
    (style: Record<string, unknown>, recordUndo = true) => {
      const ids =
        selectedCells.size > 0
          ? selectedCells
          : activeCell
            ? new Set([activeCell])
            : new Set<string>();
      if (ids.size === 0) return;
      if (recordUndo) onRecordUndo?.();
      ids.forEach((id) => {
        setCellStyle(id, style);
      });
    },
    [activeCell, onRecordUndo, selectedCells, setCellStyle],
  );

  const coerceNumeric = useCallback((value: unknown) => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }, []);

  const resolveLegacyTableId = useCallback(() => {
    const doc = getActiveDocument();
    if (!doc || doc.type !== 'spreadsheet') return null;
    let parsed: any = null;
    try {
      parsed = JSON.parse(doc.content || '{}');
    } catch {
      parsed = null;
    }
    const sheets = Array.isArray(parsed?.sheets) ? parsed.sheets : [];
    if (!sheets.length) return null;
    const sheetIdToUse = activeSheetId || parsed?.activeSheetId || sheets[0]?.id;
    const sheet = sheets.find((s: any) => s.id === sheetIdToUse) || sheets[0];
    return typeof sheet?.tableId === 'string' ? sheet.tableId : null;
  }, [activeSheetId, getActiveDocument]);

  const applyAggregate = useCallback(
    (fn: AggregateFn) => {
      if (!selectionBounds) return false;
      const ids = selectionCellIds.length > 0 ? selectionCellIds : activeCell ? [activeCell] : [];
      if (ids.length === 0) return false;

      const numbers: number[] = [];
      ids.forEach((id) => {
        const cell = getCell(id);
        const num = coerceNumeric(cell?.value);
        if (num !== null) numbers.push(num);
      });
      if (numbers.length === 0) return false;

      const start = getCellId(selectionBounds.minRow, selectionBounds.minCol);
      const end = getCellId(selectionBounds.maxRow, selectionBounds.maxCol);
      const range = start === end ? start : `${start}:${end}`;
      const formula = `=${fn}(${range})`;

      const rowCount = selectionBounds.maxRow - selectionBounds.minRow + 1;
      const colCount = selectionBounds.maxCol - selectionBounds.minCol + 1;
      const isSingleCell = ids.length <= 1;
      const activePos = parseCellId(activeCell || ids[0]);
      const targetRow = isSingleCell
        ? activePos.row
        : rowCount > 1 && colCount === 1
          ? selectionBounds.maxRow + 1
          : colCount > 1 && rowCount === 1
            ? selectionBounds.minRow
            : selectionBounds.maxRow + 1;
      const targetCol = isSingleCell
        ? activePos.col
        : rowCount > 1 && colCount === 1
          ? selectionBounds.minCol
          : colCount > 1 && rowCount === 1
            ? selectionBounds.maxCol + 1
            : selectionBounds.minCol;

      const tableId = propTableId ?? resolveLegacyTableId();
      if (!tableId) return false;
      let table = getTable(tableId);
      if (!table) return false;

      while ((table.rowData?.length || 0) <= targetRow) {
        addRow(tableId);
        table = getTable(tableId);
        if (!table) return false;
      }

      while ((table.columns?.length || 0) <= targetCol) {
        addColumn(tableId, { name: `Column ${(table.columns?.length || 0) + 1}` });
        table = getTable(tableId);
        if (!table) return false;
      }

      const rowId = table.rowData?.[targetRow]?.id;
      const colId = table.columns?.[targetCol]?.id;
      if (!rowId || !colId) return false;

      const targetA1 = getCellId(targetRow, targetCol);
      const existingValue = table.rowData?.[targetRow]?.values?.[colId];
      const existingFormula = getCell(targetA1)?.formula;
      const hasContent =
        existingValue !== undefined && String(existingValue).trim() !== '';
      const isAggregateFormula =
        typeof existingFormula === 'string' && /^=(sum|average|count)\(/i.test(existingFormula);
      if (hasContent && !isAggregateFormula) {
        return false;
      }

      onRecordUndo?.();
      setCellFormula(targetA1, formula);
      updateCellValue(tableId, rowId, colId, formula);
      return true;
    },
    [
      selectionBounds,
      selectionCellIds,
      activeCell,
      getCell,
      getTable,
      addRow,
      addColumn,
      coerceNumeric,
      updateCellValue,
      setCellFormula,
      resolveLegacyTableId,
      propTableId,
      onRecordUndo,
    ],
  );

  const applyAggregateRef = useRef<((fn: AggregateFn) => boolean) | null>(null);
  applyAggregateRef.current = applyAggregate;
  const aggregateHandler = useCallback((fn: AggregateFn) => {
    const handler = applyAggregateRef.current;
    if (!handler) return false;
    return handler(fn);
  }, []);

  useEffect(() => {
    if (!onRegisterAggregateHandler) return undefined;
    onRegisterAggregateHandler(aggregateHandler);
    return () => {
      onRegisterAggregateHandler(null);
    };
  }, [aggregateHandler, onRegisterAggregateHandler]);

  const handleMerge = useCallback(() => {
    if (!selectionBounds || !selectionIsRange) return;
    const start = getCellId(selectionBounds.minRow, selectionBounds.minCol);
    const end = getCellId(selectionBounds.maxRow, selectionBounds.maxCol);
    onRecordUndo?.();
    applyStyleToSelection({ align: 'center', verticalAlign: 'middle' }, false);
    mergeCells(start, end);
  }, [selectionBounds, selectionIsRange, mergeCells, onRecordUndo, applyStyleToSelection]);

  const copySelectionToClipboard = useCallback(async () => {
    if (sortedSelectionCells.length === 0) return;
    const rows: string[][] = [];
    let currentRow = sortedSelectionCells[0].row;
    let rowValues: string[] = [];
    sortedSelectionCells.forEach(({ id, row }) => {
      if (row !== currentRow) {
        rows.push(rowValues);
        rowValues = [];
        currentRow = row;
      }
      const cell = getCell(id);
      const value = cell?.value;
      rowValues.push(value === undefined || value === null ? '' : String(value));
    });
    if (rowValues.length) {
      rows.push(rowValues);
    }
    const serialized = rows.map((row) => row.join('\t')).join('\n');
    if (!serialized) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(serialized);
        return;
      } catch {
        // fall through to textarea fallback
      }
    }
    if (typeof document === 'undefined') return;
    const textarea = document.createElement('textarea');
    textarea.value = serialized;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }, [sortedSelectionCells, getCell]);

  const handleDeleteSelection = useCallback(() => {
    if (selectionCellIds.length === 0) return;
    onRecordUndo?.();
    selectionCellIds.forEach((id) => {
      setCellValue(id, '');
    });
  }, [selectionCellIds, setCellValue, onRecordUndo]);

  const handleClearCell = useCallback(() => {
    if (selectionCellIds.length === 0) return;
    onRecordUndo?.();
    const targetId = selectionCellIds[0];
    setCellValue(targetId, '');
    setCellFormat(targetId, null);
  }, [selectionCellIds, setCellValue, setCellFormat, onRecordUndo]);

  const handleClearFormatting = useCallback(() => {
    if (selectionCellIds.length === 0) return;
    onRecordUndo?.();
    selectionCellIds.forEach((id) => {
      setCellFormat(id, null);
    });
  }, [selectionCellIds, setCellFormat, onRecordUndo]);

  const handleNumberFormat = useCallback(() => {
    applyStyleToSelection({ numberFormat: { type: 'general' } });
  }, [applyStyleToSelection]);

  const handleDuplicateSelection = useCallback(() => {
    if (!selectionBounds || selectionCellIds.length === 0) return;
    const tableId = propTableId ?? resolveLegacyTableId();
    if (!tableId) return;
    let table = getTable(tableId);
    if (!table) return;

    const rowCount = selectionBounds.maxRow - selectionBounds.minRow + 1;
    const colCount = selectionBounds.maxCol - selectionBounds.minCol + 1;
    const targetRowStart = selectionBounds.maxRow + 1;
    const targetColStart = selectionBounds.minCol;

    while ((table.rowData?.length || 0) <= targetRowStart + rowCount - 1) {
      addRow(tableId);
      table = getTable(tableId);
      if (!table) return;
    }
    while ((table.columns?.length || 0) <= targetColStart + colCount - 1) {
      addColumn(tableId, { name: `Column ${(table.columns?.length || 0) + 1}` });
      table = getTable(tableId);
      if (!table) return;
    }

    onRecordUndo?.();
    selectionCellIds.forEach((id) => {
      const { row, col } = parseCellId(id);
      const rowOffset = row - selectionBounds.minRow;
      const colOffset = col - selectionBounds.minCol;
      const targetRow = targetRowStart + rowOffset;
      const targetCol = targetColStart + colOffset;
      const targetId = getCellId(targetRow, targetCol);
      const sourceCell = getCell(id);
      const format = getCellFormat(id);
      const payload = sourceCell?.formula ?? sourceCell?.value ?? '';
      if (sourceCell?.formula) {
        setCellFormula(targetId, sourceCell.formula);
      } else {
        setCellValue(targetId, payload);
      }
      if (format) {
        setCellFormat(targetId, format);
      }
      const rowId = table.rowData?.[targetRow]?.id;
      const colId = table.columns?.[targetCol]?.id;
      if (rowId && colId) {
        updateCellValue(tableId, rowId, colId, payload);
      }
    });
  }, [
    selectionBounds,
    selectionCellIds,
    propTableId,
    resolveLegacyTableId,
    getTable,
    addRow,
    addColumn,
    onRecordUndo,
    getCell,
    setCellValue,
    setCellFormula,
    getCellFormat,
    setCellFormat,
    updateCellValue,
  ]);

  const handleSort = useCallback(
    (direction: 'asc' | 'desc') => {
      const anchorCell = activeCell ?? (selectionCellIds.length > 0 ? selectionCellIds[0] : null);
      if (!anchorCell || !selectionBounds) return;
      const tableId = propTableId ?? resolveLegacyTableId();
      if (!tableId) return;
      let table = getTable(tableId);
      if (!table) return;
      const { col: targetCol } = parseCellId(anchorCell);
      while ((table.columns?.length || 0) <= targetCol) {
        addColumn(tableId, { name: `Column ${(table.columns?.length || 0) + 1}` });
        table = getTable(tableId);
        if (!table) return;
      }
      const columnId = table.columns?.[targetCol]?.id;
      if (!columnId) return;
      const rows = table.rowData || [];
      if (!rows.length) return;

      const rangeStart = Math.min(
        Math.max(0, selectionBounds.minRow),
        rows.length - 1,
      );
      const rangeEnd = Math.min(
        Math.max(0, selectionBounds.maxRow),
        rows.length - 1,
      );
      if (rangeEnd <= rangeStart) return;

      const normalizeValue = (value: unknown) => {
        if (value === null || value === undefined) {
          return { type: 2 as const, value: '' };
        }
        if (typeof value === 'number') {
          return { type: 0 as const, value };
        }
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (trimmed === '') {
            return { type: 2 as const, value: '' };
          }
          const numeric = Number(trimmed);
          if (!Number.isNaN(numeric)) {
            return { type: 0 as const, value: numeric };
          }
          return { type: 1 as const, value: trimmed.toLowerCase() };
        }
        return { type: 1 as const, value: String(value).toLowerCase() };
      };

      const compareRows = (a: typeof rows[0], b: typeof rows[0]) => {
        const keyA = normalizeValue(a?.values?.[columnId]);
        const keyB = normalizeValue(b?.values?.[columnId]);
        if (keyA.type !== keyB.type) {
          return keyA.type - keyB.type;
        }
        if (typeof keyA.value === 'number' && typeof keyB.value === 'number') {
          return keyA.value - keyB.value;
        }
        const textA = String(keyA.value);
        const textB = String(keyB.value);
        if (textA < textB) return -1;
        if (textA > textB) return 1;
        return 0;
      };

      const targetRows = rows.slice(rangeStart, rangeEnd + 1);
      const sortedRangeRows = [...targetRows]
        .map((row, index) => ({ row, index: rangeStart + index }))
        .sort((a, b) => {
          const cmp = compareRows(a.row, b.row);
          if (cmp === 0) return a.index - b.index;
          return direction === 'asc' ? cmp : -cmp;
        })
        .map(({ row }) => row);

      if (sortedRangeRows.every((row, idx) => row?.id === targetRows[idx]?.id)) return;

      const nextRows = [...rows];
      sortedRangeRows.forEach((row, offset) => {
        nextRows[rangeStart + offset] = row;
      });

      onRecordUndo?.();
      updateData(tableId, (current) => ({
        rowData: nextRows,
        rows: Math.max(nextRows.length, current?.rows || 0),
        version: (current?.version || 1) + 1,
      }));
    },
    [
      activeCell,
      selectionCellIds,
      selectionBounds,
      propTableId,
      resolveLegacyTableId,
      getTable,
      addColumn,
      updateData,
      onRecordUndo,
    ],
  );

  const handleResetColumnWidth = useCallback(() => {
    if (!selectionCellIds.length) return;
    onRecordUndo?.();
    const uniqueCols = new Set<number>();
    selectionCellIds.forEach((id) => {
      uniqueCols.add(parseCellId(id).col);
    });
    uniqueCols.forEach((col) => {
      setColumnWidth(col, 120);
    });
  }, [selectionCellIds, onRecordUndo, setColumnWidth]);

  const insertColumnAt = useCallback(
    (targetIndex: number) => {
      if (!isColumnMode || !resolvedTableId) return;
      onRecordUndo?.();
      updateData(resolvedTableId, (current) => {
        const base = current ?? resolvedTable;
        if (!base) return null;
        const columns = base.columns ?? [];
        const normalizedIndex = Math.max(0, Math.min(targetIndex, columns.length));
        const nextColumns = [...columns];
        const newColumn = createColumnSchema(`Column ${normalizedIndex + 1}`);
        nextColumns.splice(normalizedIndex, 0, newColumn);
        const nextRowData = (base.rowData || []).map((row) => ({
          ...row,
          values: { ...(row.values || {}), [newColumn.id]: null },
        }));
        const shiftedCells = shiftCellsForColumnInsert(base.cells, normalizedIndex);
        return {
          ...base,
          columns: nextColumns,
          cols: nextColumns.length,
          rowData: nextRowData,
          cells: shiftedCells,
          version: (base.version || 1) + 1,
        };
      });
    },
    [isColumnMode, resolvedTable, resolvedTableId, updateData, onRecordUndo],
  );

  const handleAddColumnLeft = useCallback(() => {
    if (!resolvedTable) return;
    const columns = resolvedTable.columns || [];
    const indexes = selectedColumnIds
      .map((id) => columns.findIndex((col) => col.id === id))
      .filter((idx) => idx >= 0);
    const targetIndex = indexes.length > 0 ? Math.min(...indexes) : columns.length;
    insertColumnAt(targetIndex);
  }, [resolvedTable, selectedColumnIds, insertColumnAt]);

  const handleAddColumnRight = useCallback(() => {
    if (!resolvedTable) return;
    const columns = resolvedTable.columns || [];
    const indexes = selectedColumnIds
      .map((id) => columns.findIndex((col) => col.id === id))
      .filter((idx) => idx >= 0);
    const targetIndex =
      indexes.length > 0 ? Math.max(...indexes) + 1 : columns.length;
    insertColumnAt(targetIndex);
  }, [resolvedTable, selectedColumnIds, insertColumnAt]);

  const handleDeleteColumn = useCallback(() => {
    if (!isColumnMode || !resolvedTable || selectedColumnIds.length === 0) return;
    onRecordUndo?.();
    updateData(resolvedTable.id, (current) => {
      let next = current ?? resolvedTable;
      selectedColumnIds.forEach((colId) => {
        const columns = next.columns || [];
        const columnIndexToDelete = columns.findIndex((col) => col.id === colId);
        if (columnIndexToDelete === -1) return;
        const payload = buildColumnDeletePayload(next, colId, columnIndexToDelete);
        if (!payload) return;
        next = {
          ...(next ?? {}),
          ...payload,
        };
      });
      return next;
    });
    selectedColumnIds.forEach((colId) => setColumnHeaderColor(colId, null));
    setSelectedColumnId(null);
    setSelectedColumnIds([]);
  }, [
    isColumnMode,
    resolvedTable,
    selectedColumnIds,
    updateData,
    onRecordUndo,
    setColumnHeaderColor,
    setSelectedColumnId,
    setSelectedColumnIds,
  ]);

  const contextPaletteCoreActions = useMemo<ContextActionItem[]>(() => [
    {
      id: 'sheet-core-copy',
      label: 'Copy',
      icon: <Copy size={16} />,
      onClick: () => {
        void copySelectionToClipboard();
      },
    },
    {
      id: 'sheet-core-duplicate',
      label: 'Duplicate',
      icon: <CopyPlus size={16} />,
      onClick: handleDuplicateSelection,
    },
    {
      id: 'sheet-core-delete',
      label: 'Delete',
      icon: <Trash2 size={16} />,
      onClick: handleDeleteSelection,
    },
  ], [copySelectionToClipboard, handleDuplicateSelection, handleDeleteSelection]);

  const baseContextActions = useMemo<ContextActionItem[]>(() => {
    if (selectionCellIds.length <= 1) {
      return [
        {
          id: 'sheet-ctx-number-format',
          label: 'Number format',
          icon: <Type size={16} />,
          onClick: handleNumberFormat,
        },
        {
          id: 'sheet-ctx-clear-cell',
          label: 'Clear cell',
          icon: <Eraser size={16} />,
          onClick: handleClearCell,
        },
      ];
    }
    return [
      {
        id: 'sheet-ctx-sum',
        label: 'Sum',
        icon: <Sigma size={16} />,
        onClick: () => applyAggregate('SUM'),
        disabled: !selectionHasNumeric,
      },
      {
        id: 'sheet-ctx-average',
        label: 'Average',
        icon: <Divide size={16} />,
        onClick: () => applyAggregate('AVERAGE'),
        disabled: !selectionHasNumeric,
      },
      {
        id: 'sheet-ctx-count',
        label: 'Count',
        icon: <Hash size={16} />,
        onClick: () => applyAggregate('COUNT'),
      },
      {
        id: 'sheet-ctx-merge',
        label: 'Merge',
        icon: <Columns size={16} />,
        onClick: handleMerge,
        disabled: !selectionIsRange || selectionHasMerged,
      },
      {
        id: 'sheet-ctx-clear',
        label: 'Clear contents',
        icon: <Eraser size={16} />,
        onClick: handleDeleteSelection,
      },
    ];
  }, [
    selectionCellIds.length,
    handleNumberFormat,
    handleClearCell,
    selectionHasNumeric,
    applyAggregate,
    handleMerge,
    selectionIsRange,
    selectionHasMerged,
    handleDeleteSelection,
  ]);

  const contextPaletteContextActions = useMemo<ContextActionItem[]>(() => {
    const label = sourceMeta?.sourceId
      ? 'Create Derived Table'
      : 'Derived tables require a registered source';
    const derivedTableAction: ContextActionItem = {
      id: 'sheet-ctx-create-derived-table',
      label,
      icon: <Table size={16} />,
    onClick: handleCreateDerivedTable,
    disabled: !canCreateDerivedTable,
  };
    return [derivedTableAction, ...baseContextActions];
  }, [
    baseContextActions,
    canCreateDerivedTable,
    handleCreateDerivedTable,
    sourceMeta,
  ]);

  const contextPaletteOverflowActions = useMemo<ContextActionItem[]>(() => {
    const hasSelection = selectionCellIds.length > 0;
    const numberFormatActions = NUMBER_FORMAT_OPTIONS.map((option) => ({
      id: `sheet-overflow-number-format-${option.id}`,
      label: option.label,
      icon: <Type size={16} aria-hidden="true" />,
      onClick: () => applyStyleToSelection({ numberFormat: option.format }),
      disabled: !hasSelection,
    }));
    const alignmentActions = ALIGNMENT_OPTIONS.map((option) => ({
      id: option.id,
      label: option.label,
      icon: option.icon,
      onClick: () => applyStyleToSelection({ align: option.align }),
      disabled: !hasSelection,
    }));
    const textColorActions = COLOR_PALETTE.map((color) => ({
      id: `sheet-overflow-text-color-${color.id}`,
      label: `Text color: ${color.label}`,
      icon: <ColorSwatch color={color.value} />,
      onClick: () => applyStyleToSelection({ color: color.value }),
      disabled: !hasSelection,
    }));
    const fillColorActions = COLOR_PALETTE.map((color) => ({
      id: `sheet-overflow-fill-color-${color.id}`,
      label: `Fill color: ${color.label}`,
      icon: <ColorSwatch color={color.value} />,
      onClick: () => applyStyleToSelection({ backgroundColor: color.value }),
      disabled: !hasSelection,
    }));

    return [
      {
        id: 'sheet-overflow-sort-asc',
        label: 'Sort ascending',
        icon: <SortAsc size={16} />,
        onClick: () => handleSort('asc'),
      },
      {
        id: 'sheet-overflow-sort-desc',
        label: 'Sort descending',
        icon: <SortDesc size={16} />,
        onClick: () => handleSort('desc'),
      },
      ...numberFormatActions,
      ...alignmentActions,
      ...textColorActions,
      ...fillColorActions,
      {
        id: 'sheet-overflow-clear-formatting',
        label: 'Clear formatting',
        icon: <Eraser size={16} />,
        onClick: handleClearFormatting,
      },
      {
        id: 'sheet-overflow-reset-column-width',
        label: 'Reset column width',
        icon: <Columns size={16} />,
        onClick: handleResetColumnWidth,
      },
    ];
  }, [
    selectionCellIds.length,
    handleSort,
    handleClearFormatting,
    handleResetColumnWidth,
    applyStyleToSelection,
  ]);

  const columnPaletteCoreActions = useMemo<ContextActionItem[]>(() => {
    if (!isColumnMode) return [];
    return [
      {
        id: 'sheet-column-add-left',
        label: 'Add column left',
        icon: <ArrowLeft size={16} />,
        onClick: handleAddColumnLeft,
      },
      {
        id: 'sheet-column-add-right',
        label: 'Add column right',
        icon: <ArrowRight size={16} />,
        onClick: handleAddColumnRight,
      },
      {
        id: 'sheet-column-delete',
        label: 'Delete column',
        icon: <Trash2 size={16} />,
        onClick: handleDeleteColumn,
      },
    ];
  }, [isColumnMode, handleAddColumnLeft, handleAddColumnRight, handleDeleteColumn]);

  const columnPaletteContextActions = useMemo<ContextActionItem[]>(() => {
    if (!isColumnMode) return [];
    const label = sourceMeta?.sourceId
      ? 'Create Derived Table'
      : 'Derived tables require a registered source';
    const derivedTableAction: ContextActionItem = {
      id: 'sheet-column-create-derived-table',
      label,
      icon: <Table size={16} />,
      onClick: handleCreateDerivedTable,
      disabled: !canCreateDerivedTable,
    };
    const colorActions = HEADER_COLOR_OPTIONS.map((option) => ({
      id: `sheet-column-header-color-${option.id}`,
      label: 'Header color',
      icon: <ColorSwatch color={option.value} />,
      onClick: () => {
        selectedColumnIds.forEach((colId) => {
          setColumnHeaderColor(colId, option.value);
        });
      },
      disabled:
        selectedColumnIds.length === 0 ||
        selectedColumnIds.every((colId) => columnHeaderColors[colId] === option.value),
    }));
    const clearFormattingAction: ContextActionItem = {
      id: 'sheet-column-clear-formatting',
      label: 'Clear formatting',
      icon: <Eraser size={16} />,
      onClick: () => {
        selectedColumnIds.forEach((colId) => setColumnHeaderColor(colId, null));
      },
      disabled:
        selectedColumnIds.length === 0 ||
        selectedColumnIds.every((colId) => !columnHeaderColors[colId]),
    };
    return [derivedTableAction, ...colorActions, clearFormattingAction];
  }, [
    columnHeaderColors,
    canCreateDerivedTable,
    handleCreateDerivedTable,
    isColumnMode,
    selectedColumnIds,
    setColumnHeaderColor,
    sourceMeta,
  ]);

  const paletteActions = useMemo(
    () => {
      if (isColumnMode) {
        return {
          coreActions: columnPaletteCoreActions,
          contextActions: columnPaletteContextActions,
          overflowActions: [],
        };
      }
      return {
        coreActions: contextPaletteCoreActions,
        contextActions: contextPaletteContextActions,
        overflowActions: contextPaletteOverflowActions,
      };
    },
    [
      isColumnMode,
      columnPaletteCoreActions,
      columnPaletteContextActions,
      contextPaletteCoreActions,
      contextPaletteContextActions,
      contextPaletteOverflowActions,
    ],
  );

  const showFrameRef = useRef<number | null>(null);
  const cancelScheduledShow = useCallback(() => {
    if (showFrameRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(showFrameRef.current);
      showFrameRef.current = null;
    }
  }, []);
  const prevSelectionCountRef = useRef(selectionCellIds.length);
  const skipHideAfterContextMenuRef = useRef(false);
  const rightClickContextKeyRef = useRef<string | null>(null);

  const isActiveSpreadsheetFocused = useCallback(() => {
    if (!sheetId || typeof document === 'undefined') return false;
    const focusedShell =
      document.querySelector<HTMLElement>(
        `.qs-block-shell.is-focused[data-block-id="${sheetId}"]`,
      ) ??
      document.querySelector<HTMLElement>(
        `.canvas-block.is-focused[data-block-id="${sheetId}"]`,
      );
    return Boolean(focusedShell);
  }, [sheetId]);

  const showPaletteForRect = useCallback(
    (rect: ReturnType<typeof computeRectFromElements>) => {
      if (!hasValidRect(rect)) return;
      if (!isActiveSpreadsheetFocused()) {
        if (activeSource === 'spreadsheet') {
          // Palette must never survive loss of active block context.
          hideContextActionPalette();
        }
        return;
      }
      cancelScheduledShow();
      const emitPalette = () => {
        showContextActionPalette({
          source: 'spreadsheet',
          rect,
          coreActions: paletteActions.coreActions,
          contextActions: paletteActions.contextActions,
          overflowActions: paletteActions.overflowActions,
          anchorAbove: isColumnMode,
        });
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        showFrameRef.current = window.requestAnimationFrame(() => {
          emitPalette();
          showFrameRef.current = null;
        });
      } else {
        emitPalette();
      }
    },
    [
      activeSource,
      cancelScheduledShow,
      hideContextActionPalette,
      isActiveSpreadsheetFocused,
      paletteActions,
      showContextActionPalette,
    ],
  );

  const getSelectionBoundingRect = useCallback(() => {
    if (typeof document === 'undefined') return null;
    if (!isActiveSpreadsheetFocused()) return null;
    if (isColumnMode && selectedColumnId) {
      const selector = `.spreadsheet-column-header[data-column-id="${escapeAttributeValue(selectedColumnId)}"]`;
      const header = document.querySelector<HTMLElement>(selector);
      if (header) {
        return header.getBoundingClientRect();
      }
    }
    const focusedGrid =
      document.querySelector<HTMLElement>('.canvas-block.is-focused .spreadsheet-grid-wrapper');
    if (!focusedGrid) return null;
    const elements = Array.from(
      focusedGrid.querySelectorAll<HTMLElement>('.spreadsheet-cell.is-selected'),
    );
    return computeRectFromElements(elements);
  }, [isActiveSpreadsheetFocused, isColumnMode, selectedColumnId]);

  const isAnchorOutOfView = useCallback(
    (rect: ReturnType<typeof computeRectFromElements> | null) => {
      if (!rect || rect.bottom - rect.top <= 0) return true;
      const viewportTop = 0;
      const viewportBottom = typeof window !== 'undefined' ? window.innerHeight : 0;
      return rect.bottom < viewportTop || rect.top > viewportBottom;
    },
    [],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleScroll = () => {
      if (activeSource !== 'spreadsheet') return;
      if (selectionCellIds.length === 0 && !activeCell) return;
      const rect = getSelectionBoundingRect();
      if (isAnchorOutOfView(rect)) {
        // Orphaned anchors must dismiss instead of re-anchoring.
        hideContextActionPalette();
      }
    };
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [
    activeCell,
    activeSource,
    getSelectionBoundingRect,
    hideContextActionPalette,
    isAnchorOutOfView,
    selectionCellIds.length,
  ]);

  useEffect(() => {
    if (!selectionIsRange) {
      cancelScheduledShow();
    }
  }, [selectionIsRange, cancelScheduledShow]);

  useEffect(() => {
    const prevCount = prevSelectionCountRef.current;
    const shouldSkip = skipHideAfterContextMenuRef.current;
    if (shouldSkip) {
      skipHideAfterContextMenuRef.current = false;
    } else if (activeSource === 'spreadsheet' && selectionCellIds.length === 0 && prevCount > 0) {
      hideContextActionPalette();
    } else if (activeSource === 'spreadsheet' && selectionCellIds.length === 1 && prevCount > 1) {
      hideContextActionPalette();
    }
    prevSelectionCountRef.current = selectionCellIds.length;
  }, [activeSource, selectionCellIds.length, hideContextActionPalette]);

  useEffect(() => {
    if (!selectionIsRange) return;
    if (typeof document === 'undefined') return;
    let raf: number | null = null;
    let attempts = 0;
    const attemptToShow = () => {
      const rect = getSelectionBoundingRect();
      if (hasValidRect(rect)) {
        showPaletteForRect(rect);
        return;
      }
      attempts += 1;
      if (attempts >= 3) return;
      if (typeof window !== 'undefined') {
        raf = window.requestAnimationFrame(attemptToShow);
      }
    };
    attemptToShow();
    return () => {
      if (raf !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(raf);
      }
    };
  }, [selectionIsRange, getSelectionBoundingRect, showPaletteForRect]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (activeSource !== 'spreadsheet') return;
      if (!sheetId) return;
      const target = event.target as Node | null;
      if (!target) return;
      if (target instanceof Element) {
        if (target.closest('[data-context-action-palette]')) return;
      }
      const activeShell = document.querySelector<HTMLElement>(
        `.qs-block-shell[data-block-id="${sheetId}"]`,
      );
      if (activeShell && activeShell.contains(target)) return;
      // Protect palette-internal interactions; dismiss only when context leaves the active block.
      hideContextActionPalette();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [activeSource, hideContextActionPalette, sheetId]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      const isSpreadsheet =
        !!target.closest('.spreadsheet-grid-wrapper') || !!target.closest('.spreadsheet-cell');
      if (!isSpreadsheet) return;
      if (sheetId) {
        const activeShell = target.closest<HTMLElement>(
          `.qs-block-shell[data-block-id="${sheetId}"]`,
        );
        if (!activeShell) return;
      }
      event.preventDefault();
      const cell = target.closest('.spreadsheet-cell') as HTMLElement | null;
      if (!cell) return;
      const selectionRect =
        selectionCellIds.length >= 2 && cell.classList.contains('is-selected')
          ? getSelectionBoundingRect()
          : computeRectFromElements([cell]);
      if (!hasValidRect(selectionRect)) return;
      const willCollapseToSingle =
        selectionCellIds.length >= 2 && !cell.classList.contains('is-selected');
      if (willCollapseToSingle) {
        skipHideAfterContextMenuRef.current = true;
      }
      const isSingleCellContext = selectionCellIds.length <= 1;
      const cellKey = cell.dataset.cellId ?? null;
      rightClickContextKeyRef.current = isSingleCellContext ? cellKey : null;
      showPaletteForRect(selectionRect);
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [selectionCellIds.length, getSelectionBoundingRect, showPaletteForRect]);

  useEffect(() => {
    const contextKey = rightClickContextKeyRef.current;
    if (!contextKey) return;
    if (selectionCellIds.length !== 1) return;
    if (selectionCellIds[0] === contextKey) return;
    hideContextActionPalette();
    rightClickContextKeyRef.current = null;
  }, [selectionCellIds, hideContextActionPalette]);

  useEffect(() => cancelScheduledShow, [cancelScheduledShow]);

  return null;
};

export interface DerivedTableRequest {
  blockId: string | null;
  tableId: string | null;
  range: string | null;
  columnNames: string[];
  values: Array<Array<string | number | boolean | null>>;
  intent?: string | null;
  selectedColumnIds?: string[];
  selectionMode?: 'columns' | 'cells';
}
