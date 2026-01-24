import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Document } from '../stores/editorStore';
import { useDataStoreStore } from '../stores/dataStoreStore';
import { SourceColumnType, useSourceRegistryStore } from '../stores/sourceRegistryStore';
import {
  useSpreadsheetStore,
  parseCellId,
  getCellId,
  createSpreadsheetStore,
} from '../stores/spreadsheetStore';
import {
  createColumnSchema,
  type TableData,
  type ColumnSchema,
  type RowData,
  type CellValue,
  type Cell,
  type ColumnType,
} from '../models/dataStore';
import { getSpreadsheetStoreByBlockId } from './SpreadsheetStoreProvider';
import { ContextAnalyzer } from '../commandPalette/context/ContextAnalyzer';
import { getSuggestions, type Suggestion } from '../commandPalette/suggestions/AISuggestionGenerator';
import {
  QuantumSelectionPalette,
  type DerivedTableRequest,
} from '../components/Spreadsheet/QuantumSelectionPalette';
import { CanvasSectionRenderer } from './CanvasSectionRenderer';
import { arrayMove } from '@dnd-kit/sortable';
import { getCommandPaletteController } from '../commandPalette/controller';
import { DEFAULT_DERIVED_TABLE_INTENT } from './blockTypes';
import {
  DEFAULT_AUDIENCE_VARIANT,
  type AudienceVariant,
} from './audienceVariants';
import {
  applyDerivedTableIntentExecutionPlan,
  buildDerivedTableIntentExecutionPlan,
} from '../Services/intentService';
import { buildPresentationMap, type PresentationMap } from '../Services/presentationMappingService';
import { buildPresentationExportModel } from '../Services/presentationExportModel';
import type { PresentationPreviewSource } from '../Services/presentationPreviewState';
import {
  clearSpreadsheetContent,
  clearSpreadsheetTableModel,
  clearTextContent,
  convertHtmlToPlainText,
  formatTableModelAsPlainText,
  registerSpreadsheetContent,
  registerSpreadsheetTableModel,
  registerTextContent,
  type SpreadsheetTableModel,
} from '../Services/presentationContentRegistry';
import type {
  BaseBlock,
  BlockType,
  CanvasSection,
  CanvasState,
  ChartBlock,
  DerivedTableBlock,
  DerivedTableLogic,
  DerivedTableSchemaColumn,
  DerivedTableSource,
  InsightBlock,
  SpreadsheetViewBlock,
  TextBlock,
  TextNormalizationReceipt,
} from './blockTypes';
import type { NormalizationResult } from '../utils/textStructureNormalizer';
import type { Assertion } from '../truth/assertions';
import { TextContext } from './textContext';
import { TextActionHandler, TextPreviewPayload } from '../ai/previewTypes';
import TextStructureNormalizationModal from '../components/Editor/TextStructureNormalizationModal';
import {
  getCanvasGuidance,
  type GuidanceContext,
  type GuidanceHint,
} from '../ai/guidance/guidanceAnalyzer';
import type { UndoRedoState } from '../components/SystemTopBar/types';

type DerivedVersionRecord = {
  spreadsheetVersion?: number | null;
  tableVersion?: number | null;
};

const computeSelectionBounds = (ids: string[]) => {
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

const TEXT_SUGGESTIONS: Suggestion[] = [
  {
    id: 'text_improve_clarity',
    label: 'Improve clarity',
    description: 'Make the selected paragraph easier to understand.',
  },
  {
    id: 'text_rewrite_professional',
    label: 'Rewrite more professionally',
    description: 'Adjust word choice and tone for a polished voice.',
  },
  {
    id: 'text_make_concise',
    label: 'Make this more concise',
    description: 'Trim filler words while keeping the meaning intact.',
  },
  {
    id: 'text_summarize_paragraph',
    label: 'Summarize this paragraph',
    description: 'Capture the key takeaway in a short summary.',
  },
  {
    id: 'text_change_tone_formal',
    label: 'Change tone to formal',
    description: 'Switch to a more formal, professional voice.',
  },
];

const AGGREGATE_SUGGESTIONS: Record<
  string,
  { fn: 'SUM' | 'AVERAGE' | 'COUNT'; description: string }
> = {
  suggestion_average: {
    fn: 'AVERAGE',
    description: 'Insert an AVERAGE formula for the current selection.',
  },
  suggestion_sum: {
    fn: 'SUM',
    description: 'Insert a SUM formula for the current selection.',
  },
  suggestion_count: {
    fn: 'COUNT',
    description: 'Insert a COUNT formula for the current selection.',
  },
};

const mapSourceColumnType = (type?: SourceColumnType): ColumnType => {
  switch (type) {
    case 'number':
    case 'percent':
      return 'number';
    case 'currency':
      return 'currency';
    case 'date':
      return 'date';
    case 'text':
    default:
      return 'string';
  }
};

const buildCellsFromRowData = (rows: RowData[], columns: ColumnSchema[]) => {
  const cells: Record<string, Cell> = {};
  rows.forEach((row, rowIndex) => {
    columns.forEach((column, columnIndex) => {
      const value = row.values?.[column.id];
      if (value === undefined || value === null) return;
      cells[getCellId(rowIndex, columnIndex)] = { value };
    });
  });
  return cells;
};

const collapseSpaces = (value: string) => value.replace(/\s+/g, ' ').trim();

const removeFillerWords = (value: string) => {
  const fillers = ['very', 'really', 'just', 'basically', 'actually', 'quite', 'literally'];
  const pattern = new RegExp(`\\b(${fillers.join('|')})\\b`, 'gi');
  return value.replace(pattern, '').replace(/\s{2,}/g, ' ').trim();
};

const ensureChange = (original: string, transformed: string) => {
  const trimmedOriginal = original.trim();
  const trimmedTransformed = transformed.trim();
  if (!trimmedTransformed) {
    return trimmedOriginal;
  }
  if (trimmedTransformed === trimmedOriginal) {
    return `${trimmedTransformed} (refined)`;
  }
  return trimmedTransformed;
};

const TEXT_PREVIEW_TRANSFORMS: Record<
  string,
  { reason: string; transform: (text: string) => string }
> = {
  text_improve_clarity: {
    reason: 'Clarifies sentence structure with cleaner wording.',
    transform: (value) => {
      const base = collapseSpaces(value);
      const final = base.endsWith('.') ? base : `${base}.`;
      return ensureChange(value, final);
    },
  },
  text_rewrite_professional: {
    reason: 'Adjusts the tone to sound more professional and composed.',
    transform: (value) => {
      const polished = collapseSpaces(value)
        .replace(/\bI\b/gi, 'the author')
        .replace(/\bmy\b/gi, 'the author’s')
        .replace(/\byou\b/gi, 'the reader')
        .replace(/\bwe\b/gi, 'our team');
      const capitalized =
        polished.charAt(0).toUpperCase() + polished.slice(1);
      return ensureChange(value, capitalized);
    },
  },
  text_make_concise: {
    reason: 'Removes filler words to keep the idea concise.',
    transform: (value) => ensureChange(value, removeFillerWords(value)),
  },
  text_summarize_paragraph: {
    reason: 'Summarizes the paragraph into a single key sentence.',
    transform: (value) => {
      const normalized = collapseSpaces(value);
      const sentences = normalized.split(/(?<=[.!?])\s+/);
      const summary =
        sentences.length > 1 ? `${sentences[0]}…` : sentences[0];
      return ensureChange(value, summary);
    },
  },
  text_change_tone_formal: {
    reason: 'Delivers a formal tone with polished phrasing.',
    transform: (value) => {
      const formal = collapseSpaces(value)
        .replace(/\bgonna\b/gi, 'going to')
        .replace(/\b(pls|please)\b/gi, 'kindly')
        .replace(/\b(yeah|yep)\b/gi, 'yes')
        .replace(/\beth\b/gi, 'the');
      return ensureChange(value, `Kindly ${formal}`);
    },
  },
};

export type TemplateId =
  | 'blank'
  | 'executive'
  | 'fpna'
  | 'sales'
  | 'research';

export type TemplateSectionSchema = {
  title: string;
  blocks: BlockType[];
};

export interface TemplateDefinition {
  id: TemplateId;
  name: string;
  description: string;
  sections: TemplateSectionSchema[];
}

export const TEMPLATE_DEFINITIONS: TemplateDefinition[] = [
  {
    id: 'blank',
    name: 'Blank Canvas',
    description: 'Start with a clean slate.',
    sections: [{ title: 'Untitled Section', blocks: ['text'] }],
  },
  {
    id: 'executive',
    name: 'Executive Business Review',
    description: 'Structure with summary, KPIs, and outlook.',
    sections: [
      { title: 'Executive Summary', blocks: ['text'] },
      { title: 'KPI Overview', blocks: ['spreadsheet', 'derived_table'] },
      { title: 'Performance Drivers', blocks: ['chart'] },
      { title: 'Risks & Outlook', blocks: ['text'] },
    ],
  },
  {
    id: 'fpna',
    name: 'FP&A Monthly Close Pack',
    description: 'Capture close narratives, reconciliations, and variances.',
    sections: [
      { title: 'Close Summary', blocks: ['text'] },
      { title: 'Financial Statements', blocks: ['spreadsheet'] },
      { title: 'Variance Analysis', blocks: ['derived_table'] },
      { title: 'Commentary & Notes', blocks: ['text'] },
    ],
  },
  {
    id: 'sales',
    name: 'Sales Pipeline & Forecast Review',
    description: 'Review coverage, forecast, and pipeline risks.',
    sections: [
      { title: 'Pipeline Snapshot', blocks: ['spreadsheet'] },
      { title: 'Forecast Outlook', blocks: ['derived_table'] },
      { title: 'Coverage & Risks', blocks: ['text'] },
    ],
  },
  {
    id: 'research',
    name: 'Research / Evidence Report',
    description: 'Document objectives, evidence, findings, and next steps.',
    sections: [
      { title: 'Objective & Hypothesis', blocks: ['text'] },
      { title: 'Data & Evidence', blocks: ['spreadsheet'] },
      { title: 'Findings', blocks: ['derived_table'] },
      { title: 'Next Steps', blocks: ['text'] },
    ],
  },
];

const createTemplateTextBlock = (id: string): TextBlock => ({
  id,
  type: 'text',
  content: '',
  normalizationReceipts: [],
});

type NormalizationRequest = {
  blockId: string;
  originalHtml: string;
  originalText: string;
};

const createTemplateSpreadsheetBlock = (id: string): SpreadsheetViewBlock => ({
  id,
  type: 'spreadsheet',
  tableId: `${id}-sheet`,
});

const createTemplateDerivedBlock = (id: string): DerivedTableBlock => ({
  id,
  type: 'derived_table',
  title: '',
  sources: [],
  logic: {
    selectedColumns: [],
    filters: [],
    groupBy: [],
    aggregations: [],
    renames: {},
    sortBy: [],
  },
  schema: [],
  originalIntent: '',
  lastRegeneratedIntent: '',
  generatedAt: new Date().toISOString(),
  isChartable: false,
  resolvedData: { columns: [], rows: [] },
  columns: [],
  rows: [],
  hasData: false,
});

const createTemplateChartBlock = (id: string): ChartBlock => ({
  id,
  type: 'chart',
  sourceTableId: `${id}-source`,
});

export const createTemplateSections = (templateId: TemplateId): CanvasSection[] => {
  const template =
    TEMPLATE_DEFINITIONS.find((entry) => entry.id === templateId) ?? TEMPLATE_DEFINITIONS[0];
  return template.sections.map((section, sectionIndex) => ({
    id: `template-${templateId}-section-${sectionIndex}`,
    title: section.title,
    order: sectionIndex,
    blocks: section.blocks.map((blockType, blockIndex) =>
      (() => {
        const blockId = `template-${templateId}-section-${sectionIndex}-block-${blockIndex}`;
        if (blockType === 'text') return createTemplateTextBlock(blockId);
        if (blockType === 'spreadsheet') return createTemplateSpreadsheetBlock(blockId);
        if (blockType === 'derived_table') return createTemplateDerivedBlock(blockId);
        if (blockType === 'chart') return createTemplateChartBlock(blockId);
        return { id: blockId, type: blockType };
      })(),
    ),
  }));
};

const SCROLL_IDLE_MS = 320;
const DEV_EXPORT_DEBUG = false;

const buildTextSignature = (text: string) => {
  const head = text.slice(0, 24);
  const tail = text.slice(-24);
  return `${text.length}:${head}:${tail}`;
};

const normalizeCellText = (value: unknown) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

interface CanvasEditorProps {
  document: Document;
  projectId: string | null;
  onSuggestionsChange?: (suggestions: Suggestion[]) => void;
  onRegisterPreviewHandler?: (handler: ((suggestion: Suggestion) => void) | null) => void;
  onPreviewStateChange?: (
    payload: TextPreviewPayload | null,
    actions?: { onApply: () => void; onCancel: () => void },
  ) => void;
  onPresentationMapChange?: (source: PresentationPreviewSource) => void;
  onGuidanceChange?: (guidance: GuidanceHint[]) => void;
  audienceVariant?: AudienceVariant;
  onToolbarStateChange?: (state: UndoRedoState) => void;
  initialTemplateId?: TemplateId | null;
  initialTemplateDocumentId?: string | null;
  onInitialTemplateApplied?: () => void;
  isDataDropMode?: boolean;
}

const createDefaultSections = (): CanvasSection[] => createTemplateSections('blank');

type RangeBounds = {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
};

const parseRangeString = (range: string): RangeBounds | null => {
  if (!range) return null;
  const parts = range.split(':').map((segment) => segment.trim()).filter(Boolean);
  if (!parts.length) return null;
  const start = parseCellId(parts[0]);
  if (!start) return null;
  const end = parseCellId(parts[1] ?? parts[0]);
  if (!end) return null;
  const startRow = Math.min(start.row, end.row);
  const endRow = Math.max(start.row, end.row);
  const startCol = Math.min(start.col, end.col);
  const endCol = Math.max(start.col, end.col);
  return { startRow, endRow, startCol, endCol };
};

const collectRangeValues = (
  table: TableData,
  bounds: RangeBounds,
): Array<Array<string | number | boolean | null>> => {
  const values: Array<Array<string | number | boolean | null>> = [];
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    const rowEntry = table.rowData?.[row];
    const rowValues: Array<string | number | boolean | null> = [];
    for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
      const columnId = table.columns?.[col]?.id;
      let cellValue: string | number | boolean | null = null;
      if (rowEntry && columnId) {
        cellValue = rowEntry.values?.[columnId] ?? null;
      }
      if ((cellValue === null || cellValue === undefined) && table.cells) {
        const key = getCellId(row, col);
        cellValue = table.cells[key]?.value ?? null;
      }
      rowValues.push(cellValue ?? null);
    }
    values.push(rowValues);
  }
  return values;
};

