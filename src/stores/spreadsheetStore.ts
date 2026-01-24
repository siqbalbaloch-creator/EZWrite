// spreadsheetStore.ts - Optimized cell data management with HyperFormula

import { create } from 'zustand';
import { HyperFormula } from 'hyperformula';

export interface CellData {
  value: string | number;
  formula?: string;
  resolvedFormula?: string;
  style?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: string;
    backgroundColor?: string;
    fontSize?: number;
    align?: 'left' | 'center' | 'right';
    wrap?: boolean;
  };
}

export type NumberFormatType = 'general' | 'integer' | 'decimal' | 'percent' | 'currency';

export interface NumberFormat {
  type: NumberFormatType;
  decimals?: number;
}

export interface CellFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  backgroundColor?: string;
  fontSize?: number;
  align?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  wrap?: boolean;
  numberFormat?: NumberFormat;
}

export interface MergeRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface FillMenuState {
  sourceCellId: string;
  anchorCellId: string;
  filledCellIds: string[];
  sourceFormula?: string;
  modeApplied: 'formula' | 'values';
}

interface SpreadsheetState {
  // Cell data stored as Map for O(1) access
  cells: Map<string, CellData>;
  dataVersion: number;
  
  // Selection state
  selectedCells: Set<string>;
  activeCell: string | null;
  selectedColumnId: string | null;
  selectedColumnIds: string[];
  columnHeaderColors: Record<string, string>;
  
  // Grid dimensions
  rows: number;
  cols: number;
  
  // Column widths and row heights
  columnWidths: Map<number, number>;
  rowHeights: Map<number, number>;

  // Formatting and merges (separate from raw values)
  cellFormats: Map<string, CellFormat>;
  mergedCells: Map<string, MergeRange>;
  cellMergeMap: Map<string, string>;
  headerRowEnabled: boolean;

  // Formula engine instance
  formulaEngine: HyperFormula | null;
  activeSheetId: string | null;
  namedRanges: Record<string, Record<string, string>>;
  formulaDeps: Map<string, Set<string>>;
  formulaRevDeps: Map<string, Set<string>>;

  // Fill handle state
  isFillDragging: boolean;
  fillMenu: FillMenuState | null;
  activeSurfaceId: string | null;
  activeTableId: string | null;
  
  // Actions
  setCellValue: (cellId: string, value: string | number) => void;
  setCellFormula: (cellId: string, formula: string) => void;
  setCellStyle: (cellId: string, style: Partial<CellFormat>) => void;
  setCellFormat: (cellId: string, format: CellFormat | null) => void;
  getCellFormat: (cellId: string) => CellFormat | undefined;
  setHeaderRowEnabled: (enabled: boolean) => void;
  mergeCells: (startCellId: string, endCellId: string) => { ok: boolean; reason?: string };
  unmergeCells: (cellId: string) => boolean;
  getCell: (cellId: string) => CellData | undefined;
  
  selectCell: (cellId: string) => void;
  selectRange: (start: string, end: string) => void;
  clearSelection: () => void;
  
  setActiveCell: (cellId: string) => void;
  setSelectedColumnId: (id: string | null) => void;
  setSelectedColumnIds: (ids: string[]) => void;
  setColumnHeaderColor: (columnId: string, color: string | null) => void;
  
  setColumnWidth: (col: number, width: number) => void;
  setRowHeight: (row: number, height: number) => void;

  setIsFillDragging: (isDragging: boolean) => void;
  setFillMenu: (menu: FillMenuState | null) => void;
  setActiveSurface: (surfaceId: string | null, tableId: string | null) => void;
  
  // Formula engine methods
  initFormulaEngine: () => void;
  recalculateAll: () => void;
  setActiveSheetId: (sheetId: string | null) => void;
  defineNamedRange: (sheetId: string, name: string, range: string, overwrite?: boolean) => void;
  getNamedRange: (sheetId: string, name: string) => string | undefined;
  resolveFormulaWithNamedRanges: (sheetId: string | null, formula: string) => string;
}

