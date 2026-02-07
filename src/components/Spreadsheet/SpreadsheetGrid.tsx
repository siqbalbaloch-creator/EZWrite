// SpreadsheetGrid.tsx - FIXED to use DataStore props

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SpreadsheetCell } from './SpreadsheetCell';
import { QuantumSheetChartObject, type SheetChartPlacement } from './QuantumSheetChartObject';
import { createColumnSchema } from '../../models/dataStore';
import type { ChartData, TableData, ColumnSchema } from '../../models/dataStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { getCellId as getA1CellId, colToLetter, type CellFormat } from '../../stores/spreadsheetStore';
import { useIsDocumentLocked } from '../../lockState';
import { useIsolatedSpreadsheetStore } from '../../canvas/SpreadsheetStoreProvider';
import { shiftA1Formula } from '../../utils/spreadsheetFormula';

const DEFAULT_COL_WIDTH = 100;
const DEFAULT_ROW_HEIGHT = 32;
const LETTER_HEADER_HEIGHT = 22;
const HEADER_HEIGHT = 32;
const HEADER_WIDTH = 50;
const OVERSCAN_ROWS = 5;

const MIN_COL_WIDTH = 60;
const MAX_COL_WIDTH = 520;
const MIN_ROW_HEIGHT = 24;
const MAX_ROW_HEIGHT = 260;

interface SpreadsheetGridProps {
  tableId: string;
  onCellChange?: (row: number, col: number, value: any) => void;
  chartObjects?: SheetChartPlacement[];
  selectedChartId?: string | null;
  onSelectChart?: (id: string) => void;
  onChangeChart?: (next: SheetChartPlacement) => void;
  onCommitChart?: (next: SheetChartPlacement) => void;
  onDeleteChart?: (id: string) => void;
  onBackgroundPointerDown?: () => void;
  getChartConfig?: (chartId: string) => ChartData['config'] | undefined;
  onUpdateChart?: (chartId: string, updates: Partial<ChartData>) => void;
  headerHeight?: number;
  onHeaderHeightChange?: (height: number) => void;
  onRecordUndo?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

export const SpreadsheetGrid: React.FC<SpreadsheetGridProps> = ({ 
  tableId,
  onCellChange, 
  chartObjects,
  selectedChartId,
  onSelectChart,
  onChangeChart,
  onCommitChart,
  onDeleteChart,
  onBackgroundPointerDown,
  getChartConfig,
  onUpdateChart,
  headerHeight: headerHeightProp,
  onHeaderHeightChange,
  onRecordUndo,
  onUndo,
  onRedo,
}) => {
  const getTable = useDataStoreStore((s) => s.getTable);
  const subscribeToData = useDataStoreStore((s) => s.subscribeToData);
  const addRow = useDataStoreStore((s) => s.addRow);
  const deleteRow = useDataStoreStore((s) => s.deleteRow);
  const updateCellValue = useDataStoreStore((s) => s.updateCellValue);
  const addColumn = useDataStoreStore((s) => s.addColumn);
  const updateData = useDataStoreStore((s) => s.updateData);
  const updateColumnSchema = useDataStoreStore((s) => s.updateColumnSchema);
  const blockStore = useIsolatedSpreadsheetStore();
  const selectPaletteCell = blockStore((s) => s.selectCell);
  const selectPaletteRange = blockStore((s) => s.selectRange);
  const clearPaletteSelection = blockStore((s) => s.clearSelection);
  const setPaletteActiveCell = blockStore((s) => s.setActiveCell);
  const getSpreadsheetCell = blockStore((s) => s.getCell);
  const setSpreadsheetCellValue = blockStore((s) => s.setCellValue);
  const setSpreadsheetCellFormula = blockStore((s) => s.setCellFormula);
  const setIsFillDragging = blockStore((s) => s.setIsFillDragging);
  const setCellFormat = blockStore((s) => s.setCellFormat);
  const getCellFormat = blockStore((s) => s.getCellFormat);
  const columnWidths = blockStore((s) => s.columnWidths);
  const rowHeights = blockStore((s) => s.rowHeights);
  const setColumnWidth = blockStore((s) => s.setColumnWidth);
  const setRowHeight = blockStore((s) => s.setRowHeight);
  const mergedCells = blockStore((s) => s.mergedCells);
  const cellMergeMap = blockStore((s) => s.cellMergeMap);
  const headerRowEnabled = blockStore((s) => s.headerRowEnabled);
  const selectedColumnIds = blockStore((s) => s.selectedColumnIds);
  const setColumnPaletteSelectedColumnId = blockStore((s) => s.setSelectedColumnId);
  const setSelectedColumnIds = blockStore((s) => s.setSelectedColumnIds);
  const columnHeaderColors = blockStore((s) => s.columnHeaderColors);
  const isLocked = useIsDocumentLocked();
  const allowMutations = !isLocked;
  const safeSetSpreadsheetCellValue = useCallback(
    (cellId: string, value: string | number) => {
      if (!allowMutations) return;
      setSpreadsheetCellValue(cellId, value);
    },
    [allowMutations, setSpreadsheetCellValue],
  );
  const safeSetSpreadsheetCellFormula = useCallback(
    (cellId: string, formula: string) => {
      if (!allowMutations) return;
      setSpreadsheetCellFormula(cellId, formula);
    },
    [allowMutations, setSpreadsheetCellFormula],
  );
  const safeUpdateCellValue = useCallback(
    (tableIdArg: string, rowIdArg: string, colIdArg: string, valueArg: any) => {
      if (!allowMutations) return;
      updateCellValue(tableIdArg, rowIdArg, colIdArg, valueArg);
    },
    [allowMutations, updateCellValue],
  );
  const safeSetCellFormat = useCallback(
    (cellKey: string, format: CellFormat | null) => {
      if (!allowMutations) return;
      setCellFormat(cellKey, format);
    },
    [allowMutations, setCellFormat],
  );
  const safeSetColumnWidth = useCallback(
    (columnIndex: number, width: number) => {
      if (!allowMutations) return;
      setColumnWidth(columnIndex, width);
    },
    [allowMutations, setColumnWidth],
  );
  const safeSetRowHeight = useCallback(
    (rowIndex: number, height: number) => {
      if (!allowMutations) return;
      setRowHeight(rowIndex, height);
    },
    [allowMutations, setRowHeight],
  );
  const safeAddRow = useCallback(
    async (tableIdArg: string) => {
      if (!allowMutations) return null;
      return addRow(tableIdArg);
    },
    [allowMutations, addRow],
  );
  const safeDeleteRow = useCallback(
    (tableIdArg: string, rowIdArg: string) => {
      if (!allowMutations) return;
      deleteRow(tableIdArg, rowIdArg);
    },
    [allowMutations, deleteRow],
  );
  const safeAddColumn = useCallback(
    async (tableIdArg: string, meta: { name: string; type: string }) => {
      if (!allowMutations) return null;
      return addColumn(tableIdArg, meta);
    },
    [allowMutations, addColumn],
  );
  const safeUpdateColumnSchema = useCallback(
    (tableIdArg: string, columnId: string, updates: { name: string }) => {
      if (!allowMutations) return;
      updateColumnSchema(tableIdArg, columnId, updates);
    },
    [allowMutations, updateColumnSchema],
  );
  const safeUpdateData = useCallback(
    (tableIdArg: string, updater: () => any) => {
      if (!allowMutations) return;
      return updateData(tableIdArg, updater);
    },
    [allowMutations, updateData],
  );
  const safeSetIsFillDragging = useCallback(
    (value: boolean) => {
      if (!allowMutations) return;
      setIsFillDragging(value);
    },
    [allowMutations, setIsFillDragging],
  );

  const [table, setTable] = useState<TableData | null>(() => getTable(tableId));
  const [selectedCell, setSelectedCell] = useState<{ rowId: string; colId: string } | null>(null);
  const [anchorCell, setAnchorCell] = useState<{ rowId: string; colId: string } | null>(null);
  const [selectedRange, setSelectedRange] = useState<Set<string>>(new Set());
  const [pendingEditKey, setPendingEditKey] = useState<string | null>(null);
  const [pendingEditValue, setPendingEditValue] = useState<string | undefined>(undefined);
  const [isFormulaMode, setIsFormulaMode] = useState(false);
  const [formulaTargetCell, setFormulaTargetCell] = useState<string | null>(null);
  const [rawFormulaString, setRawFormulaString] = useState('');
  const [formulaRangeText, setFormulaRangeText] = useState<string | null>(null);
  const [recentRowId, setRecentRowId] = useState<string | null>(null);
  const [deletingRowIds, setDeletingRowIds] = useState<Set<string>>(new Set());
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnName, setEditingColumnName] = useState('');
  const pendingDeleteTimers = useRef<Map<string, number>>(new Map());
  const columnSelectionAnchorRef = useRef<number | null>(null);
  const clipboardRef = useRef<{
    rowStart: number;
    colStart: number;
    rows: number;
    cols: number;
    cells: Array<Array<{ formula?: string; value: any; format?: CellFormat | null }>>;
  } | null>(null);
  const isFillDraggingRef = useRef(false);
  const fillTargetRef = useRef<{ row: number; col: number } | null>(null);
  const fillBaseRef = useRef<{ minRow: number; maxRow: number; minCol: number; maxCol: number } | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const horizontalScrollRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(headerHeightProp ?? HEADER_HEIGHT);
  const headerResizeRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const [visibleRange, setVisibleRange] = useState({
    startRow: 0,
    endRow: 30,
  });

  // Subscribe to table updates
  useEffect(() => {
    setTable(getTable(tableId));
    return subscribeToData(tableId, (next) => {
      setTable(next as TableData | null);
    });
  }, [getTable, subscribeToData, tableId]);

  useEffect(() => {
    setSelectedCell(null);
    setAnchorCell(null);
    setSelectedRange(new Set());
    setPendingEditKey(null);
    setPendingEditValue(undefined);
    setFormulaTargetCell(null);
    setIsFormulaMode(false);
    setRawFormulaString('');
    setFormulaRangeText(null);
    clearColumnSelection();
    setEditingColumnId(null);
    setEditingColumnName('');
    const activeInput = document.activeElement as HTMLElement | null;
    if (activeInput?.closest('.spreadsheet-cell input')) {
      (activeInput as HTMLInputElement).blur();
    }
    if (gridRef.current) {
      gridRef.current.scrollTop = 0;
      gridRef.current.scrollLeft = 0;
      gridRef.current.focus();
    }
  }, [tableId]);

  const columns: ColumnSchema[] = useMemo(() => table?.columns || [], [table]);
  const rowsData = useMemo(() => table?.rowData || [], [table]);
  const rowIndexById = useMemo(() => new Map(rowsData.map((row, idx) => [row.id, idx])), [rowsData]);
  const colIndexById = useMemo(() => new Map(columns.map((col, idx) => [col.id, idx])), [columns]);
  const selectedColumnIdSet = useMemo(() => new Set(selectedColumnIds), [selectedColumnIds]);