const clampBoundsToLimits = (
  bounds: RangeBounds,
  maxRows: number,
  maxCols: number,
): RangeBounds | null => {
  if (maxRows <= 0 || maxCols <= 0) return null;
  const maxRow = Math.max(0, maxRows - 1);
  const maxCol = Math.max(0, maxCols - 1);
  const startRow = Math.max(0, Math.min(bounds.startRow, maxRow));
  const endRow = Math.max(0, Math.min(bounds.endRow, maxRow));
  const startCol = Math.max(0, Math.min(bounds.startCol, maxCol));
  const endCol = Math.max(0, Math.min(bounds.endCol, maxCol));
  if (startRow > endRow || startCol > endCol) return null;
  return { startRow, endRow, startCol, endCol };
};

type SpreadsheetStore = ReturnType<typeof createSpreadsheetStore>;

const collectRangeValuesFromSpreadsheetStore = (
  store: SpreadsheetStore | null,
  bounds: RangeBounds,
): Array<Array<string | number | boolean | null>> => {
  const values: Array<Array<string | number | boolean | null>> = [];
  if (!store) return values;
  const state = store.getState();
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    const rowValues: Array<string | number | boolean | null> = [];
    for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
      const cellId = getCellId(row, col);
      const cell = state.getCell(cellId);
      rowValues.push(cell?.value ?? null);
    }
    values.push(rowValues);
  }
  return values;
};

const buildRangeColumnPlaceholders = (bounds: RangeBounds) => {
  const columnNames: string[] = [];
  for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
    columnNames.push(`Column ${col + 1}`);
  }
  return columnNames;
};

const buildRangeString = (bounds: RangeBounds): string => {
  const start = getCellId(bounds.startRow, bounds.startCol);
  const end = getCellId(bounds.endRow, bounds.endCol);
  return start === end ? start : `${start}:${end}`;
};

const deriveColumnNames = (table: TableData, bounds: RangeBounds): string[] => {
  const names: string[] = [];
  for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
    const column = table.columns?.[col];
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
};

const formatNumericValue = (value: number) => {
  if (!Number.isFinite(value)) return String(value);
  const formatted = value.toFixed(2).replace(/\.?0+$/, '');
  return formatted;
};

const summarizeColumnValues = (values: Array<string | number | boolean | null>) => {
  const numericValues = values.filter((value): value is number => typeof value === 'number');
  if (numericValues.length > 0) {
    const total = numericValues.reduce((acc, num) => acc + num, 0);
    const avg = total / numericValues.length;
    const minimum = Math.min(...numericValues);
    const maximum = Math.max(...numericValues);
    return `Average ${formatNumericValue(avg)}, Min ${formatNumericValue(
      minimum,
    )}, Max ${formatNumericValue(maximum)}`;
  }
  const textValues = values.filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  if (textValues.length > 0) {
    const unique = Array.from(new Set(textValues));
    const preview = unique.slice(0, 2).join(', ');
    const extra = unique.length > 2 ? ` +${unique.length - 2} more` : '';
    return `Samples: ${preview}${extra}`;
  }
  const booleanValues = values.filter((value): value is boolean => typeof value === 'boolean');
  if (booleanValues.length > 0) {
    const trueCount = booleanValues.filter(Boolean).length;
    return `${trueCount}/${booleanValues.length} true`;
  }
  return 'No values available';
};

const buildDerivedTableRows = (
  range: string,
  columnNames: string[],
  values: Array<Array<string | number | boolean | null>>,
) => {
  const rows: string[][] = [];
  const rowCount = values.length;
  rows.push(['Source range', range]);
  rows.push(['Row count', `${rowCount} row${rowCount === 1 ? '' : 's'}`]);
  columnNames.forEach((columnName, columnIndex) => {
    const columnValues = values.map((row) => row[columnIndex] ?? null);
    rows.push([columnName, summarizeColumnValues(columnValues)]);
  });
  return rows;
};

type ResolvedCell =
  | { kind: 'empty' }
  | { kind: 'numeric'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'invalid' };

const parseResolvedCell = (value: unknown): ResolvedCell => {
  if (value === null || value === undefined) return { kind: 'empty' };
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? { kind: 'numeric', value }
      : { kind: 'invalid' };
  }
  if (typeof value === 'boolean') {
    return { kind: 'text', value: value ? 'true' : 'false' };
  }
  const text = String(value).trim();
  if (!text) return { kind: 'empty' };
  if (/^[-+]?\d+(\.\d+)?$/.test(text)) {
    const parsed = Number(text);
    return Number.isFinite(parsed)
      ? { kind: 'numeric', value: parsed }
      : { kind: 'invalid' };
  }
  return { kind: 'text', value: text };
};