// Helper: Convert column number to letter (0->A, 1->B, 25->Z, 26->AA)
export const colToLetter = (col: number): string => {
  let letter = '';
  let temp = col;
  
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  
  return letter;
};

const errorTypeMap: Record<string, string> = {
  DIV_BY_ZERO: 'DIV/0',
  VALUE: 'VALUE',
  REF: 'REF',
  CYCLE: 'CYCLE',
  NAME: 'NAME',
  NA: 'N/A',
  ERROR: 'ERROR',
};

const normalizeErrorType = (type: string) => `#${errorTypeMap[type] ?? type}`;

const normalizeEngineValue = (value: unknown): string | number => {
  if (value === null || value === undefined) {
    return '#N/A';
  }

  if (typeof value === 'object') {
    if (value && 'type' in value) {
      return normalizeErrorType(String((value as { type: string }).type));
    }
    return '#ERROR';
  }

  return value as string | number;
};

const normalizeRangeName = (name: string) => name.trim().toLowerCase();

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const makeSheetKey = (sheetId: string | null, cellId: string) =>
  `${sheetId ?? 'default'}|${cellId}`;

const getCellIdFromKey = (key: string) => {
  const idx = key.indexOf('|');
  return idx === -1 ? key : key.slice(idx + 1);
};

const normalizeMergeRange = (start: { row: number; col: number }, end: { row: number; col: number }): MergeRange => {
  const startRow = Math.min(start.row, end.row);
  const endRow = Math.max(start.row, end.row);
  const startCol = Math.min(start.col, end.col);
  const endCol = Math.max(start.col, end.col);
  return { startRow, startCol, endRow, endCol };
};

const isSameMergeRange = (a: MergeRange, b: MergeRange) =>
  a.startRow === b.startRow &&
  a.startCol === b.startCol &&
  a.endRow === b.endRow &&
  a.endCol === b.endCol;

const resolveCellReference = (cellId: string, cells: Map<string, CellData>) => {
  if (!cells.has(cellId)) {
    console.assert(false, `Missing cell reference: ${cellId}`);
    return { type: 'REF_ERROR' as const };
  }
  const value = cells.get(cellId)?.value ?? null;
  return { type: 'VALUE' as const, value };
};

const parseFormulaDependencies = (formula: string, rows: number, cols: number) => {
  const deps = new Set<string>();
  let hasRefError = false;
  const body = formula.startsWith('=') ? formula.slice(1) : formula;
  const refRegex = /\$?[A-Za-z]+\$?\d+(?::\$?[A-Za-z]+\$?\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = refRegex.exec(body)) !== null) {
    const token = match[0].replace(/\$/g, '').toUpperCase();
    if (token.includes(':')) {
      const [startRef, endRef] = token.split(':');
      try {
        const start = parseCellId(startRef);
        const end = parseCellId(endRef);
        if (
          start.row < 0 ||
          start.col < 0 ||
          end.row < 0 ||
          end.col < 0 ||
          start.row >= rows ||
          start.col >= cols ||
          end.row >= rows ||
          end.col >= cols
        ) {
          hasRefError = true;
          continue;
        }
        const minRow = Math.min(start.row, end.row);
        const maxRow = Math.max(start.row, end.row);
        const minCol = Math.min(start.col, end.col);
        const maxCol = Math.max(start.col, end.col);
        if (minRow < 0 || minCol < 0 || maxRow >= rows || maxCol >= cols) {
          hasRefError = true;
          continue;
        }
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            deps.add(getCellId(r, c));
          }
        }
      } catch {
        hasRefError = true;
      }
    } else {
      try {
        const pos = parseCellId(token);
        if (pos.row < 0 || pos.col < 0 || pos.row >= rows || pos.col >= cols) {
          hasRefError = true;
        } else {
          deps.add(token);
        }
      } catch {
        hasRefError = true;
      }
    }
  }
  return { deps, hasRefError };
};

