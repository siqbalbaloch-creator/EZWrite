import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import {
  CompoundBlockInsertModal,
  type CompoundInsertPayload,
  type CompoundSlotSelection,
} from './CompoundBlockInsertModal';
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
import { useLogicViewSurfaceController } from '../components/Traceability/TraceabilitySurfaceController';
import type {
  BaseBlock,
  BlockType,
  CanvasSection,
  CanvasState,
  ChartBlock,
  CompoundBlock,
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
import type {
  Assertion,
  AssertionType,
  AssertionSentenceAnchor,
  DirectionalPolarity,
  DirectionalInterpretation,
  ThresholdPolarity,
  RankPolarity,
} from '../truth/assertions';
import {
  TextContext,
  AssertionSelectionPayload,
  AssertionDraft,
} from './textContext';
import { pickSentenceByAnchor, hashSentence } from '../utils/sentenceUtils';
import { TextActionHandler, TextPreviewPayload } from '../ai/previewTypes';
import TextStructureNormalizationModal from '../components/Editor/TextStructureNormalizationModal';
import { AssertionBindingPanel, type AssertionBindingPayload } from '../components/Assertions/AssertionBindingPanel';
import { ReviewerSummaryPanel } from '../components/Review/ReviewerSummaryPanel';
import {
  collectAssertionSources,
  type MetricOption,
  type MeasureOption,
  type SegmentOption,
  type TimeRangeOption,
} from '../truth/assertionSources';
import { useAssertionStore } from '../stores/assertionStore';
import { registerAssertionBinding } from '../Services/traceabilityRegistry';
import { evaluateAssertions, previewDirectionalInterpretation } from '../Services/assertionEvaluationEngine';
import {
  getAssertionEvaluationResult,
  setAssertionEvaluationResults,
  buildAssertionEvaluationKey,
  buildAssertionScopeKey,
} from '../Services/assertionEvaluationRegistry';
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

const normalizeAssertionSentence = (value: string) => value.replace(/\s+/g, ' ').trim();

const countOccurrences = (haystack: string, needle: string) => {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while (true) {
    const nextIndex = haystack.indexOf(needle, index);
    if (nextIndex === -1) break;
    count += 1;
    index = nextIndex + needle.length;
  }
  return count;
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
  onAssertionPanelOpenChange?: (open: boolean) => void;
  reviewOverlayMode?: 'none' | 'assertion' | 'presentation' | 'review';
  onReviewSummaryClose?: () => void;
  lockRequestToken?: number;
  onLockEligibilityChange?: (payload: { eligible: boolean; blockingReasons: string[] }) => void;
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
  let start: { row: number; col: number };
  let end: { row: number; col: number };
  try {
    start = parseCellId(parts[0]);
    end = parseCellId(parts[1] ?? parts[0]);
  } catch {
    return null;
  }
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

const resolveSelectedColumnIndices = (
  table: TableData | null,
  selectedColumnIds?: string[] | null,
  selectedColumnNames?: string[] | null,
) => {
  if (!table?.columns?.length) return null;
  const columns = table.columns;
  const indexById = new Map(columns.map((column, idx) => [column.id, idx]));
  const indices: number[] = [];
  const seen = new Set<number>();

  const pushIndex = (idx: number | null | undefined) => {
    if (typeof idx !== 'number') return false;
    if (seen.has(idx)) return true;
    seen.add(idx);
    indices.push(idx);
    return true;
  };

  if (selectedColumnIds && selectedColumnIds.length > 0) {
    for (const columnId of selectedColumnIds) {
      const idx = indexById.get(columnId);
      if (!pushIndex(idx)) return null;
    }
    return indices;
  }

  if (selectedColumnNames && selectedColumnNames.length > 0) {
    for (const columnName of selectedColumnNames) {
      const label = String(columnName ?? '').trim();
      if (!label) return null;
      const matches = columns
        .map((column, idx) => ({ column, idx }))
        .filter(
          ({ column }) =>
            String(column.id ?? '').trim() === label ||
            String(column.name ?? '').trim() === label,
        );
      if (matches.length !== 1) return null;
      if (!pushIndex(matches[0].idx)) return null;
    }
    return indices;
  }

  return null;
};

const collectColumnValues = (
  table: TableData,
  columnIndices: number[],
  rowCount: number,
): Array<Array<string | number | boolean | null>> => {
  const values: Array<Array<string | number | boolean | null>> = [];
  for (let row = 0; row < rowCount; row += 1) {
    const rowEntry = table.rowData?.[row];
    const rowValues: Array<string | number | boolean | null> = [];
    columnIndices.forEach((colIdx) => {
      const columnId = table.columns?.[colIdx]?.id;
      let cellValue: string | number | boolean | null = null;
      if (rowEntry && columnId) {
        cellValue = rowEntry.values?.[columnId] ?? null;
      }
      if ((cellValue === null || cellValue === undefined) && table.cells) {
        const key = getCellId(row, colIdx);
        cellValue = table.cells[key]?.value ?? null;
      }
      rowValues.push(cellValue ?? null);
    });
    values.push(rowValues);
  }
  return values;
};

const collectColumnValuesFromSpreadsheetStore = (
  store: SpreadsheetStore | null,
  columnIndices: number[],
  rowCount: number,
): Array<Array<string | number | boolean | null>> => {
  const values: Array<Array<string | number | boolean | null>> = [];
  if (!store) return values;
  const state = store.getState();
  for (let row = 0; row < rowCount; row += 1) {
    const rowValues: Array<string | number | boolean | null> = [];
    columnIndices.forEach((colIdx) => {
      const cellId = getCellId(row, colIdx);
      const cell = state.getCell(cellId);
      rowValues.push(cell?.value ?? null);
    });
    values.push(rowValues);
  }
  return values;
};

const deriveColumnNamesFromIndices = (
  table: TableData | null,
  columnIndices: number[],
) => {
  if (!table) return columnIndices.map((idx) => `Column ${idx + 1}`);
  return columnIndices.map((colIdx) => {
    const column = table.columns?.[colIdx];
    if (column?.name) return column.name;
    if (column?.id) return column.id;
    return `Column ${colIdx + 1}`;
  });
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
  if (categoricalColumns.length === 0) {
    return { isChartable: false, chartReason: 'No categorical dimension found.' };
  }
  const metricKeys = Array.from(
    new Set(numericColumns.map((stat) => stat.label).filter(Boolean)),
  );
  if (metricKeys.length === 0) {
    return { isChartable: false, chartReason: 'No numeric metric found.' };
  }

  return {
    isChartable: true,
    chartSpec: {
      categoryKey: categoricalColumns[0].label,
      metricKey: metricKeys[0],
      metricKeys,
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
  title?: string;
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
    title: options.title ?? '',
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

type BlockGroup = {
  keyId: string;
  blockIds: string[];
};

const buildBlockGroups = (blocks: BaseBlock[]): BlockGroup[] => {
  const compoundChildren = new Map<string, string[]>();
  const childIdSet = new Set<string>();
  blocks.forEach((block) => {
    if (block.type !== 'compound') return;
    const compound = block as CompoundBlock;
    const ids = compound.childBlockIds ?? [];
    compoundChildren.set(compound.id, ids);
    ids.forEach((id) => childIdSet.add(id));
  });

  const groups: BlockGroup[] = [];
  blocks.forEach((block) => {
    if (childIdSet.has(block.id)) return;
    if (block.type === 'compound') {
      const ids = (compoundChildren.get(block.id) ?? []).filter((id) =>
        blocks.some((entry) => entry.id === id),
      );
      groups.push({ keyId: block.id, blockIds: [block.id, ...ids] });
      return;
    }
    groups.push({ keyId: block.id, blockIds: [block.id] });
  });

  return groups;
};

const reorderBlocksByGroups = (
  blocks: BaseBlock[],
  from: number,
  to: number,
) => {
  const groups = buildBlockGroups(blocks);
  if (from < 0 || to < 0 || from >= groups.length || to >= groups.length) {
    return blocks;
  }
  const nextGroups = arrayMove(groups, from, to);
  const blockById = new Map(blocks.map((block) => [block.id, block]));
  const nextBlocks: BaseBlock[] = [];
  nextGroups.forEach((group) => {
    group.blockIds.forEach((id) => {
      const block = blockById.get(id);
      if (block) nextBlocks.push(block);
    });
  });
  blocks.forEach((block) => {
    if (!nextBlocks.some((entry) => entry.id === block.id)) {
      nextBlocks.push(block);
    }
  });
  return nextBlocks;
};

type CanvasAction =
  | { type: 'ADD_SECTION'; section: CanvasSection }
  | { type: 'INSERT_SECTION'; section: CanvasSection; index: number }
  | { type: 'UPDATE_SECTION_TITLE'; sectionId: string; title: string }
  | { type: 'ADD_BLOCK'; sectionId: string; block: BaseBlock }
  | { type: 'INSERT_BLOCK'; sectionId: string; block: BaseBlock; index: number }
  | { type: 'DELETE_BLOCK'; sectionId: string; blockId: string }
  | { type: 'MOVE_BLOCK'; sectionId: string; from: number; to: number }
  | { type: 'UPDATE_BLOCK'; sectionId: string; blockId: string; block: BaseBlock }
  | { type: 'MARK_DERIVED_TABLES_STALE_BY_ID'; blocks: { sectionId: string; blockId: string }[] }
  | { type: 'ADD_BLOCK_ASSERTION'; sectionId: string; blockId: string; assertionId: string }
  | { type: 'REMOVE_BLOCK_ASSERTION'; sectionId: string; blockId: string; assertionId: string }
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

const normalizeSectionOrders = (sections: CanvasSection[]) =>
  sections.map((section, index) => ({ ...section, order: index }));

const insertSectionAt = (
  sections: CanvasSection[],
  section: CanvasSection,
  index: number,
) => {
  const nextIndex = Math.min(Math.max(index, 0), sections.length);
  return [
    ...sections.slice(0, nextIndex),
    section,
    ...sections.slice(nextIndex),
  ];
};

const canvasReducer = (
  state: CanvasHistoryState,
  action: CanvasAction,
): CanvasHistoryState => {
  switch (action.type) {
    case 'ADD_SECTION':
      return pushPresent(state, {
        sections: normalizeSectionOrders([
          ...state.present.sections,
          action.section,
        ]),
      });
    case 'INSERT_SECTION':
      return pushPresent(state, {
        sections: normalizeSectionOrders(
          insertSectionAt(state.present.sections, action.section, action.index),
        ),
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
            ? (() => {
                const target = section.blocks.find((block) => block.id === action.blockId);
                if (!target) return section;
                const removalIds = new Set<string>([action.blockId]);
                if (target.type === 'compound') {
                  (target as CompoundBlock).childBlockIds.forEach((id) => removalIds.add(id));
                }
                const nextBlocks = section.blocks
                  .filter((block) => !removalIds.has(block.id))
                  .map((block) => {
                    if (block.type !== 'compound') return block;
                    const compound = block as CompoundBlock;
                    if (!compound.childBlockIds.includes(action.blockId)) return block;
                    return {
                      ...compound,
                      childBlockIds: compound.childBlockIds.filter((id) => id !== action.blockId),
                    };
                  });
                return {
                  ...section,
                  blocks: nextBlocks,
                };
              })()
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
                assertionIds: [...(textBlock.assertionIds ?? []), action.assertionId],
              };
            }),
          };
        }),
      });
    }
    case 'REMOVE_BLOCK_ASSERTION': {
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
                assertionIds: (textBlock.assertionIds ?? []).filter(
                  (id) => id !== action.assertionId,
                ),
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
          return {
            ...section,
            blocks: reorderBlocksByGroups(section.blocks, action.from, action.to),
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
  onAssertionPanelOpenChange,
  reviewOverlayMode = 'assertion',
  onReviewSummaryClose,
  lockRequestToken,
  onLockEligibilityChange,
}) => {
  void canvasDocument;
  void projectId;

  const hasDataStore = useDataStoreStore((s) => Boolean(s.dataStore));
  const createTableData = useDataStoreStore((s) => s.createTableData);
  const updateCellValue = useDataStoreStore((s) => s.updateCellValue);
  const subscribeToData = useDataStoreStore((s) => s.subscribeToData);
  const getSource = useSourceRegistryStore((s) => s.getSource);
  const variantMode = audienceVariant ?? DEFAULT_AUDIENCE_VARIANT;
  const { closeLogicView, activeModel } = useLogicViewSurfaceController();

  const [history, dispatch] = useReducer(
    canvasReducer,
    createInitialHistory(),
  );
  const canvasState = history.present;
  const [normalizationRequest, setNormalizationRequest] = useState<NormalizationRequest | null>(null);
  const [compoundInsertRequest, setCompoundInsertRequest] = useState<{
    sectionId: string;
    insertIndex?: number;
  } | null>(null);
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
            13,
            8,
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
  const [activeAddMenuLocation, setActiveAddMenuLocation] = useState<{
    sectionId: string;
    index: number;
  } | null>(null);
  const selectedCells = useSpreadsheetStore((s) => s.selectedCells);
  const activeCell = useSpreadsheetStore((s) => s.activeCell);
  const headerRowEnabled = useSpreadsheetStore((s) => s.headerRowEnabled);
  const activeTableId = useSpreadsheetStore((s) => s.activeTableId);
  const spreadsheetDataVersion = useSpreadsheetStore((s) => s.dataVersion);
  const activeSurfaceId = useSpreadsheetStore((s) => s.activeSurfaceId);
  const clearSpreadsheetSelection = useSpreadsheetStore((s) => s.clearSelection);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [textContext, setTextContext] = useState<TextContext | null>(null);
  const [assertionDraft, setAssertionDraft] = useState<AssertionDraft | null>(null);
  const [activeAssertionId, setActiveAssertionId] = useState<string | null>(null);
  const [isAssertionEditing, setIsAssertionEditing] = useState(false);
  const [sentenceRebindWarning, setSentenceRebindWarning] = useState<{
    assertionId?: string;
    blockId: string;
    nodeId?: string | null;
  } | null>(null);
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
  const [overlayLaneNode, setOverlayLaneNode] = useState<HTMLElement | null>(null);

  const table = useDataStoreStore((s) =>
    activeTableId ? s.getTable(activeTableId) : null,
  );
  const getTable = useDataStoreStore((s) => s.getTable);
  const dataStoreUpdatedAt = useDataStoreStore(
    (s) => s.dataStore?.updatedAt?.getTime() ?? 0,
  );
  const tableLookup = useCallback((tableId: string) => getTable(tableId), [getTable]);
  const pendingAssertionNodeId = assertionDraft?.anchorNodeId ?? null;
  const assertionSources = useMemo(
    () => collectAssertionSources(canvasState.sections, getTable),
    [canvasState.sections, getTable],
  );
  const derivedTablesById = useMemo(() => {
    const map = new Map<string, DerivedTableBlock>();
    canvasState.sections.forEach((section) => {
      section.blocks.forEach((block) => {
        if (block.type !== 'derived_table') return;
        map.set(block.id, block as DerivedTableBlock);
      });
    });
    return map;
  }, [canvasState.sections]);
  const assertions = useAssertionStore((state) => state.assertions);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const lockBlockingReasons = useMemo(() => {
    const reasons: string[] = [];
    const hasContradicted = assertions.some((assertion) => {
      const evaluation = evaluationResults.get(
        buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
      );
      if (evaluation?.status === 'contradicted') return true;
      if (!evaluation && assertion.status === 'CONTRADICTED') return true;
      return false;
    });
    const hasUnbound = assertions.some((assertion) => assertion.status === 'UNBOUND');
    const hasOverrideMissing = assertions.some(
      (assertion) => assertion.override && !assertion.override.justification?.trim(),
    );
    const hasStaleDerived = Array.from(derivedTablesById.values()).some(
      (table) => table.isStale,
    );
    if (hasContradicted) reasons.push('Contradicted assertions');
    if (hasUnbound) reasons.push('Unbound assertions');
    if (hasStaleDerived) reasons.push('Stale derived tables');
    if (hasOverrideMissing) reasons.push('Overrides missing justification');
    return reasons;
  }, [assertions, evaluationResults, derivedTablesById]);
  const lockEligibility = lockBlockingReasons.length === 0;
  const addAssertion = useAssertionStore((state) => state.addAssertion);
  const removeAssertion = useAssertionStore((state) => state.removeAssertion);
  const updateAssertion = useAssertionStore((state) => state.updateAssertion);
  const setEvaluationResults = useAssertionStore((state) => state.setEvaluationResults);
  const recomputeContradictions = useAssertionStore((state) => state.recomputeContradictions);
  const activeAssertion = useMemo(
    () =>
      activeAssertionId
        ? assertions.find((item) => item.id === activeAssertionId) ?? null
        : null,
    [activeAssertionId, assertions],
  );

  const runAssertionEvaluations = useCallback(() => {
    if (!assertions.length) {
      setAssertionEvaluationResults([]);
      setEvaluationResults([]);
      recomputeContradictions();
      return;
    }
    const results = evaluateAssertions({
      assertions,
      metrics: assertionSources.metrics,
      measures: assertionSources.measures,
      timeRanges: assertionSources.timeRanges,
      segments: assertionSources.segments,
      getTable,
      getDerivedTable: (blockId: string) => derivedTablesById.get(blockId) ?? null,
    });
    setAssertionEvaluationResults(results);
    setEvaluationResults(results);
    recomputeContradictions();
  }, [
    assertions,
    assertionSources.metrics,
    assertionSources.measures,
    assertionSources.segments,
    assertionSources.timeRanges,
    derivedTablesById,
    getTable,
    recomputeContradictions,
    setEvaluationResults,
  ]);

  const hasPendingRegeneration = useMemo(() => {
    for (const table of derivedTablesById.values()) {
      if (table.isStale) return true;
    }
    return false;
  }, [derivedTablesById]);

  const hasIntegrityBlockers = useMemo(
    () =>
      assertions.some((assertion) => {
        if (assertion.status === 'UNBOUND') return true;
        if (assertion.sentenceStatus === 'needs_review') return true;
        const evaluation = evaluationResults.get(
          buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
        );
        if (evaluation?.status === 'contradicted') return true;
        if (evaluation?.status === 'insufficient_data') return true;
        if (!evaluation && assertion.status === 'CONTRADICTED') return true;
        return false;
      }),
    [assertions, evaluationResults],
  );

  useEffect(() => {
    onLockEligibilityChange?.({
      eligible: lockEligibility,
      blockingReasons: lockBlockingReasons,
    });
  }, [lockEligibility, lockBlockingReasons, onLockEligibilityChange]);

  const insightEligibility = !hasPendingRegeneration && !hasIntegrityBlockers;
  const insightSuppressedSections = useMemo(() => {
    if (insightEligibility) return canvasState.sections;
    return canvasState.sections.map((section) => ({
      ...section,
      blocks: section.blocks.filter((block) => block.type !== 'insight'),
    }));
  }, [canvasState.sections, insightEligibility]);

  useEffect(() => {
    if (!insightEligibility && activeModel?.kind === 'insight') {
      closeLogicView();
    }
  }, [activeModel, closeLogicView, insightEligibility]);


  useEffect(() => {
    onAssertionPanelOpenChange?.(Boolean(assertionDraft || activeAssertion));
  }, [activeAssertion, assertionDraft, onAssertionPanelOpenChange]);
  const activeAssertionEvaluation = activeAssertion
    ? getAssertionEvaluationResult(activeAssertion.id, buildAssertionScopeKey(activeAssertion))
    : null;
  const activeSentenceWarning = useMemo(() => {
    if (sentenceRebindWarning) return sentenceRebindWarning;
    if (activeAssertion?.sentenceStatus === 'needs_review') {
      return {
        assertionId: activeAssertion.id,
        blockId: activeAssertion.textBlockId,
        nodeId: activeAssertion.anchor.nodeId ?? null,
      };
    }
    return null;
  }, [activeAssertion, sentenceRebindWarning]);

  useEffect(() => {
    if (
      activeAssertion?.status === 'CONTRADICTED' ||
      activeAssertion?.sentenceStatus === 'needs_review'
    ) {
      setIsAssertionEditing(true);
    }
  }, [activeAssertion?.sentenceStatus, activeAssertion?.status]);

  useEffect(() => {
    setSentenceRebindWarning(null);
  }, [activeAssertionId, assertionDraft?.textBlockId]);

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
    const nextMap = buildPresentationMap({
      ...canvasState,
      sections: insightSuppressedSections,
    });
    presentationMapRef.current = nextMap;
    const source: PresentationPreviewSource = {
      map: nextMap,
      sectionCount: insightSuppressedSections.length,
      blockCount: insightSuppressedSections.reduce(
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
  }, [canvasDocument?.id, canvasState, insightSuppressedSections, onPresentationMapChange]);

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

  const removeAssertionAndCleanup = useCallback(
    (assertionId: string, reason?: string) => {
      const target = assertions.find((item) => item.id === assertionId);
      if (!target) return;
      removeAssertion(assertionId);
      const location = findCanvasSectionForBlock(target.textBlockId);
      if (location) {
        dispatch({
          type: 'REMOVE_BLOCK_ASSERTION',
          sectionId: location.sectionId,
          blockId: target.textBlockId,
          assertionId,
        });
      }
      if (activeAssertionId === assertionId) {
        setAssertionDraft(null);
        setActiveAssertionId(null);
        setIsAssertionEditing(false);
      }
      runAssertionEvaluations();
      console.info('[Audit] Assertion removed', {
        assertionId,
        textBlockId: target.textBlockId,
        statement: target.statement,
        reason: reason ?? 'removed',
        removedAt: new Date().toISOString(),
      });
    },
    [
      activeAssertionId,
      assertions,
      dispatch,
      findCanvasSectionForBlock,
      removeAssertion,
      runAssertionEvaluations,
    ],
  );

  const enforceAssertionSentenceIntegrity = useCallback(
    (blockId: string, nextContent: string) => {
      const blockAssertions = assertions.filter((item) => item.textBlockId === blockId);
      if (!blockAssertions.length) return;
      const plainText = normalizeAssertionSentence(convertHtmlToPlainText(nextContent ?? ''));
      if (!plainText) {
        blockAssertions.forEach((assertion) => {
          removeAssertionAndCleanup(assertion.id, 'sentence_removed');
        });
        return;
      }
      blockAssertions.forEach((assertion) => {
        const anchorText = normalizeAssertionSentence(
          assertion.sentenceAnchor?.text ?? assertion.statement ?? '',
        );
        if (!anchorText) {
          removeAssertionAndCleanup(assertion.id, 'sentence_missing');
          return;
        }
        const occurrences = countOccurrences(plainText, anchorText);
        if (occurrences !== 1) {
          removeAssertionAndCleanup(
            assertion.id,
            occurrences === 0 ? 'sentence_removed' : 'sentence_ambiguous',
          );
        }
      });
    },
    [assertions, removeAssertionAndCleanup],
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
    setActiveAddMenuLocation(null);
  }, [
    clearActiveSpreadsheetSelection,
    handleCancelPreview,
    setActiveSourceMeta,
  ]);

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

  const handleAddSection = (insertIndex?: number) => {
    setActiveAddMenuLocation(null);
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

    if (typeof insertIndex === 'number') {
      dispatch({ type: 'INSERT_SECTION', section: nextSection, index: insertIndex });
      return;
    }

    dispatch({ type: 'ADD_SECTION', section: nextSection });
  };

  const handleTitleChange = (sectionId: string, title: string) => {
    dispatch({ type: 'UPDATE_SECTION_TITLE', sectionId, title });
  };

  const handleBlockTitleChange = useCallback(
    (sectionId: string, blockId: string, title: string) => {
      const section = canvasState.sections.find((sec) => sec.id === sectionId);
      if (!section) return;
      const block = section.blocks.find((item) => item.id === blockId);
      if (!block) return;
      if ((block as BaseBlock).title === title) return;
      dispatch({
        type: 'UPDATE_BLOCK',
        sectionId,
        blockId,
        block: {
          ...block,
          title,
        },
      });
    },
    [canvasState.sections, dispatch],
  );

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
      enforceAssertionSentenceIntegrity(blockId, content);
    },
    [canvasState.sections, dispatch, findCanvasSectionForBlock, enforceAssertionSentenceIntegrity],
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
      enforceAssertionSentenceIntegrity(blockId, normalizedResult.html);
    },
    [canvasState.sections, dispatch, findCanvasSectionForBlock, enforceAssertionSentenceIntegrity],
  );