  const colCount = columns.length;
  const rowCount = rowsData.length;
  const getColId = useCallback((colIndex: number) => columns[colIndex]?.id, [columns]);
  const getRowId = useCallback((rowIndex: number) => rowsData[rowIndex]?.id, [rowsData]);
  const applySelectionBounds = useCallback(
    (minRow: number, maxRow: number, minCol: number, maxCol: number) => {
      if (rowCount === 0 || colCount === 0) return;
      const boundedMinRow = Math.max(0, Math.min(rowCount - 1, minRow));
      const boundedMaxRow = Math.max(0, Math.min(rowCount - 1, maxRow));
      const boundedMinCol = Math.max(0, Math.min(colCount - 1, minCol));
      const boundedMaxCol = Math.max(0, Math.min(colCount - 1, maxCol));
      const nextRange = new Set<string>();
      let firstKey: string | null = null;
      for (let r = boundedMinRow; r <= boundedMaxRow; r += 1) {
        const rowId = getRowId(r);
        if (!rowId) continue;
        for (let c = boundedMinCol; c <= boundedMaxCol; c += 1) {
          const colId = getColId(c);
          if (!colId) continue;
          const key = `${rowId}:${colId}`;
          nextRange.add(key);
          if (!firstKey) {
            firstKey = key;
          }
        }
      }
      if (!firstKey) return;
      const [firstRowId, firstColId] = firstKey.split(':');
      setSelectedRange(nextRange);
      setSelectedCell({ rowId: firstRowId, colId: firstColId });
      setAnchorCell({ rowId: firstRowId, colId: firstColId });
    },
    [colCount, getColId, getRowId, rowCount, setAnchorCell, setSelectedCell, setSelectedRange],
  );
  const clearColumnSelection = useCallback(() => {
    setColumnPaletteSelectedColumnId(null);
    setSelectedColumnIds([]);
    columnSelectionAnchorRef.current = null;
  }, [setColumnPaletteSelectedColumnId, setSelectedColumnIds]);
  const sortColumnIdsByIndex = useCallback(
    (ids: string[]) => {
      if (ids.length <= 1) return ids;
      return [...ids].sort((a, b) => {
        const aIdx = colIndexById.get(a);
        const bIdx = colIndexById.get(b);
        if (aIdx == null && bIdx == null) return 0;
        if (aIdx == null) return 1;
        if (bIdx == null) return -1;
        return aIdx - bIdx;
      });
    },
    [colIndexById],
  );
  const setColumnSelectionRange = useCallback(
    (startCol: number, endCol: number) => {
      if (rowCount === 0 || colCount === 0) {
        clearColumnSelection();
        return;
      }
      const boundedMinCol = Math.max(0, Math.min(colCount - 1, Math.min(startCol, endCol)));
      const boundedMaxCol = Math.max(0, Math.min(colCount - 1, Math.max(startCol, endCol)));
      applySelectionBounds(0, rowCount - 1, boundedMinCol, boundedMaxCol);
      const columnIds: string[] = [];
      for (let c = boundedMinCol; c <= boundedMaxCol; c += 1) {
        const colId = getColId(c);
        if (colId) columnIds.push(colId);
      }
      if (columnIds.length === 0) {
        clearColumnSelection();
        return;
      }
      setSelectedColumnIds(columnIds);
      setColumnPaletteSelectedColumnId(columnIds[0]);
    },
    [
      rowCount,
      colCount,
      applySelectionBounds,
      getColId,
      clearColumnSelection,
      setSelectedColumnIds,
      setColumnPaletteSelectedColumnId,
    ],
  );
  const toggleColumnSelection = useCallback(
    (colIndex: number, colId: string) => {
      if (rowCount === 0 || colCount === 0) {
        clearColumnSelection();
        return;
      }
      const exists = selectedColumnIds.includes(colId);
      const nextIds = exists
        ? selectedColumnIds.filter((id) => id !== colId)
        : [...selectedColumnIds, colId];
      const normalized = sortColumnIdsByIndex(nextIds);
      setSelectedColumnIds(normalized);
      setColumnPaletteSelectedColumnId(normalized.length ? colId : null);
      applySelectionBounds(0, rowCount - 1, colIndex, colIndex);
      columnSelectionAnchorRef.current = colIndex;
    },
    [
      applySelectionBounds,
      clearColumnSelection,
      colCount,
      rowCount,
      selectedColumnIds,
      setSelectedColumnIds,
      setColumnPaletteSelectedColumnId,
      sortColumnIdsByIndex,
    ],
  );
  const selectRowRange = useCallback(
    (targetRow: number, extend: boolean) => {
      if (rowCount === 0 || colCount === 0) return;
      const anchorRow =
        extend && selectedCell?.rowId ? rowIndexById.get(selectedCell.rowId) : null;
      const minRow =
        anchorRow !== null ? Math.min(anchorRow, targetRow) : targetRow;
      const maxRow =
        anchorRow !== null ? Math.max(anchorRow, targetRow) : targetRow;
      clearColumnSelection();
      applySelectionBounds(minRow, maxRow, 0, colCount - 1);
    },
    [
      applySelectionBounds,
      colCount,
      rowCount,
      rowIndexById,
      selectedCell,
      setColumnPaletteSelectedColumnId,
    ],
  );
  const selectColumnRange = useCallback(
    (targetCol: number, extend: boolean) => {
      if (rowCount === 0 || colCount === 0) return;
      let anchorCol: number | null = null;
      if (extend) {
        if (columnSelectionAnchorRef.current !== null) {
          anchorCol = columnSelectionAnchorRef.current;
        } else if (selectedCell?.colId) {
          anchorCol = colIndexById.get(selectedCell.colId) ?? null;
        }
      }
      const minCol =
        anchorCol !== null ? Math.min(anchorCol, targetCol) : targetCol;
      const maxCol =
        anchorCol !== null ? Math.max(anchorCol, targetCol) : targetCol;
      setColumnSelectionRange(minCol, maxCol);
    },
    [colCount, rowCount, colIndexById, selectedCell, setColumnSelectionRange],
  );
  const handleRowHeaderMouseDown = useCallback(
    (row: number, e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (
        target.closest('.row-delete-btn') ||
        target.closest('.spreadsheet-row-resize-handle')
      ) {
        return;
      }
      e.preventDefault();
      clearColumnSelection();
      selectRowRange(row, e.shiftKey);
    },
    [selectRowRange, setColumnPaletteSelectedColumnId],
  );
  const handleColumnHeaderMouseDown = useCallback(
    (col: number, e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (
        target.closest('.column-rename-input') ||
        target.closest('.spreadsheet-col-resize-handle')
      ) {
        return;
      }
      const colId = getColId(col);
      if (!colId) return;
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        toggleColumnSelection(col, colId);
        return;
      }
      if (e.shiftKey) {
        selectColumnRange(col, true);
      } else {
        setColumnSelectionRange(col, col);
      }
      columnSelectionAnchorRef.current = col;
      columnDragAnchorRef.current = col;
      setIsColumnDragActive(true);
    },
    [getColId, selectColumnRange, setColumnSelectionRange, toggleColumnSelection],
  );
  // Auto-seed a first column if table has none, so the grid can render and accept data entry.
  useEffect(() => {
    if (tableId && table && (table.columns?.length || 0) === 0) {
      safeAddColumn(tableId, { name: 'Column 1', type: 'string' });
    }
  }, [tableId, table, safeAddColumn]);

  // Ensure new columns have a default width
  useEffect(() => {
    if (!columns) return;
    columns.forEach((_, idx) => {
      if (!columnWidths.has(idx)) {
        safeSetColumnWidth(idx, DEFAULT_COL_WIDTH);
      }
    });
  }, [columns, columnWidths, safeSetColumnWidth]);

  const ensureRow = useCallback(
    async (targetIndex: number) => {
      let currentRows = rowsData.length;
      while (currentRows <= targetIndex) {
        const newId = await safeAddRow(tableId);
        setRecentRowId(newId);
        currentRows += 1;
      }
      const newRowId = getRowId(targetIndex) || rowsData[targetIndex]?.id;
      return newRowId;
    },
    [getRowId, rowsData, safeAddRow, tableId],
  );

  const ensureCol = useCallback(
    async (targetIndex: number) => {
      let currentCols = columns.length;
      while (currentCols <= targetIndex) {
        await safeAddColumn(tableId, { name: `Column ${currentCols + 1}` });
        currentCols += 1;
      }
      return getColId(targetIndex) || columns[targetIndex]?.id;
    },
    [columns, getColId, safeAddColumn, tableId],
  );

  const getColumnWidth = (colIndex: number) => columnWidths.get(colIndex) || DEFAULT_COL_WIDTH;
  const getRowHeight = (rowIndex: number) => rowHeights.get(rowIndex) || DEFAULT_ROW_HEIGHT;

  const getMergeInfo = useCallback(
    (row: number, col: number) => {
      const a1 = getA1CellId(row, col);
      const anchorId = cellMergeMap.get(a1);
      if (!anchorId) return null;
      const range = mergedCells.get(anchorId);
      if (!range) return null;
      return { anchorId, range, isAnchor: anchorId === a1 };
    },
    [cellMergeMap, mergedCells],
  );

  const updateVisibleRange = useCallback(() => {
    if (!gridRef.current) return;

    const container = gridRef.current;
    const scrollTop = container.scrollTop;
    const viewportHeight = container.clientHeight;

    const adjustedTop = Math.max(0, scrollTop);
    const adjustedBottom = Math.max(0, scrollTop + viewportHeight);

    const offsets: number[] = new Array(rowCount + 1);
    offsets[0] = 0;
    for (let r = 0; r < rowCount; r++) {
      offsets[r + 1] = offsets[r] + getRowHeight(r);
    }

    const lowerBound = (arr: number[], value: number) => {
      let lo = 0;
      let hi = arr.length - 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (arr[mid] < value) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };

    const rawStart = Math.max(0, lowerBound(offsets, adjustedTop) - 1);
    const rawEnd = Math.min(rowCount - 1, lowerBound(offsets, adjustedBottom));

    const startRow = Math.max(0, rawStart - OVERSCAN_ROWS);
    const endRow = Math.min(rowCount - 1, rawEnd + OVERSCAN_ROWS);

    setVisibleRange({ startRow, endRow });
  }, [rowCount, rowHeights, headerHeight]);

  useEffect(() => {
    updateVisibleRange();
    const el = gridRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateVisibleRange);
    return () => el.removeEventListener('scroll', updateVisibleRange);
  }, [updateVisibleRange]);

  useEffect(() => {
    if (headerHeightProp == null) return;
    setHeaderHeight(headerHeightProp);
  }, [headerHeightProp]);

  useEffect(() => {
    if (allowMutations) return;
    setPendingEditKey(null);
    setPendingEditValue(undefined);
    setIsFormulaMode(false);
    setFormulaTargetCell(null);
    setRawFormulaString('');
    setFormulaRangeText(null);
    setEditingColumnId(null);
    setEditingColumnName('');
  }, [allowMutations]);

  useEffect(() => {
    if (!recentRowId) return;
    const timer = window.setTimeout(() => setRecentRowId(null), 180);
    return () => window.clearTimeout(timer);
  }, [recentRowId]);

  const isSelectingRef = useRef(false);
  const selectionStartRef = useRef<{ row: number; col: number } | null>(null);
  const dragActiveRef = useRef(false);
  const shiftExtendRef = useRef(false);
  const mouseDownPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragThresholdSq = 4 * 4;
  const [bodyViewportHeight, setBodyViewportHeight] = useState(0);
  const [isColumnDragActive, setIsColumnDragActive] = useState(false);
  const columnDragAnchorRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isColumnDragActive) return undefined;
    if (typeof window === 'undefined') return undefined;
    const handlePointerMove = (event: PointerEvent) => {
      const element = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
      const header =
        element?.closest<HTMLElement>('.spreadsheet-column-header') ?? null;
      const attr = header?.getAttribute('data-column-index');
      const hoveredCol = attr !== undefined && attr !== null ? Number(attr) : null;
      if (
        hoveredCol === null ||
        Number.isNaN(hoveredCol) ||
        columnDragAnchorRef.current === null
      ) {
        return;
      }
      setColumnSelectionRange(columnDragAnchorRef.current, hoveredCol);
    };
    const stopDrag = () => {
      setIsColumnDragActive(false);
      columnDragAnchorRef.current = null;
    };
    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', stopDrag);
    document.addEventListener('pointercancel', stopDrag);
    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', stopDrag);
      document.removeEventListener('pointercancel', stopDrag);
    };
  }, [isColumnDragActive, setColumnSelectionRange]);

  useEffect(() => {
    const target = gridRef.current;
    if (!target) return undefined;
    if (typeof ResizeObserver === 'undefined') {
      setBodyViewportHeight(target.clientHeight);
      return undefined;
    }
    setBodyViewportHeight(target.clientHeight);
    const observer = new ResizeObserver(([entry]) => {
      setBodyViewportHeight(entry.contentRect.height);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const resetSelectionAnchor = useCallback(
    (row: number, col: number) => {
      const rowId = getRowId(row);
      const colId = getColId(col);
      if (!rowId || !colId) return;
      const key = `${rowId}:${colId}`;
      setSelectedCell({ rowId, colId });
      setAnchorCell({ rowId, colId });
      setSelectedRange(new Set([key]));
    },
    [getColId, getRowId],
  );

  const handleMouseDown = useCallback((row: number, col: number, e: React.MouseEvent) => {
    if (e.button !== 0) return;
    clearColumnSelection();
    selectionStartRef.current = { row, col };
    dragActiveRef.current = false;
    shiftExtendRef.current = e.shiftKey;
    mouseDownPointRef.current = { x: e.clientX, y: e.clientY };
    isSelectingRef.current = true;
    if (isFormulaMode && formulaTargetCell) {
      e.preventDefault();
      const rowId = getRowId(row);
      const colId = getColId(col);
      if (rowId && colId) {
        const key = `${rowId}:${colId}`;
        setSelectedRange(new Set([key]));
      }
      return;
    }
    const rowId = getRowId(row);
    const colId = getColId(col);
    if (rowId && colId) {
      if (!e.shiftKey) {
        resetSelectionAnchor(row, col);
      } else {
        const key = `${rowId}:${colId}`;
        setSelectedCell({ rowId, colId });
        setAnchorCell({ rowId, colId });
        setSelectedRange(new Set([key]));
      }
    }
  }, [getColId, getRowId, isFormulaMode, formulaTargetCell, resetSelectionAnchor, setColumnPaletteSelectedColumnId]);

  const handleMouseMove = useCallback((row: number, col: number, e: React.MouseEvent) => {
    if (isFillDraggingRef.current) {
      fillTargetRef.current = { row, col };
      return;
    }
    if (!isSelectingRef.current || !selectionStartRef.current) return;
    if (!mouseDownPointRef.current) return;
    if (!dragActiveRef.current) {
      const dx = e.clientX - mouseDownPointRef.current.x;
      const dy = e.clientY - mouseDownPointRef.current.y;
      if (dx * dx + dy * dy < dragThresholdSq) return;
      dragActiveRef.current = true;
    }
    const startRow = selectionStartRef.current.row;
    const startCol = selectionStartRef.current.col;
    if (row === startRow && col === startCol) return;
    const minRow = Math.min(startRow, row);
    const maxRow = Math.max(startRow, row);
    const minCol = Math.min(startCol, col);
    const maxCol = Math.max(startCol, col);
    const next = new Set<string>();
    for (let r = minRow; r <= maxRow; r++) {
      const rId = getRowId(r);
      if (!rId) continue;
      for (let c = minCol; c <= maxCol; c++) {
        const cId = getColId(c);
        if (!cId) continue;
        next.add(`${rId}:${cId}`);
      }
    }
    setSelectedRange(next);
  }, [getRowId, getColId]);

  const finalizeSimpleSelection = useCallback(() => {
    const start = selectionStartRef.current;
    if (!start || dragActiveRef.current || shiftExtendRef.current || isFillDraggingRef.current) return;
    resetSelectionAnchor(start.row, start.col);
  }, [resetSelectionAnchor]);

  const handleMouseUp = useCallback(() => {
    isSelectingRef.current = false;
    if (!isFillDraggingRef.current) {
      if (!dragActiveRef.current) {
        finalizeSimpleSelection();
        selectionStartRef.current = null;
        shiftExtendRef.current = false;
        mouseDownPointRef.current = null;
        return;
      }
      dragActiveRef.current = false;
      selectionStartRef.current = null;
      shiftExtendRef.current = false;
      mouseDownPointRef.current = null;
      return;
    }
    isFillDraggingRef.current = false;
    safeSetIsFillDragging(false);
    selectionStartRef.current = null;
    dragActiveRef.current = false;
    shiftExtendRef.current = false;
    mouseDownPointRef.current = null;
    const base = fillBaseRef.current;
    const target = fillTargetRef.current;
    fillBaseRef.current = null;
    fillTargetRef.current = null;
    if (!base || !target) return;
    onRecordUndo?.();
    const minRow = Math.min(base.minRow, target.row);
    const maxRow = Math.max(base.maxRow, target.row);
    const minCol = Math.min(base.minCol, target.col);
    const maxCol = Math.max(base.maxCol, target.col);
    const baseHeight = base.maxRow - base.minRow + 1;
    const baseWidth = base.maxCol - base.minCol + 1;
    if (baseHeight <= 0 || baseWidth <= 0) return;

    const sourceCells: Array<Array<{ formula?: string; value: any; format?: CellFormat | null }>> = [];
    const numericCoords: Array<{ row: number; col: number; value: number }> = [];
    const textCoords: Array<{ row: number; col: number; value: string }> = [];
    for (let r = 0; r < baseHeight; r++) {
      const rowOut: Array<{ formula?: string; value: any; format?: CellFormat | null }> = [];
      for (let c = 0; c < baseWidth; c++) {
        const rowIndex = base.minRow + r;
        const colIndex = base.minCol + c;
        const rowId = getRowId(rowIndex);
        const colId = getColId(colIndex);
        if (!rowId || !colId) {
          rowOut.push({ value: '' });
          continue;
        }
        const a1 = getA1CellId(rowIndex, colIndex);
        const storeCell = getSpreadsheetCell(a1);
        const rawValue = rowsData[rowIndex]?.values?.[colId];
        const format = getCellFormat(a1) ?? null;
        if (storeCell?.formula) {
          rowOut.push({ formula: storeCell.formula, value: storeCell.value, format });
        } else {
          rowOut.push({ value: rawValue ?? '', format });
          const numeric =
            typeof rawValue === 'number'
              ? rawValue
              : typeof rawValue === 'string' && rawValue.trim() !== '' && !Number.isNaN(Number(rawValue))
                ? Number(rawValue)
                : null;
          if (numeric !== null) {
            numericCoords.push({ row: rowIndex, col: colIndex, value: numeric });
          } else if (typeof rawValue === 'string' && rawValue.trim() !== '') {
            textCoords.push({ row: rowIndex, col: colIndex, value: rawValue });
          }
        }
      }
      sourceCells.push(rowOut);
    }

    const canSeries =
      numericCoords.length >= 2 &&
      (baseHeight === 1 || baseWidth === 1);
    const seriesStep = (() => {
      if (!canSeries) return null;
      const sorted = [...numericCoords].sort((a, b) =>
        baseHeight === 1 ? a.col - b.col : a.row - b.row,
      );
      const step = sorted[1].value - sorted[0].value;
      const isValid = sorted.slice(2).every((item, idx) => {
        return item.value - sorted[idx + 0].value === step;
      });
      return isValid ? step : null;
    })();

    const daySequence = [
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
    ];
    const daySequenceShort = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const monthSequence = [
      'january',
      'february',
      'march',
      'april',
      'may',
      'june',
      'july',
      'august',
      'september',
      'october',
      'november',
      'december',
    ];
    const monthSequenceShort = [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ];

    const getCasePattern = (value: string) => {
      if (value.toUpperCase() === value) return 'upper';
      if (value.toLowerCase() === value) return 'lower';
      return 'title';
    };

    const applyCase = (value: string, pattern: string) => {
      if (pattern === 'upper') return value.toUpperCase();
      if (pattern === 'lower') return value.toLowerCase();
      return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
    };

    const resolveTextSeries = () => {
      if (textCoords.length < 1) return null;
      if (!(baseHeight === 1 || baseWidth === 1)) return null;
      const sorted = [...textCoords].sort((a, b) =>
        baseHeight === 1 ? a.col - b.col : a.row - b.row,
      );
      const normalized = sorted.map((item) => item.value.trim().toLowerCase());
      const patterns = sorted.map((item) => getCasePattern(item.value.trim()));

      const checkSequence = (sequence: string[]) => {
        const indices = normalized.map((val) => sequence.indexOf(val));
        if (indices.some((idx) => idx === -1)) return null;
        if (indices.length === 1) return { sequence, step: 1 };
        const step = (indices[1] - indices[0] + sequence.length) % sequence.length;
        if (step === 0) return null;
        for (let i = 1; i < indices.length; i++) {
          const expected = (indices[i - 1] + step) % sequence.length;
          if (indices[i] !== expected) return null;
        }
        return { sequence, step };
      };

      const result =
        checkSequence(daySequence) ||
        checkSequence(daySequenceShort) ||
        checkSequence(monthSequence) ||
        checkSequence(monthSequenceShort);
      if (!result) return null;
      return {
        sequence: result.sequence,
        step: result.step,
        startIndex: result.sequence.indexOf(normalized[normalized.length - 1]),
        lastPos: sorted[sorted.length - 1],
        patterns,
      };
    };

    const textSeries = resolveTextSeries();

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (row >= base.minRow && row <= base.maxRow && col >= base.minCol && col <= base.maxCol) {
          continue;
        }
        const rowId = getRowId(row);
        const colId = getColId(col);
        if (!rowId || !colId) continue;
        const srcRow = base.minRow + ((row - base.minRow) % baseHeight + baseHeight) % baseHeight;
        const srcCol = base.minCol + ((col - base.minCol) % baseWidth + baseWidth) % baseWidth;
        const src = sourceCells[srcRow - base.minRow][srcCol - base.minCol];
        const rowDelta = row - srcRow;
        const colDelta = col - srcCol;
        const targetA1 = getA1CellId(row, col);
        if (src.formula) {
          const shifted = shiftA1Formula(src.formula, rowDelta, colDelta);
          safeUpdateCellValue(tableId, rowId, colId, shifted);
          safeSetSpreadsheetCellFormula(targetA1, shifted);
          onCellChange?.(row, col, shifted);
        } else {
          let nextValue = src.value;
          if (seriesStep !== null) {
            if (baseHeight === 1 && baseWidth >= 2 && minCol !== maxCol) {
              const sorted = [...numericCoords].sort((a, b) => a.col - b.col);
              const last = sorted[sorted.length - 1];
              if (col >= last.col) {
                nextValue = last.value + seriesStep * (col - last.col);
              }
            } else if (baseWidth === 1 && baseHeight >= 2 && minRow !== maxRow) {
              const sorted = [...numericCoords].sort((a, b) => a.row - b.row);
              const last = sorted[sorted.length - 1];
              if (row >= last.row) {
                nextValue = last.value + seriesStep * (row - last.row);
              }
            }
          } else if (textSeries) {
            const sequence = textSeries.sequence;
            if (baseHeight === 1 && baseWidth >= 1 && minCol !== maxCol) {
              const delta = col - textSeries.lastPos.col;
              if (delta > 0) {
                const nextIndex = (textSeries.startIndex + textSeries.step * delta) % sequence.length;
                const pattern = textSeries.patterns[textSeries.patterns.length - 1] || 'title';
                nextValue = applyCase(sequence[nextIndex], pattern);
              }
            } else if (baseWidth === 1 && baseHeight >= 1 && minRow !== maxRow) {
              const delta = row - textSeries.lastPos.row;
              if (delta > 0) {
                const nextIndex = (textSeries.startIndex + textSeries.step * delta) % sequence.length;
                const pattern = textSeries.patterns[textSeries.patterns.length - 1] || 'title';
                nextValue = applyCase(sequence[nextIndex], pattern);
              }
            }
          } else if (baseHeight === 1 && baseWidth === 1 && typeof src.value === 'number') {
            if (minRow !== maxRow && baseWidth === 1) {
              nextValue = src.value + (row - base.minRow);
            } else if (minCol !== maxCol && baseHeight === 1) {
              nextValue = src.value + (col - base.minCol);
            }
          }
           safeUpdateCellValue(tableId, rowId, colId, nextValue ?? '');
          safeSetSpreadsheetCellValue(targetA1, nextValue ?? '');
          onCellChange?.(row, col, nextValue ?? '');
        }
        safeSetCellFormat(targetA1, src.format ?? null);
      }
    }
  }, [
    finalizeSimpleSelection,
    getColId,
    getRowId,
    getSpreadsheetCell,
    getCellFormat,
    onRecordUndo,
    onCellChange,
    rowsData,
    safeSetIsFillDragging,
    safeSetSpreadsheetCellFormula,
    safeSetSpreadsheetCellValue,
    safeSetCellFormat,
    tableId,
    safeUpdateCellValue,
  ]);

  useEffect(() => {
    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, [handleMouseUp]);

  const getSelectionBounds = useCallback(() => {
    if (selectedRange.size === 0 && !selectedCell) return null;
    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;
    if (selectedRange.size > 0) {
      selectedRange.forEach((key) => {
        const [rowId, colId] = key.split(':');
        const rowIndex = rowIndexById.get(rowId);
        const colIndex = colIndexById.get(colId);
        if (rowIndex == null || colIndex == null) return;
        minRow = Math.min(minRow, rowIndex);
        maxRow = Math.max(maxRow, rowIndex);
        minCol = Math.min(minCol, colIndex);
        maxCol = Math.max(maxCol, colIndex);
      });
    } else if (selectedCell) {
      const rowIndex = rowIndexById.get(selectedCell.rowId);
      const colIndex = colIndexById.get(selectedCell.colId);
      if (rowIndex != null && colIndex != null) {
        minRow = rowIndex;
        maxRow = rowIndex;
        minCol = colIndex;
        maxCol = colIndex;
      }
    }
    if (!Number.isFinite(minRow) || !Number.isFinite(minCol)) return null;
    return { minRow, maxRow, minCol, maxCol };
  }, [colIndexById, rowIndexById, selectedCell, selectedRange]);

  const captureClipboard = useCallback(() => {
    const bounds = getSelectionBounds();
    if (!bounds) return null;
    const rows = bounds.maxRow - bounds.minRow + 1;
    const cols = bounds.maxCol - bounds.minCol + 1;
    const cells: Array<Array<{ formula?: string; value: any; format?: CellFormat | null }>> = [];
    for (let r = 0; r < rows; r++) {
      const rowOut: Array<{ formula?: string; value: any; format?: CellFormat | null }> = [];
      for (let c = 0; c < cols; c++) {
        const rowIndex = bounds.minRow + r;
        const colIndex = bounds.minCol + c;
        const rowId = getRowId(rowIndex);
        const colId = getColId(colIndex);
        if (!rowId || !colId) {
          rowOut.push({ value: '' });
          continue;
        }
        const a1 = getA1CellId(rowIndex, colIndex);
        const storeCell = getSpreadsheetCell(a1);
        const format = getCellFormat(a1) ?? null;
        const rawValue = rowsData[rowIndex]?.values?.[colId];
        if (storeCell?.formula) {
          rowOut.push({ formula: storeCell.formula, value: storeCell.value, format });
        } else {
          rowOut.push({ value: rawValue ?? '', format });
        }
      }
      cells.push(rowOut);
    }
    return { rowStart: bounds.minRow, colStart: bounds.minCol, rows, cols, cells };
  }, [getColId, getRowId, getSelectionBounds, getSpreadsheetCell, getCellFormat, rowsData]);

  const applyClipboardPaste = useCallback(
    async (
      startRow: number,
      startCol: number,
      payload: {
        rowStart: number;
        colStart: number;
        rows: number;
        cols: number;
        cells: Array<Array<{ formula?: string; value: any; format?: CellFormat | null }>>;
      },
    ) => {
      if (!allowMutations) return;
      onRecordUndo?.();
      for (let r = 0; r < payload.rows; r++) {
        for (let c = 0; c < payload.cols; c++) {
          const targetRow = startRow + r;
          const targetCol = startCol + c;
          await ensureRow(targetRow);
          await ensureCol(targetCol);
          const rowId = getRowId(targetRow);
          const colId = getColId(targetCol);
          if (!rowId || !colId) continue;
          const cell = payload.cells[r][c];
          const rowDelta = targetRow - (payload.rowStart + r);
          const colDelta = targetCol - (payload.colStart + c);
          const targetA1 = getA1CellId(targetRow, targetCol);
          if (cell.formula) {
            const shifted = shiftA1Formula(cell.formula, rowDelta, colDelta);
            safeUpdateCellValue(tableId, rowId, colId, shifted);
            safeSetSpreadsheetCellFormula(targetA1, shifted);
            onCellChange?.(targetRow, targetCol, shifted);
          } else {
            safeUpdateCellValue(tableId, rowId, colId, cell.value ?? '');
            safeSetSpreadsheetCellValue(targetA1, cell.value ?? '');
            onCellChange?.(targetRow, targetCol, cell.value ?? '');
          }
          safeSetCellFormat(targetA1, cell.format ?? null);
        }
      }
    },
    [
      allowMutations,
      ensureCol,
      ensureRow,
      getColId,
      getRowId,
      onCellChange,
      onRecordUndo,
      safeSetSpreadsheetCellFormula,
      safeSetSpreadsheetCellValue,
      tableId,
      safeSetCellFormat,
      safeUpdateCellValue,
    ],
  );

  useEffect(() => {
    const toA1Id = (rowId: string, colId: string) => {
      const rowIndex = rowIndexById.get(rowId);
      const colIndex = colIndexById.get(colId);
      if (rowIndex == null || colIndex == null) return null;
      return getA1CellId(rowIndex, colIndex);
    };

    if (!selectedCell && selectedRange.size === 0) {
      clearPaletteSelection();
      return;
    }

    if (selectedRange.size > 0) {
      let minRow = Infinity;
      let maxRow = -Infinity;
      let minCol = Infinity;
      let maxCol = -Infinity;
      selectedRange.forEach((key) => {
        const [rowId, colId] = key.split(':');
        const rowIndex = rowIndexById.get(rowId);
        const colIndex = colIndexById.get(colId);
        if (rowIndex == null || colIndex == null) return;
        minRow = Math.min(minRow, rowIndex);
        maxRow = Math.max(maxRow, rowIndex);
        minCol = Math.min(minCol, colIndex);
        maxCol = Math.max(maxCol, colIndex);
      });
      if (Number.isFinite(minRow) && Number.isFinite(minCol)) {
        const start = getA1CellId(minRow, minCol);
        const end = getA1CellId(maxRow, maxCol);
        selectPaletteRange(start, end);
      }
    }

    if (selectedCell) {
      const a1 = toA1Id(selectedCell.rowId, selectedCell.colId);
      if (a1) {
        setPaletteActiveCell(a1);
        if (selectedRange.size === 0) {
          selectPaletteCell(a1);
        }
      }
    }
  }, [
    clearPaletteSelection,
    colIndexById,
    rowIndexById,
    selectPaletteCell,
    selectPaletteRange,
    selectedCell,
    selectedRange,
    setPaletteActiveCell,
  ]);

  const startHeaderResize = useCallback(
    (clientY: number) => {
      if (!allowMutations) return;
      headerResizeRef.current = { startY: clientY, startHeight: headerHeight };
    },
    [allowMutations, headerHeight],
  );

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!allowMutations) return;
      if (!headerResizeRef.current) return;
      const delta = e.clientY - headerResizeRef.current.startY;
      const next = Math.min(MAX_ROW_HEIGHT, Math.max(MIN_ROW_HEIGHT, headerResizeRef.current.startHeight + delta));
      setHeaderHeight(next);
      onHeaderHeightChange?.(next);
    };
    const handleUp = () => {
      headerResizeRef.current = null;
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [allowMutations, onHeaderHeightChange]);

  const selectedRowIds = useMemo(() => {
    const ids = new Set<string>();
    selectedRange.forEach((key) => {
      const [rowId] = key.split(':');
      if (rowId) ids.add(rowId);
    });
    if (selectedCell?.rowId) ids.add(selectedCell.rowId);
    return ids;
  }, [selectedCell?.rowId, selectedRange]);

  const handleContextMenu = useCallback((e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault();
    const rowId = getRowId(row);
    const colId = getColId(col);
    if (rowId && colId) {
      const key = `${rowId}:${colId}`;
      setSelectedCell({ rowId, colId });
      setSelectedRange(new Set([key]));
    }
  }, [getRowId, getColId]);

  const ensureSelection = useCallback(() => {
    if (selectedCell || selectedRange.size > 0) return;
    const rowId = getRowId(0);
    const colId = getColId(0);
    if (!rowId || !colId) return;
    const key = `${rowId}:${colId}`;
    setSelectedCell({ rowId, colId });
    setAnchorCell({ rowId, colId });
    setSelectedRange(new Set([key]));
  }, [getColId, getRowId, selectedCell, selectedRange.size]);

  const navigateToCell = useCallback(
    async (rowIndex: number, colIndex: number, requestEdit: boolean) => {
      const safeRow = Math.max(0, rowIndex);
      const safeCol = Math.max(0, colIndex);

      if (safeRow >= rowsData.length) {
        await ensureRow(safeRow);
      }
      if (safeCol >= columns.length) {
        await ensureCol(safeCol);
      }

      const latest = getTable(tableId);
      const latestRows = latest?.rowData || rowsData;
      const latestCols = latest?.columns || columns;
      const rowId = latestRows[safeRow]?.id || getRowId(safeRow);
      const colId = latestCols[safeCol]?.id || getColId(safeCol);
      if (!rowId || !colId) return;

      const key = `${rowId}:${colId}`;
      setSelectedCell({ rowId, colId });
      setAnchorCell({ rowId, colId });
      setSelectedRange(new Set([key]));
      setPendingEditValue(undefined);
      const shouldEdit = requestEdit && allowMutations;
      setPendingEditKey(shouldEdit ? key : null);
      if (!shouldEdit) {
        requestAnimationFrame(() => {
          gridRef.current?.focus();
        });
      }
    },
    [allowMutations, columns, ensureCol, ensureRow, getColId, getRowId, getTable, rowsData, tableId],
  );

  const startEditAtSelection = useCallback(
    (initialValue?: string) => {
      if (!allowMutations) return;
      const currentRowIndex = selectedCell?.rowId ? rowIndexById.get(selectedCell.rowId) ?? 0 : 0;
      const currentColIndex = selectedCell?.colId ? colIndexById.get(selectedCell.colId) ?? 0 : 0;
      const rowId = getRowId(currentRowIndex);
      const colId = getColId(currentColIndex);
      if (!rowId || !colId) return;
      const cellKey = `${rowId}:${colId}`;
      setSelectedCell({ rowId, colId });
      setAnchorCell({ rowId, colId });
      setSelectedRange(new Set([cellKey]));
      setPendingEditValue(initialValue);
      setPendingEditKey(cellKey);
      if (typeof initialValue === 'string' && initialValue.startsWith('=')) {
        setIsFormulaMode(true);
        setFormulaTargetCell(cellKey);
        setRawFormulaString(initialValue);
      } else {
        setIsFormulaMode(false);
        setFormulaTargetCell(null);
        setRawFormulaString('');
      }
    },
    [allowMutations, colIndexById, getColId, getRowId, rowIndexById, selectedCell?.colId, selectedCell?.rowId],
  );

  const handleFormulaInputChange = useCallback(
    (cellKey: string, nextValue: string) => {
      const isFormula = nextValue.trim().startsWith('=');
      if (isFormula) {
        if (!isFormulaMode) {
          setIsFormulaMode(true);
        }
        if (formulaTargetCell !== cellKey) {
          setFormulaTargetCell(cellKey);
        }
        setRawFormulaString((prev) => (prev === nextValue ? prev : nextValue));
        return;
      }
      if (formulaTargetCell === cellKey) {
        if (isFormulaMode) {
          setIsFormulaMode(false);
        }
        setFormulaTargetCell(null);
        setRawFormulaString('');
        setFormulaRangeText(null);
      }
    },
    [formulaTargetCell, isFormulaMode],
  );

  useEffect(() => {
    if (!isFormulaMode || !formulaTargetCell) {
      setFormulaRangeText(null);
      return;
    }
    if (selectedRange.size === 0) {
      setFormulaRangeText(null);
      return;
    }
    if (selectedRange.size === 1 && selectedRange.has(formulaTargetCell)) {
      setFormulaRangeText(null);
      return;
    }
    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;
    selectedRange.forEach((key) => {
      const [rowId, colId] = key.split(':');
      const rowIndex = rowIndexById.get(rowId);
      const colIndex = colIndexById.get(colId);
      if (rowIndex == null || colIndex == null) return;
      minRow = Math.min(minRow, rowIndex);
      maxRow = Math.max(maxRow, rowIndex);
      minCol = Math.min(minCol, colIndex);
      maxCol = Math.max(maxCol, colIndex);
    });
    if (Number.isFinite(minRow) && Number.isFinite(minCol)) {
      const start = getA1CellId(minRow, minCol);
      const end = getA1CellId(maxRow, maxCol);
      setFormulaRangeText(start === end ? start : `${start}:${end}`);
    }
  }, [colIndexById, formulaTargetCell, isFormulaMode, rowIndexById, selectedRange]);

  useEffect(() => {
    if (!isFormulaMode || !formulaTargetCell || !formulaRangeText) return;
    setRawFormulaString((prev) => {
      if (!prev.startsWith('=')) return prev;
      const openParen = prev.lastIndexOf('(');
      if (openParen === -1) return prev;
      const beforeArgs = prev.slice(0, openParen + 1);
      const afterArgs = prev.slice(openParen + 1);
      const closeParen = afterArgs.indexOf(')');
      const args = closeParen === -1 ? afterArgs : afterArgs.slice(0, closeParen);
      const suffix = closeParen === -1 ? '' : afterArgs.slice(closeParen);
      const trimmedArgs = args.replace(/\s+$/g, '');
      const lastChar = trimmedArgs.slice(-1);
      const hasComma = trimmedArgs.includes(',');

      if (trimmedArgs === '' || lastChar === '(') {
        const next = `${beforeArgs}${formulaRangeText}${suffix}`;
        return next === prev ? prev : next;
      }

      if (lastChar === ',') {
        const next = `${beforeArgs}${trimmedArgs}${formulaRangeText}${suffix}`;
        return next === prev ? prev : next;
      }

      if (hasComma) {
        const next = `${beforeArgs}${trimmedArgs},${formulaRangeText}${suffix}`;
        return next === prev ? prev : next;
      }

      const replaced = trimmedArgs.replace(/[A-Z]+[0-9]+(?::[A-Z]+[0-9]+)?$/, formulaRangeText);
      const next = `${beforeArgs}${replaced}${suffix}`;
      return next === prev ? prev : next;
    });
  }, [formulaRangeText, formulaTargetCell, isFormulaMode]);

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('.column-rename-input')) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
        const key = e.key.toLowerCase();
        if (key === 'z') {
          if (!allowMutations) return;
          e.preventDefault();
          e.stopPropagation();
          onUndo?.();
          return;
        }
        if (key === 'y') {
          if (!allowMutations) return;
          e.preventDefault();
          e.stopPropagation();
          onRedo?.();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        if (!allowMutations) return;
        e.preventDefault();
        e.stopPropagation();
        onRedo?.();
        return;
      }

      ensureSelection();
      const key = e.key;
      const isNavigationKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab'].includes(key);
      const isPrintableKey = key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
      const isEditingCell = !!activeEl?.closest('.spreadsheet-cell input');
      const isDeleteKey = key === 'Backspace' || key === 'Delete';
      if (isEditingCell) return;
      if (!isNavigationKey && !isPrintableKey && key !== 'F2' && !isDeleteKey) return;

      if (key === 'F2' && !isEditingCell) {
        e.preventDefault();
        e.stopPropagation();
        startEditAtSelection();
        return;
      }

      if (isPrintableKey) {
        if (isEditingCell) return;
        e.preventDefault();
        e.stopPropagation();
        startEditAtSelection(key);
        return;
      }

      if (isDeleteKey && !isEditingCell) {
        e.preventDefault();
        e.stopPropagation();
        startEditAtSelection('');
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (isEditingCell) {
        (activeEl as HTMLInputElement).blur();
      }

      const currentRowIndex =
        selectedCell?.rowId != null ? rowIndexById.get(selectedCell.rowId) ?? 0 : 0;
      const currentColIndex =
        selectedCell?.colId != null ? colIndexById.get(selectedCell.colId) ?? 0 : 0;
      const maxRowIndex = rowCount > 0 ? rowCount - 1 : 0;
      const maxColIndex = columns.length > 0 ? columns.length - 1 : 0;
      const boundedRowIndex = Math.max(0, Math.min(currentRowIndex, maxRowIndex));
      const boundedColIndex = Math.max(0, Math.min(currentColIndex, maxColIndex));

      let nextRow = boundedRowIndex;
      let nextCol = boundedColIndex;
      const requestEdit = false;

      switch (key) {
        case 'ArrowUp':
          nextRow = currentRowIndex - 1;
          break;
        case 'ArrowDown':
          nextRow = currentRowIndex + 1;
          break;
        case 'ArrowLeft':
          nextCol = currentColIndex - 1;
          break;
        case 'ArrowRight':
          nextCol = currentColIndex + 1;
          break;
        case 'Enter': {
          if (e.shiftKey) {
            nextRow = currentRowIndex - 1;
          } else if (currentColIndex >= columns.length - 1) {
            nextRow = currentRowIndex + 1;
            nextCol = 0;
          } else {
            nextRow = currentRowIndex + 1;
          }
          break;
        }
        case 'Tab': {
          if (e.shiftKey) {
            if (currentColIndex <= 0) {
              nextRow = currentRowIndex - 1;
              nextCol = Math.max(columns.length - 1, 0);
            } else {
              nextCol = currentColIndex - 1;
            }
          } else if (currentColIndex >= columns.length - 1) {
            nextRow = currentRowIndex;
            nextCol = currentColIndex + 1;
          } else {
            nextCol = currentColIndex + 1;
          }
          break;
        }
      }

      void navigateToCell(nextRow, nextCol, requestEdit);
    },
    [
      allowMutations,
      colIndexById,
      columns,
      isFormulaMode,
      navigateToCell,
      onRedo,
      onUndo,
      rowCount,
      rowIndexById,
      selectedCell?.colId,
      selectedCell?.rowId,
      startEditAtSelection,
    ],
  );

  const columnIndexToLetters = useCallback((index: number) => {
    let n = index + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }, []);

  const makeRowId = useCallback(
    () => `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    [],
  );

  const getUniqueColumnName = useCallback((proposed: string, used: Set<string>) => {
    const base = proposed.trim() || 'Column';
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let i = 2;
    while (used.has(`${base} ${i}`)) i += 1;
    const name = `${base} ${i}`;
    used.add(name);
    return name;
  }, []);

  const insertColumnAfter = useCallback(
    (afterIndex: number, name?: string) => {
      if (!table) return;
      const cols = table.columns || [];
      const used = new Set(cols.map((c) => c.name));
      const uniqueName = getUniqueColumnName(name || `Column ${cols.length + 1}`, used);
      const base = createColumnSchema(uniqueName, 'string');
      const nextCol: ColumnSchema = { ...base, name: uniqueName };
      const insertAt = Math.min(cols.length, Math.max(0, afterIndex + 1));
      const nextCols = [...cols.slice(0, insertAt), nextCol, ...cols.slice(insertAt)];

      safeUpdateData(table.id, () => ({
        columns: nextCols,
        cols: nextCols.length,
        version: (table.version || 1) + 1,
      }));
    },
    [getUniqueColumnName, safeUpdateData, table],
  );

  const startColumnRename = useCallback((colId: string, currentName: string) => {
    if (!allowMutations) return;
    setEditingColumnId(colId);
    setEditingColumnName(currentName);
  }, [allowMutations]);

  const commitColumnRename = useCallback(() => {
    if (!allowMutations) {
      setEditingColumnId(null);
      setEditingColumnName('');
      return;
    }
    if (!editingColumnId) return;
    const col = columns.find((c) => c.id === editingColumnId);
    const nextName = editingColumnName.trim() || col?.name || '';
    if (nextName && col && nextName !== col.name) {
      safeUpdateColumnSchema(tableId, col.id, { name: nextName });
    }
    setEditingColumnId(null);
    setEditingColumnName('');
  }, [allowMutations, columns, editingColumnId, editingColumnName, safeUpdateColumnSchema, tableId]);

  const cancelColumnRename = useCallback(() => {
    setEditingColumnId(null);
    setEditingColumnName('');
  }, []);

  const parseClipboardMatrix = useCallback((text: string) => {
    const rawLines = text.replace(/\r/g, '').split('\n');
    while (rawLines.length && rawLines[rawLines.length - 1].trim() === '') rawLines.pop();
    const rows = rawLines.map((line) => line.split('\t'));
    const trimmedRows = rows.map((row) => {
      let end = row.length;
      while (end > 0 && row[end - 1].trim() === '') end -= 1;
      return row.slice(0, Math.max(end, 1));
    });
    const maxCols = trimmedRows.reduce((max, row) => Math.max(max, row.length), 0);
    return trimmedRows.map((row) => {
      const next = row.slice();
      while (next.length < maxCols) next.push('');
      return next;
    });
  }, []);

  const isNumericLike = useCallback((value: string) => /^-?\d+(\.\d+)?$/.test(value.trim()), []);

  const looksLikeHeaderRow = useCallback((row: string[], restRows: string[][]) => {
    if (row.length < 2 || restRows.length === 0) return false;
    const nonEmpty = row.filter((v) => v.trim() !== '');
    if (nonEmpty.length < 2) return false;
    const numericCount = nonEmpty.filter((v) => isNumericLike(v)).length;
    return numericCount / nonEmpty.length <= 0.2;
  }, [isNumericLike]);

  const parseCellValue = useCallback((value: string) => {
    const trimmed = value.trim();
    if (trimmed === '') return '';
    if (isNumericLike(trimmed)) return Number(trimmed);
    return value;
  }, [isNumericLike]);

  const applyPaste = useCallback(
    (startRow: number, startCol: number, text: string) => {
      if (!allowMutations) return;
      const matrix = parseClipboardMatrix(text);
      if (matrix.length === 0 || !table) return;
      onRecordUndo?.();

      const headerDetected = startRow === 0 && looksLikeHeaderRow(matrix[0], matrix.slice(1));
      const headerRow = headerDetected ? matrix[0] : [];
      const rawDataRows = headerDetected ? matrix.slice(1) : matrix;
      const dataRows =
        headerDetected && rawDataRows.length > 0 && rawDataRows[0].every((v) => v.trim() === '')
          ? rawDataRows.slice(1)
          : rawDataRows;
      if (dataRows.length === 0 && headerRow.length === 0) return;

      let dataStartRow = startRow + (headerDetected ? 1 : 0);
      if (headerDetected && startRow === 0 && dataStartRow === 1) {
        const existingFirstRow = table.rowData?.[0];
        const isExistingFirstRowEmpty = existingFirstRow
          ? !Object.values(existingFirstRow.values || {}).some((val) => {
              if (val === null || val === undefined) return false;
              if (typeof val === 'string') return val.trim() !== '';
              return true;
            })
          : false;
        if (isExistingFirstRowEmpty) {
          dataStartRow = 0;
        }
      }
      const requiredCols = startCol + (headerDetected ? headerRow.length : Math.max(...matrix.map((r) => r.length)));
      const requiredRows = dataStartRow + dataRows.length;

      const nextColumns = [...(table.columns || [])];
      const headerRangeEnd = headerDetected ? startCol + headerRow.length : startCol;
      const usedNames = new Set(
        nextColumns
          .filter((_, idx) => idx < startCol || idx >= headerRangeEnd)
          .map((c) => c.name),
      );

      while (nextColumns.length < requiredCols) {
        const headerIndex = nextColumns.length - startCol;
        const headerName =
          headerDetected && headerIndex >= 0 && headerIndex < headerRow.length ? headerRow[headerIndex] : '';
        const name = getUniqueColumnName(headerName || `Column ${nextColumns.length + 1}`, usedNames);
        const base = createColumnSchema(name, 'string');
        nextColumns.push({ ...base, name });
      }

      if (headerDetected) {
        const headerUsedNames = new Set(
          nextColumns
            .filter((_, idx) => idx < startCol || idx >= startCol + headerRow.length)
            .map((c) => c.name),
        );
        headerRow.forEach((raw, idx) => {
          const colIndex = startCol + idx;
          const col = nextColumns[colIndex];
          if (!col) return;
          const base = raw.trim() || `Column ${colIndex + 1}`;
          let nextName = base;
          if (col.name !== base) {
            let i = 2;
            while (headerUsedNames.has(nextName)) {
              nextName = `${base} ${i}`;
              i += 1;
            }
          }
          headerUsedNames.add(nextName);
          nextColumns[colIndex] = { ...col, name: nextName };
        });
      }

      const nextRows = [...(table.rowData || [])];
      while (nextRows.length < requiredRows) {
        nextRows.push({ id: makeRowId(), values: {} });
      }

      const nextCells = { ...(table.cells || {}) };
      dataRows.forEach((rowVals, rOffset) => {
        const rowIndex = dataStartRow + rOffset;
        const row = nextRows[rowIndex];
        if (!row) return;
        const nextValues = { ...row.values };
        rowVals.forEach((val, cOffset) => {
          const colIndex = startCol + cOffset;
          const colId = nextColumns[colIndex]?.id;
          if (!colId) return;
          const parsed = parseCellValue(val);
          nextValues[colId] = parsed;

          const colLetters = columnIndexToLetters(colIndex);
          const cellKey = `${colLetters}${rowIndex + 1}`;
          nextCells[cellKey] = { value: parsed } as any;
        });
        nextRows[rowIndex] = { ...row, values: nextValues };
      });

      safeUpdateData(table.id, () => ({
        columns: nextColumns,
        cols: nextColumns.length,
        rowData: nextRows,
        rows: nextRows.length,
        cells: nextCells,
        version: (table.version || 1) + 1,
      }));
    },
    [
      allowMutations,
      onRecordUndo,
      columnIndexToLetters,
      getUniqueColumnName,
      looksLikeHeaderRow,
      makeRowId,
      parseCellValue,
      parseClipboardMatrix,
      table,
      safeUpdateData,
    ],
  );

  const handleGridPaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('.spreadsheet-cell input') || activeEl?.closest('.column-rename-input')) return;
      const rowIndex = selectedCell?.rowId ? rowIndexById.get(selectedCell.rowId) ?? 0 : 0;
      const colIndex = selectedCell?.colId ? colIndexById.get(selectedCell.colId) ?? 0 : 0;
      const internal = e.clipboardData.getData('application/x-letters-cells');
      if (internal) {
        e.preventDefault();
        try {
          const payload = JSON.parse(internal);
          if (payload && Array.isArray(payload.cells)) {
            void applyClipboardPaste(rowIndex, colIndex, payload);
            return;
          }
        } catch {
          // fall through to text paste
        }
      }
      const text = e.clipboardData.getData('text');
      if (!text) return;
      e.preventDefault();
      void applyPaste(rowIndex, colIndex, text);
    },
    [applyClipboardPaste, applyPaste, colIndexById, rowIndexById, selectedCell?.colId, selectedCell?.rowId],
  );

  const startFillDrag = useCallback(
    (row: number, col: number) => {
      if (!allowMutations) return;
      const bounds = getSelectionBounds();
      fillBaseRef.current =
        bounds ?? { minRow: row, maxRow: row, minCol: col, maxCol: col };
      fillTargetRef.current = { row, col };
      isFillDraggingRef.current = true;
      safeSetIsFillDragging(true);
    },
    [allowMutations, getSelectionBounds, safeSetIsFillDragging],
  );


  const focusRowStart = useCallback(
    (rowId: string) => {
      const colId = getColId(0);
      if (!colId) return;
      const key = `${rowId}:${colId}`;
      setSelectedCell({ rowId, colId });
      setAnchorCell({ rowId, colId });
      setSelectedRange(new Set([key]));
    },
    [getColId],
  );

  const scheduleRowDelete = useCallback(
    (rowId: string, rowIndex: number) => {
      if (!allowMutations) return;
      if (rowCount <= 1) return;
      if (pendingDeleteTimers.current.has(rowId)) return;

      setDeletingRowIds((prev) => {
        const next = new Set(prev);
        next.add(rowId);
        return next;
      });

      const nextRowIdx = Math.max(0, Math.min(rowCount - 2, rowIndex));
      const nextRowId = getRowId(nextRowIdx);
      const nextColId = getColId(0);
      if (nextRowId && nextColId) {
        const key = `${nextRowId}:${nextColId}`;
        setSelectedCell({ rowId: nextRowId, colId: nextColId });
        setAnchorCell({ rowId: nextRowId, colId: nextColId });
        setSelectedRange(new Set([key]));
        setPendingEditValue(undefined);
        setPendingEditKey(key);
      }

      const timer = window.setTimeout(() => {
        safeDeleteRow(tableId, rowId);
        setDeletingRowIds((prev) => {
          const next = new Set(prev);
          next.delete(rowId);
          return next;
        });
        pendingDeleteTimers.current.delete(rowId);
      }, 140);

      pendingDeleteTimers.current.set(rowId, timer);
    },
    [allowMutations, getColId, getRowId, rowCount, safeDeleteRow, tableId],
  );

  useEffect(() => {
    return () => {
      pendingDeleteTimers.current.forEach((timer) => window.clearTimeout(timer));
      pendingDeleteTimers.current.clear();
    };
  }, []);

  let rowBodyHeight = 0;
  for (let r = 0; r < rowCount; r++) rowBodyHeight += getRowHeight(r);
  const enableVerticalScroll = bodyViewportHeight > 0 ? rowBodyHeight > bodyViewportHeight : false;

  let totalWidth = 0;
  for (let c = 0; c < colCount; c++) totalWidth += getColumnWidth(c);

  const startColumnResize = useCallback(
    (col: number, startX: number) => {
      if (!allowMutations) return;
      const startWidth = getColumnWidth(col);
      onRecordUndo?.();

      const onMove = (e: MouseEvent) => {
        const delta = e.clientX - startX;
        const next = Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, startWidth + delta));
        safeSetColumnWidth(col, next);
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [allowMutations, getColumnWidth, onRecordUndo, safeSetColumnWidth],
  );

    const autoFitColumn = useCallback(
      (col: number) => {
        if (!allowMutations) return;
        const fontSize = 14;
        const fontFamily = 'Segoe UI, -apple-system, BlinkMacSystemFont, Arial, sans-serif';
        const padding = 20;

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.font = `${fontSize}px ${fontFamily}`;

      let max = Math.max(
        ctx.measureText(columns[col]?.name || '').width,
        ctx.measureText(columns[col]?.type || '').width,
      );

      for (let r = 0; r < rowCount; r++) {
        const rowId = getRowId(r);
        const colId = getColId(col);
        if (!rowId || !colId) continue;
        const raw = rowsData[r]?.values?.[colId];
        const text = raw === null || raw === undefined ? '' : String(raw);
        if (!text) continue;
        max = Math.max(max, ctx.measureText(text).width);
      }

        const next = Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, Math.ceil(max + padding)));
        const current = getColumnWidth(col);
        if (next > current) {
          onRecordUndo?.();
          safeSetColumnWidth(col, next);
        }
      },
      [allowMutations, columns, rowCount, rowsData, getRowId, getColId, getColumnWidth, onRecordUndo, safeSetColumnWidth],
    );

  const startRowResize = useCallback(
    (row: number, startY: number) => {
      if (!allowMutations) return;
      const startHeight = getRowHeight(row);
      onRecordUndo?.();

      const onMove = (e: MouseEvent) => {
        const delta = e.clientY - startY;
        const next = Math.max(MIN_ROW_HEIGHT, Math.min(MAX_ROW_HEIGHT, startHeight + delta));
        safeSetRowHeight(row, next);
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [allowMutations, getRowHeight, onRecordUndo, safeSetRowHeight],
  );

  const measureWrappedHeight = useCallback((text: string, pxWidth: number, fontSize = 14) => {
    const fontFamily = 'Segoe UI, -apple-system, BlinkMacSystemFont, Arial, sans-serif';
    const paddingX = 12;
    const paddingY = 8;
    const lineHeight = Math.round(fontSize * 1.25);
    const available = Math.max(20, pxWidth - paddingX);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return DEFAULT_ROW_HEIGHT;
    ctx.font = `${fontSize}px ${fontFamily}`;

    const paragraphs = text.split('\n');
    let lines = 1;

    const flushWord = (current: string, nextWord: string): { nextCurrent: string; addedLines: number } => {
      const candidate = current ? `${current} ${nextWord}` : nextWord;
      const width = ctx.measureText(candidate).width;
      if (width <= available) return { nextCurrent: candidate, addedLines: 0 };

      if (!current) {
        let remaining = nextWord;
        let added = 0;
        while (remaining.length > 0) {
          let cut = remaining.length;
          while (cut > 1 && ctx.measureText(remaining.slice(0, cut)).width > available) {
            cut--;
          }
          remaining = remaining.slice(cut);
          if (remaining.length > 0) added++;
        }
        return { nextCurrent: '', addedLines: added };
      }

      return { nextCurrent: nextWord, addedLines: 1 };
    };

    for (let p = 0; p < paragraphs.length; p++) {
      const words = paragraphs[p].split(/\s+/g).filter(Boolean);
      let current = '';
      for (const word of words) {
        const { nextCurrent, addedLines } = flushWord(current, word);
        lines += addedLines;
        current = nextCurrent;
      }
      if (p < paragraphs.length - 1) lines++;
    }

    const required = lines * lineHeight + paddingY;
    return Math.max(DEFAULT_ROW_HEIGHT, Math.min(MAX_ROW_HEIGHT, required));
  }, []);

  const autoFitRow = useCallback(
    (row: number) => {
      if (!allowMutations) return;
      let maxHeight = DEFAULT_ROW_HEIGHT;
      for (let c = 0; c < colCount; c++) {
        const colId = getColId(c);
        if (!colId) continue;
        const value = rowsData[row]?.values?.[colId];
        const text = value === null || value === undefined ? '' : String(value);
        if (!text) continue;
        const hasNewline = text.includes('\n');
        if (!hasNewline) continue;
        maxHeight = Math.max(maxHeight, measureWrappedHeight(text, getColumnWidth(c), 14));
      }
      const current = getRowHeight(row);
      if (maxHeight > current) {
        onRecordUndo?.();
        safeSetRowHeight(row, maxHeight);
      }
    },
    [allowMutations, colCount, getColId, rowsData, measureWrappedHeight, getColumnWidth, getRowHeight, onRecordUndo, safeSetRowHeight],
  );

  // Inferred column types (system-owned) with confidence and deviation warnings
  type InferredType = 'number' | 'percentage' | 'date' | 'boolean' | 'text' | 'mixed' | 'unknown';

  const isValidDateParts = (year: number, month: number, day: number) => {
    if (month < 1 || month > 12) return false;
    if (day < 1 || day > 31) return false;
    const fullYear = year < 100 ? 2000 + year : year;
    const daysInMonth = new Date(fullYear, month, 0).getDate();
    return day <= daysInMonth;
  };

  const getSlashDateStatus = (raw: string) => {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw);
    if (!match) return { isValid: false, isAmbiguous: false };
    const part1 = Number(match[1]);
    const part2 = Number(match[2]);
    const year = Number(match[3]);
    if (!Number.isFinite(part1) || !Number.isFinite(part2) || !Number.isFinite(year)) {
      return { isValid: false, isAmbiguous: false };
    }
    const ddMmValid = isValidDateParts(year, part2, part1);
    const mmDdValid = isValidDateParts(year, part1, part2);
    return { isValid: ddMmValid || mmDdValid, isAmbiguous: ddMmValid && mmDdValid };
  };

  const isDateLikeValue = (raw: string) => {
    const slashStatus = getSlashDateStatus(raw);
    if (slashStatus.isValid) return true;
    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const isoDateTime = /^\d{4}-\d{2}-\d{2}[tT ]\d{2}:\d{2}(:\d{2})?(\.\d+)?([zZ]|[+-]\d{2}:\d{2})?$/.test(raw);
    if (!isoDate && !isoDateTime) return false;
    const d = new Date(raw);
    return !Number.isNaN(d.getTime());
  };

  const classifyValue = (val: any): InferredType | 'empty' => {
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) return 'empty';
    if (typeof val === 'number' && Number.isFinite(val)) return 'number';
    if (typeof val === 'boolean') return 'boolean';
    const str = String(val).trim();
    if (str === '') return 'empty';
    if (str.includes('%')) return 'percentage';
    // number-like
    const num = Number(str);
    if (!Number.isNaN(num) && Number.isFinite(num)) return 'number';
    // boolean-like
    if (['true', 'false', 'yes', 'no', '0', '1'].includes(str.toLowerCase())) return 'boolean';
    // date-like
    if (isDateLikeValue(str)) return 'date';
    return 'text';
  };

  const inferredTypes = useMemo(() => {
    const map = new Map<string, { type: InferredType; confidence: number }>();
    columns.forEach((col) => {
      const colId = col.id;
      const counts: Record<InferredType, number> = { number: 0, percentage: 0, date: 0, boolean: 0, text: 0, mixed: 0, unknown: 0 };
      let total = 0;
      let datePatternTotal = 0;
      let datePatternMatches = 0;
      rowsData.forEach((row) => {
        const v = row.values?.[colId];
        const cls = classifyValue(v);
        if (cls === 'empty') return;
        total += 1;
        counts[cls as InferredType] = (counts[cls as InferredType] || 0) + 1;
        const raw = String(v ?? '').trim();
        if (raw !== '') {
          datePatternTotal += 1;
          if (isDateLikeValue(raw)) {
            datePatternMatches += 1;
          }
        }
      });
      if (total === 0) {
        map.set(colId, { type: 'unknown', confidence: 0 });
        return;
      }
      // pick majority, require >60% to avoid flip from single outlier
      const entries = Object.entries(counts) as [InferredType, number][];
      entries.sort((a, b) => b[1] - a[1]);
      const [bestType, bestCount] = entries[0];
      const confidence = bestCount / total;
      let type: InferredType = confidence >= 0.6 ? bestType : 'mixed';
      let finalConfidence = confidence;
      if (datePatternTotal > 0) {
        const patternRatio = datePatternMatches / datePatternTotal;
        if (patternRatio >= 0.6) {
          type = 'date';
          finalConfidence = patternRatio;
        }
      }
      map.set(colId, { type, confidence: finalConfidence });
    });
    return map;
  }, [columns, rowsData]);

  const validationWarnings = useMemo(() => new Map<string, string[]>(), []);

  return (
    <div
      className="spreadsheet-grid-wrapper"
      ref={horizontalScrollRef}
      style={{
        width: "100%",
        height: "100%",
        overflowX: "auto",
        overflowY: "hidden",
        background: "#fff",
        position: "relative",
      }}
    >
      <div
        style={{
          width: `${totalWidth + HEADER_WIDTH}px`,
          minWidth: `${totalWidth + HEADER_WIDTH}px`,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header row (corner + column headers) */}
        <div
          className="spreadsheet-grid-header"
          style={{
            height: headerHeight + LETTER_HEADER_HEIGHT,
            display: "flex",
            flexDirection: "column",
            alignItems: "stretch",
          }}
        >
          <div style={{ display: "flex", alignItems: "stretch", height: LETTER_HEADER_HEIGHT }}>
            <div
              className="spreadsheet-corner-cell"
              style={{
                position: "sticky",
                left: 0,
                width: HEADER_WIDTH,
                height: LETTER_HEADER_HEIGHT,
                backgroundColor: "#f3f4f6",
                border: "1px solid #e5e7eb",
                borderRight: "2px solid #d1d5db",
                flex: "0 0 auto",
                zIndex: 40,
              }}
            />
            <div style={{ display: "flex", alignItems: "stretch" }}>
              {Array.from({ length: colCount }).map((_, idx) => {
                const col = idx;
                const colId = getColId(col);
                const isSelected = !!colId && selectedColumnIdSet.has(colId);
                return (
                  <div
                    key={`letter-${col}`}
                    role="columnheader"
                    aria-label={`Column ${colToLetter(col)}`}
                    onMouseDown={(e) => handleColumnHeaderMouseDown(col, e)}
                    style={{
                      width: getColumnWidth(col),
                      height: LETTER_HEADER_HEIGHT,
                      minWidth: getColumnWidth(col),
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 600,
                      fontSize: 11,
                      backgroundColor: isSelected ? "#eef2ff" : "#f3f4f6",
                      border: "1px solid #e5e7eb",
                      borderBottom: "1px solid #e5e7eb",
                      userSelect: "none",
                      boxSizing: "border-box",
                      color: "#374151",
                    }}
                  >
                    {colToLetter(col)}
                  </div>
                );
              })}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "stretch", height: headerHeight }}>
            <div
              className="spreadsheet-corner-cell"
              style={{
                position: "sticky",
                left: 0,
                width: HEADER_WIDTH,
                height: headerHeight,
                backgroundColor: "#f9fafb",
                border: "1px solid #e5e7eb",
                borderRight: "2px solid #d1d5db",
                borderBottom: "2px solid #d1d5db",
                flex: "0 0 auto",
                zIndex: 40,
              }}
            />
            <div style={{ display: "flex", alignItems: "stretch" }}>
              {Array.from({ length: colCount }).map((_, idx) => {
                const col = idx;
                const colId = getColId(col);
                const colSchema = columns[col] as ColumnSchema | undefined;
                const colName = colSchema?.name || `Col ${col + 1}`;
                const inferred = colSchema ? inferredTypes.get(colSchema.id) : undefined;
                const hoverLabel =
                  inferred && inferred.type !== 'unknown'
                    ? `Mostly: ${inferred.type} (conf ${(inferred.confidence * 100).toFixed(0)}%)`
                    : 'Type will be inferred';
                const isEditing = !!colId && editingColumnId === colId;
                const isSelected = !!colId && selectedColumnIdSet.has(colId);
                const headerColor = colId ? columnHeaderColors[colId] : undefined;

                return (
                    <div
                      key={colId || col}
                      className={`spreadsheet-column-header${isSelected ? ' is-selected' : ''}${isEditing ? ' is-editing' : ''}`}
                      data-column-id={colId ?? undefined}
                      data-column-index={col}
                      tabIndex={-1}
                      onMouseDown={(e) => handleColumnHeaderMouseDown(col, e)}
                      onClick={(e) => {
                        if (colId) {
                          if (e.detail >= 2) {
                          startColumnRename(colId, colName);
                        }
                      }
                    }}
                    onFocus={() => {
                      setColumnSelectionRange(col, col);
                      columnSelectionAnchorRef.current = col;
                    }}
                    style={{
                      width: getColumnWidth(col),
                      height: headerHeight,
                      minWidth: getColumnWidth(col),
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      fontWeight: 600,
                      fontSize: 12,
                      backgroundColor: headerColor ?? undefined,
                      border: "1px solid #e5e7eb",
                      borderBottom: "2px solid #d1d5db",
                      cursor: "default",
                      userSelect: "none",
                      position: "relative",
                      padding: '6px 24px 6px 8px',
                      boxSizing: 'border-box',
                      overflow: "hidden",
                    }}
                  >
                    {isEditing ? (
                      <input
                        className="column-rename-input"
                        value={editingColumnName}
                        onChange={(e) => setEditingColumnName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitColumnRename();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelColumnRename();
                          }
                        }}
                        onBlur={commitColumnRename}
                        autoFocus
                        tabIndex={-1}
                      />
                    ) : (
                      <span className="column-title">{colName}</span>
                    )}
                    <span className="column-hint" aria-hidden="true">
                      {hoverLabel}
                    </span>
                    <div
                      className="spreadsheet-col-resize-handle"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        startColumnResize(col, e.clientX);
                      }}
                      onDoubleClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        autoFitColumn(col);
                      }}
                      title="Drag to resize. Double-click to auto-fit."
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div
            className="spreadsheet-header-resize-handle"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHeaderResize(e.clientY);
            }}
          />
        </div>
        <div
          className="spreadsheet-grid-vertical-scroll"
          ref={gridRef}
          tabIndex={0}
          onFocus={ensureSelection}
          onCopy={(e) => {
            const payload = captureClipboard();
            if (!payload) return;
            clipboardRef.current = payload;
            const textRows = payload.cells.map((row) =>
              row
                .map((cell) => {
                  if (cell.formula) return cell.formula;
                  const val = cell.value ?? '';
                  return typeof val === 'string' ? val : String(val);
                })
                .join('\t'),
            );
            e.clipboardData.setData('text/plain', textRows.join('\n'));
            e.clipboardData.setData('application/x-letters-cells', JSON.stringify(payload));
            e.preventDefault();
          }}
            onMouseDown={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('.qs-chart-overlay')) return;
              if (!target.closest('.spreadsheet-cell input') && gridRef.current) {
                gridRef.current.focus();
              }
              clearColumnSelection();
            onBackgroundPointerDown?.();
          }}
          onKeyDown={handleGridKeyDown}
          onPaste={handleGridPaste}
          style={{
            width: "100%",
            flex: "1 1 auto",
            minHeight: 0,
            overflowY: enableVerticalScroll ? "auto" : "hidden",
            overflowX: "hidden",
          }}
        >
        <div
          className="spreadsheet-grid"
          style={{
            position: "relative",
            width: "100%",
          }}
        >
          <div
            style={{
              width: "100%",
              height: `${rowBodyHeight}px`,
              position: "relative",
            }}
          >
            {chartObjects?.map((ch) => (
              <QuantumSheetChartObject
                key={ch.id}
                placement={ch}
                isSelected={selectedChartId === ch.id}
                onSelect={(id) => onSelectChart?.(id)}
                onChange={(next) => onChangeChart?.(next)}
                onCommit={(next) => onCommitChart?.(next)}
                onDelete={(id) => onDeleteChart?.(id)}
                chartConfig={getChartConfig?.(ch.chartId)}
                onUpdateChart={onUpdateChart}
              />
            ))}

            {/* Rows */}
            <div
              style={{
                paddingTop: `${Array.from({ length: visibleRange.startRow }).reduce(
                  (acc, _, r) => acc + getRowHeight(r),
                  0,
                )}px`,
              }}
            >
              {Array.from({ length: Math.max(0, visibleRange.endRow - visibleRange.startRow + 1) }).map((_, idx) => {
                const row = visibleRange.startRow + idx;
                const rowId = getRowId(row);
                const rowKey = rowId || `row-${row}`;
                const rowActive = !!rowId && selectedRowIds.has(rowId);

                return (
                    <div
                      key={rowKey}
                      className={`spreadsheet-row${recentRowId === rowId ? ' row-enter' : ''}${rowId && deletingRowIds.has(rowId) ? ' row-leave' : ''}${rowActive ? ' is-active' : ''}`}
                      style={{ display: "flex" }}
                    >
                      {/* Row Header */}
                    <div
                      className={`spreadsheet-row-header${headerRowEnabled && row === 0 ? ' is-header-row' : ''}`}
                      onMouseDown={(e) => handleRowHeaderMouseDown(row, e)}
                      style={{
                          position: "sticky",
                          left: 0,
                          width: HEADER_WIDTH,
                          height: getRowHeight(row),
                          minWidth: HEADER_WIDTH,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 600,
                          fontSize: 12,
                          backgroundColor: "#f9fafb",
                          border: "1px solid #e5e7eb",
                          borderRight: "2px solid #d1d5db",
                          cursor: "pointer",
                          userSelect: "none",
                          zIndex: 10,
                          boxSizing: "border-box",
                          position: "sticky",
                          overflow: "visible",
                        }}
                      >
                        {row + 1}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!allowMutations) return;
                            if (rowId) {
                              scheduleRowDelete(rowId, row);
                            }
                          }}
                          className="row-delete-btn"
                          tabIndex={-1}
                          disabled={!allowMutations}
                          onMouseDown={(e) => {
                            e.preventDefault();
                          }}
                          title="Delete row"
                        >
                          ✕
                        </button>
                        <div
                          className="spreadsheet-row-resize-handle"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            startRowResize(row, e.clientY);
                          }}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            autoFitRow(row);
                          }}
                          title="Drag to resize. Double-click to auto-fit."
                        />
                      </div>

                    {/* Cells */}
                    {Array.from({ length: colCount }).map((_, idx) => {
                      const col = idx;
                      const colId = getColId(col);
                      if (!rowId || !colId) return null;
                      const isColumnSelected = selectedColumnIdSet.has(colId);
                      const mergeInfo = getMergeInfo(row, col);
                      const isMergedHidden = !!mergeInfo && !mergeInfo.isAnchor;
                      const isHeaderRow = headerRowEnabled && row === 0;
                      let mergedWidth: number | undefined;
                      let mergedHeight: number | undefined;
                      if (mergeInfo && mergeInfo.isAnchor) {
                        mergedWidth = Array.from({ length: mergeInfo.range.endCol - mergeInfo.range.startCol + 1 }).reduce(
                          (acc, _, cIdx) => acc + getColumnWidth(mergeInfo.range.startCol + cIdx),
                          0,
                        );
                        mergedHeight = Array.from({ length: mergeInfo.range.endRow - mergeInfo.range.startRow + 1 }).reduce(
                          (acc, _, rIdx) => acc + getRowHeight(mergeInfo.range.startRow + rIdx),
                          0,
                        );
                      }

                      return (
                        <div
                          key={`${rowId}:${colId}`}
                          onMouseDown={isMergedHidden ? undefined : (e) => handleMouseDown(row, col, e)}
                          onMouseEnter={isMergedHidden ? undefined : (e) => handleMouseMove(row, col, e)}
                          onContextMenu={isMergedHidden ? undefined : (e) => handleContextMenu(e, row, col)}
                          style={isMergedHidden ? { pointerEvents: 'none' } : undefined}
                        >
                          <SpreadsheetCell
                            rowId={rowId}
                            colId={colId}
                            width={getColumnWidth(col)}
                            height={getRowHeight(row)}
                            value={rowsData[row]?.values?.[colId]}
                            onChange={(val) => {
                              if (!allowMutations) return;
                              onRecordUndo?.();
                              safeUpdateCellValue(tableId, rowId, colId, val);
                              onCellChange?.(row, col, val);
                              // implicit row creation when editing last row with non-empty
                              if (val !== '' && row === rowCount - 1) {
                                void ensureRow(row + 1);
                              }
                            }}
                            isSelected={
                              !isMergedHidden &&
                              (selectedRange.has(`${rowId}:${colId}`) || isColumnSelected)
                            }
                            isActive={selectedCell?.rowId === rowId && selectedCell?.colId === colId}
                            warnings={validationWarnings.get(`${rowId}:${colId}`)}
                            shouldEdit={pendingEditKey === `${rowId}:${colId}`}
                            editInitialValue={pendingEditKey === `${rowId}:${colId}` ? pendingEditValue : undefined}
                            onEditingStarted={() => {
                              setPendingEditKey(null);
                              setPendingEditValue(undefined);
                            }}
                            onFormulaCommit={() => {
                              if (formulaTargetCell === `${rowId}:${colId}`) {
                                setIsFormulaMode(false);
                                setFormulaTargetCell(null);
                                setRawFormulaString('');
                                setFormulaRangeText(null);
                              }
                            }}
                            isFormulaTarget={formulaTargetCell === `${rowId}:${colId}`}
                            formulaRangeText={formulaTargetCell === `${rowId}:${colId}` ? formulaRangeText : null}
                            rawFormulaString={formulaTargetCell === `${rowId}:${colId}` ? rawFormulaString : null}
                            isFormulaMode={isFormulaMode}
                            onFormulaInputChange={(nextValue) => {
                              handleFormulaInputChange(`${rowId}:${colId}`, nextValue);
                            }}
                            onCommitNavigate={(nextRow, nextCol) => {
                              void navigateToCell(nextRow, nextCol, false);
                            }}
                            onFormulaCancel={() => {
                              if (formulaTargetCell === `${rowId}:${colId}`) {
                                setIsFormulaMode(false);
                                setFormulaTargetCell(null);
                                setRawFormulaString('');
                                setFormulaRangeText(null);
                              }
                            }}
                            onPasteRange={(startRow, startCol, text) => {
                              void applyPaste(startRow, startCol, text);
                            }}
                            onFillHandleMouseDown={(startRow, startCol) => {
                              startFillDrag(startRow, startCol);
                            }}
                            showFillHandle={
                              !isMergedHidden && allowMutations && (() => {
                              const bounds = getSelectionBounds();
                              if (!bounds) return selectedRange.has(`${rowId}:${colId}`) && isActive;
                              return row === bounds.maxRow && col === bounds.maxCol;
                            })()
                            }
                            rowIndex={row}
                            colIndex={col}
                            definedColumnCount={colCount}
                            isMergedHidden={isMergedHidden}
                            isMergeAnchor={!!mergeInfo?.isAnchor}
                            isHeaderRow={isHeaderRow}
                            mergedWidth={mergedWidth}
                            mergedHeight={mergedHeight}
                            isLocked={isLocked}
                          />
                        </div>
                      );
                    })}
                    </div>
                );
              })}
            </div>
          </div>
          <div className="spreadsheet-row add-row-inline" style={{ display: 'flex' }}>
            <div className="spreadsheet-row-header add-row-gutter">
                <button
                  type="button"
                  className="add-row-btn"
                  disabled={!allowMutations}
                  onClick={async () => {
                    if (!allowMutations) return;
                    onRecordUndo?.();
                    const id = await safeAddRow(tableId);
                    setRecentRowId(id);
                    focusRowStart(id);
                  }}
                aria-label="Add row"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
              >
                + Add row
              </button>
            </div>
            <div className="add-row-fill" />
          </div>
        </div>
      </div>
    </div>
</div>
  );
};