const removeDependenciesForCell = (
  cellKey: string,
  depsMap: Map<string, Set<string>>,
  revMap: Map<string, Set<string>>,
) => {
  const prevDeps = depsMap.get(cellKey);
  if (!prevDeps) return;
  depsMap.delete(cellKey);
  prevDeps.forEach((depKey) => {
    const prevRev = revMap.get(depKey);
    if (!prevRev) return;
    const nextRev = new Set(prevRev);
    nextRev.delete(cellKey);
    if (nextRev.size === 0) {
      revMap.delete(depKey);
    } else {
      revMap.set(depKey, nextRev);
    }
  });
};

const addDependenciesForCell = (
  cellKey: string,
  deps: Set<string>,
  depsMap: Map<string, Set<string>>,
  revMap: Map<string, Set<string>>,
) => {
  if (deps.size === 0) {
    depsMap.delete(cellKey);
    return;
  }
  depsMap.set(cellKey, new Set(deps));
  deps.forEach((depKey) => {
    const prevRev = revMap.get(depKey);
    const nextRev = new Set(prevRev ?? []);
    nextRev.add(cellKey);
    revMap.set(depKey, nextRev);
  });
};

const collectDependents = (
  startKey: string,
  revMap: Map<string, Set<string>>,
) => {
  const affected = new Set<string>();
  const queue: string[] = [startKey];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    const dependents = revMap.get(current);
    if (!dependents) continue;
    dependents.forEach((dep) => {
      if (!affected.has(dep)) {
        affected.add(dep);
        queue.push(dep);
      }
    });
  }
  return affected;
};

const topoSortDependents = (
  nodes: Set<string>,
  depsMap: Map<string, Set<string>>,
  revMap: Map<string, Set<string>>,
) => {
  const indegree = new Map<string, number>();
  nodes.forEach((node) => indegree.set(node, 0));
  nodes.forEach((node) => {
    const deps = depsMap.get(node);
    if (!deps) return;
    deps.forEach((dep) => {
      if (nodes.has(dep)) {
        indegree.set(node, (indegree.get(node) ?? 0) + 1);
      }
    });
  });
  const queue = Array.from(indegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([node]) => node);
  const order: string[] = [];
  while (queue.length > 0) {
    const node = queue.shift() as string;
    order.push(node);
    const dependents = revMap.get(node);
    if (!dependents) continue;
    dependents.forEach((dep) => {
      if (!nodes.has(dep)) return;
      const next = (indegree.get(dep) ?? 0) - 1;
      indegree.set(dep, next);
      if (next === 0) queue.push(dep);
    });
  }
  const cycles = new Set<string>();
  indegree.forEach((deg, node) => {
    if (deg > 0) cycles.add(node);
  });
  return { order, cycles };
};

const recalcFromDependency = (
  startKey: string,
  includeSelf: boolean,
  cells: Map<string, CellData>,
  depsMap: Map<string, Set<string>>,
  revMap: Map<string, Set<string>>,
  engine: HyperFormula | null,
  rows: number,
  cols: number,
) => {
  const affected = collectDependents(startKey, revMap);
  if (includeSelf) affected.add(startKey);
  if (affected.size === 0) return cells;

  const { order, cycles } = topoSortDependents(affected, depsMap, revMap);
  const nextCells = new Map(cells);

  cycles.forEach((node) => {
    const cellId = getCellIdFromKey(node);
    const cellData = nextCells.get(cellId);
    if (cellData?.formula) {
      nextCells.set(cellId, {
        ...cellData,
        value: '#CYCLE',
      });
    }
  });

  order.forEach((node) => {
    if (cycles.has(node)) return;
    const cellId = getCellIdFromKey(node);
    const cellData = nextCells.get(cellId);
    if (!cellData?.formula) return;
    const formula = cellData.resolvedFormula ?? cellData.formula;
    const value = evaluateFormula(formula, nextCells, engine, cellId, rows, cols);
    nextCells.set(cellId, {
      ...cellData,
      value,
    });
  });

  return nextCells;
};

