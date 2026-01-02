import type { ExecutionPlan } from '../interpretation/ExecutionPlan';
import { validateExecutionPlan, type ValidationResult } from '../validation/ExecutionPlanValidator';
import { useSpreadsheetStore, parseCellId } from '../../stores/spreadsheetStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { useEditorStore } from '../../stores/editorStore';

export type ExecutionResult = {
  executed: boolean;
  rejection?: ValidationResult;
};

export type KernelExecutor = (plan: ExecutionPlan) => void;

export type KernelExecutorMap = Record<string, KernelExecutor>;

const resolveActiveTableId = () => {
  const doc = useEditorStore.getState().getActiveDocument();
  if (!doc || doc.type !== 'spreadsheet') return null;
  let parsed: any = null;
  try {
    parsed = JSON.parse(doc.content || '{}');
  } catch {
    parsed = null;
  }
  const sheets = Array.isArray(parsed?.sheets) ? parsed.sheets : [];
  if (!sheets.length) return null;
  const sheetId =
    useSpreadsheetStore.getState().activeSheetId || parsed?.activeSheetId || sheets[0]?.id;
  const sheet = sheets.find((s: any) => s.id === sheetId) || sheets[0];
  return typeof sheet?.tableId === 'string' ? sheet.tableId : null;
};

const coerceNumeric = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};

export const findAverageExecutor: KernelExecutor = () => {
  const spreadsheet = useSpreadsheetStore.getState();
  const dataStore = useDataStoreStore.getState();
  const activeCell = spreadsheet.activeCell;
  if (!activeCell) {
    throw new Error('missing_active_cell');
  }
  const selectionIds =
    spreadsheet.selectedCells.size > 0
      ? Array.from(spreadsheet.selectedCells)
      : [activeCell];
  if (!selectionIds.length) {
    throw new Error('empty_selection');
  }
  const numericValues: number[] = [];
  for (const id of selectionIds) {
    const cell = spreadsheet.getCell(id);
    const num = coerceNumeric(cell?.value);
    if (num === null) {
      throw new Error('non_numeric_selection');
    }
    numericValues.push(num);
  }
  if (!numericValues.length) {
    throw new Error('empty_selection');
  }
  const mean =
    numericValues.reduce((sum, value) => sum + value, 0) / numericValues.length;
  const tableId = resolveActiveTableId();
  if (!tableId) {
    throw new Error('missing_table');
  }
  const table = dataStore.getTable(tableId);
  if (!table) {
    throw new Error('missing_table');
  }
  const { row, col } = parseCellId(activeCell);
  const rowId = table.rowData?.[row]?.id;
  const colId = table.columns?.[col]?.id;
  if (!rowId || !colId) {
    throw new Error('invalid_target');
  }
  dataStore.updateCellValue(tableId, rowId, colId, mean);
  spreadsheet.setCellValue(activeCell, mean);
};

export const executePlan = (
  plan: ExecutionPlan,
  executors: KernelExecutorMap,
): ExecutionResult => {
  const validation = validateExecutionPlan(plan);
  if (!validation.valid) {
    return { executed: false, rejection: validation };
  }
  const executor = executors[plan.action];
  if (typeof executor !== 'function') {
    return { executed: false, rejection: { valid: false, reason: 'no_executor' } };
  }
  executor(plan);
  return { executed: true };
};