const resolveChartability = (
  columnNames: string[],
  values: Array<Array<string | number | boolean | null>>,
) => {
  if (!columnNames.length || values.length === 0) {
    return { isChartable: false, chartReason: 'No data available.' };
  }

  const columnStats = columnNames.map((name, index) => {
    let numericCount = 0;
    let textCount = 0;
    let invalidCount = 0;
    let nonEmpty = 0;
    values.forEach((row) => {
      const cell = parseResolvedCell(row?.[index]);
      if (cell.kind === 'empty') return;
      nonEmpty += 1;
      if (cell.kind === 'numeric') numericCount += 1;
      else if (cell.kind === 'invalid') invalidCount += 1;
      else textCount += 1;
    });
    const trimmed = String(name ?? '').trim();
    const label = trimmed || `Column ${index + 1}`;
    return {
      index,
      label,
      nonEmpty,
      numericCount,
      textCount,
      invalidCount,
    };
  });

  const populatedColumns = columnStats.filter((stat) => stat.nonEmpty > 0);
  if (populatedColumns.length === 0) {
    return { isChartable: false, chartReason: 'No data available.' };
  }

  const mixedColumns = populatedColumns.filter(
    (stat) =>
      stat.invalidCount > 0 ||
      (stat.numericCount > 0 && stat.textCount > 0),
  );
  if (mixedColumns.length > 0) {
    return {
      isChartable: false,
      chartReason: 'Mixed data types prevent charting.',
    };
  }

  const numericColumns = populatedColumns.filter(
    (stat) => stat.numericCount > 0 && stat.textCount === 0,
  );
  const categoricalColumns = populatedColumns.filter(
    (stat) => stat.textCount > 0 && stat.numericCount === 0,
  );

  if (numericColumns.length === 0) {
    return { isChartable: false, chartReason: 'No numeric metric found.' };
  }
  if (numericColumns.length > 1) {
    return { isChartable: false, chartReason: 'Multiple numeric metrics found.' };
  }
  if (categoricalColumns.length === 0) {
    return { isChartable: false, chartReason: 'No categorical dimension found.' };
  }
  if (categoricalColumns.length > 1) {
    return {
      isChartable: false,
      chartReason: 'Multiple categorical dimensions found.',
    };
  }

  return {
    isChartable: true,
    chartSpec: {
      categoryKey: categoricalColumns[0].label,
      metricKey: numericColumns[0].label,
    },
  };
};

const createDerivedTableBlock = (options: {
  blockId: string;
  tableId: string;
  sourceBlockId?: string;
  range: string;
  columnNames: string[];
  values: Array<Array<string | number | boolean | null>>;
  intent?: string;
  originalIntent?: string;
  generatedAt?: string;
  hasData?: boolean;
  isStale?: boolean;
  logic?: DerivedTableLogic;
  schema?: DerivedTableSchemaColumn[];
  sources?: DerivedTableSource[];
}): DerivedTableBlock => {
  const normalizedIntent =
    options.intent?.trim() || DEFAULT_DERIVED_TABLE_INTENT;
  const originalIntent = options.originalIntent || normalizedIntent;
  const hasData =
    options.hasData ?? (options.values.length > 0 && options.columnNames.length > 0);
  const chartMeta = resolveChartability(options.columnNames, options.values);
  const summaryRows = hasData
    ? buildDerivedTableRows(options.range, options.columnNames, options.values)
    : [];
  const summaryModel = {
    columns: ['Column', 'Summary'],
    rows: summaryRows,
    sourceRange: options.range,
    rowCount: options.values.length,
  };
  const executionPlan = buildDerivedTableIntentExecutionPlan(
    normalizedIntent,
    summaryModel,
  );
  const executionResult = executionPlan
    ? applyDerivedTableIntentExecutionPlan(executionPlan, summaryModel)
    : null;
  const finalSummary = executionResult?.summary ?? summaryModel;
  return {
    id: options.blockId,
    type: 'derived_table',
    sourceTableId: options.tableId,
    sourceBlockId: options.sourceBlockId ?? 'unknown',
    sourceRange: options.range,
    originalIntent,
    lastRegeneratedIntent: normalizedIntent,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    isChartable: chartMeta.isChartable,
    chartReason: chartMeta.chartReason,
    chartSpec: chartMeta.chartSpec,
    logic:
      options.logic ?? {
        selectedColumns: [],
        filters: [],
        groupBy: [],
        aggregations: [],
        renames: {},
        sortBy: [],
      },
    resolvedData: {
      columns: options.columnNames,
      rows: options.values,
    },
    schema:
      options.schema ??
      options.columnNames.map((name) => ({
        name,
        type: 'text',
      })),
    sources: options.sources ?? [],
    columns: finalSummary.columns,
    rows: finalSummary.rows,
    summaryRowMeta: executionResult?.rowMeta,
    hasData,
    isStale: options.isStale ?? false,
  };
};

type CanvasHistoryState = {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
};

type CanvasAction =
  | { type: 'ADD_SECTION'; section: CanvasSection }
  | { type: 'UPDATE_SECTION_TITLE'; sectionId: string; title: string }
  | { type: 'ADD_BLOCK'; sectionId: string; block: BaseBlock }
  | { type: 'INSERT_BLOCK'; sectionId: string; block: BaseBlock; index: number }
  | { type: 'DELETE_BLOCK'; sectionId: string; blockId: string }
  | { type: 'MOVE_BLOCK'; sectionId: string; from: number; to: number }
  | { type: 'UPDATE_BLOCK'; sectionId: string; blockId: string; block: BaseBlock }
  | { type: 'MARK_DERIVED_TABLES_STALE_BY_ID'; blocks: { sectionId: string; blockId: string }[] }
  | { type: 'ADD_BLOCK_ASSERTION'; sectionId: string; blockId: string; assertion: Assertion }
  | { type: 'SET_SECTIONS'; sections: CanvasSection[] }
  | { type: 'UNDO' }
  | { type: 'REDO' };

const createInitialHistory = (): CanvasHistoryState => ({
  past: [],
  present: { sections: createDefaultSections() },
  future: [],
});

const pushPresent = (
  state: CanvasHistoryState,
  nextPresent: CanvasState,
): CanvasHistoryState => ({
  past: [...state.past, state.present],
  present: nextPresent,
  future: [],
});

const canvasReducer = (
  state: CanvasHistoryState,
  action: CanvasAction,
): CanvasHistoryState => {
  switch (action.type) {
    case 'ADD_SECTION':
      return pushPresent(state, {
        sections: [...state.present.sections, action.section],
      });
    case 'UPDATE_SECTION_TITLE':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? { ...section, title: action.title }
            : section,
        ),
      });
    case 'ADD_BLOCK':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? { ...section, blocks: [...section.blocks, action.block] }
            : section,
        ),
      });
    case 'INSERT_BLOCK': {
      return pushPresent(state, {
        sections: state.present.sections.map((section) => {
          if (section.id !== action.sectionId) return section;
          const idx = Math.min(
            Math.max(action.index, 0),
            section.blocks.length,
          );
          return {
            ...section,
            blocks: [
              ...section.blocks.slice(0, idx),
              action.block,
              ...section.blocks.slice(idx),
            ],
          };
        }),
      });
    }
    case 'DELETE_BLOCK':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? {
                ...section,
                blocks: section.blocks.filter(
                  (block) => block.id !== action.blockId,
                ),
              }
            : section,
        ),
      });
    case 'UPDATE_BLOCK':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? {
                ...section,
                blocks: section.blocks.map((block) =>
                  block.id === action.blockId ? action.block : block,
                ),
              }
            : section,
        ),
      });
    case 'ADD_BLOCK_ASSERTION': {
      return pushPresent(state, {
        sections: state.present.sections.map((section) => {
          if (section.id !== action.sectionId) return section;
          return {
            ...section,
            blocks: section.blocks.map((block) => {
              if (block.id !== action.blockId || block.type !== 'text') {
                return block;
              }
              const textBlock = block as TextBlock;
              return {
                ...textBlock,
                assertions: [...(textBlock.assertions ?? []), action.assertion],
              };
            }),
          };
        }),
      });
    }
    case 'MARK_DERIVED_TABLES_STALE_BY_ID': {
      const staleKeys = new Set(action.blocks.map((item) => `${item.sectionId}:${item.blockId}`));
      return pushPresent(state, {
        sections: state.present.sections.map((section) => ({
          ...section,
          blocks: section.blocks.map((block) => {
            const key = `${section.id}:${block.id}`;
            if (
              staleKeys.has(key) &&
              block.type === 'derived_table' &&
              !(block as DerivedTableBlock).isStale
            ) {
              return {
                ...(block as DerivedTableBlock),
                isStale: true,
              };
            }
            return block;
          }),
        })),
      });
    }
    case 'MOVE_BLOCK': {
      return pushPresent(state, {
        sections: state.present.sections.map((section) => {
          if (section.id !== action.sectionId) return section;
          if (
            action.from < 0 ||
            action.to < 0 ||
            action.from >= section.blocks.length ||
            action.to >= section.blocks.length
          ) {
            return section;
          }
          return {
            ...section,
            blocks: arrayMove(section.blocks, action.from, action.to),
          };
        }),
      });
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        past: [...state.past, state.present],
        present: next,
        future: rest,
      };
    }
    case 'SET_SECTIONS':
      return pushPresent(state, {
        sections: action.sections,
      });
    default:
      return state;
  }
};