const showAssertionError = useCallback((message: string, payload?: AssertionSelectionPayload) => {
  if (typeof window !== 'undefined' && window.alert) {
    window.alert(message);
  }
  console.error('Assertion capture failed:', message, payload);
}, []);

const toFiniteNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const toOptionalString = (value: unknown) =>
  typeof value === 'string' ? value : '';

const resolveAssertionPayload = (
  blockId: string,
  payload: AssertionSelectionPayload,
  context: TextContext | null,
): AssertionSelectionPayload | null => {
  if (payload && typeof payload === 'object') {
    const record = payload as Partial<AssertionSelectionPayload> & Record<string, unknown>;
    const fromOffset = toFiniteNumber(
      record.fromOffset ?? record.from ?? record.selectionStart,
    );
    const toOffset = toFiniteNumber(
      record.toOffset ?? record.to ?? record.selectionEnd,
    );
    const selectedText = toOptionalString(
      record.selectedText ?? record.text ?? record.selectionText ?? '',
    );
    const anchorNodeId = toOptionalString(
      record.anchorNodeId ?? record.nodeId ?? '',
    );
    if (fromOffset !== null && toOffset !== null && selectedText.trim()) {
      const normalizedSentence = pickSentenceByAnchor(selectedText, 0);
      if (normalizedSentence) {
        const normalizedFrom = fromOffset + normalizedSentence.start;
        const normalizedTo = fromOffset + normalizedSentence.end;
        return {
          textBlockId: blockId,
          fromOffset: normalizedFrom,
          toOffset: normalizedTo,
          selectedText: normalizedSentence.text,
          anchorNodeId: anchorNodeId || null,
        };
      }
      return {
        textBlockId: blockId,
        fromOffset,
        toOffset,
        selectedText,
        anchorNodeId: anchorNodeId || null,
      };
    }
  }
  if (
    context &&
    context.blockId === blockId &&
    context.hasSelection &&
    context.selectionLength > 0 &&
    context.selectedText?.trim()
  ) {
    const normalizedSentence = pickSentenceByAnchor(context.selectedText, 0);
    if (normalizedSentence) {
      return {
        textBlockId: blockId,
        fromOffset: context.selectionStart + normalizedSentence.start,
        toOffset: context.selectionStart + normalizedSentence.end,
        selectedText: normalizedSentence.text,
        anchorNodeId: null,
      };
    }
    return {
      textBlockId: blockId,
      fromOffset: context.selectionStart,
      toOffset: context.selectionEnd,
      selectedText: context.selectedText,
      anchorNodeId: null,
    };
  }
  return null;
};

  const handleMarkTextAssertion = useCallback(
    (blockId: string, payload: AssertionSelectionPayload) => {
      setActiveAssertionId(null);
      setIsAssertionEditing(false);
      const resolvedPayload = resolveAssertionPayload(blockId, payload, textContext);
      console.info('handleMarkTextAssertion payload', { blockId, payload, resolvedPayload });
      if (!resolvedPayload) {
        showAssertionError('Unable to capture the selected sentence. Please try again.', payload);
        return;
      }
      const length = Math.max(resolvedPayload.toOffset - resolvedPayload.fromOffset, 0);
      if (!blockId || length <= 0) {
        console.warn('Assertion capture rejected in CanvasEditor', {
          blockId,
          length,
          selectedText: resolvedPayload.selectedText,
        });
        showAssertionError('Unable to capture the selected sentence. Please try again.', payload);
        return;
      }
      console.info('Assertion draft created:', {
        blockId,
        fromOffset: resolvedPayload.fromOffset,
        toOffset: resolvedPayload.toOffset,
        selectedText: resolvedPayload.selectedText,
      });
      console.info('selectedText stored in draft:', resolvedPayload.selectedText);
      setAssertionDraft({
        textBlockId: blockId,
        fromOffset: resolvedPayload.fromOffset,
        toOffset: resolvedPayload.toOffset,
        selectedText: resolvedPayload.selectedText,
        anchorNodeId: resolvedPayload.anchorNodeId ?? null,
        status: 'draft',
      });
    },
    [showAssertionError, textContext],
  );

  const handleAssertionPanelCancel = useCallback(() => {
    setAssertionDraft(null);
    setActiveAssertionId(null);
    setIsAssertionEditing(false);
    setSentenceRebindWarning(null);
    runAssertionEvaluations();
  }, [runAssertionEvaluations, setSentenceRebindWarning]);

  const handleAssertionDraftUpdate = useCallback(
    (update: Partial<AssertionDraft>) => {
      setAssertionDraft((prev) => (prev ? { ...prev, ...update } : prev));
    },
    [],
  );

  const previewDirectionalAssertion = useCallback(
    (payload: {
      type: AssertionType;
      measure: MeasureOption;
      timeRange?: TimeRangeOption | null;
      segment?: SegmentOption | null;
      polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
      interpretation?: DirectionalInterpretation;
      statement: string;
    }) => {
      if (!payload.measure || payload.type !== 'directional') return null;
      const polarity = payload.polarity as DirectionalPolarity | undefined;
      if (!polarity || !payload.interpretation) return null;
      return previewDirectionalInterpretation({
        statement: payload.statement,
        polarity,
        interpretation: payload.interpretation.id,
        measure: payload.measure,
        timeRange: payload.timeRange ?? null,
        segment: payload.segment ?? null,
        getTable,
        getDerivedTable: (blockId: string) => derivedTablesById.get(blockId) ?? null,
      });
    },
    [derivedTablesById, getTable],
  );

  const previewAssertionEvaluation = useCallback(
    (payload: {
      type: AssertionType;
      metric?: MetricOption | null;
      measure?: MeasureOption | null;
      timeRange?: TimeRangeOption | null;
      segment?: SegmentOption | null;
      polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
      thresholdValue?: number;
      rankValue?: number;
      interpretation?: DirectionalInterpretation;
      projection?: Assertion['projection'];
      statement: string;
      logicBlocks?: Assertion['logicBlocks'];
      assertionId?: string | null;
    }) => {
      if (!payload.type || !payload.statement?.trim()) return null;
      const metricSource = payload.type === 'directional' ? payload.measure : payload.metric;
      if (!metricSource) return null;
      const tableIds = new Set<string>(metricSource.sourceTableIds ?? []);
      payload.timeRange?.sourceTableIds?.forEach((id) => tableIds.add(id));
      payload.segment?.sourceTableIds?.forEach((id) => tableIds.add(id));
      const draftAssertion: Assertion = {
        id: payload.assertionId ?? `assertion-preview-${Date.now()}`,
        type: payload.type,
        textBlockId: assertionDraft?.textBlockId ?? activeAssertion?.textBlockId ?? 'unknown',
        statement: payload.statement,
        anchor: {
          kind: 'paragraph',
          nodeId: activeAssertion?.anchor.nodeId ?? assertionDraft?.anchorNodeId ?? undefined,
        },
        selectionStart: activeAssertion?.selectionStart ?? assertionDraft?.fromOffset ?? 0,
        selectionEnd: activeAssertion?.selectionEnd ?? assertionDraft?.toOffset ?? 0,
        metricId: metricSource.id,
        metricLabel: metricSource.label,
        scope: {
          timeRangeId: payload.timeRange?.id,
          timeRangeLabel: payload.timeRange?.label,
          segmentId: payload.segment?.id,
          segmentLabel: payload.segment?.label,
        },
        sourceTableIds: Array.from(tableIds).filter(Boolean),
        logicBlocks: payload.logicBlocks ?? [],
        status: 'BOUND',
        polarity: payload.polarity,
        thresholdValue: payload.thresholdValue,
        rankValue: payload.rankValue,
        interpretation: payload.interpretation,
        projection: payload.projection,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const results = evaluateAssertions({
        assertions: [draftAssertion],
        metrics: assertionSources.metrics,
        measures: assertionSources.measures,
        timeRanges: assertionSources.timeRanges,
        segments: assertionSources.segments,
        getTable,
        getDerivedTable: (blockId: string) => derivedTablesById.get(blockId) ?? null,
      });
      return results[0] ?? null;
    },
    [
      activeAssertion?.anchor.nodeId,
      activeAssertion?.selectionEnd,
      activeAssertion?.selectionStart,
      activeAssertion?.textBlockId,
      assertionDraft?.anchorNodeId,
      assertionDraft?.fromOffset,
      assertionDraft?.textBlockId,
      assertionDraft?.toOffset,
      assertionSources.metrics,
      assertionSources.measures,
      assertionSources.segments,
      assertionSources.timeRanges,
      derivedTablesById,
      getTable,
    ],
  );

  const buildSentenceAnchor = useCallback(
    (input: {
      start: number;
      end: number;
      text: string;
      nodeId?: string | null;
      mode?: 'doc' | 'paragraph';
    }): AssertionSentenceAnchor | null => {
      const trimmed = input.text.trim();
      if (!trimmed) return null;
      return {
        start: input.start,
        end: input.end,
        hash: hashSentence(trimmed),
        text: trimmed,
        nodeId: input.nodeId ?? undefined,
        mode: input.mode ?? 'doc',
      };
    },
    [],
  );

  const sanitizeReplacementText = useCallback((proposed: string, original: string) => {
    const originalTrimmed = original.trim();
    const proposedTrimmed = proposed.trim();
    if (!proposedTrimmed) return '';
    const hasWrappedQuotes =
      (originalTrimmed.startsWith('"') && originalTrimmed.endsWith('"')) ||
      (originalTrimmed.startsWith("'") && originalTrimmed.endsWith("'"));
    const quoteChar = hasWrappedQuotes ? originalTrimmed[0] : '';
    let cleaned = proposedTrimmed;
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1);
    }
    cleaned = cleaned.trim();
    if (!/[!?]$/.test(cleaned)) {
      cleaned = cleaned.replace(/\.+$/g, '.');
      cleaned = cleaned.replace(/([A-Za-z])\.\1\.$/, '$1.');
      cleaned = cleaned.replace(/\.([^\w"']+)$/g, '.');
      cleaned = cleaned.replace(/\.(?:\s*\.)+$/g, '.');
    }
    if (quoteChar) {
      return `${quoteChar}${cleaned}${quoteChar}`;
    }
    return cleaned;
  }, []);

  const applyNarrativeUpdateToCanvas = useCallback(
    (payload: {
      blockId: string;
      selectionStart: number;
      selectionEnd: number;
      anchorNodeId?: string | null;
      originalText: string;
      nextText: string;
      sentenceAnchor?: AssertionSentenceAnchor | null;
    }) => {
      const rawNextText = payload.nextText.trim();
      if (!rawNextText) return { status: 'needs_rebind' as const };
      const handler = textActionHandlers.current.get(payload.blockId);
      if (!handler) return { status: 'needs_rebind' as const };
      const resolvedRange =
        handler.resolveTextRange?.({
          selectionStart: payload.selectionStart,
          selectionEnd: payload.selectionEnd,
          originalText: payload.originalText,
          anchorNodeId: payload.anchorNodeId ?? null,
          sentenceRange: payload.sentenceAnchor
            ? { start: payload.sentenceAnchor.start, end: payload.sentenceAnchor.end }
            : null,
          sentenceRangeMode: payload.sentenceAnchor?.mode ?? 'doc',
          sentenceHash: payload.sentenceAnchor?.hash,
          sentenceText: payload.sentenceAnchor?.text,
        }) ?? null;
      if (!resolvedRange || resolvedRange.to <= resolvedRange.from) {
        return { status: 'needs_rebind' as const };
      }
      const rangeText = resolvedRange.text ?? payload.originalText;
      const nextText = sanitizeReplacementText(rawNextText, rangeText);
      if (!nextText) {
        return { status: 'needs_rebind' as const };
      }
      const anchorRangeBase =
        typeof resolvedRange.relativeStart === 'number'
          ? {
              mode: 'paragraph' as const,
              start: resolvedRange.relativeStart,
              end: resolvedRange.relativeEnd ?? resolvedRange.relativeStart,
              nodeId: resolvedRange.paragraphNodeId ?? payload.anchorNodeId ?? undefined,
            }
          : {
              mode: 'doc' as const,
              start: resolvedRange.from,
              end: resolvedRange.to,
              nodeId: resolvedRange.paragraphNodeId ?? payload.anchorNodeId ?? undefined,
            };
      const anchorRangeUpdated = {
        ...anchorRangeBase,
        end: anchorRangeBase.start + nextText.length,
      };
      if (rangeText.trim() === nextText.trim()) {
        return {
          status: 'no_change' as const,
          selectionStart: resolvedRange.from,
          selectionEnd: resolvedRange.to,
          nextText,
          anchorRange: anchorRangeBase,
        };
      }
      handler.restoreSelection?.(resolvedRange.from, resolvedRange.to);
      handler.applyEdit({
        blockId: payload.blockId,
        suggestionId: 'assertion_narrative_update',
        suggestionLabel: 'Narrative update',
        reason: 'Aligns the narrative sentence with the corrected assertion.',
        selectionStart: resolvedRange.from,
        selectionEnd: resolvedRange.to,
        originalText: rangeText,
        proposedText: nextText,
      });
      return {
        status: 'applied' as const,
        selectionStart: resolvedRange.from,
        selectionEnd: resolvedRange.from + nextText.length,
        nextText,
        anchorRange: anchorRangeUpdated,
      };
    },
    [sanitizeReplacementText],
  );

  const highlightAssertionSentence = useCallback(
    (blockId: string, nodeId?: string | null) => {
      if (typeof document === 'undefined') return;
      const blockTarget =
        document.querySelector<HTMLElement>(`.qs-block-shell[data-block-id="${blockId}"]`) ??
        document.querySelector<HTMLElement>(`.canvas-block[data-block-id="${blockId}"]`);
      if (!blockTarget) return;
      const sentenceTarget =
        (nodeId
          ? blockTarget.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`)
          : null) ??
        blockTarget.querySelector<HTMLElement>('.paragraph-has-assertion') ??
        blockTarget.querySelector<HTMLElement>('p[data-node-id]') ??
        null;
      if (!sentenceTarget) return;
      sentenceTarget.classList.add('assertion-sentence-highlight');
      sentenceTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        sentenceTarget.classList.remove('assertion-sentence-highlight');
      }, 900);
    },
    [],
  );

  const buildAssertionBindingMetadata = useCallback((assertion: Assertion) => {
    const category =
      assertion.type === 'directional'
        ? 'direction'
        : assertion.type === 'rank'
          ? 'rank'
          : 'threshold';
    const scopeId = assertion.scope.segmentId ?? 'all-segments';
    const scopeLabel = assertion.scope.segmentLabel ?? 'All segments';
    const timeId = assertion.scope.timeRangeId ?? 'latest-period';
    const timeLabel = assertion.scope.timeRangeLabel ?? 'Latest period';
    const predicate = (assertion.logicBlocks ?? [])
      .map((block) => `${block.label}: ${block.value}`)
      .join(' | ');
    return {
      assertionId: assertion.id,
      blockId: assertion.textBlockId,
      blockType: 'text' as const,
      statement: assertion.statement,
      category,
      metricId: assertion.metricId,
      metricName: assertion.metricLabel,
      entityScopeId: scopeId,
      entityScopeLabel: scopeLabel,
      aggregationId: timeId,
      aggregationLabel: timeLabel,
      timeGranularityId: timeId,
      timeGranularityLabel: timeLabel,
      selectionStart: assertion.selectionStart,
      selectionEnd: assertion.selectionEnd,
      sourceBlockIds: [assertion.textBlockId],
      predicate: predicate || undefined,
      thresholdDetail:
        assertion.type === 'threshold' && Number.isFinite(assertion.thresholdValue)
          ? `${assertion.polarity ?? ''} ${assertion.thresholdValue}`
          : undefined,
      ruleDetail:
        assertion.type === 'rank' && Number.isFinite(assertion.rankValue)
          ? `${assertion.polarity ?? ''} ${assertion.rankValue}`
          : undefined,
    };
  }, []);

  const handleAssertionInspect = useCallback(
    (blockId: string, assertionId: string, mode?: 'view' | 'edit') => {
      if (!blockId || !assertionId) return;
      setAssertionDraft(null);
      setActiveAssertionId(assertionId);
      const target = assertions.find((item) => item.id === assertionId);
      const evaluation = target
        ? getAssertionEvaluationResult(assertionId, buildAssertionScopeKey(target))
        : null;
      const shouldEdit =
        mode === 'edit' ||
        evaluation?.status === 'contradicted' ||
        evaluation?.status === 'insufficient_data' ||
        target?.sentenceStatus === 'needs_review' ||
        (!evaluation && target?.status === 'CONTRADICTED');
      setIsAssertionEditing(Boolean(shouldEdit));
    },
    [assertions],
  );

  const handleAssertionRemove = useCallback(
    (assertionId: string) => {
      removeAssertionAndCleanup(assertionId, 'manual_remove');
    },
    [removeAssertionAndCleanup],
  );

  const handleAssertionPanelConfirm = useCallback(
    (payload: AssertionBindingPayload) => {
      const activeEditing = Boolean(activeAssertion && isAssertionEditing);
      if (!assertionDraft && !activeEditing) {
        showAssertionError('Assertion context was lost. Please reselect and try again.');
        return;
      }
      if (sentenceRebindWarning) {
        setSentenceRebindWarning(null);
      }
      const textBlockId = activeEditing
        ? activeAssertion?.textBlockId ?? ''
        : assertionDraft?.textBlockId ?? '';
      const anchorNodeId = activeEditing
        ? activeAssertion?.anchor.nodeId ?? null
        : assertionDraft?.anchorNodeId ?? null;
      const fromOffset = activeEditing
        ? activeAssertion?.selectionStart ?? 0
        : assertionDraft?.fromOffset ?? 0;
      const toOffset = activeEditing
        ? activeAssertion?.selectionEnd ?? 0
        : assertionDraft?.toOffset ?? 0;
      const metricSource = payload.type === 'directional' ? payload.measure : payload.metric;
      if (!metricSource) return;
      const metricId = metricSource.id;
      const metricLabel = metricSource.label;
      const resolveSegments = () => {
        if (payload.splitSegments && payload.splitSegments.length > 0) {
          const unique = new Map(payload.splitSegments.map((segment) => [segment.id, segment]));
          return Array.from(unique.values());
        }
        return payload.segment ? [payload.segment] : [null];
      };
      const segmentsToBind = resolveSegments();
      const buildTableIds = (segment: SegmentOption | null) => {
        const ids = new Set<string>(metricSource.sourceTableIds);
        payload.timeRange?.sourceTableIds?.forEach((id) => ids.add(id));
        segment?.sourceTableIds?.forEach((id) => ids.add(id));
        return Array.from(ids).filter(Boolean);
      };
      const buildLogicBlocksForSegment = (
        blocks: Assertion['logicBlocks'],
        segment: SegmentOption | null,
      ) => {
        if (!segment) return blocks;
        const hasScope = blocks.some((block) => block.id === 'scope-segment');
        if (!hasScope) {
          return [
            ...blocks,
            { id: 'scope-segment', label: 'Scope', value: segment.label },
          ];
        }
        return blocks.map((block) =>
          block.id === 'scope-segment'
            ? { ...block, value: segment.label }
            : block,
        );
      };

      const originalStatement = activeEditing
        ? activeAssertion?.statement ?? ''
        : assertionDraft?.selectedText ?? '';
      let nextStatement = originalStatement;
      const handler = textActionHandlers.current.get(textBlockId);
      const resolvedAnchorRange =
        handler?.resolveTextRange?.({
          selectionStart: fromOffset,
          selectionEnd: toOffset,
          originalText: originalStatement,
          anchorNodeId,
        }) ?? null;
      const resolvedAnchor =
        resolvedAnchorRange && resolvedAnchorRange.to > resolvedAnchorRange.from
          ? buildSentenceAnchor({
              start:
                typeof resolvedAnchorRange.relativeStart === 'number'
                  ? resolvedAnchorRange.relativeStart
                  : resolvedAnchorRange.from,
              end:
                typeof resolvedAnchorRange.relativeEnd === 'number'
                  ? resolvedAnchorRange.relativeEnd
                  : resolvedAnchorRange.to,
              text: resolvedAnchorRange.text ?? originalStatement,
              nodeId: resolvedAnchorRange.paragraphNodeId ?? anchorNodeId,
              mode:
                typeof resolvedAnchorRange.relativeStart === 'number'
                  ? 'paragraph'
                  : 'doc',
            })
          : null;
      let nextSelectionStart =
        (activeEditing && Number.isFinite(activeAssertion?.selectionStart)
          ? activeAssertion?.selectionStart
          : undefined) ??
        resolvedAnchorRange?.from ??
        fromOffset;
      let nextSelectionEnd =
        (activeEditing && Number.isFinite(activeAssertion?.selectionEnd)
          ? activeAssertion?.selectionEnd
          : undefined) ??
        resolvedAnchorRange?.to ??
        toOffset;
      let narrativeVerified = false;
      const baseSentenceAnchor =
        (activeEditing && activeAssertion?.sentenceAnchor) ||
        resolvedAnchor ||
        buildSentenceAnchor({
          start: nextSelectionStart,
          end: nextSelectionEnd,
          text: originalStatement,
          nodeId: anchorNodeId,
          mode: 'doc',
        });
      let nextSentenceAnchor = baseSentenceAnchor ?? null;
      const narrativeUpdate = payload.narrativeUpdate;
      if (narrativeUpdate && narrativeUpdate.mode !== 'dismiss') {
        const proposed = (narrativeUpdate.text ?? narrativeUpdate.proposedText ?? '').trim();
        if (proposed && proposed !== originalStatement.trim()) {
          const applied = applyNarrativeUpdateToCanvas({
            blockId: textBlockId,
            selectionStart: fromOffset,
            selectionEnd: toOffset,
            anchorNodeId,
            originalText: originalStatement,
            nextText: proposed,
            sentenceAnchor: baseSentenceAnchor,
          });
          if (applied.status === 'needs_rebind') {
            if (activeEditing && activeAssertion) {
              updateAssertion(activeAssertion.id, { sentenceStatus: 'needs_review' });
            }
            setSentenceRebindWarning({
              assertionId: activeAssertion?.id,
              blockId: textBlockId,
              nodeId: anchorNodeId,
            });
            return;
          }
          narrativeVerified = true;
          nextStatement = applied.nextText;
          nextSelectionStart = applied.selectionStart;
          nextSelectionEnd = applied.selectionEnd;
          nextSentenceAnchor =
            (applied.anchorRange
              ? buildSentenceAnchor({
                  start: applied.anchorRange.start,
                  end: applied.anchorRange.end,
                  text: nextStatement,
                  nodeId: applied.anchorRange.nodeId ?? anchorNodeId,
                  mode: applied.anchorRange.mode,
                })
              : null) ??
            buildSentenceAnchor({
              start: nextSelectionStart,
              end: nextSelectionEnd,
              text: nextStatement,
              nodeId: anchorNodeId,
              mode: 'doc',
            }) ??
            baseSentenceAnchor;
        }
      }
      const nextSentenceStatus =
        activeEditing && activeAssertion?.sentenceStatus === 'needs_review' && !narrativeVerified
          ? 'needs_review'
          : 'ok';

      if (activeEditing && activeAssertion) {
        const [primarySegment, ...additionalSegments] = segmentsToBind;
        const primaryLogicBlocks = buildLogicBlocksForSegment(
          payload.logicBlocks,
          primarySegment,
        );
        const primaryAssertion = {
          ...activeAssertion,
          type: payload.type,
          metricId,
          metricLabel,
          scope: {
            timeRangeId: payload.timeRange?.id,
            timeRangeLabel: payload.timeRange?.label,
            segmentId: primarySegment?.id,
            segmentLabel: primarySegment?.label,
          },
          sourceTableIds: buildTableIds(primarySegment),
          logicBlocks: primaryLogicBlocks,
          status: 'BOUND' as const,
          polarity: payload.polarity,
          thresholdValue: payload.thresholdValue,
          rankValue: payload.rankValue,
          interpretation: payload.interpretation,
          projection: payload.projection,
          statement: nextStatement,
          selectionStart: nextSelectionStart,
          selectionEnd: nextSelectionEnd,
          sentenceAnchor: nextSentenceAnchor ?? activeAssertion.sentenceAnchor,
          sentenceStatus: nextSentenceStatus,
          updatedAt: Date.now(),
        };
        updateAssertion(activeAssertion.id, primaryAssertion);
        registerAssertionBinding(buildAssertionBindingMetadata(primaryAssertion));

        additionalSegments.forEach((segment) => {
          const assertionId = `assertion-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 8)}`;
          const logicBlocks = buildLogicBlocksForSegment(payload.logicBlocks, segment);
          const assertion: Assertion = {
            id: assertionId,
            type: payload.type,
            textBlockId: textBlockId,
            statement: nextStatement,
            anchor: {
              kind: 'paragraph',
              nodeId: anchorNodeId ?? undefined,
            },
            selectionStart: nextSelectionStart,
            selectionEnd: nextSelectionEnd,
            sentenceAnchor: nextSentenceAnchor ?? baseSentenceAnchor ?? undefined,
            sentenceStatus: nextSentenceStatus,
            metricId,
            metricLabel,
            scope: {
              timeRangeId: payload.timeRange?.id,
              timeRangeLabel: payload.timeRange?.label,
              segmentId: segment?.id,
              segmentLabel: segment?.label,
            },
            sourceTableIds: buildTableIds(segment),
            logicBlocks,
            status: 'BOUND',
            polarity: payload.polarity,
            thresholdValue: payload.thresholdValue,
            rankValue: payload.rankValue,
            interpretation: payload.interpretation,
            projection: payload.projection,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          addAssertion(assertion);
          const location = findCanvasSectionForBlock(textBlockId);
          if (location) {
            const section = canvasState.sections.find((item) => item.id === location.sectionId);
            const textBlock = section?.blocks.find((block) => block.id === textBlockId);
            if (textBlock?.type === 'text') {
              const existingIds = (textBlock as TextBlock).assertionIds ?? [];
              if (!existingIds.includes(assertionId)) {
                dispatch({
                  type: 'ADD_BLOCK_ASSERTION',
                  sectionId: location.sectionId,
                  blockId: textBlockId,
                  assertionId,
                });
              }
            }
          }
          registerAssertionBinding(buildAssertionBindingMetadata(assertion));
        });

        setAssertionDraft(null);
        setActiveAssertionId(null);
        setIsAssertionEditing(false);
        runAssertionEvaluations();
        if (typeof document !== 'undefined') {
          const target =
            document.querySelector<HTMLElement>(
              `.qs-block-shell[data-block-id="${textBlockId}"]`,
            ) ??
            document.querySelector<HTMLElement>(
              `.canvas-block[data-block-id="${textBlockId}"]`,
            );
          target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target?.focus({ preventScroll: true });
        }
        highlightAssertionSentence(textBlockId, anchorNodeId);
        recordInteraction(textBlockId);
        return;
      }

      if (!assertionDraft) {
        showAssertionError('Assertion context was lost. Please reselect and try again.');
        return;
      }

      segmentsToBind.forEach((segment) => {
        const assertionId = `assertion-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}`;
        const logicBlocks = buildLogicBlocksForSegment(payload.logicBlocks, segment);
        const assertion: Assertion = {
          id: assertionId,
          type: payload.type,
          textBlockId: textBlockId,
          statement: nextStatement,
          anchor: {
            kind: 'paragraph',
            nodeId: anchorNodeId ?? undefined,
          },
          selectionStart: nextSelectionStart,
          selectionEnd: nextSelectionEnd,
          sentenceAnchor: nextSentenceAnchor ?? baseSentenceAnchor ?? undefined,
          sentenceStatus: nextSentenceStatus,
          metricId,
          metricLabel,
          scope: {
            timeRangeId: payload.timeRange?.id,
            timeRangeLabel: payload.timeRange?.label,
            segmentId: segment?.id,
            segmentLabel: segment?.label,
          },
          sourceTableIds: buildTableIds(segment),
          logicBlocks,
          status: 'BOUND',
          polarity: payload.polarity,
          thresholdValue: payload.thresholdValue,
          rankValue: payload.rankValue,
          interpretation: payload.interpretation,
          projection: payload.projection,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        addAssertion(assertion);
        const location = findCanvasSectionForBlock(textBlockId);
        if (location) {
          const section = canvasState.sections.find((item) => item.id === location.sectionId);
          const textBlock = section?.blocks.find((block) => block.id === textBlockId);
          if (textBlock?.type === 'text') {
            const existingIds = (textBlock as TextBlock).assertionIds ?? [];
            if (!existingIds.includes(assertionId)) {
              dispatch({
                type: 'ADD_BLOCK_ASSERTION',
                sectionId: location.sectionId,
                blockId: textBlockId,
                assertionId,
              });
            }
          }
        }
        registerAssertionBinding(buildAssertionBindingMetadata(assertion));
      });
      setAssertionDraft(null);
      setActiveAssertionId(null);
      setIsAssertionEditing(false);
      runAssertionEvaluations();
      if (typeof document !== 'undefined') {
        const target =
          document.querySelector<HTMLElement>(
            `.qs-block-shell[data-block-id="${textBlockId}"]`,
          ) ??
          document.querySelector<HTMLElement>(
            `.canvas-block[data-block-id="${textBlockId}"]`,
          );
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target?.focus({ preventScroll: true });
      }
      highlightAssertionSentence(textBlockId, anchorNodeId);
      recordInteraction(textBlockId);
    },
    [
      activeAssertion,
      assertionDraft,
      applyNarrativeUpdateToCanvas,
      buildSentenceAnchor,
      buildAssertionBindingMetadata,
      canvasState.sections,
      dispatch,
      findCanvasSectionForBlock,
      highlightAssertionSentence,
      isAssertionEditing,
      addAssertion,
      recordInteraction,
      runAssertionEvaluations,
      sentenceRebindWarning,
      setSentenceRebindWarning,
      showAssertionError,
      updateAssertion,
    ],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ assertionId?: string; mode?: 'view' | 'edit' }>).detail;
      if (!detail?.assertionId) return;
      setAssertionDraft(null);
      setActiveAssertionId(detail.assertionId);
      const target = assertions.find((item) => item.id === detail.assertionId);
      const evaluation = target
        ? getAssertionEvaluationResult(detail.assertionId, buildAssertionScopeKey(target))
        : null;
      const shouldEdit =
        detail.mode === 'edit' ||
        evaluation?.status === 'contradicted' ||
        evaluation?.status === 'insufficient_data' ||
        target?.sentenceStatus === 'needs_review' ||
        (!evaluation && target?.status === 'CONTRADICTED');
      setIsAssertionEditing(Boolean(shouldEdit));
    };
    window.addEventListener('assertion-open', handleOpen as EventListener);
    return () => {
      window.removeEventListener('assertion-open', handleOpen as EventListener);
    };
  }, [assertions]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleRemove = (event: Event) => {
      const detail = (event as CustomEvent<{ assertionId?: string }>).detail;
      if (!detail?.assertionId) return;
      handleAssertionRemove(detail.assertionId);
    };
    window.addEventListener('assertion-remove', handleRemove as EventListener);
    return () => {
      window.removeEventListener('assertion-remove', handleRemove as EventListener);
    };
  }, [handleAssertionRemove]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleLogicViewOpen = () => {
      if (!activeAssertionId && !assertionDraft) return;
      setAssertionDraft(null);
      setActiveAssertionId(null);
      setIsAssertionEditing(false);
    };
    window.addEventListener('logic-view-open', handleLogicViewOpen as EventListener);
    return () => {
      window.removeEventListener('logic-view-open', handleLogicViewOpen as EventListener);
    };
  }, [activeAssertionId, assertionDraft]);

  useEffect(() => {
    runAssertionEvaluations();
  }, [dataStoreUpdatedAt, runAssertionEvaluations]);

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
      derivedSourceSubscriptionsRef.current.forEach((record) => {
        record.spreadsheet?.();
        record.table?.();
      });
      derivedSourceSubscriptionsRef.current.clear();
    };
  }, []);

  const handleAddBlockRequest = (sectionId: string, index: number) => {
    setActiveAddMenuLocation((prev) =>
      prev && prev.sectionId === sectionId && prev.index === index
        ? null
        : { sectionId, index },
    );
  };

  const createEmptyBlock = useCallback(
    (type: BlockType, namePrefix = 'Canvas') => {
      if (type === 'insight' && !insightEligibility) return null;
      const blockId = generateBlockId();
      switch (type) {
        case 'text':
          return {
            id: blockId,
            type,
            title: '',
            showTitle: true,
            content: '',
          } as TextBlock;
        case 'chart':
          return {
            id: blockId,
            type,
            title: '',
            showTitle: true,
            sourceTableId: '',
          } as ChartBlock;
        case 'derived_table':
          return {
            id: blockId,
            type,
            title: '',
            showTitle: true,
            sourceTableId: '',
            sourceBlockId: 'unknown',
            sourceRange: '',
            originalIntent: DEFAULT_DERIVED_TABLE_INTENT,
            lastRegeneratedIntent: DEFAULT_DERIVED_TABLE_INTENT,
            generatedAt: new Date().toISOString(),
            isChartable: false,
            chartReason: 'No data available.',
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
            resolvedData: {
              columns: [],
              rows: [],
            },
            columns: ['Column', 'Summary'],
            rows: [],
            hasData: false,
            isStale: false,
          } as DerivedTableBlock;
        case 'insight':
          return {
            id: blockId,
            type,
            title: '',
            showTitle: true,
            sourceBlockId: '',
            sourceType: null,
          } as InsightBlock;
        case 'spreadsheet':
          if (!hasDataStore) return null;
          const tableData = createTableData(
            `${namePrefix}_${blockId}`,
            13,
            8,
          );
          return {
            id: blockId,
            type,
            title: '',
            showTitle: true,
            tableId: tableData.id,
          } as SpreadsheetViewBlock;
        default:
          return null;
      }
    },
    [createTableData, generateBlockId, hasDataStore, insightEligibility],
  );

  const handleBlockTypeSelect = (sectionId: string, type: BlockType) => {
    if (type === 'insight' && !insightEligibility) {
      setActiveAddMenuLocation(null);
      return;
    }
    const insertIndex =
      activeAddMenuLocation?.sectionId === sectionId
        ? activeAddMenuLocation?.index
        : null;
    setActiveAddMenuLocation(null);
    if (type === 'compound') {
      setCompoundInsertRequest({
        sectionId,
        insertIndex: typeof insertIndex === 'number' ? insertIndex : undefined,
      });
      return;
    }
    const block = createEmptyBlock(type, `Canvas_${sectionId}_${Date.now()}`);
    if (block) {
      if (typeof insertIndex === 'number') {
        dispatch({ type: 'INSERT_BLOCK', sectionId, block, index: insertIndex });
      } else {
        dispatch({ type: 'ADD_BLOCK', sectionId, block });
      }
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

  const handleCompoundInsertConfirm = useCallback(
    (payload: CompoundInsertPayload) => {
      const request = compoundInsertRequest;
      if (!request) return;
      const sectionIndex = canvasState.sections.findIndex(
        (sec) => sec.id === request.sectionId,
      );
      if (sectionIndex === -1) {
        setCompoundInsertRequest(null);
        return;
      }
      const section = canvasState.sections[sectionIndex];
      const blockById = new Map(section.blocks.map((block) => [block.id, block]));
      const compoundChildIds = new Set<string>();
      section.blocks.forEach((block) => {
        if (block.type === 'compound') {
          (block as CompoundBlock).childBlockIds.forEach((id) =>
            compoundChildIds.add(id),
          );
        }
      });

      const resolveSelection = (
        selection: CompoundSlotSelection,
      ): BaseBlock | null => {
        if (selection.kind === 'existing') {
          if (compoundChildIds.has(selection.blockId)) return null;
          return blockById.get(selection.blockId) ?? null;
        }
        return createEmptyBlock(
          selection.blockType,
          `Compound_${payload.layout}_${section.id}`,
        );
      };

      const leftBlock = resolveSelection(payload.left);
      const rightBlock = resolveSelection(payload.right);
      if (!leftBlock || !rightBlock) {
        setCompoundInsertRequest(null);
        return;
      }
      if (leftBlock.id === rightBlock.id) {
        setCompoundInsertRequest(null);
        return;
      }

      const selectedExistingIds = [
        payload.left.kind === 'existing' ? payload.left.blockId : null,
        payload.right.kind === 'existing' ? payload.right.blockId : null,
      ].filter((id): id is string => Boolean(id));
      const selectedIndices = selectedExistingIds
        .map((id) => section.blocks.findIndex((block) => block.id === id))
        .filter((index) => index >= 0);
      const fallbackInsertIndex =
        typeof request.insertIndex === 'number'
          ? Math.min(Math.max(request.insertIndex, 0), section.blocks.length)
          : section.blocks.length;
      const insertIndex =
        selectedIndices.length > 0
          ? Math.min(...selectedIndices)
          : fallbackInsertIndex;
      const removalIds = new Set(selectedExistingIds);

      const remainingBlocks = section.blocks.filter(
        (block) => !removalIds.has(block.id),
      );
      const childBlockIds = [leftBlock.id, rightBlock.id];
      const compoundBlock: CompoundBlock = {
        id: generateBlockId(),
        type: 'compound',
        layout: payload.layout,
        title: '',
        showTitle: true,
        childBlockIds,
      };

      const nextBlocks = [
        ...remainingBlocks.slice(0, insertIndex),
        compoundBlock,
        leftBlock,
        rightBlock,
        ...remainingBlocks.slice(insertIndex),
      ];

      const nextSections = canvasState.sections.map((item, index) =>
        index === sectionIndex ? { ...item, blocks: nextBlocks } : item,
      );

      dispatch({ type: 'SET_SECTIONS', sections: nextSections });
      setCompoundInsertRequest(null);
    },
    [canvasState.sections, compoundInsertRequest, createEmptyBlock, dispatch, generateBlockId],
  );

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
      const selectedColumnsLogic =
        request.selectionMode === 'columns' || (request.selectedColumnIds?.length ?? 0) > 0
          ? {
              selectedColumns: request.columnNames,
              selectedColumnIds: request.selectedColumnIds ?? [],
              filters: [],
              groupBy: [],
              aggregations: [],
              renames: {},
              sortBy: [],
            }
          : undefined;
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
        logic: selectedColumnsLogic,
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
      const tableData = getTable(derived.sourceTableId);
      const spreadsheetStore = getSpreadsheetStoreByBlockId(derived.sourceBlockId);
      const storeState = spreadsheetStore?.getState() ?? null;
      const bounds = parseRangeString(derived.sourceRange);
      let values: Array<Array<string | number | boolean | null>> = [];
      let columnNames: string[] = [];
      let rangeString = derived.sourceRange;

      if (bounds) {
        let effectiveBounds: RangeBounds | null = bounds;
        if (tableData) {
          effectiveBounds = clampBoundsToLimits(effectiveBounds, tableData.rows, tableData.cols);
        }
        if (effectiveBounds && storeState) {
          effectiveBounds = clampBoundsToLimits(effectiveBounds, storeState.rows, storeState.cols);
        }
        rangeString = effectiveBounds ? buildRangeString(effectiveBounds) : derived.sourceRange;
        if (effectiveBounds) {
          if (spreadsheetStore) {
            values = collectRangeValuesFromSpreadsheetStore(spreadsheetStore, effectiveBounds);
          }
          if (!values.length && tableData) {
            values = collectRangeValues(tableData, effectiveBounds);
          }
        }
        columnNames =
          tableData && effectiveBounds
            ? deriveColumnNames(tableData, effectiveBounds)
            : effectiveBounds
              ? buildRangeColumnPlaceholders(effectiveBounds)
              : [];
      } else {
        if (!tableData) return;
        const columnIndices = resolveSelectedColumnIndices(
          tableData,
          derived.logic?.selectedColumnIds ?? null,
          derived.logic?.selectedColumns ?? null,
        );
        if (!columnIndices || columnIndices.length === 0) return;
        const rowCount = tableData.rowData?.length ?? storeState?.rows ?? 0;
        if (spreadsheetStore) {
          values = collectColumnValuesFromSpreadsheetStore(spreadsheetStore, columnIndices, rowCount);
        }
        if (!values.length) {
          values = collectColumnValues(tableData, columnIndices, rowCount);
        }
        columnNames = deriveColumnNamesFromIndices(tableData, columnIndices);
        if (!rangeString?.trim()) {
          rangeString = `Columns: ${columnNames.join(', ')}`;
        }
      }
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
        title: derived.title,
        intent: normalizedIntent,
        originalIntent: derived.originalIntent,
        generatedAt: new Date().toISOString(),
        hasData,
        isStale: false,
        sources: derived.sources,
        logic: derived.logic,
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
    const blockAssertions = assertions.filter((item) => item.textBlockId === blockId);
    if (blockAssertions.length) {
      blockAssertions.forEach((assertion) => {
        removeAssertionAndCleanup(assertion.id, 'block_deleted');
      });
    }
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

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const lane = document.getElementById('review-overlay-lane');
    setOverlayLaneNode(lane);
  }, []);

  const shouldRenderAssertionPanel =
    reviewOverlayMode === 'assertion' && Boolean(assertionDraft || activeAssertion);
  const assertionPanelContent = shouldRenderAssertionPanel ? (
      <AssertionBindingPanel
        open
        metrics={assertionSources.metrics}
        measures={assertionSources.measures}
        timeRanges={assertionSources.timeRanges}
        segments={assertionSources.segments}
        assertionDraft={assertionDraft}
        boundAssertion={activeAssertion}
        evaluation={activeAssertionEvaluation}
        onPreviewDirectional={previewDirectionalAssertion}
        onPreviewEvaluation={previewAssertionEvaluation}
        readOnly={Boolean(activeAssertion && !isAssertionEditing)}
        onRequestEdit={() => setIsAssertionEditing(true)}
        onUpdateDraft={handleAssertionDraftUpdate}
        onCancel={handleAssertionPanelCancel}
        onConfirm={handleAssertionPanelConfirm}
        sentenceRebindWarning={
          activeSentenceWarning
            ? {
                message: 'Sentence changed since binding. Click to locate and re-bind.',
                onLocate: () =>
                  highlightAssertionSentence(
                    activeSentenceWarning.blockId,
                    activeSentenceWarning.nodeId,
                  ),
              }
            : undefined
        }
      />
    ) : null;
  const assertionPanelNode =
    assertionPanelContent && overlayLaneNode
      ? createPortal(assertionPanelContent, overlayLaneNode)
      : assertionPanelContent;
  const shouldRenderReviewerSummary = reviewOverlayMode === 'review';
  const reviewerSummaryPanelContent = shouldRenderReviewerSummary ? (
    <ReviewerSummaryPanel
      open
      onClose={onReviewSummaryClose ?? (() => {})}
      sections={canvasState.sections}
      lockRequestToken={lockRequestToken}
    />
  ) : null;
  const reviewerSummaryPanelNode =
    reviewerSummaryPanelContent && overlayLaneNode
      ? createPortal(reviewerSummaryPanelContent, overlayLaneNode)
      : reviewerSummaryPanelContent;

  return (
      <div
        ref={canvasScrollRef}
        className="canvas-editor-shell"
        data-variant-mode={variantMode}
        style={{
          width: '100%',
          minHeight: 0,
          padding: '24px 0 40px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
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
            activeAddMenuLocation={activeAddMenuLocation}
            onBlockTypeSelect={handleBlockTypeSelect}
            onBlockTitleChange={handleBlockTitleChange}
            onDeleteBlock={handleDeleteBlock}
            onReorderBlock={handleReorderBlock}
            onTextContextChange={handleTextContextChange}
            onTextActionRegister={handleTextActionRegister}
            onTextBlockContentChange={handleTextBlockContentChange}
            onTextMarkAssertion={handleMarkTextAssertion}
            onAssertionInspect={handleAssertionInspect}
            pendingAssertionNodeId={pendingAssertionNodeId}
            onBlockPointerDown={handleBlockPointerDown}
            onRequestNormalizeStructure={handleRequestNormalizeStructure}
            onBlockFocus={handleBlockFocus}
            onBlockFocusIn={handleBlockFocusIn}
            focusedBlockId={focusedBlockId}
            onBlockRequestRegenerate={handleDerivedTableRegenerate}
            onInsightUpdate={handleInsightUpdate}
            onChartUpdate={handleChartUpdate}
            onDerivedTableTitleChange={handleBlockTitleChange}
            onSpreadsheetInsertSource={handleSpreadsheetInsertSource}
            onCanvasPointerDown={handleCanvasBackgroundPointerDown}
            onDerivedTableSourceNavigate={handleDerivedTableSourceNavigate}
            variantMode={variantMode}
            onRequestAddSection={handleAddSection}
            insightEligibility={insightEligibility}
          />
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
          {compoundInsertRequest ? (
            <CompoundBlockInsertModal
              open
              sectionTitle={
                canvasState.sections.find(
                  (section) => section.id === compoundInsertRequest.sectionId,
                )?.title ?? 'Section'
              }
              blocks={
                canvasState.sections.find(
                  (section) => section.id === compoundInsertRequest.sectionId,
                )?.blocks ?? []
              }
              hasDataStore={hasDataStore}
              onCancel={() => setCompoundInsertRequest(null)}
              onConfirm={handleCompoundInsertConfirm}
            />
          ) : null}
          {assertionPanelNode}
          {reviewerSummaryPanelNode}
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
