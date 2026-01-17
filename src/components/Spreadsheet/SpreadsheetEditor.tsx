// SpreadsheetEditor.tsx - DataStore-backed QuantumSheet entry point (schema-first)

import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  rectIntersection,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { SpreadsheetGrid } from './SpreadsheetGrid';
import './SpreadsheetEditor.css';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { useEditorStore } from '../../stores/editorStore';
import { useSpreadsheetStore, type CellFormat, type MergeRange } from '../../stores/spreadsheetStore';
import { QuantumSelectionPalette } from './QuantumSelectionPalette';
import type { SheetChartPlacement } from './QuantumSheetChartObject';
import { SpreadsheetInsights } from './SpreadsheetInsights';

interface SpreadsheetEditorProps {
  documentId: string;
}

interface SheetMeta {
  id: string;
  name: string;
  tableId: string;
}

interface SpreadsheetDocState {
  sheets: SheetMeta[];
  activeSheetId: string;
  chartsBySheet?: Record<string, SheetChartPlacement[]>;
}

export const SpreadsheetEditor: React.FC<SpreadsheetEditorProps> = ({ documentId }) => {
  const createTableData = useDataStoreStore((s) => s.createTableData);
  const getAllTables = useDataStoreStore((s) => s.getAllTables);
  const initDataStore = useDataStoreStore((s) => s.initDataStore);
  const dataStore = useDataStoreStore((s) => s.dataStore);
  const getTable = useDataStoreStore((s) => s.getTable);
  const deleteTable = useDataStoreStore((s) => s.deleteTable);
  const updateTableName = useDataStoreStore((s) => s.updateTableName);
  const updateData = useDataStoreStore((s) => s.updateData);

  const getChart = useDataStoreStore((s) => s.getChart);
  const updateChart = useDataStoreStore((s) => s.updateChart);
  const activeDoc = useEditorStore((s) => s.getActiveDocument());
  const updateDocument = useEditorStore((s) => s.updateDocument);
  const setSpreadsheetActiveSheetId = useSpreadsheetStore((s) => s.setActiveSheetId);

  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [uiActiveSheetId, setUiActiveSheetId] = useState<string | null>(null);
  const [chartsBySheet, setChartsBySheet] = useState<Record<string, SheetChartPlacement[]>>({});
  const [selectedChartId, setSelectedChartId] = useState<string | null>(null);
  const [mode, setMode] = useState<'data' | 'insights'>('data');
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [editingSheetName, setEditingSheetName] = useState('');
  const [editingSheetOriginalName, setEditingSheetOriginalName] = useState('');
  const [openSheetMenuId, setOpenSheetMenuId] = useState<string | null>(null);
  const [sheetMenuPosition, setSheetMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [headerHeightsBySheet, setHeaderHeightsBySheet] = useState<Record<string, number>>({});
  const lastContentRef = useRef<string | null>(null);
  const sheetListRef = useRef<HTMLDivElement | null>(null);
  const sheetCellsRef = useRef<Map<string, Map<string, any>>>(new Map());
  const sheetDepsRef = useRef<Map<string, Map<string, Set<string>>>>(new Map());
  const sheetRevDepsRef = useRef<Map<string, Map<string, Set<string>>>>(new Map());
  const sheetFormatsRef = useRef<Map<string, Map<string, CellFormat>>>(new Map());
  const sheetMergesRef = useRef<Map<string, Map<string, MergeRange>>>(new Map());
  const sheetMergeMapRef = useRef<Map<string, Map<string, string>>>(new Map());
  const sheetColumnWidthsRef = useRef<Map<string, Map<number, number>>>(new Map());
  const sheetRowHeightsRef = useRef<Map<string, Map<number, number>>>(new Map());
  const sheetHeaderRowRef = useRef<Map<string, boolean>>(new Map());
  const prevActiveSheetRef = useRef<string | null>(null);
  const undoStacksRef = useRef<Map<string, { undo: any[]; redo: any[] }>>(new Map());
  const isRestoringRef = useRef(false);
  const sheetViewStateRef = useRef<
    Map<string, { cellId: string | null; scroll: { top: number; left: number } | null }>
  >(new Map());

  const cloneCells = useCallback((cells: Map<string, any>) => {
    return new Map(
      Array.from(cells.entries()).map(([key, value]) => [
        key,
        {
          ...value,
          style: value?.style ? { ...value.style } : undefined,
        },
      ]),
    );
  }, []);

  const cloneFormats = useCallback((formats: Map<string, CellFormat>) => {
    return new Map(
      Array.from(formats.entries()).map(([key, value]) => [
        key,
        {
          ...value,
          numberFormat: value.numberFormat ? { ...value.numberFormat } : undefined,
        },
      ]),
    );
  }, []);

  const cloneMergeRanges = useCallback((ranges: Map<string, MergeRange>) => {
    return new Map(
      Array.from(ranges.entries()).map(([key, value]) => [key, { ...value }]),
    );
  }, []);

  const cloneSizeMap = useCallback((sizes: Map<number, number>) => {
    return new Map(Array.from(sizes.entries()).map(([key, value]) => [key, value]));
  }, []);

  const cloneDeps = useCallback((deps: Map<string, Set<string>>) => {
    return new Map(
      Array.from(deps.entries()).map(([key, value]) => [key, new Set(value)]),
    );
  }, []);

  useEffect(() => {
    if (!dataStore) initDataStore(documentId);
  }, [dataStore, documentId, initDataStore]);

  const generateSheetId = () =>
    `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const generateRowId = () =>
    `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const getUniqueSheetName = (baseName: string) => {
    const trimmed = baseName.trim() || 'Sheet';
    const existing = new Set(sheets.map((sheet) => sheet.name));
    if (!existing.has(trimmed)) return trimmed;
    let idx = 2;
    while (existing.has(`${trimmed} ${idx}`)) idx += 1;
    return `${trimmed} ${idx}`;
  };

  const persistDocState = (next: SpreadsheetDocState) => {
    if (!activeDoc || activeDoc.type !== 'spreadsheet' || activeDoc.id !== documentId) return;
    const nextContent = JSON.stringify(next);
    lastContentRef.current = nextContent;
    if (activeDoc.content !== nextContent) {
      updateDocument(documentId, nextContent);
    }
  };

  const normalizeDocState = (raw: any): SpreadsheetDocState => {
    const rawSheets = Array.isArray(raw?.sheets) ? raw.sheets : [];
    const nextSheets: SheetMeta[] = rawSheets.map((sheet: any, index: number) => {
      const name = typeof sheet?.name === 'string' && sheet.name.trim() !== '' ? sheet.name : `Sheet ${index + 1}`;
      let tableId = typeof sheet?.tableId === 'string' ? sheet.tableId : '';
      if (!tableId || !getTable(tableId)) {
        const table = createTableData(`Sheet_${documentId}_${name}`, 0, 0);
        tableId = table.id;
      }
      return {
        id: typeof sheet?.id === 'string' ? sheet.id : generateSheetId(),
        name,
        tableId,
      };
    });

    if (nextSheets.length === 0) {
      const legacy = getAllTables().find((t) => t.name === `Sheet_${documentId}`);
      const table = legacy || createTableData(`Sheet_${documentId}_Sheet 1`, 0, 0);
      const sheetId = generateSheetId();
      nextSheets.push({ id: sheetId, name: 'Sheet 1', tableId: table.id });
    }

    let nextActiveSheetId =
      typeof raw?.activeSheetId === 'string'
        ? raw.activeSheetId
        : nextSheets[0].id;
    if (!nextSheets.some((sheet) => sheet.id === nextActiveSheetId)) {
      nextActiveSheetId = nextSheets[0].id;
    }

    let nextChartsBySheet: Record<string, SheetChartPlacement[]> = {};
    if (raw?.chartsBySheet && typeof raw.chartsBySheet === 'object') {
      nextChartsBySheet = { ...(raw.chartsBySheet as Record<string, SheetChartPlacement[]>) };
    }
    if (!Object.keys(nextChartsBySheet).length && Array.isArray(raw?.charts)) {
      nextChartsBySheet[nextActiveSheetId] = raw.charts as SheetChartPlacement[];
    }
    nextSheets.forEach((sheet) => {
      if (!nextChartsBySheet[sheet.id]) nextChartsBySheet[sheet.id] = [];
    });

    return { sheets: nextSheets, activeSheetId: nextActiveSheetId, chartsBySheet: nextChartsBySheet };
  };

  // Load sheet metadata + charts from document content JSON
  useEffect(() => {
    if (!activeDoc || activeDoc.type !== 'spreadsheet' || activeDoc.id !== documentId) return;
    if (!dataStore) return;
    if (activeDoc.content === lastContentRef.current) return;
    let parsed: any = {};
    try {
      parsed = JSON.parse(activeDoc.content || '{}');
    } catch {
      parsed = {};
    }
    const normalized = normalizeDocState(parsed);
    const serialized = JSON.stringify(normalized);
    lastContentRef.current = serialized;
    setSheets(normalized.sheets);
    setActiveSheetId(normalized.activeSheetId);
    setUiActiveSheetId(normalized.activeSheetId);
    setChartsBySheet(normalized.chartsBySheet || {});
    if (activeDoc.content !== serialized) {
      updateDocument(documentId, serialized);
    }
  }, [activeDoc?.id, activeDoc?.type, activeDoc?.content, dataStore, documentId, getAllTables, getTable, createTableData, updateDocument]);

  useEffect(() => {
    setSpreadsheetActiveSheetId(activeSheetId);
  }, [activeSheetId, setSpreadsheetActiveSheetId]);

  useEffect(() => {
    const store = useSpreadsheetStore.getState();
    const prevSheetId = prevActiveSheetRef.current;
    if (prevSheetId) {
      sheetCellsRef.current.set(prevSheetId, cloneCells(store.cells));
      sheetDepsRef.current.set(prevSheetId, cloneDeps(store.formulaDeps));
      sheetRevDepsRef.current.set(prevSheetId, cloneDeps(store.formulaRevDeps));
      sheetFormatsRef.current.set(prevSheetId, cloneFormats(store.cellFormats));
      sheetMergesRef.current.set(prevSheetId, cloneMergeRanges(store.mergedCells));
      sheetMergeMapRef.current.set(prevSheetId, new Map(store.cellMergeMap));
      sheetColumnWidthsRef.current.set(prevSheetId, cloneSizeMap(store.columnWidths));
      sheetRowHeightsRef.current.set(prevSheetId, cloneSizeMap(store.rowHeights));
      sheetHeaderRowRef.current.set(prevSheetId, store.headerRowEnabled);
    }
    if (activeSheetId) {
      const nextCells = sheetCellsRef.current.get(activeSheetId) || new Map();
      const nextDeps = sheetDepsRef.current.get(activeSheetId) || new Map();
      const nextRevDeps = sheetRevDepsRef.current.get(activeSheetId) || new Map();
      const nextFormats = sheetFormatsRef.current.get(activeSheetId) || new Map();
      const nextMerges = sheetMergesRef.current.get(activeSheetId) || new Map();
      const nextMergeMap = sheetMergeMapRef.current.get(activeSheetId) || new Map();
      const nextColumnWidths = sheetColumnWidthsRef.current.get(activeSheetId) || new Map();
      const nextRowHeights = sheetRowHeightsRef.current.get(activeSheetId) || new Map();
      const nextHeader = sheetHeaderRowRef.current.get(activeSheetId) || false;
      useSpreadsheetStore.setState((state) => ({
        cells: cloneCells(nextCells),
        formulaDeps: cloneDeps(nextDeps),
        formulaRevDeps: cloneDeps(nextRevDeps),
        cellFormats: cloneFormats(nextFormats),
        mergedCells: cloneMergeRanges(nextMerges),
        cellMergeMap: new Map(nextMergeMap),
        columnWidths: cloneSizeMap(nextColumnWidths),
        rowHeights: cloneSizeMap(nextRowHeights),
        headerRowEnabled: nextHeader,
        dataVersion: state.dataVersion + 1,
      }));
      useSpreadsheetStore.getState().recalculateAll();
    } else {
      useSpreadsheetStore.setState((state) => ({
        cells: new Map(),
        formulaDeps: new Map(),
        formulaRevDeps: new Map(),
        cellFormats: new Map(),
        mergedCells: new Map(),
        cellMergeMap: new Map(),
        columnWidths: new Map(),
        rowHeights: new Map(),
        headerRowEnabled: false,
        dataVersion: state.dataVersion + 1,
      }));
    }
    prevActiveSheetRef.current = activeSheetId;
  }, [activeSheetId, cloneCells, cloneDeps, cloneFormats, cloneMergeRanges, cloneSizeMap]);

  const persistCharts = (next: SheetChartPlacement[]) => {
    if (!activeSheetId) return;
    const nextChartsBySheet = { ...chartsBySheet, [activeSheetId]: next };
    setChartsBySheet(nextChartsBySheet);
    persistDocState({
      sheets,
      activeSheetId,
      chartsBySheet: nextChartsBySheet,
    });
  };

  const uiActiveSheet = useMemo(
    () => sheets.find((sheet) => sheet.id === uiActiveSheetId) || sheets[0] || null,
    [uiActiveSheetId, sheets],
  );
  const dataActiveSheet = useMemo(
    () => sheets.find((sheet) => sheet.id === activeSheetId) || sheets[0] || null,
    [activeSheetId, sheets],
  );
  const activeTableId = dataActiveSheet?.tableId || null;
  const table = useMemo(
    () => (activeTableId ? (dataStore?.tables?.[activeTableId] ?? null) : null),
    [dataStore, activeTableId],
  );
  const activeCharts = useMemo(
    () => (dataActiveSheet?.id ? chartsBySheet[dataActiveSheet.id] || [] : []),
    [dataActiveSheet?.id, chartsBySheet],
  );
  const activeHeaderHeight = activeSheetId ? headerHeightsBySheet[activeSheetId] : undefined;

  const captureSnapshot = useCallback(() => {
    if (!activeSheetId || !activeTableId) return null;
    const tableSnapshot = getTable(activeTableId);
    if (!tableSnapshot) return null;
    const store = useSpreadsheetStore.getState();
    return {
      sheetId: activeSheetId,
      tableId: activeTableId,
      table: {
        columns: (tableSnapshot.columns || []).map((col) => ({ ...col })),
        rowData: (tableSnapshot.rowData || []).map((row) => ({
          ...row,
          values: { ...(row.values || {}) },
        })),
        rows: tableSnapshot.rows,
        cols: tableSnapshot.cols,
        cells: { ...(tableSnapshot.cells || {}) },
        version: tableSnapshot.version,
      },
      spreadsheet: {
        cells: cloneCells(store.cells),
        formulaDeps: cloneDeps(store.formulaDeps),
        formulaRevDeps: cloneDeps(store.formulaRevDeps),
        cellFormats: cloneFormats(store.cellFormats),
        mergedCells: cloneMergeRanges(store.mergedCells),
        cellMergeMap: new Map(store.cellMergeMap),
        columnWidths: cloneSizeMap(store.columnWidths),
        rowHeights: cloneSizeMap(store.rowHeights),
        headerRowEnabled: store.headerRowEnabled,
        dataVersion: store.dataVersion,
      },
    };
  }, [activeSheetId, activeTableId, cloneCells, cloneDeps, cloneFormats, cloneMergeRanges, cloneSizeMap, getTable]);

  const applySnapshot = useCallback(
    (snapshot: any) => {
      if (!snapshot) return;
      isRestoringRef.current = true;
      updateData(snapshot.tableId, () => ({
        columns: snapshot.table.columns,
        rowData: snapshot.table.rowData,
        rows: snapshot.table.rows,
        cols: snapshot.table.cols,
        cells: snapshot.table.cells,
        version: snapshot.table.version,
      }));
      useSpreadsheetStore.setState(() => ({
        cells: cloneCells(snapshot.spreadsheet.cells),
        formulaDeps: cloneDeps(snapshot.spreadsheet.formulaDeps),
        formulaRevDeps: cloneDeps(snapshot.spreadsheet.formulaRevDeps),
        cellFormats: cloneFormats(snapshot.spreadsheet.cellFormats),
        mergedCells: cloneMergeRanges(snapshot.spreadsheet.mergedCells),
        cellMergeMap: new Map(snapshot.spreadsheet.cellMergeMap),
        columnWidths: cloneSizeMap(snapshot.spreadsheet.columnWidths),
        rowHeights: cloneSizeMap(snapshot.spreadsheet.rowHeights),
        headerRowEnabled: snapshot.spreadsheet.headerRowEnabled,
        dataVersion: snapshot.spreadsheet.dataVersion,
      }));
      sheetCellsRef.current.set(snapshot.sheetId, cloneCells(snapshot.spreadsheet.cells));
      sheetDepsRef.current.set(snapshot.sheetId, cloneDeps(snapshot.spreadsheet.formulaDeps));
      sheetRevDepsRef.current.set(snapshot.sheetId, cloneDeps(snapshot.spreadsheet.formulaRevDeps));
      sheetFormatsRef.current.set(snapshot.sheetId, cloneFormats(snapshot.spreadsheet.cellFormats));
      sheetMergesRef.current.set(snapshot.sheetId, cloneMergeRanges(snapshot.spreadsheet.mergedCells));
      sheetMergeMapRef.current.set(snapshot.sheetId, new Map(snapshot.spreadsheet.cellMergeMap));
      sheetColumnWidthsRef.current.set(snapshot.sheetId, cloneSizeMap(snapshot.spreadsheet.columnWidths));
      sheetRowHeightsRef.current.set(snapshot.sheetId, cloneSizeMap(snapshot.spreadsheet.rowHeights));
      sheetHeaderRowRef.current.set(snapshot.sheetId, snapshot.spreadsheet.headerRowEnabled);
      isRestoringRef.current = false;
    },
    [cloneCells, cloneDeps, cloneFormats, cloneMergeRanges, cloneSizeMap, updateData],
  );

  const recordUndo = useCallback(() => {
    if (isRestoringRef.current) return;
    if (!activeSheetId) return;
    const snapshot = captureSnapshot();
    if (!snapshot) return;
    const stack = undoStacksRef.current.get(activeSheetId) || { undo: [], redo: [] };
    stack.undo.push(snapshot);
    if (stack.undo.length > 50) {
      stack.undo.shift();
    }
    stack.redo = [];
    undoStacksRef.current.set(activeSheetId, stack);
  }, [activeSheetId, captureSnapshot]);

  const handleUndo = useCallback(() => {
    if (isRestoringRef.current) return;
    if (!activeSheetId) return;
    const stack = undoStacksRef.current.get(activeSheetId);
    if (!stack || stack.undo.length === 0) return;
    const current = captureSnapshot();
    const snapshot = stack.undo.pop();
    if (current) {
      stack.redo.push(current);
    }
    undoStacksRef.current.set(activeSheetId, stack);
    applySnapshot(snapshot);
  }, [activeSheetId, applySnapshot, captureSnapshot]);

  const handleRedo = useCallback(() => {
    if (isRestoringRef.current) return;
    if (!activeSheetId) return;
    const stack = undoStacksRef.current.get(activeSheetId);
    if (!stack || stack.redo.length === 0) return;
    const current = captureSnapshot();
    const snapshot = stack.redo.pop();
    if (current) {
      stack.undo.push(current);
    }
    undoStacksRef.current.set(activeSheetId, stack);
    applySnapshot(snapshot);
  }, [activeSheetId, applySnapshot, captureSnapshot]);

  const grid = useMemo(() => {
    if (!activeTableId) return null;
    return (
      <SpreadsheetGrid
        tableId={activeTableId}
        chartObjects={activeCharts}
        selectedChartId={selectedChartId}
        onSelectChart={(id) => setSelectedChartId(id)}
        onChangeChart={(next) => persistCharts(activeCharts.map((c) => (c.id === next.id ? next : c)))}
        onCommitChart={(next) => {
          persistCharts(activeCharts.map((c) => (c.id === next.id ? next : c)));
        }}
        onDeleteChart={(id) => {
          persistCharts(activeCharts.filter((c) => c.id !== id));
          if (selectedChartId === id) setSelectedChartId(null);
        }}
        getChartConfig={(chartId) => getChart(chartId)?.config}
        onUpdateChart={(chartId, updates) => {
          const current = getChart(chartId);
          if (updates.config && current?.config) {
            updateChart(chartId, { ...updates, config: { ...current.config, ...updates.config } });
          } else {
            updateChart(chartId, updates);
          }
        }}
        onBackgroundPointerDown={() => setSelectedChartId(null)}
        headerHeight={activeHeaderHeight}
        onHeaderHeightChange={(height) => {
          if (!activeSheetId) return;
          setHeaderHeightsBySheet((prev) => ({ ...prev, [activeSheetId]: height }));
        }}
        onRecordUndo={recordUndo}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    );
  }, [activeCharts, activeHeaderHeight, activeSheetId, activeTableId, getChart, handleRedo, handleUndo, persistCharts, recordUndo, selectedChartId, updateChart]);

  useEffect(() => {
    if (mode !== 'data') return;
    const restore = () => {
      const horizontal = document.querySelector<HTMLDivElement>('.spreadsheet-grid-wrapper');
      const vertical = document.querySelector<HTMLDivElement>('.spreadsheet-grid-vertical-scroll');
      const sheetState = activeSheetId ? sheetViewStateRef.current.get(activeSheetId) : null;
      if (horizontal && sheetState?.scroll) {
        horizontal.scrollLeft = sheetState.scroll.left;
      }
      if (vertical && sheetState?.scroll) {
        vertical.scrollTop = sheetState.scroll.top;
      }
      if (sheetState?.cellId) {
        const cell = document.querySelector<HTMLElement>(
          `[data-cell-id="${sheetState.cellId}"]`,
        );
        const cellContainer = cell?.parentElement;
        if (cellContainer) {
          cellContainer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
          document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
        }
      }
      horizontal?.focus();
    };
    const raf = window.requestAnimationFrame(restore);
    return () => window.cancelAnimationFrame(raf);
  }, [mode, activeSheetId]);

  const captureGridState = () => {
    if (!activeSheetId) return;
    const activeCell = document.querySelector<HTMLElement>('.spreadsheet-cell.is-active');
    const horizontal = document.querySelector<HTMLDivElement>('.spreadsheet-grid-wrapper');
    const vertical = document.querySelector<HTMLDivElement>('.spreadsheet-grid-vertical-scroll');
    const nextState = {
      cellId: activeCell?.getAttribute('data-cell-id') || null,
      scroll: {
        top: vertical?.scrollTop ?? 0,
        left: horizontal?.scrollLeft ?? 0,
      },
    };
    sheetViewStateRef.current.set(activeSheetId, nextState);
  };

  useEffect(() => {
    setMode('data');
    sheetViewStateRef.current.clear();
    undoStacksRef.current.clear();
    setSelectedChartId(null);
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
    setActiveDragId(null);
    setDropIndex(null);
    setEditingSheetId(null);
    setEditingSheetName('');
    setEditingSheetOriginalName('');
    setUiActiveSheetId(null);
  }, [documentId]);

  const handleSelectSheet = (sheetId: string) => {
    if (sheetId === uiActiveSheetId) return;
    captureGridState();
    setSelectedChartId(null);
    setEditingSheetId(null);
    setEditingSheetOriginalName('');
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
    setActiveDragId(null);
    setDropIndex(null);
    setUiActiveSheetId(sheetId);
    startTransition(() => {
      setActiveSheetId(sheetId);
      persistDocState({
        sheets,
        activeSheetId: sheetId,
        chartsBySheet,
      });
    });
  };

  const handleAddSheet = () => {
    const index = sheets.length + 1;
    const name = `Sheet ${index}`;
    const table = createTableData(`Sheet_${documentId}_${name}`, 0, 0);
    const sheetId = generateSheetId();
    const nextSheets = [...sheets, { id: sheetId, name, tableId: table.id }];
    const nextChartsBySheet = { ...chartsBySheet, [sheetId]: [] };
    setSheets(nextSheets);
    setActiveSheetId(sheetId);
    setUiActiveSheetId(sheetId);
    setChartsBySheet(nextChartsBySheet);
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
    setActiveDragId(null);
    setDropIndex(null);
    persistDocState({
      sheets: nextSheets,
      activeSheetId: sheetId,
      chartsBySheet: nextChartsBySheet,
    });
  };


  const handleDuplicateSheet = (sheetId: string) => {
    const source = sheets.find((sheet) => sheet.id === sheetId);
    if (!source) return;
    const sourceTable = getTable(source.tableId);
    if (!sourceTable) return;
    const nextName = getUniqueSheetName(`${source.name} copy`);
    const table = createTableData(`Sheet_${documentId}_${nextName}`, 0, 0);
    const nextTableId = table.id;

    const nextColumns = sourceTable.columns ? sourceTable.columns.map((col) => ({ ...col })) : [];
    const nextRowData = sourceTable.rowData
      ? sourceTable.rowData.map((row) => ({
          id: generateRowId(),
          values: { ...(row.values || {}) },
        }))
      : undefined;
    const nextCells = sourceTable.cells ? { ...sourceTable.cells } : {};

    updateData(nextTableId, () => ({
      columns: nextColumns,
      rowData: nextRowData,
      rows: sourceTable.rows,
      cols: sourceTable.cols,
      cells: nextCells,
      version: (table.version || 1) + 1,
    }));

    const sheetIdNew = generateSheetId();
    const nextSheets = [...sheets, { id: sheetIdNew, name: nextName, tableId: nextTableId }];
    const nextChartsBySheet = { ...chartsBySheet, [sheetIdNew]: [] };
    setSheets(nextSheets);
    setActiveSheetId(sheetIdNew);
    setUiActiveSheetId(sheetIdNew);
    setChartsBySheet(nextChartsBySheet);
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
    persistDocState({
      sheets: nextSheets,
      activeSheetId: sheetIdNew,
      chartsBySheet: nextChartsBySheet,
    });
  };

  const commitSheetRename = () => {
    if (!editingSheetId) return;
    const trimmed = editingSheetName.trim();
    const nextName = trimmed || 'Sheet';
    if (nextName === editingSheetOriginalName) {
      setEditingSheetId(null);
      setEditingSheetName('');
      setEditingSheetOriginalName('');
      return;
    }
    const nextSheets = sheets.map((sheet) =>
      sheet.id === editingSheetId ? { ...sheet, name: nextName } : sheet,
    );
    const target = nextSheets.find((sheet) => sheet.id === editingSheetId);
    if (target) {
      updateTableName(target.tableId, `Sheet_${documentId}_${nextName}`);
    }
    setSheets(nextSheets);
    setEditingSheetId(null);
    setEditingSheetName('');
    setEditingSheetOriginalName('');
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
    setActiveDragId(null);
    setDropIndex(null);
    if (activeSheetId) {
      persistDocState({
        sheets: nextSheets,
        activeSheetId,
        chartsBySheet,
      });
    }
  };

  const handleDeleteSheet = (sheetId: string) => {
    if (sheets.length <= 1) return;
    const target = sheets.find((sheet) => sheet.id === sheetId);
    if (!target) return;
    const confirmed = window.confirm(`Delete "${target.name}"? This cannot be undone.`);
    if (!confirmed) return;
    deleteTable(target.tableId);
    const nextSheets = sheets.filter((sheet) => sheet.id !== sheetId);
    const { [sheetId]: _removed, ...remainingCharts } = chartsBySheet;
    const nextActive = sheetId === activeSheetId ? nextSheets[0]?.id || null : activeSheetId;
    if (editingSheetId === sheetId) {
      setEditingSheetId(null);
      setEditingSheetName('');
      setEditingSheetOriginalName('');
    }
    if (openSheetMenuId === sheetId) {
      setOpenSheetMenuId(null);
      setSheetMenuPosition(null);
    }
    if (activeDragId === sheetId) {
      setActiveDragId(null);
      setDropIndex(null);
    }
    setSelectedChartId(null);
    setSheets(nextSheets);
    setActiveSheetId(nextActive);
    setUiActiveSheetId(nextActive);
    setChartsBySheet(remainingCharts);
    setHeaderHeightsBySheet((prev) => {
      const { [sheetId]: _removed, ...rest } = prev;
      return rest;
    });
    if (nextActive) {
      persistDocState({
        sheets: nextSheets,
        activeSheetId: nextActive,
        chartsBySheet: remainingCharts,
      });
    }
  };

  useEffect(() => {
    if (!openSheetMenuId) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.sheet-menu') || target.closest('.sheet-more-btn')) return;
      setOpenSheetMenuId(null);
      setSheetMenuPosition(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenSheetMenuId(null);
      setSheetMenuPosition(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openSheetMenuId]);

  const focusSheetButton = (sheetId: string) => {
    const btn = document.querySelector<HTMLButtonElement>(`[data-sheet-id="${sheetId}"]`);
    btn?.focus();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeSheetId || sheets.length <= 1) return;
      const isPrev = (e.ctrlKey || e.metaKey) && e.key === 'PageUp';
      const isNext = (e.ctrlKey || e.metaKey) && e.key === 'PageDown';
      if (!isPrev && !isNext) return;
      e.preventDefault();
      const idx = sheets.findIndex((sheet) => sheet.id === activeSheetId);
      if (idx === -1) return;
      const nextIdx = isPrev
        ? (idx - 1 + sheets.length) % sheets.length
        : (idx + 1) % sheets.length;
      handleSelectSheet(sheets[nextIdx].id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeSheetId, sheets]);

  const openMenuSheet = useMemo(
    () => (openSheetMenuId ? sheets.find((sheet) => sheet.id === openSheetMenuId) || null : null),
    [openSheetMenuId, sheets],
  );

  const sheetIds = useMemo(() => sheets.map((sheet) => sheet.id), [sheets]);
  const activeDragSheet = useMemo(
    () => sheets.find((sheet) => sheet.id === activeDragId) || null,
    [activeDragId, sheets],
  );

  const SheetRow: React.FC<{ sheet: SheetMeta; index: number }> = ({ sheet, index }) => {
    const isActive = sheet.id === uiActiveSheetId;
    const isEditing = sheet.id === editingSheetId;
    const isMenuOpen = sheet.id === openSheetMenuId;
    const isDragDisabled = sheets.length <= 1 || Boolean(editingSheetId);
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
      id: sheet.id,
      disabled: isDragDisabled,
    });

    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition,
    };

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`sheet-list-item${isActive ? ' is-active' : ''}${isDragging ? ' is-dragging' : ''}${
          !isDragDisabled ? ' is-draggable' : ''
        }`}
        {...listeners}
        {...attributes}
        tabIndex={-1}
      >
        {isEditing ? (
          <input
            className="sheet-rename-input"
            value={editingSheetName}
            onChange={(e) => setEditingSheetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitSheetRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditingSheetId(null);
                setEditingSheetName('');
                setEditingSheetOriginalName('');
              }
            }}
            onBlur={commitSheetRename}
            onPointerDown={(e) => e.stopPropagation()}
            autoFocus
          />
        ) : (
          <button
            type="button"
            className="sheet-select-btn"
            title={sheet.name}
            data-sheet-id={sheet.id}
            onClick={() => handleSelectSheet(sheet.id)}
            onDoubleClick={() => {
              setEditingSheetId(sheet.id);
              setEditingSheetName(sheet.name);
              setEditingSheetOriginalName(sheet.name);
              setOpenSheetMenuId(null);
              setSheetMenuPosition(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const target = document.querySelector<HTMLButtonElement>(
                  `[data-sheet-menu="${sheet.id}"]`,
                );
                const rect = target?.getBoundingClientRect();
                if (rect) {
                  setSheetMenuPosition({ top: rect.top, left: rect.right + 8 });
                  setOpenSheetMenuId(sheet.id);
                }
              } else if (e.key === 'F2') {
                e.preventDefault();
                setEditingSheetId(sheet.id);
                setEditingSheetName(sheet.name);
                setEditingSheetOriginalName(sheet.name);
                setOpenSheetMenuId(null);
                setSheetMenuPosition(null);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = sheets[index + 1]?.id;
                if (next) {
                  handleSelectSheet(next);
                  requestAnimationFrame(() => focusSheetButton(next));
                }
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const prev = sheets[index - 1]?.id;
                if (prev) {
                  handleSelectSheet(prev);
                  requestAnimationFrame(() => focusSheetButton(prev));
                }
              } else if (e.key === 'Escape') {
                if (openSheetMenuId === sheet.id) {
                  e.preventDefault();
                  setOpenSheetMenuId(null);
                  setSheetMenuPosition(null);
                }
              }
            }}
          >
            {sheet.name}
          </button>
        )}
        {!isEditing && (
          <div className="sheet-item-actions">
            <button
              type="button"
              className={`sheet-more-btn${isMenuOpen ? ' is-open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              data-sheet-menu={sheet.id}
              onClick={(e) => {
                e.stopPropagation();
                if (isMenuOpen) {
                  setOpenSheetMenuId(null);
                  setSheetMenuPosition(null);
                  return;
                }
                const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                setSheetMenuPosition({ top: rect.top, left: rect.right + 8 });
                setOpenSheetMenuId(sheet.id);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setOpenSheetMenuId(null);
                  setSheetMenuPosition(null);
                }
              }}
            >
              ...
            </button>
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    if (!activeSheetId || mode !== 'data') return;
    const raf = window.requestAnimationFrame(() => {
      const horizontal = document.querySelector<HTMLDivElement>('.spreadsheet-grid-wrapper');
      const vertical = document.querySelector<HTMLDivElement>('.spreadsheet-grid-vertical-scroll');
      if (horizontal) {
        horizontal.scrollLeft = 0;
      }
      if (vertical) {
        vertical.scrollTop = 0;
      }
      const firstCell = document.querySelector<HTMLElement>('.spreadsheet-cell[data-cell-id]');
      const container = firstCell?.parentElement;
      if (container) {
        container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      }
      horizontal?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeSheetId, mode]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const handleDragStart = ({ active }: DragStartEvent) => {
    if (sheets.length <= 1) return;
    const activeId = String(active.id);
    setActiveDragId(activeId);
    setDropIndex(sheets.findIndex((sheet) => sheet.id === activeId));
    setOpenSheetMenuId(null);
    setSheetMenuPosition(null);
  };

  const handleDragMove = ({ active }: DragMoveEvent) => {
    if (!sheetListRef.current) return;
    const listRect = sheetListRef.current.getBoundingClientRect();
    const activeRect = active.rect.current.translated || active.rect.current.initial;
    if (!activeRect) return;
    if (activeRect.top < listRect.top + 6) {
      if (dropIndex !== 0) setDropIndex(0);
      return;
    }
    if (activeRect.bottom > listRect.bottom - 6) {
      if (dropIndex !== sheets.length) setDropIndex(sheets.length);
    }
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) {
      setDropIndex(null);
      return;
    }
    const overIndex = sheets.findIndex((sheet) => sheet.id === over.id);
    if (overIndex === -1) return;
    const activeRect = active.rect.current.translated || active.rect.current.initial;
    if (!activeRect) return;
    const overRect = over.rect;
    const activeMid = activeRect.top + activeRect.height / 2;
    const overMid = overRect.top + overRect.height / 2;
    const insertAt = activeMid > overMid ? overIndex + 1 : overIndex;
    if (dropIndex !== insertAt) setDropIndex(insertAt);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      setActiveDragId(null);
      setDropIndex(null);
      return;
    }
    const activeId = String(active.id);
    const from = sheets.findIndex((sheet) => sheet.id === activeId);
    if (from === -1) {
      setActiveDragId(null);
      setDropIndex(null);
      return;
    }
    const overIndex = sheets.findIndex((sheet) => sheet.id === over.id);
    const nextDropIndex = dropIndex !== null ? dropIndex : overIndex;
    if (nextDropIndex < 0) {
      setActiveDragId(null);
      setDropIndex(null);
      return;
    }
    const to = Math.min(nextDropIndex, sheets.length - 1);
    if (from === to) {
      setActiveDragId(null);
      setDropIndex(null);
      return;
    }
    const current = arrayMove(sheets, from, to);
    setSheets(current);
    setActiveDragId(null);
    setDropIndex(null);
    if (activeSheetId) {
      persistDocState({
        sheets: current,
        activeSheetId,
        chartsBySheet,
      });
    }
  };

  const handleDragCancel = () => {
    setActiveDragId(null);
    setDropIndex(null);
  };

  return (
    <div className="spreadsheet-editor">
      <div className="sheet-topbar">
        <div className="sheet-title">{uiActiveSheet?.name || `Sheet ${documentId}`}</div>
        <div className="sheet-topbar-actions">
          <div className="sheet-mode-toggle" role="tablist" aria-label="Sheet mode">
            <button
              type="button"
              className={`sheet-mode-btn${mode === 'data' ? ' is-active' : ''}`}
              onClick={() => setMode('data')}
              role="tab"
              aria-selected={mode === 'data'}
            >
              Data
            </button>
            <button
              type="button"
              className={`sheet-mode-btn${mode === 'insights' ? ' is-active' : ''}`}
              onClick={() => {
                captureGridState();
                setMode('insights');
              }}
              role="tab"
              aria-selected={mode === 'insights'}
            >
              Insights
            </button>
          </div>
        </div>
      </div>
      <div className="sheet-views">
        <div className="sheet-sidebar">
          <div className="sheet-sidebar-header">
            <span>Sheets</span>
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={rectIntersection}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <SortableContext items={sheetIds} strategy={verticalListSortingStrategy}>
              <div className="sheet-list" ref={sheetListRef}>
                {sheets.map((sheet, index) => (
                  <React.Fragment key={sheet.id}>
                    {activeDragId && dropIndex === index ? (
                      <div className="sheet-drop-indicator" />
                    ) : null}
                    <SheetRow sheet={sheet} index={index} />
                  </React.Fragment>
                ))}
                {activeDragId && dropIndex === sheets.length ? <div className="sheet-drop-indicator" /> : null}
                <div className="sheet-add-row">
                  <button type="button" className="sheet-add-btn" onClick={handleAddSheet}>
                    + New sheet
                  </button>
                </div>
              </div>
            </SortableContext>
            <DragOverlay>
              {activeDragSheet ? (
                <div className="sheet-list-item sheet-drag-overlay">
                  <span className="sheet-select-btn">{activeDragSheet.name}</span>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
        {openMenuSheet && !editingSheetId && sheetMenuPosition
          ? createPortal(
              <div
                className="sheet-menu"
                role="menu"
                style={{
                  top: `${sheetMenuPosition.top}px`,
                  left: `${sheetMenuPosition.left}px`,
                }}
              >
                <button
                  type="button"
                  className="sheet-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setEditingSheetId(openMenuSheet.id);
                    setEditingSheetName(openMenuSheet.name);
                    setEditingSheetOriginalName(openMenuSheet.name);
                    setOpenSheetMenuId(null);
                    setSheetMenuPosition(null);
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="sheet-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setOpenSheetMenuId(null);
                    setSheetMenuPosition(null);
                    handleDuplicateSheet(openMenuSheet.id);
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  className="sheet-menu-item is-destructive"
                  role="menuitem"
                  onClick={() => {
                    setOpenSheetMenuId(null);
                    setSheetMenuPosition(null);
                    handleDeleteSheet(openMenuSheet.id);
                  }}
                  disabled={sheets.length <= 1}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  Delete
                </button>
              </div>,
              document.body,
            )
          : null}
        <div className="sheet-main">
          <div className={`sheet-view sheet-view-data${mode === 'data' ? ' is-active' : ''}`}>
            <div className="spreadsheet-grid-container">
              {grid || <div style={{ padding: 16, color: '#6b7280' }}>Loading spreadsheet...</div>}
            </div>
          </div>
          <div className={`sheet-view sheet-view-insights${mode === 'insights' ? ' is-active' : ''}`}>
            {activeTableId ? <SpreadsheetInsights tableId={activeTableId} /> : null}
          </div>
        </div>
      </div>

      {activeTableId && mode === 'data' && (
        <QuantumSelectionPalette
          sheetId={activeSheetId}
          onRecordUndo={recordUndo}
        />
      )}
      {/* FillHandleMenu and legacy spreadsheet store are intentionally omitted in schema-first mode */}
    </div>
  );
};