export const CanvasEditor: React.FC<CanvasEditorProps> = ({
  document: canvasDocument,
  projectId,
  onSuggestionsChange = () => {},
  onRegisterPreviewHandler,
  onPreviewStateChange,
  onPresentationMapChange,
  onGuidanceChange = () => {},
  audienceVariant = DEFAULT_AUDIENCE_VARIANT,
  onToolbarStateChange = () => {},
  initialTemplateId = null,
  initialTemplateDocumentId = null,
  onInitialTemplateApplied,
  isDataDropMode = false,
}) => {
  void canvasDocument;
  void projectId;

  const hasDataStore = useDataStoreStore((s) => Boolean(s.dataStore));
  const createTableData = useDataStoreStore((s) => s.createTableData);
  const updateCellValue = useDataStoreStore((s) => s.updateCellValue);
  const subscribeToData = useDataStoreStore((s) => s.subscribeToData);
  const getSource = useSourceRegistryStore((s) => s.getSource);
  const variantMode = audienceVariant ?? DEFAULT_AUDIENCE_VARIANT;

  const [history, dispatch] = useReducer(
    canvasReducer,
    createInitialHistory(),
  );
  const canvasState = history.present;
  const [normalizationRequest, setNormalizationRequest] = useState<NormalizationRequest | null>(null);
  const emptyDataDropState = isDataDropMode && canvasState.sections.length === 0;
  const templateAppliedRef = useRef<{ docId: string | null; templateId: TemplateId | null }>({
    docId: null,
    templateId: null,
  });
  const generateBlockId = useCallback(
    () => `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [],
  );
  const instantiateTemplateBlock = useCallback(
    (templateId: TemplateId, blockType: BlockType): BaseBlock | null => {
      const blockId = generateBlockId();
      switch (blockType) {
        case 'text':
          return {
            id: blockId,
            type: 'text',
            content: '',
          };
        case 'spreadsheet':
          if (!hasDataStore) return null;
          const tableData = createTableData(
            `Template_${templateId}_${blockId}`,
            6,
            5,
          );
          return {
            id: blockId,
            type: 'spreadsheet',
            tableId: tableData.id,
          } as SpreadsheetViewBlock;
        case 'derived_table':
          return createDerivedTableBlock({
            blockId,
            tableId: '',
            range: '',
            columnNames: [],
            values: [],
            intent: DEFAULT_DERIVED_TABLE_INTENT,
            originalIntent: DEFAULT_DERIVED_TABLE_INTENT,
            hasData: false,
            logic: {
              selectedColumns: [],
              filters: [],
              groupBy: [],
              aggregations: [],
              renames: {},
              sortBy: [],
            },
            schema: [],
            sources: [],
          });
        case 'chart':
          return {
            id: blockId,
            type: 'chart',
            sourceTableId: '',
          };
        case 'insight':
          return {
            id: blockId,
            type: 'insight',
            sourceBlockId: '',
            sourceType: null,
          };
        default:
          return null;
      }
    },
    [
      createDerivedTableBlock,
      createTableData,
      generateBlockId,
      hasDataStore,
    ],
  );
  const buildTemplateSections = useCallback(
    (templateId: TemplateId): CanvasSection[] => {
      const template =
        TEMPLATE_DEFINITIONS.find((entry) => entry.id === templateId) ??
        TEMPLATE_DEFINITIONS[0];
      return template.sections.map((section, index) => {
        const blocks = section.blocks
          .map((blockType) => instantiateTemplateBlock(templateId, blockType))
          .filter((block): block is BaseBlock => Boolean(block));
        return {
          id: `template-${templateId}-section-${index}-${Date.now()}`,
          title: section.title,
          order: index,
          blocks,
        };
      });
    },
    [instantiateTemplateBlock],
  );
  const applyTemplateScaffold = useCallback(
    (templateId: TemplateId) => {
      if (!hasDataStore) return;
      const sections = buildTemplateSections(templateId);
      dispatch({
        type: 'SET_SECTIONS',
        sections,
      });
    },
    [buildTemplateSections, dispatch, hasDataStore],
  );

  useEffect(() => {
    if (
      !canvasDocument?.id ||
      !initialTemplateId ||
      initialTemplateDocumentId !== canvasDocument.id
    ) {
      return;
    }
    if (
      templateAppliedRef.current.docId === canvasDocument.id &&
      templateAppliedRef.current.templateId === initialTemplateId
    ) {
      return;
    }
    applyTemplateScaffold(initialTemplateId);
    templateAppliedRef.current = {
      docId: canvasDocument.id,
      templateId: initialTemplateId,
    };
    onInitialTemplateApplied?.();
  }, [
    applyTemplateScaffold,
    canvasDocument?.id,
    initialTemplateDocumentId,
    initialTemplateId,
    onInitialTemplateApplied,
  ]);

  useEffect(() => {
    if (!isDataDropMode) return;
    if (canvasState.sections.length > 0) {
      dispatch({ type: 'SET_SECTIONS', sections: [] });
    }
  }, [canvasState.sections.length, dispatch, isDataDropMode]);
  const [activeAddMenuSectionId, setActiveAddMenuSectionId] = useState<string | null>(null);
  const selectedCells = useSpreadsheetStore((s) => s.selectedCells);
  const activeCell = useSpreadsheetStore((s) => s.activeCell);
  const headerRowEnabled = useSpreadsheetStore((s) => s.headerRowEnabled);
  const activeTableId = useSpreadsheetStore((s) => s.activeTableId);
  const spreadsheetDataVersion = useSpreadsheetStore((s) => s.dataVersion);
  const activeSurfaceId = useSpreadsheetStore((s) => s.activeSurfaceId);
  const clearSpreadsheetSelection = useSpreadsheetStore((s) => s.clearSelection);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [textContext, setTextContext] = useState<TextContext | null>(null);
  const [activeContextOwner, setActiveContextOwner] = useState<'text' | 'spreadsheet' | null>(null);
  const [previewPayload, setPreviewPayload] = useState<TextPreviewPayload | null>(null);
  const [aggregateHandler, setAggregateHandler] = useState<
    ((fn: 'SUM' | 'AVERAGE' | 'COUNT') => boolean) | null
  >(null);
  const [pendingAggregate, setPendingAggregate] = useState<'SUM' | 'AVERAGE' | 'COUNT' | null>(null);
  const registerAggregateHandler = useCallback(
    (handler: ((fn: 'SUM' | 'AVERAGE' | 'COUNT') => boolean) | null) => {
      setAggregateHandler((prev) => (prev === handler ? prev : handler));
    },
    [],
  );
  const previewPayloadRef = useRef<TextPreviewPayload | null>(null);
  const textActionHandlers = useRef<Map<string, TextActionHandler>>(new Map());
  const derivedStoreVersionsRef = useRef<Record<string, DerivedVersionRecord>>({});
  const derivedSourceSubscriptionsRef = useRef<
    Map<string, { spreadsheet?: () => void; table?: () => void }>
  >(new Map());
  const presentationMapRef = useRef<PresentationMap | null>(null);
  const textHydrationSignaturesRef = useRef<Record<string, string>>({});
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const dataDropInputRef = useRef<HTMLInputElement | null>(null);
  const [activeSourceMeta, setActiveSourceMeta] = useState<{
    sourceId: string;
    schemaVersionId?: string;
    label?: string;
  } | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [lastInteractionTs, setLastInteractionTs] = useState<number>(0);
  const lastInteractionRef = useRef<number>(0);
  const scrollIdleTimeoutRef = useRef<number | null>(null);

  const table = useDataStoreStore((s) =>
    activeTableId ? s.getTable(activeTableId) : null,
  );
  const getTable = useDataStoreStore((s) => s.getTable);
  const tableLookup = useCallback((tableId: string) => getTable(tableId), [getTable]);

  const handleBrowseDataDrop = useCallback(() => {
    dataDropInputRef.current?.click();
  }, []);

  const hydrateTextRegistry = useCallback(
    (state: CanvasState) => {
      // Text editors mount lazily; hydrate from stored HTML so export stays deterministic.
      const nextSignatures: Record<string, string> = {};
      state.sections.forEach((section) => {
        section.blocks.forEach((block) => {
          if (block.type === 'text') {
            const textBlock = block as TextBlock;
            const plainText = convertHtmlToPlainText(textBlock.content ?? '');
            const signature = buildTextSignature(plainText);
            nextSignatures[block.id] = signature;
            if (textHydrationSignaturesRef.current[block.id] === signature) return;
            registerTextContent(block.id, { title: '', paragraphs: [plainText] });
            return;
          }
      if (block.type === 'spreadsheet') {
        const spreadsheetBlock = block as SpreadsheetViewBlock;
        const store = getSpreadsheetStoreByBlockId(spreadsheetBlock.id);
        const table = getTable(spreadsheetBlock.tableId);

        const buildModelFromDataTable = (tableData: TableData): SpreadsheetTableModel => {
          const columns =
            (tableData.columns ?? []).map((column, index) => column.name?.trim() || `Column ${index + 1}`);
          const columnIds = (tableData.columns ?? []).map((column) => column.id);
          const rows =
            tableData.rowData?.length
              ? tableData.rowData.map((row) =>
                  columnIds.map((columnId) => row.values?.[columnId] ?? null),
                )
              : Array.from({ length: tableData.rows }, (_, rowIndex) =>
                  columnIds.length
                    ? columnIds.map((columnId, columnIndex) => {
                        const cellId = getCellId(rowIndex, columnIndex);
                        return tableData.cells?.[cellId]?.value ?? null;
                      })
                    : [],
                );
          return {
            kind: 'inserted-source',
            columns: columns.length ? columns : Array.from(
              { length: tableData.cols },
              (_, index) => `Column ${index + 1}`,
            ),
            rows,
            sourceRange: tableData.name ?? undefined,
          };
        };

        const buildModelFromSheetState = (sheetState: any): SpreadsheetTableModel => {
          const columnCount = Math.max(sheetState.cols ?? 0, 1);
          const rowCount = Math.max(sheetState.rows ?? 0, 1);
          const columns = Array.from({ length: columnCount }, (_, index) => `Column ${index + 1}`);
          const rows = Array.from({ length: rowCount }, (_, rowIndex) =>
            columns.map((_, colIndex) => {
              const cellId = getCellId(rowIndex, colIndex);
              const cell = sheetState.getCell?.(cellId);
              return cell?.value ?? null;
            }),
          );
          return {
            kind: 'inserted-source',
            columns,
            rows,
            sourceRange: sheetState.activeSheetId ?? undefined,
          };
        };

        const tableModel =
          table ? buildModelFromDataTable(table) : store ? buildModelFromSheetState(store.getState()) : null;

        if (tableModel) {
          const tableText = formatTableModelAsPlainText(tableModel);
          const signature = buildTextSignature(tableText);
          nextSignatures[block.id] = signature;
          if (textHydrationSignaturesRef.current[block.id] === signature) return;
          registerSpreadsheetTableModel(block.id, tableModel);
          registerSpreadsheetContent(block.id, tableText);
        }
      }
        });
      });

      Object.keys(textHydrationSignaturesRef.current).forEach((blockId) => {
        if (!nextSignatures[blockId]) {
          clearTextContent(blockId);
          clearSpreadsheetContent(blockId);
          clearSpreadsheetTableModel(blockId);
        }
      });

      textHydrationSignaturesRef.current = nextSignatures;
    },
    [
      clearSpreadsheetContent,
      clearTextContent,
      convertHtmlToPlainText,
      getTable,
      registerSpreadsheetContent,
      registerTextContent,
    ],
  );

  useEffect(() => {
    hydrateTextRegistry(canvasState);
  }, [canvasState, hydrateTextRegistry, spreadsheetDataVersion]);

  useEffect(() => {
    const nextMap = buildPresentationMap(canvasState);
    presentationMapRef.current = nextMap;
    const source: PresentationPreviewSource = {
      map: nextMap,
      sectionCount: canvasState.sections.length,
      blockCount: canvasState.sections.reduce(
        (acc, section) => acc + section.blocks.length,
        0,
      ),
    };
    onPresentationMapChange?.(source);

    if (DEV_EXPORT_DEBUG) {
      // Debug snapshot only; export stays deterministic and non-mutating.
      const exportModel = buildPresentationExportModel({
        presentationId: canvasDocument?.id ?? 'canvas',
        tone: 'executive',
        source,
      });
      exportModel.slides.forEach((slide) => {
        const summary = slide.contentBlocks.map((block) => {
          const text =
            block.kind === 'text'
              ? block.text
              : block.kind === 'insight'
                ? block.text
                : block.kind === 'derived_table'
                  ? block.summary
                  : block.caption;
          return `${block.kind}:${text.length}`;
        });
        console.log(
          `[ExportDebug] ${slide.slideId} "${slide.title}" blocks=${slide.contentBlocks.length}`,
          summary,
        );
      });
    }
  }, [canvasState, canvasDocument?.id, onPresentationMapChange]);

  // Focus manager (runtime-only UI state):
  // - Interaction sets focus immediately; lastInteractionTs tracks precedence.
  // - Scroll-idle fallback (no recent interaction) focuses the block nearest viewport center.
  // - Focus is not persisted and does not alter block data.
  const recordInteraction = useCallback((blockId: string | null) => {
    if (!blockId) return;
    const now = Date.now();
    lastInteractionRef.current = now;
    setLastInteractionTs(now);
    setFocusedBlockId((prev) => (prev === blockId ? prev : blockId));
  }, []);

  const setFocusIfNeeded = useCallback((blockId: string | null) => {
    if (!blockId) return;
    setFocusedBlockId((prev) => (prev === blockId ? prev : blockId));
  }, []);

  useEffect(() => {
    if (!lastInteractionTs) return;
    lastInteractionRef.current = lastInteractionTs;
  }, [lastInteractionTs]);

  const clearActiveSpreadsheetSelection = useCallback(() => {
    clearSpreadsheetSelection();
    if (!activeSurfaceId) return;
    const blockStore = getSpreadsheetStoreByBlockId(activeSurfaceId);
    blockStore?.getState().clearSelection();
  }, [activeSurfaceId, clearSpreadsheetSelection]);

  const handleTextContextChange = useCallback(
    (context: TextContext | null) => {
      if (context) {
        recordInteraction(context.blockId);
      }
      if (context && context.hasSelection && context.selectionLength > 0) {
        clearActiveSpreadsheetSelection();
        setTextContext(context);
        return;
      }
      if (context && context.selectionLength === 0) {
        setTextContext(null);
        return;
      }
      // ignore null contexts that occur while palette focus changes
    },
    [clearActiveSpreadsheetSelection, recordInteraction],
  );

  useEffect(() => {
    previewPayloadRef.current = previewPayload;
  }, [previewPayload]);

  const handleTextActionRegister = useCallback(
    (blockId: string, handler: TextActionHandler | null) => {
      if (handler) {
        textActionHandlers.current.set(blockId, handler);
        return;
      }
      textActionHandlers.current.delete(blockId);
    },
    [],
  );

  const handleCancelPreview = useCallback(() => {
    setPreviewPayload(null);
    setPendingAggregate(null);
    onPreviewStateChange?.(null);
  }, [onPreviewStateChange]);

  const handleBlockPointerDown = useCallback(
    (block: BaseBlock) => {
      recordInteraction(block.id);
      if (block.type === 'text') {
        clearActiveSpreadsheetSelection();
        return;
      }
      if (block.type === 'spreadsheet') {
        setTextContext(null);
        handleCancelPreview();
      }
    },
    [clearActiveSpreadsheetSelection, handleCancelPreview, recordInteraction],
  );

  const findCanvasSectionForBlock = useCallback(
    (blockId: string | null) => {
      if (!blockId) return null;
      for (const section of canvasState.sections) {
        const index = section.blocks.findIndex((block) => block.id === blockId);
        if (index !== -1) {
          return { sectionId: section.id, index };
        }
      }
      return null;
    },
    [canvasState.sections],
  );

  const refreshActiveSourceMeta = useCallback(
    (blockId: string | null) => {
      if (!blockId) {
        setActiveSourceMeta(null);
        return;
      }
      const location = findCanvasSectionForBlock(blockId);
      if (!location) {
        setActiveSourceMeta(null);
        return;
      }
      const section = canvasState.sections.find((item) => item.id === location.sectionId);
      if (!section) {
        setActiveSourceMeta(null);
        return;
      }
      const block = section.blocks[location.index];
      if (block?.type === 'spreadsheet') {
        const spreadsheetBlock = block as SpreadsheetViewBlock;
        if (spreadsheetBlock.tableId) {
          const table = getTable(spreadsheetBlock.tableId);
          setActiveSourceMeta({
            sourceId: spreadsheetBlock.tableId,
            schemaVersionId: table?.version?.toString(),
            label: table?.name ?? 'Spreadsheet',
          });
          return;
        }
      }
      setActiveSourceMeta(null);
    },
    [canvasState.sections, findCanvasSectionForBlock, getTable, setActiveSourceMeta],
  );

  const handleBlockFocusIn = useCallback(
    (blockId: string) => {
      recordInteraction(blockId);
      refreshActiveSourceMeta(blockId);
    },
    [recordInteraction, refreshActiveSourceMeta],
  );

  const handleBlockFocus = useCallback(
    (blockId: string) => {
      recordInteraction(blockId);
      refreshActiveSourceMeta(blockId);
    },
    [recordInteraction, refreshActiveSourceMeta],
  );

  const derivedSources = useMemo(() => {
    const entries: Array<{
      derivedId: string;
      sourceBlockId?: string | null;
      sourceTableId?: string | null;
    }> = [];
    canvasState.sections.forEach((section) => {
      section.blocks.forEach((block) => {
        if (block.type === 'derived_table') {
          entries.push({
            derivedId: block.id,
            sourceBlockId: block.sourceBlockId,
            sourceTableId: block.sourceTableId,
          });
        }
      });
    });
    return entries;
  }, [canvasState.sections]);

  const handleCanvasBackgroundPointerDown = useCallback(() => {
    clearActiveSpreadsheetSelection();
    setTextContext(null);
    handleCancelPreview();
    setActiveSourceMeta(null);
  }, [clearActiveSpreadsheetSelection, handleCancelPreview, setActiveSourceMeta]);

  const handleApplyPreview = useCallback(() => {
    if (pendingAggregate && aggregateHandler) {
      aggregateHandler(pendingAggregate);
      setPendingAggregate(null);
      setPreviewPayload(null);
      onPreviewStateChange?.(null);
      return;
    }
    const payload = previewPayloadRef.current;
    if (!payload) return;
    const handler = textActionHandlers.current.get(payload.blockId);
    if (!handler) return;
    handler.applyEdit(payload);
    setPreviewPayload(null);
    onPreviewStateChange?.(null);
  }, [aggregateHandler, onPreviewStateChange, pendingAggregate]);

  const selectionIds = useMemo(() => {
    if (selectedCells.size > 0) return Array.from(selectedCells);
    if (activeCell) return [activeCell];
    return [];
  }, [selectedCells, activeCell]);

  const selectionBounds = useMemo(
    () => computeSelectionBounds(selectionIds),
    [selectionIds],
  );

  useEffect(() => {
    const hasSpreadsheetSelection =
      selectedCells.size > 0 || Boolean(activeCell);
    if (!activeSurfaceId || !hasSpreadsheetSelection) return;
    recordInteraction(activeSurfaceId);
  }, [activeCell, activeSurfaceId, recordInteraction, selectedCells.size]);

  const orderedBlockIds = useMemo(
    () =>
      canvasState.sections.flatMap((section) =>
        section.blocks.map((block) => block.id),
      ),
    [canvasState.sections],
  );

  useEffect(() => {
    if (orderedBlockIds.length === 0) return;
    if (!focusedBlockId || !orderedBlockIds.includes(focusedBlockId)) {
      setFocusIfNeeded(orderedBlockIds[0]);
    }
  }, [focusedBlockId, orderedBlockIds, setFocusIfNeeded]);

  const findClosestBlockId = useCallback(() => {
    const container = canvasScrollRef.current;
    if (!container) return null;
    const blocks = Array.from(
      container.querySelectorAll<HTMLElement>('.qs-block-shell[data-block-id]'),
    );
    if (!blocks.length) return null;
    const containerRect = container.getBoundingClientRect();
    const viewportCenter = containerRect.top + containerRect.height / 2;
    let closestId: string | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;
    blocks.forEach((node) => {
      const rect = node.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      const distance = Math.abs(center - viewportCenter);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestId = node.dataset.blockId ?? null;
      }
    });
    return closestId;
  }, []);

  useEffect(() => {
    const container = canvasScrollRef.current;
    if (!container || typeof window === 'undefined') return undefined;
    const handleScroll = () => {
      if (scrollIdleTimeoutRef.current !== null) {
        window.clearTimeout(scrollIdleTimeoutRef.current);
      }
      scrollIdleTimeoutRef.current = window.setTimeout(() => {
        const now = Date.now();
        if (now - lastInteractionRef.current < SCROLL_IDLE_MS) return;
        window.requestAnimationFrame(() => {
          const closest = findClosestBlockId();
          if (closest) {
            setFocusIfNeeded(closest);
          }
        });
      }, SCROLL_IDLE_MS);
    };
    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (scrollIdleTimeoutRef.current !== null) {
        window.clearTimeout(scrollIdleTimeoutRef.current);
        scrollIdleTimeoutRef.current = null;
      }
    };
  }, [findClosestBlockId, setFocusIfNeeded]);

  const handleSuggestionClick = useCallback(
    (suggestion: Suggestion) => {
      if (textContext && textContext.hasSelection) {
        const original = textContext.selectedText ?? '';
        if (!original.trim()) return;
        const transform = TEXT_PREVIEW_TRANSFORMS[suggestion.id];
        if (!transform) return;
        const proposed = transform.transform(original);
        if (!proposed.trim()) return;
        const handler = textActionHandlers.current.get(textContext.blockId);
        handler?.restoreSelection?.(textContext.selectionStart, textContext.selectionEnd);
        getCommandPaletteController().close();
        const payload: TextPreviewPayload = {
          blockId: textContext.blockId,
          suggestionId: suggestion.id,
          suggestionLabel: suggestion.label,
          reason: transform.reason,
          selectionStart: textContext.selectionStart,
          selectionEnd: textContext.selectionEnd,
          originalText: original,
          proposedText: proposed,
        };
        setPreviewPayload(payload);
        onPreviewStateChange?.(payload, {
          onApply: handleApplyPreview,
          onCancel: handleCancelPreview,
        });
        return;
      }
      if (
        activeContextOwner === 'spreadsheet' &&
        aggregateHandler &&
        selectionBounds
      ) {
        const aggregate = AGGREGATE_SUGGESTIONS[suggestion.id];
        if (!aggregate) return;
        const start = getCellId(selectionBounds.minRow, selectionBounds.minCol);
        const end = getCellId(selectionBounds.maxRow, selectionBounds.maxCol);
        const range = start === end ? start : `${start}:${end}`;
        const payload: TextPreviewPayload = {
          blockId: 'spreadsheet',
          suggestionId: suggestion.id,
          suggestionLabel: suggestion.label,
          reason: aggregate.description,
          selectionStart: selectionBounds.minRow,
          selectionEnd: selectionBounds.maxRow,
          originalText: `Range ${range}`,
          proposedText: `Will insert ${aggregate.fn}(${range})`,
        };
        setPendingAggregate(aggregate.fn);
        getCommandPaletteController().close();
        setPreviewPayload(payload);
        onPreviewStateChange?.(payload, {
          onApply: handleApplyPreview,
          onCancel: handleCancelPreview,
        });
      }
    },
    [
      activeContextOwner,
      aggregateHandler,
      AGGREGATE_SUGGESTIONS,
      handleApplyPreview,
      handleCancelPreview,
      onPreviewStateChange,
      selectionBounds,
      textActionHandlers,
      textContext,
    ],
  );

  useEffect(() => {
    if (!previewPayload) return;
    if (!textContext || previewPayload.blockId !== textContext.blockId) {
      handleCancelPreview();
    }
  }, [handleCancelPreview, previewPayload, textContext]);

  useEffect(() => {
    if (!onRegisterPreviewHandler) return undefined;
    onRegisterPreviewHandler(handleSuggestionClick);
    return () => {
      onRegisterPreviewHandler(null);
    };
  }, [handleSuggestionClick, onRegisterPreviewHandler]);

  const handleAddSection = () => {
    const maxOrder = canvasState.sections.reduce(
      (acc, section) => Math.max(acc, section.order),
      0,
    );

    const nextSection: CanvasSection = {
      id: `canvas-section-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`,
      title: 'New section',
      order: maxOrder + 1,
      blocks: [],
    };

    dispatch({ type: 'ADD_SECTION', section: nextSection });
  };

  const handleTitleChange = (sectionId: string, title: string) => {
    dispatch({ type: 'UPDATE_SECTION_TITLE', sectionId, title });
  };

  const handleTextBlockContentChange = useCallback(
    (blockId: string, content: string) => {
      const location = findCanvasSectionForBlock(blockId);
      if (!location) return;
      const section = canvasState.sections.find(
        (item) => item.id === location.sectionId,
      );
      if (!section) return;
      const block = section.blocks.find((item) => item.id === blockId);
      if (!block || block.type !== 'text') return;
      const textBlock = block as TextBlock;
      if (textBlock.content === content) return;
        dispatch({
          type: 'UPDATE_BLOCK',
          sectionId: location.sectionId,
          blockId,
          block: {
            ...textBlock,
            content,
          },
        });
      },
      [canvasState.sections, dispatch, findCanvasSectionForBlock],
    );

  const handleRequestNormalizeStructure = useCallback(
    (blockId: string) => {
      const location = findCanvasSectionForBlock(blockId);
      if (!location) return;
      const section = canvasState.sections.find(
        (item) => item.id === location.sectionId,
      );
      if (!section) return;
      const block = section.blocks.find((item) => item.id === blockId);
      if (!block || block.type !== 'text') return;
      const textBlock = block as TextBlock;
      setNormalizationRequest({
        blockId,
        originalHtml: textBlock.content ?? '',
        originalText: convertHtmlToPlainText(textBlock.content ?? ''),
      });
    },
    [canvasState.sections, convertHtmlToPlainText, findCanvasSectionForBlock],
  );

  const handleTextBlockStructureNormalized = useCallback(
    (
      blockId: string,
      normalizedResult: NormalizationResult,
      receipt: TextNormalizationReceipt,
    ) => {
      const location = findCanvasSectionForBlock(blockId);
      if (!location) return;
      const section = canvasState.sections.find(
        (item) => item.id === location.sectionId,
      );
      if (!section) return;
      const block = section.blocks.find((item) => item.id === blockId);
      if (!block || block.type !== 'text') return;
      const textBlock = block as TextBlock;
      dispatch({
        type: 'UPDATE_BLOCK',
        sectionId: location.sectionId,
        blockId,
          block: {
            ...textBlock,
            content: normalizedResult.html,
            normalizationReceipts: [...(textBlock.normalizationReceipts ?? []), receipt],
          },
      });
    },
    [canvasState.sections, dispatch, findCanvasSectionForBlock],
  );

  const handleMarkTextAssertion = useCallback(
    (blockId: string, payload: { nodeId: string }) => {
      const { nodeId } = payload;
      if (!nodeId?.trim()) {
        return;
      }
      const location = findCanvasSectionForBlock(blockId);
      if (!location) return;
      const assertion: Assertion = {
        id: `assertion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        blockId,
        anchor: {
          kind: 'paragraph',
          nodeId,
        },
        grammarType: 'METRIC_VALUE',
        status: 'UNBOUND',
        createdAt: Date.now(),
      };
      dispatch({
        type: 'ADD_BLOCK_ASSERTION',
        sectionId: location.sectionId,
        blockId,
        assertion,
      });
    },
    [dispatch, findCanvasSectionForBlock],
  );

  useEffect(() => {
    const subscriptions = derivedSourceSubscriptionsRef.current;
    const neededIds = new Set<string>();

    derivedSources.forEach(({ derivedId, sourceBlockId, sourceTableId }) => {
      neededIds.add(derivedId);
      const record = subscriptions.get(derivedId) ?? {};

      if (sourceBlockId && sourceBlockId !== 'unknown' && !record.spreadsheet) {
        const store = getSpreadsheetStoreByBlockId(sourceBlockId);
        if (store) {
          const initialVersion = store.getState().dataVersion ?? null;
          const unsubscribe = store.subscribe((state) => {
            const currentVersion = state.dataVersion ?? null;
            const previousVersion = derivedStoreVersionsRef.current[derivedId]?.spreadsheetVersion;
            if (
              previousVersion !== undefined &&
              previousVersion !== null &&
              currentVersion !== null &&
              previousVersion !== currentVersion
            ) {
              const location = findCanvasSectionForBlock(derivedId);
              if (location) {
                dispatch({
                  type: 'MARK_DERIVED_TABLES_STALE_BY_ID',
                  blocks: [{ sectionId: location.sectionId, blockId: derivedId }],
                });
              }
            }
            derivedStoreVersionsRef.current[derivedId] = {
              ...(derivedStoreVersionsRef.current[derivedId] ?? {}),
              spreadsheetVersion: currentVersion,
            };
          });
          record.spreadsheet = unsubscribe;
          derivedStoreVersionsRef.current[derivedId] = {
            ...(derivedStoreVersionsRef.current[derivedId] ?? {}),
            spreadsheetVersion: initialVersion,
          };
        }
      }

      if (sourceTableId && !record.table) {
        const unsubscribe = subscribeToData(sourceTableId, (entity) => {
          const tableVersion = (entity as TableData | null)?.version ?? null;
          const previousVersion = derivedStoreVersionsRef.current[derivedId]?.tableVersion;
          if (
            previousVersion !== undefined &&
            previousVersion !== null &&
            tableVersion !== null &&
            previousVersion !== tableVersion
          ) {
            const location = findCanvasSectionForBlock(derivedId);
            if (location) {
              dispatch({
                type: 'MARK_DERIVED_TABLES_STALE_BY_ID',
                blocks: [{ sectionId: location.sectionId, blockId: derivedId }],
              });
            }
          }
          derivedStoreVersionsRef.current[derivedId] = {
            ...(derivedStoreVersionsRef.current[derivedId] ?? {}),
            tableVersion,
          };
        });
        record.table = unsubscribe;
      }

      if (record.spreadsheet || record.table) {
        subscriptions.set(derivedId, record);
      }
    });

    Array.from(subscriptions.entries()).forEach(([derivedId, record]) => {
      if (!neededIds.has(derivedId)) {
        record.spreadsheet?.();
        record.table?.();
        subscriptions.delete(derivedId);
        delete derivedStoreVersionsRef.current[derivedId];
      }
    });
  }, [derivedSources, dispatch, findCanvasSectionForBlock, subscribeToData]);

  useEffect(() => {
    return () => {
      derivedSourceSubscriptionsRef.current.forEach((unsubscribe) => unsubscribe());
      derivedSourceSubscriptionsRef.current.clear();
    };
  }, []);

  const handleAddBlockRequest = (sectionId: string) => {
    setActiveAddMenuSectionId((prev) =>
      prev === sectionId ? null : sectionId,
    );
  };

  const handleBlockTypeSelect = (sectionId: string, type: BlockType) => {
    setActiveAddMenuSectionId(null);
    const blockId = generateBlockId();
    const section = canvasState.sections.find((sec) => sec.id === sectionId);
    let block: BaseBlock | null = null;
    switch (type) {
      case 'text':
        block = {
          id: blockId,
          type,
          content: '',
        };
        break;
      case 'chart':
        block = {
          id: blockId,
          type,
          sourceTableId: '',
        };
        break;
      case 'derived_table':
        block = {
          id: blockId,
          type,
          sourceTableId: '',
          sourceBlockId: 'unknown',
          sourceRange: '',
          originalIntent: DEFAULT_DERIVED_TABLE_INTENT,
          lastRegeneratedIntent: DEFAULT_DERIVED_TABLE_INTENT,
          generatedAt: new Date().toISOString(),
          isChartable: false,
          chartReason: 'No data available.',
          resolvedData: {
            columns: [],
            rows: [],
          },
          columns: ['Column', 'Summary'],
          rows: [],
          hasData: false,
          isStale: false,
        };
        break;
      case 'insight':
        block = {
          id: blockId,
          type,
          sourceBlockId: '',
          sourceType: null,
        };
        break;
      case 'spreadsheet':
        if (!hasDataStore) return;
        const tableData = createTableData(
          `Canvas_${sectionId}_${Date.now()}`,
          6,
          5,
        );
        block = {
          id: blockId,
          type,
          tableId: tableData.id,
        } as SpreadsheetViewBlock;
        break;
      default:
        break;
    }
    if (block) {
      dispatch({ type: 'ADD_BLOCK', sectionId, block });
      if (block.type === 'spreadsheet') {
        const spreadsheetBlock = block as SpreadsheetViewBlock;
        if (spreadsheetBlock.tableId) {
          const table = getTable(spreadsheetBlock.tableId);
          setActiveSourceMeta({
            sourceId: spreadsheetBlock.tableId,
            schemaVersionId: table?.version?.toString(),
            label: table?.name ?? 'Spreadsheet',
          });
        }
      }
    }
  };

  const updateDataStore = useDataStoreStore((s) => s.updateData);

  const handleSpreadsheetInsertSource = useCallback(
    (sectionId: string, blockId: string, sourceId: string) => {
      if (!hasDataStore || !sourceId) return 'Source is unavailable.';
      const source = getSource(sourceId);
      if (!source) return 'Source not found.';

      const location = findCanvasSectionForBlock(blockId);
      if (!location) return 'Target spreadsheet block not found.';
      const section =
        canvasState.sections.find((section) => section.id === location.sectionId) ||
        canvasState.sections.find((section) => section.id === sectionId);
      if (!section) return 'Target section missing.';
      const block = section.blocks[location.index];
      if (!block || block.type !== 'spreadsheet') return 'Target block is not a spreadsheet.';
      const spreadsheetBlock = block as SpreadsheetViewBlock;
      if (!spreadsheetBlock.tableId) return 'Spreadsheet table is not initialized.';
      const table = getTable(spreadsheetBlock.tableId);
      if (!table) return 'Unable to access spreadsheet data.';

      const mapping = source.mapping || [];
      if (!mapping.length) return 'Source mapping is incomplete.';
      const columnCount = Math.max(mapping.length, 1);
      const existingColumns = table.columns || [];
      const nextColumns: ColumnSchema[] = [];
      for (let index = 0; index < columnCount; index += 1) {
        const mappingEntry = mapping[index];
        const derivedName =
          mappingEntry?.mappedName?.trim() ||
          mappingEntry?.sourceName?.trim() ||
          source.columns[index]?.trim() ||
          `Column ${index + 1}`;
        const columnType = mapSourceColumnType(mappingEntry?.type);
        if (index < existingColumns.length) {
          nextColumns.push({
            ...existingColumns[index],
            name: derivedName,
            type: columnType,
          });
        } else {
          nextColumns.push(createColumnSchema(derivedName, columnType));
        }
      }

      const rawRows = source.rows.length > 0 ? source.rows : [[]];
      const nextRowData: RowData[] = rawRows.map((rowValues, rowIndex) => {
        const existingRow = table.rowData?.[rowIndex];
        const rowId =
          existingRow?.id ??
          `row_${spreadsheetBlock.tableId}_${Date.now()}_${rowIndex}_${Math.random()
            .toString(36)
            .slice(2, 6)}`;
        const values: Record<string, CellValue> = {};
        nextColumns.forEach((column, columnIndex) => {
          values[column.id] = rowValues[columnIndex] ?? '';
        });
        return { id: rowId, values };
      });

      updateDataStore(spreadsheetBlock.tableId, (current) => {
        const base = current ?? table;
        if (!base) return null;
        return {
          ...base,
          columns: nextColumns,
          cols: nextColumns.length,
          rowData: nextRowData,
          rows: nextRowData.length,
          cells: buildCellsFromRowData(nextRowData, nextColumns),
          name: source.name || base.name,
          version: (base.version || 1) + 1,
        };
      });

      const tableModel: SpreadsheetTableModel = {
        kind: 'inserted-source',
        columns: nextColumns.map(
          (column, index) => column.name?.trim() || `Column ${index + 1}`,
        ),
        rows: nextRowData.map((rowEntry) =>
          nextColumns.map((column) => rowEntry.values?.[column.id] ?? null),
        ),
        sourceRange: source.snapshot.sheetName,
      };
      registerSpreadsheetTableModel(spreadsheetBlock.id, tableModel);

      setActiveSourceMeta({
        sourceId: spreadsheetBlock.tableId,
        schemaVersionId: source.schemaVersionId,
        label: source.name,
      });

      return null;
    },
    [
      hasDataStore,
      canvasState.sections,
      findCanvasSectionForBlock,
      getSource,
      getTable,
      setActiveSourceMeta,
      updateDataStore,
    ],
  );

  const handleCreateDerivedTable = useCallback(
    (request: DerivedTableRequest) => {
      if (!request.tableId || !request.range) return;
      const location = findCanvasSectionForBlock(request.blockId);
      const targetSection =
        (location &&
          canvasState.sections.find((section) => section.id === location.sectionId)) ||
        canvasState.sections[0];
      if (!targetSection) return;
      const insertIndex = location ? location.index + 1 : targetSection.blocks.length;
      const intentToUse =
        request.intent?.trim() || DEFAULT_DERIVED_TABLE_INTENT;
      const derivedBlockId = generateBlockId();
      const derivedSources: DerivedTableSource[] = [
        {
          type: 'spreadsheet',
          label: activeSourceMeta?.label ?? 'Source data',
          blockId: request.blockId ?? undefined,
          sourceId: activeSourceMeta?.sourceId,
          schemaVersionId: activeSourceMeta?.schemaVersionId,
        },
      ];
      const derivedBlock = createDerivedTableBlock({
        blockId: derivedBlockId,
        tableId: request.tableId,
        sourceBlockId: request.blockId ?? 'unknown',
        range: request.range,
        columnNames: request.columnNames,
        values: request.values,
        intent: intentToUse,
        hasData: request.values.length > 0 && request.columnNames.length > 0,
        isStale: false,
        sources: derivedSources,
      });
      dispatch({
        type: 'INSERT_BLOCK',
        sectionId: targetSection.id,
        block: derivedBlock,
        index: insertIndex,
      });
      const sourceStore = getSpreadsheetStoreByBlockId(request.blockId);
      const sourceVersion = sourceStore?.getState().dataVersion ?? null;
      if (sourceVersion !== null) {
        derivedStoreVersionsRef.current[derivedBlockId] = {
          ...(derivedStoreVersionsRef.current[derivedBlockId] ?? {}),
          spreadsheetVersion: sourceVersion,
        };
      }
    },
    [
      activeSourceMeta,
      canvasState.sections,
      dispatch,
      findCanvasSectionForBlock,
      generateBlockId,
      getSpreadsheetStoreByBlockId,
    ],
  );

  const handleDerivedTableRegenerate = useCallback(
    (sectionId: string, blockId: string, intentOverride?: string) => {
      const section = canvasState.sections.find((sec) => sec.id === sectionId);
      if (!section) return;
      const block = section.blocks.find((blk) => blk.id === blockId);
      if (!block || block.type !== 'derived_table') return;
      const derived = block as DerivedTableBlock;
      const bounds = parseRangeString(derived.sourceRange);
      if (!bounds) return;
      const tableData = getTable(derived.sourceTableId);
      const spreadsheetStore = getSpreadsheetStoreByBlockId(derived.sourceBlockId);
      const storeState = spreadsheetStore?.getState() ?? null;
      let effectiveBounds: RangeBounds | null = bounds;
      if (tableData) {
        effectiveBounds = clampBoundsToLimits(effectiveBounds, tableData.rows, tableData.cols);
      }
      if (effectiveBounds && storeState) {
        effectiveBounds = clampBoundsToLimits(effectiveBounds, storeState.rows, storeState.cols);
      }
      const rangeString = effectiveBounds
        ? buildRangeString(effectiveBounds)
        : derived.sourceRange;
      let values: Array<Array<string | number | boolean | null>> = [];
      if (effectiveBounds) {
        if (spreadsheetStore) {
          values = collectRangeValuesFromSpreadsheetStore(spreadsheetStore, effectiveBounds);
        }
        if (!values.length && tableData) {
          values = collectRangeValues(tableData, effectiveBounds);
        }
      }
      const columnNames =
        tableData && effectiveBounds
          ? deriveColumnNames(tableData, effectiveBounds)
          : effectiveBounds
            ? buildRangeColumnPlaceholders(effectiveBounds)
            : [];
      const hasData = values.length > 0 && columnNames.length > 0;
      const normalizedIntent =
        intentOverride?.trim() ||
        derived.lastRegeneratedIntent ||
        derived.originalIntent ||
        DEFAULT_DERIVED_TABLE_INTENT;
      const updatedBlock = createDerivedTableBlock({
        blockId: derived.id,
        tableId: derived.sourceTableId,
        sourceBlockId: derived.sourceBlockId,
        range: rangeString,
        columnNames,
        values,
        intent: normalizedIntent,
        originalIntent: derived.originalIntent,
        generatedAt: new Date().toISOString(),
        hasData,
        isStale: false,
        sources: derived.sources,
      });
      dispatch({
        type: 'UPDATE_BLOCK',
        sectionId,
        blockId: derived.id,
        block: updatedBlock,
      });
      if (spreadsheetStore) {
        derivedStoreVersionsRef.current[derived.id] = {
          ...(derivedStoreVersionsRef.current[derived.id] ?? {}),
          spreadsheetVersion: storeState?.dataVersion ?? null,
        };
      }
    },
    [canvasState.sections, dispatch, getTable],
  );

  const handleDerivedTableSourceNavigate = useCallback(
    (_sectionId: string, _blockId: string, sourceBlockId?: string | null) => {
      if (!sourceBlockId) return;
      const globalDocument =
        typeof window !== 'undefined' ? window.document : null;
      if (!globalDocument) return;
      const target =
        globalDocument.querySelector<HTMLElement>(`.qs-block-shell[data-block-id="${sourceBlockId}"]`) ??
        globalDocument.querySelector<HTMLElement>(`.canvas-block[data-block-id="${sourceBlockId}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
      }
      recordInteraction(sourceBlockId);
      setFocusIfNeeded(sourceBlockId);
    },
    [recordInteraction, setFocusIfNeeded],
  );

  const handleInsightUpdate = useCallback(
    (
      sectionId: string,
      blockId: string,
      updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
    ) => {
      const section = canvasState.sections.find((sec) => sec.id === sectionId);
      if (!section) return;
      const block = section.blocks.find((blk) => blk.id === blockId);
      if (!block || block.type !== 'insight') return;
      const current = block as InsightBlock;
      const next =
        typeof updates === 'function' ? updates(current) : { ...current, ...updates };
      if (next === current) return;
      const normalized: InsightBlock = {
        ...current,
        ...next,
        id: current.id,
        type: 'insight',
      };
      const hasChanges = Object.keys(normalized).some(
        (key) =>
          normalized[key as keyof InsightBlock] !==
          current[key as keyof InsightBlock],
      );
      if (!hasChanges) return;
      dispatch({
        type: 'UPDATE_BLOCK',
        sectionId,
        blockId: current.id,
        block: normalized,
      });
    },
    [canvasState.sections, dispatch],
  );

  const handleChartUpdate = useCallback(
    (
      sectionId: string,
      blockId: string,
      updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
    ) => {
      const section = canvasState.sections.find((sec) => sec.id === sectionId);
      if (!section) return;
      const block = section.blocks.find((blk) => blk.id === blockId);
      if (!block || block.type !== 'chart') return;
      const current = block as ChartBlock;
      const next =
        typeof updates === 'function' ? updates(current) : { ...current, ...updates };
      if (next === current) return;
      const normalized: ChartBlock = {
        ...current,
        ...next,
        id: current.id,
        type: 'chart',
      };
      const hasChanges = Object.keys(normalized).some(
        (key) =>
          normalized[key as keyof ChartBlock] !==
          current[key as keyof ChartBlock],
      );
      if (!hasChanges) return;
      dispatch({
        type: 'UPDATE_BLOCK',
        sectionId,
        blockId: current.id,
        block: normalized,
      });
    },
    [canvasState.sections, dispatch],
  );

  const handleDeleteBlock = (sectionId: string, blockId: string) => {
    dispatch({ type: 'DELETE_BLOCK', sectionId, blockId });
  };

  const handleReorderBlock = (
    sectionId: string,
    from: number,
    to: number,
  ) => {
    if (from === to) return;
    dispatch({ type: 'MOVE_BLOCK', sectionId, from, to });
  };

  const handleUndo = useCallback(() => dispatch({ type: 'UNDO' }), [dispatch]);
  const handleRedo = useCallback(() => dispatch({ type: 'REDO' }), [dispatch]);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  useEffect(() => {
    onToolbarStateChange?.({ handleUndo, handleRedo, canUndo, canRedo });
  }, [handleUndo, handleRedo, canUndo, canRedo, onToolbarStateChange]);

  const lastSuggestionKey = useRef<string>('');
  const lastGuidanceKey = useRef<string>('');
  const guidanceContext = useMemo<GuidanceContext>(
    () => ({
      sections: canvasState.sections,
      getTable: tableLookup,
    }),
    [canvasState.sections, tableLookup],
  );
  const canvasGuidance = useMemo(
    () => getCanvasGuidance(guidanceContext),
    [guidanceContext],
  );

  const emitSuggestionsIfChanged = useCallback(
    (items: Suggestion[]) => {
      const key = JSON.stringify(items.map((item) => item.id));
      if (lastSuggestionKey.current !== key) {
        lastSuggestionKey.current = key;
        onSuggestionsChange(items);
      }
    },
    [onSuggestionsChange],
  );

  const emitGuidanceIfChanged = useCallback(
    (items: GuidanceHint[]) => {
      const key = JSON.stringify(items.map((item) => item.id));
      if (lastGuidanceKey.current !== key) {
        lastGuidanceKey.current = key;
        onGuidanceChange(items);
      }
    },
    [onGuidanceChange],
  );

  const hasTextSelection =
    Boolean(textContext && textContext.hasSelection && textContext.selectionLength > 0);
  const hasSpreadsheetSelection = selectedCells.size > 0;
  const hasSpreadsheetContext = Boolean(activeSurfaceId && activeTableId);

  useEffect(() => {
    if (hasTextSelection) {
      setActiveContextOwner('text');
      return;
    }
    if (hasSpreadsheetSelection) {
      setActiveContextOwner('spreadsheet');
      return;
    }
    setActiveContextOwner(null);
  }, [hasTextSelection, hasSpreadsheetSelection]);

  const activeCanvasSuggestions = useMemo(() => {
    if (activeContextOwner === 'text') {
      return TEXT_SUGGESTIONS;
    }
    if (activeContextOwner === 'spreadsheet') {
      return suggestions;
    }
    return [];
  }, [activeContextOwner, suggestions]);

  useEffect(() => {
    emitSuggestionsIfChanged(activeCanvasSuggestions);
  }, [activeCanvasSuggestions, emitSuggestionsIfChanged]);

  useEffect(() => {
    emitGuidanceIfChanged(canvasGuidance);
  }, [canvasGuidance, emitGuidanceIfChanged]);

  useEffect(() => {
    if (activeContextOwner !== 'spreadsheet') {
      setSuggestions([]);
      return;
    }
    if (!selectionBounds || !table) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;

    const values: Array<Array<string | number | null>> = [];
    for (let r = selectionBounds.minRow; r <= selectionBounds.maxRow; r += 1) {
      const rowValues: Array<string | number | null> = [];
      const rowData = table.rowData?.[r];
      for (let c = selectionBounds.minCol; c <= selectionBounds.maxCol; c += 1) {
        const colId = table.columns?.[c]?.id;
        const raw = rowData && colId ? rowData.values?.[colId] : undefined;
        rowValues.push(raw ?? null);
      }
      values.push(rowValues);
    }

    const context = ContextAnalyzer({
      startRow: selectionBounds.minRow,
      endRow: selectionBounds.maxRow,
      startCol: selectionBounds.minCol,
      endCol: selectionBounds.maxCol,
      values,
      headerHint: headerRowEnabled,
    });

    void getSuggestions(context).then((next) => {
      if (!cancelled) {
        setSuggestions(next);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeContextOwner, selectionBounds, table, headerRowEnabled]);

  return (
      <div
        ref={canvasScrollRef}
        className="canvas-editor-shell"
        data-variant-mode={variantMode}
        style={{
          width: '100%',
          minHeight: 0,
          padding: '32px 0 48px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxSizing: 'border-box',
          overflowY: 'auto',
          overflowX: 'hidden',
          flex: 1,
          alignItems: 'center',
          background: '#ffffff',
        }}
      >
      {emptyDataDropState ? (
        <div className="canvas-data-drop-shell">
          <div className="canvas-data-drop-zone">
            <p className="canvas-data-drop-title">Drop your data to begin</p>
            <p className="canvas-data-drop-subtitle">Excel or CSV files</p>
            <div className="canvas-data-drop-actions">
              <button type="button" onClick={handleBrowseDataDrop}>
                Browse files
              </button>
              <input
                ref={dataDropInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                style={{ display: 'none' }}
                onChange={(event) => {
                  event.target.value = '';
                }}
              />
            </div>
            <p className="canvas-data-drop-footnote">File parsing and section generation will arrive later.</p>
          </div>
        </div>
      ) : (
        <div className="canvas-content-column">
          <CanvasSectionRenderer
            sections={canvasState.sections}
            onTitleChange={handleTitleChange}
            onRequestAddBlock={handleAddBlockRequest}
            activeAddMenuSectionId={activeAddMenuSectionId}
            onBlockTypeSelect={handleBlockTypeSelect}
            onDeleteBlock={handleDeleteBlock}
            onReorderBlock={handleReorderBlock}
            onTextContextChange={handleTextContextChange}
            onTextActionRegister={handleTextActionRegister}
            onTextBlockContentChange={handleTextBlockContentChange}
            onTextMarkAssertion={handleMarkTextAssertion}
            onBlockPointerDown={handleBlockPointerDown}
            onRequestNormalizeStructure={handleRequestNormalizeStructure}
            onBlockFocus={handleBlockFocus}
            onBlockFocusIn={handleBlockFocusIn}
            focusedBlockId={focusedBlockId}
            onBlockRequestRegenerate={handleDerivedTableRegenerate}
            onInsightUpdate={handleInsightUpdate}
            onChartUpdate={handleChartUpdate}
            onSpreadsheetInsertSource={handleSpreadsheetInsertSource}
            onCanvasPointerDown={handleCanvasBackgroundPointerDown}
            onDerivedTableSourceNavigate={handleDerivedTableSourceNavigate}
            variantMode={variantMode}
          />

          <button
            type="button"
            onClick={handleAddSection}
            style={{
              alignSelf: 'flex-start',
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid #d1d5db',
              background: 'transparent',
              color: '#1d4ed8',
              fontWeight: 600,
              cursor: 'pointer',
              letterSpacing: '0.02em',
            }}
          >
            + Add section
          </button>
          {normalizationRequest ? (
            <TextStructureNormalizationModal
              open
              blockId={normalizationRequest.blockId}
              originalHtml={normalizationRequest.originalHtml}
              originalText={normalizationRequest.originalText}
              onCancel={() => setNormalizationRequest(null)}
              onApply={(normalizedResult, receipt) => {
                const request = normalizationRequest;
                if (!request) return;
                handleTextBlockStructureNormalized(
                  request.blockId,
                  normalizedResult,
                  receipt,
                );
                setNormalizationRequest(null);
              }}
            />
          ) : null}
        </div>
      )}

      {hasSpreadsheetContext && (
      <QuantumSelectionPalette
        key={`${activeSurfaceId}-${activeTableId}`}
        sheetId={activeSurfaceId}
        tableId={activeTableId}
        suggestions={suggestions}
        onRecordUndo={() => {}}
        onRegisterAggregateHandler={registerAggregateHandler}
        onRequestCreateDerivedTable={handleCreateDerivedTable}
        sourceMeta={activeSourceMeta}
      />
      )}
    </div>
  );
};