const syncEngineFromCells = (
  engine: HyperFormula,
  cells: Map<string, CellData>,
  rows: number,
  cols: number
) => {
  const sheetData: (string | number | null)[][] = Array.from(
    { length: rows },
    () => Array.from({ length: cols }, () => null)
  );

  cells.forEach((cellData, cellId) => {
    try {
      const { row, col } = parseCellId(cellId);
      if (row >= rows || col >= cols) {
        return;
      }

      if (cellData.formula) {
        sheetData[row][col] = cellData.resolvedFormula ?? cellData.formula;
        return;
      }

      let value = cellData.value;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        const numValue = parseFloat(trimmed);
        if (trimmed !== '' && !Number.isNaN(numValue)) {
          value = numValue;
        } else if (trimmed === '') {
          value = null;
        }
      }

      sheetData[row][col] = (value ?? null) as string | number | null;
    } catch (error) {
      console.warn(`Invalid cell ID: ${cellId}`);
    }
  });

  engine.setSheetContent(0, sheetData);
};

const getEngineCellValue = (
  engine: HyperFormula,
  cellId: string
): string | number => {
  try {
    const { row, col } = parseCellId(cellId);
    const result = engine.getCellValue({ sheet: 0, col, row });
    return normalizeEngineValue(result);
  } catch (error) {
    return '#ERROR';
  }
};

// Helper: Get cell ID from row/col
export const getCellId = (row: number, col: number): string => {
  return `${colToLetter(col)}${row + 1}`;
};

// Helper: Parse cell ID to row/col
export const parseCellId = (cellId: string): { row: number; col: number } => {
  const match = cellId.match(/^([A-Z]+)(\d+)$/);
  if (!match) throw new Error(`Invalid cell ID: ${cellId}`);
  
  const colLetter = match[1];
  const row = parseInt(match[2]) - 1;
  
  let col = 0;
  for (let i = 0; i < colLetter.length; i++) {
    col = col * 26 + (colLetter.charCodeAt(i) - 64);
  }
  col--;
  
  return { row, col };
};

// Helper: Evaluate formula using HyperFormula
const evaluateFormula = (
  formula: string, 
  cells: Map<string, CellData>,
  engine: HyperFormula | null,
  evaluatingCellId: string | undefined,
  rows: number,
  cols: number
): string | number => {
  if (!engine) {
    console.warn('Formula engine not initialized');
  }
  
  try {
    const { deps, hasRefError } = parseFormulaDependencies(formula, rows, cols);
    if (hasRefError) return '#REF';
    for (const dep of deps) {
      const resolved = resolveCellReference(dep, cells);
      if (resolved.type === 'REF_ERROR') return '#REF';
      if (resolved.value === '#REF') return '#REF';
    }

    // Clean formula (remove leading =)
    const cleanFormula = formula.startsWith('=') ? formula.substring(1) : formula;
    
    console.log('🔍 Evaluating formula:', cleanFormula);
    
    // Build complete sheet data with ALL cells
    const maxRow = Math.max(rows + 1, 1);
    const maxCol = Math.max(cols + 1, 1);
    const sheetData: any[][] = [];
    
    // Initialize empty grid
    for (let r = 0; r < maxRow; r++) {
      sheetData[r] = [];
      for (let c = 0; c < maxCol; c++) {
        sheetData[r][c] = null;
      }
    }
    
    // Fill in ALL cell values (not formulas)
    cells.forEach((cellData, cellId) => {
      try {
        const { row, col } = parseCellId(cellId);
        if (row < rows && col < cols) {
          if (evaluatingCellId && cellId === evaluatingCellId) {
            sheetData[row][col] = null;
            return;
          }
          // Only use raw numeric values, not formulas or strings
          let value = cellData.value;
          
          // Convert to number if possible
          if (typeof value === 'string') {
            const numValue = parseFloat(value);
            if (!isNaN(numValue)) {
              value = numValue;
            } else if (value === '' || value === null || value === undefined) {
              value = null;
            }
          }
          
          sheetData[row][col] = value;
          console.log(`📊 Loading cell ${cellId}:`, value);
        }
      } catch (e) {
        console.warn(`Invalid cell ID: ${cellId}`);
      }
    });
    
    console.log('📋 Creating HyperFormula engine with data...');
    
    // Create engine with the data
    const tempEngine = HyperFormula.buildFromArray(sheetData, {
      licenseKey: 'gpl-v3',
    });
    
    console.log('✅ Engine created with data, evaluating formula...');
    
    // Use a cell outside the data range to evaluate
    const formulaRow = maxRow - 1;
    const formulaCol = maxCol - 1;
    
    // Set the formula
    tempEngine.setCellContents(
      { sheet: 0, col: formulaCol, row: formulaRow }, 
      `=${cleanFormula}`
    );
    
    // Get result
    const result = tempEngine.getCellValue({ sheet: 0, col: formulaCol, row: formulaRow });
    
    console.log('📊 Raw result:', result);
    console.log('📊 Result type:', typeof result);
    
    // Handle different result types
    if (result === null || result === undefined) {
      console.warn('⚠️ Result is null/undefined');
      return '#N/A';
    }
    
    // Handle error objects from HyperFormula
    if (typeof result === 'object') {
      console.error('❌ Formula error:', result);
      // Get error details if available
      if ('type' in result) {
        return normalizeErrorType(String(result.type));
      }
      if ('message' in result) {
        console.error('Error message:', result.message);
      }
      return '#ERROR';
    }
    
    console.log('✅ Formula evaluated successfully:', result);
    return result;
    
  } catch (error) {
    console.error('❌ Formula evaluation error:', error);
    return '#ERROR';
  }
};

const createInternalSpreadsheetStore = () => create<SpreadsheetState>((set, get) => ({
  cells: new Map(),
  cellFormats: new Map(),
  mergedCells: new Map(),
  cellMergeMap: new Map(),
  headerRowEnabled: false,
  dataVersion: 0,
  selectedCells: new Set(),
  activeCell: null,
  rows: 100,
  cols: 26,
  columnWidths: new Map(),
  rowHeights: new Map(),
  formulaEngine: null,
  activeSheetId: null,
  namedRanges: {},
  formulaDeps: new Map(),
  formulaRevDeps: new Map(),
  isFillDragging: false,
  fillMenu: null,
  activeSurfaceId: null,
  activeTableId: null,
  selectedColumnId: null,
  selectedColumnIds: [],
  columnHeaderColors: {},
  
  initFormulaEngine: () => {
    try {
      const engine = HyperFormula.buildEmpty({
        licenseKey: 'gpl-v3',
      });
      engine.addSheet('Main');
      set({ formulaEngine: engine });
      console.log('✅ Formula engine initialized');
    } catch (error) {
      console.error('Failed to initialize formula engine:', error);
    }
  },
  
  setCellValue: (cellId, value) => {
    const store = get();
    const existingFromStore = store.cells.get(cellId);
    if (
      existingFromStore &&
      existingFromStore.value === value &&
      existingFromStore.formula === undefined &&
      existingFromStore.resolvedFormula === undefined
    ) {
      return;
    }
    const cells = new Map(store.cells);
    const depsMap = new Map(store.formulaDeps);
    const revMap = new Map(store.formulaRevDeps);
    const sheetId = store.activeSheetId;
    const cellKey = makeSheetKey(sheetId, cellId);
    const existing = cells.get(cellId) || {};

    cells.set(cellId, {
      ...existing,
      value,
      formula: undefined, // Clear formula when setting value directly
      resolvedFormula: undefined,
    });

    removeDependenciesForCell(cellKey, depsMap, revMap);

    let engine = get().formulaEngine;
    if (!engine) {
      get().initFormulaEngine();
      engine = get().formulaEngine;
    }

    const { rows, cols } = get();
    const nextCells = recalcFromDependency(cellKey, false, cells, depsMap, revMap, engine, rows, cols);

    set((state) => ({
      cells: nextCells,
      dataVersion: state.dataVersion + 1,
      formulaDeps: depsMap,
      formulaRevDeps: revMap,
    }));
  },
  
  setCellFormula: (cellId, formula) => {
    const cells = new Map(get().cells);
    const depsMap = new Map(get().formulaDeps);
    const revMap = new Map(get().formulaRevDeps);
    const sheetId = get().activeSheetId;
    const cellKey = makeSheetKey(sheetId, cellId);
    const existing = cells.get(cellId) || {};

    const cleanFormula = formula.startsWith('=') ? formula : `=${formula}`;
    let resolvedFormula = cleanFormula;
    try {
      resolvedFormula = get().resolveFormulaWithNamedRanges(get().activeSheetId, cleanFormula);
    } catch (error) {
      console.error(error);
      removeDependenciesForCell(cellKey, depsMap, revMap);
      cells.set(cellId, {
        ...existing,
        formula: cleanFormula,
        resolvedFormula: undefined,
        value: '#ERROR',
      });
      set((state) => ({
        cells,
        dataVersion: state.dataVersion + 1,
        formulaDeps: depsMap,
        formulaRevDeps: revMap,
      }));
      return;
    }

    cells.set(cellId, {
      ...existing,
      formula: cleanFormula, // Store with =
      resolvedFormula,
    });

    removeDependenciesForCell(cellKey, depsMap, revMap);
    const { rows, cols } = get();
    const { deps, hasRefError } = parseFormulaDependencies(resolvedFormula, rows, cols);
    const hasMissingDep = Array.from(deps).some(
      (dep) => resolveCellReference(dep, cells).type === 'REF_ERROR',
    );
    if (!hasRefError && !hasMissingDep) {
      const depKeys = new Set<string>();
      deps.forEach((dep) => depKeys.add(makeSheetKey(sheetId, dep)));
      addDependenciesForCell(cellKey, depKeys, depsMap, revMap);
    }

    let engine = get().formulaEngine;
    if (!engine) {
      get().initFormulaEngine();
      engine = get().formulaEngine;
    }

    let nextCells = cells;
    if (hasRefError || hasMissingDep) {
      nextCells = new Map(cells);
      nextCells.set(cellId, {
        ...existing,
        formula: cleanFormula,
        resolvedFormula,
        value: '#REF',
      });
      nextCells = recalcFromDependency(cellKey, false, nextCells, depsMap, revMap, engine, rows, cols);
    } else {
      nextCells = recalcFromDependency(cellKey, true, cells, depsMap, revMap, engine, rows, cols);
    }

    set((state) => ({
      cells: nextCells,
      dataVersion: state.dataVersion + 1,
      formulaDeps: depsMap,
      formulaRevDeps: revMap,
    }));
  },
  
  setCellStyle: (cellId, style) => {
    const cellFormats = new Map(get().cellFormats);
    const existing = cellFormats.get(cellId) || {};
    const nextFormat: CellFormat = {
      ...existing,
      ...style,
      numberFormat: style.numberFormat ? { ...style.numberFormat } : existing.numberFormat,
    };
    cellFormats.set(cellId, nextFormat);
    set((state) => ({ cellFormats, dataVersion: state.dataVersion + 1 }));
  },

  setCellFormat: (cellId, format) => {
    const cellFormats = new Map(get().cellFormats);
    if (!format || Object.keys(format).length === 0) {
      cellFormats.delete(cellId);
    } else {
      cellFormats.set(cellId, {
        ...format,
        numberFormat: format.numberFormat ? { ...format.numberFormat } : undefined,
      });
    }
    set((state) => ({ cellFormats, dataVersion: state.dataVersion + 1 }));
  },

  getCellFormat: (cellId) => {
    return get().cellFormats.get(cellId);
  },

  setHeaderRowEnabled: (enabled) => {
    set({ headerRowEnabled: enabled });
  },

  mergeCells: (startCellId, endCellId) => {
    const start = parseCellId(startCellId);
    const end = parseCellId(endCellId);
    const range = normalizeMergeRange(start, end);
    const anchorId = getCellId(range.startRow, range.startCol);
    const mergedCells = new Map(get().mergedCells);
    const cellMergeMap = new Map(get().cellMergeMap);

    const existingRange = mergedCells.get(anchorId);
    if (existingRange && isSameMergeRange(existingRange, range)) {
      return { ok: true, reason: 'noop' };
    }

    for (let r = range.startRow; r <= range.endRow; r++) {
      for (let c = range.startCol; c <= range.endCol; c++) {
        const id = getCellId(r, c);
        const existingAnchor = cellMergeMap.get(id);
        if (existingAnchor && existingAnchor !== anchorId) {
          return { ok: false, reason: 'overlap' };
        }
      }
    }

    mergedCells.set(anchorId, range);
    for (let r = range.startRow; r <= range.endRow; r++) {
      for (let c = range.startCol; c <= range.endCol; c++) {
        cellMergeMap.set(getCellId(r, c), anchorId);
      }
    }

    set((state) => ({
      mergedCells,
      cellMergeMap,
      dataVersion: state.dataVersion + 1,
    }));

    return { ok: true };
  },

  unmergeCells: (cellId) => {
    const anchorId = get().cellMergeMap.get(cellId);
    if (!anchorId) return false;
    const mergedCells = new Map(get().mergedCells);
    const range = mergedCells.get(anchorId);
    if (!range) return false;

    const cellMergeMap = new Map(get().cellMergeMap);
    for (let r = range.startRow; r <= range.endRow; r++) {
      for (let c = range.startCol; c <= range.endCol; c++) {
        cellMergeMap.delete(getCellId(r, c));
      }
    }
    mergedCells.delete(anchorId);

    set((state) => ({
      mergedCells,
      cellMergeMap,
      dataVersion: state.dataVersion + 1,
    }));
    return true;
  },
  
  getCell: (cellId) => {
    return get().cells.get(cellId);
  },
  
  selectCell: (cellId) => {
    set({
      selectedCells: new Set([cellId]),
      activeCell: cellId,
    });
  },
  
  selectRange: (start, end) => {
    const startPos = parseCellId(start);
    const endPos = parseCellId(end);
    
    const minRow = Math.min(startPos.row, endPos.row);
    const maxRow = Math.max(startPos.row, endPos.row);
    const minCol = Math.min(startPos.col, endPos.col);
    const maxCol = Math.max(startPos.col, endPos.col);
    
    const selected = new Set<string>();
    
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        selected.add(getCellId(row, col));
      }
    }
    
    set({ selectedCells: selected });
  },
  
  clearSelection: () => {
    set({ selectedCells: new Set() });
  },
  
  setActiveCell: (cellId) => {
    set({ activeCell: cellId });
  },
  
  setSelectedColumnId: (id) => {
    set({ selectedColumnId: id });
  },

  setSelectedColumnIds: (ids) => {
    set({ selectedColumnIds: ids });
  },

  setColumnHeaderColor: (columnId, color) => {
    set((state) => {
      const next = { ...state.columnHeaderColors };
      if (color) {
        next[columnId] = color;
      } else {
        delete next[columnId];
      }
      return { columnHeaderColors: next };
    });
  },
  
  setColumnWidth: (col, width) => {
    const columnWidths = new Map(get().columnWidths);
    columnWidths.set(col, width);
    set({ columnWidths });
  },
  
  setRowHeight: (row, height) => {
    const rowHeights = new Map(get().rowHeights);
    rowHeights.set(row, height);
    set({ rowHeights });
  },

  setIsFillDragging: (isDragging) => {
    set({ isFillDragging: isDragging });
  },

  setFillMenu: (menu) => {
    set({ fillMenu: menu });
  },
  
  recalculateAll: () => {
    const cells = new Map(get().cells);
    let engine = get().formulaEngine;

    if (!engine) {
      get().initFormulaEngine();
      engine = get().formulaEngine;
    }

    if (!engine) {
      return;
    }

    const { rows, cols } = get();
    syncEngineFromCells(engine, cells, rows, cols);
    engine.rebuildAndRecalculate();

    const sheetId = get().activeSheetId;
    const sheetPrefix = `${sheetId ?? 'default'}|`;
    const depsMap = new Map(
      Array.from(get().formulaDeps.entries()).filter(([key]) => !key.startsWith(sheetPrefix)),
    );
    const revMap = new Map(
      Array.from(get().formulaRevDeps.entries()).filter(([key]) => !key.startsWith(sheetPrefix)),
    );

    const refErrorCells = new Set<string>();
    cells.forEach((cellData, cellId) => {
      if (!cellData.formula) return;
      const cellKey = makeSheetKey(sheetId, cellId);
      const { deps, hasRefError } = parseFormulaDependencies(cellData.resolvedFormula ?? cellData.formula, rows, cols);
      const hasMissingDep = Array.from(deps).some(
        (dep) => resolveCellReference(dep, cells).type === 'REF_ERROR',
      );
      if (hasRefError || hasMissingDep) {
        refErrorCells.add(cellId);
        return;
      }
      const depKeys = new Set<string>();
      deps.forEach((dep) => depKeys.add(makeSheetKey(sheetId, dep)));
      addDependenciesForCell(cellKey, depKeys, depsMap, revMap);
    });

    cells.forEach((cellData, cellId) => {
      if (cellData.formula) {
        cells.set(cellId, {
          ...cellData,
          value: refErrorCells.has(cellId)
            ? '#REF'
            : getEngineCellValue(engine as HyperFormula, cellId),
        });
      }
    });

    set({ cells, formulaDeps: depsMap, formulaRevDeps: revMap });
  },
  setActiveSheetId: (sheetId) => {
    set({ activeSheetId: sheetId });
  },
  setActiveSurface: (surfaceId, tableId) => {
    set({ activeSurfaceId: surfaceId, activeTableId: tableId });
  },
  defineNamedRange: (sheetId, name, range, overwrite = false) => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new Error('Named range must have a name.');
    }
    const normalizedName = normalizeRangeName(trimmedName);
    const rangesForSheet = get().namedRanges[sheetId] || {};
    const existing = rangesForSheet[normalizedName];
    if (existing && existing === range) return;
    if (existing && existing !== range && !overwrite) {
      throw new Error(`Named range already exists: ${trimmedName}`);
    }
    set((state) => ({
      namedRanges: {
        ...state.namedRanges,
        [sheetId]: {
          ...rangesForSheet,
          [normalizedName]: range,
        },
      },
    }));
  },
  getNamedRange: (sheetId, name) => {
    const normalizedName = normalizeRangeName(name);
    return get().namedRanges[sheetId]?.[normalizedName];
  },
  resolveFormulaWithNamedRanges: (sheetId, formula) => {
    if (!sheetId) return formula;
    const rangesForSheet = get().namedRanges[sheetId] || {};
    const rangeNames = Object.keys(rangesForSheet);
    if (!rangeNames.length) return formula;

    const body = formula.startsWith('=') ? formula.slice(1) : formula;
    const identifierRegex = /\b[A-Za-z_][A-Za-z0-9_]*\b/g;
    let match: RegExpExecArray | null;
    while ((match = identifierRegex.exec(body)) !== null) {
      const name = match[0];
      const nextChar = body[match.index + name.length];
      if (nextChar === '(') continue;
      if (/^[A-Za-z]+[0-9]+$/.test(name)) continue;
      const upper = name.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') continue;
      const normalized = normalizeRangeName(name);
      if (!rangesForSheet[normalized]) {
        throw new Error(`Named range not found: ${name}`);
      }
    }

    const sortedNames = rangeNames.sort((a, b) => b.length - a.length);
    let resolved = formula;
    sortedNames.forEach((nameKey) => {
      const range = rangesForSheet[nameKey];
      const escaped = escapeRegExp(nameKey);
      const regex = new RegExp(`(^|[^A-Za-z0-9_])(${escaped})(?![A-Za-z0-9_])`, 'gi');
      resolved = resolved.replace(regex, (full, prefix) => `${prefix}${range}`);
    });

    return resolved;
  },
}));

export const createSpreadsheetStore = createInternalSpreadsheetStore;
const globalSpreadsheetStore = createInternalSpreadsheetStore();
export const useSpreadsheetStore = globalSpreadsheetStore;
// Initialize formula engine on store creation

if (typeof window !== 'undefined') {
  setTimeout(() => {
    globalSpreadsheetStore.getState().initFormulaEngine();
  }, 0);
}

