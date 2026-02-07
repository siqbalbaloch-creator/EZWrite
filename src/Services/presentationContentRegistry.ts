import type {
  BaseBlock,
  CanvasState,
  ChartBlock,
  DerivedTableBlock,
  InsightBlock,
  SpreadsheetViewBlock,
  TextBlock,
} from '../canvas/blockTypes';
import { getChartBlock as getChartSnapshot } from '../canvas/chartRegistry';

type InsightContent = {
  title: string;
  paragraphs: string[];
};

export type ResolvedChartSeries = {
  chartType: 'bar' | 'line' | 'pie';
  labels: string[];
  values: number[];
  categoryKey: string;
  metricKey: string;
};

let blockIndex = new Map<string, BaseBlock>();
let insightIndex = new Map<string, InsightContent>();
let textIndex = new Map<string, InsightContent>();
let spreadsheetIndex = new Map<string, string>();

const DEV_REGISTRY_WARNINGS = false;

export const assertValidBlockId = (blockId: string, context: string) => {
  const normalized = typeof blockId === 'string' ? blockId.trim() : '';
  const looksWrong =
    !normalized ||
    normalized.startsWith('canvas-section') ||
    normalized.startsWith('section-') ||
    normalized === 'spreadsheet';
  if (DEV_REGISTRY_WARNINGS && looksWrong) {
    console.warn(`[ContentRegistry] Unexpected blockId "${blockId}" in ${context}.`);
  }
  return !looksWrong;
};

export const registerCanvasStateSnapshot = (canvasState: CanvasState) => {
  const next = new Map<string, BaseBlock>();
  canvasState.sections.forEach((section) => {
    section.blocks.forEach((block) => {
      if (assertValidBlockId(block.id, 'registerCanvasStateSnapshot')) {
        next.set(block.id, block);
      }
    });
  });
  blockIndex = next;
};

export const resolveTextBlockHtml = (blockId: string): string | null => {
  if (!assertValidBlockId(blockId, 'resolveTextBlockHtml')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'text') return null;
  return (block as TextBlock).content ?? '';
};

const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');

const decodeBasicEntities = (text: string) =>
  text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

export const convertHtmlToPlainText = (html: string) => {
  const normalized = normalizeLineBreaks(html);
  const withBreaks = normalized
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n');
  const stripped = withBreaks.replace(/<[^>]*>/g, '');
  const decoded = decodeBasicEntities(stripped).replace(/\u00a0/g, ' ');
  const compacted = decoded.replace(/\n{3,}/g, '\n\n');
  return compacted.replace(/[ \t]+$/gm, '').trim();
};

export const resolveTextBlockPlainText = (
  blockId: string,
  htmlFallback?: string | null,
): string => {
  if (!assertValidBlockId(blockId, 'resolveTextBlockPlainText')) return '';
  const textEntry = textIndex.get(blockId);
  if (textEntry) {
    return textEntry.paragraphs.join('\n\n');
  }
  if (htmlFallback !== null && htmlFallback !== undefined) {
    return convertHtmlToPlainText(htmlFallback);
  }
  return '';
};

export const resolveDerivedTableSourceRange = (blockId: string): string | null => {
  if (!assertValidBlockId(blockId, 'resolveDerivedTableSourceRange')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'derived_table') return null;
  return (block as DerivedTableBlock).sourceRange ?? '';
};

export const resolveDerivedTableSummaryText = (blockId: string): string | null => {
  if (!assertValidBlockId(blockId, 'resolveDerivedTableSummaryText')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'derived_table') return null;
  const derived = block as DerivedTableBlock;
  const lines: string[] = [];
  if (Array.isArray(derived.columns) && derived.columns.length > 0) {
    lines.push(derived.columns.join(' | '));
  }
  if (Array.isArray(derived.rows) && derived.rows.length > 0) {
    derived.rows.forEach((row) => {
      lines.push(row.join(' | '));
    });
  }
  if (lines.length === 0) {
    const range = derived.sourceRange ?? '';
    if (range.trim()) {
      return `Appendix data derived from: ${range}`;
    }
    return 'Appendix data derived from:';
  }
  return lines.join('\n');
};

const normalizeChartKey = (value?: string | null) => (value ?? '').trim();

const isBlankValue = (value: unknown) => {
  if (value === null || value === undefined) return true;
  return typeof value === 'string' && value.trim().length === 0;
};

const parseNumericValue = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

export const resolveChartBlock = (blockId: string): ChartBlock | null => {
  if (!assertValidBlockId(blockId, 'resolveChartBlock')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'chart') return null;
  return block as ChartBlock;
};

export const resolveChartSeries = (blockId: string): ResolvedChartSeries | null => {
  if (!assertValidBlockId(blockId, 'resolveChartSeries')) return null;
  const snapshot = getChartSnapshot(blockId);
  const chartBlock = resolveChartBlock(blockId);
  const chartType = snapshot?.chartType ?? chartBlock?.chartType;
  const derivedTableId =
    snapshot?.derivedTableId ?? chartBlock?.derivedTableBlockId ?? '';
  if (!chartType || !derivedTableId) return null;

  const derivedBlock = blockIndex.get(derivedTableId);
  if (!derivedBlock || derivedBlock.type !== 'derived_table') return null;
  const derived = derivedBlock as DerivedTableBlock;
  const resolvedData = derived.resolvedData;
  const chartSpec = derived.chartSpec;
  if (!resolvedData || !chartSpec) return null;

  const categoryKey = normalizeChartKey(chartSpec.categoryKey);
  const metricKeys =
    chartSpec.metricKeys && chartSpec.metricKeys.length > 0
      ? chartSpec.metricKeys
      : [chartSpec.metricKey].filter(Boolean);
  const metricKey = normalizeChartKey(metricKeys[0] ?? '');
  if (!categoryKey || !metricKey) return null;

  const columns = (resolvedData.columns ?? []).map((column) =>
    String(column ?? '').trim(),
  );
  const categoryIndex = columns.findIndex((column) => column === categoryKey);
  const metricIndex = columns.findIndex((column) => column === metricKey);
  if (categoryIndex === -1 || metricIndex === -1) return null;

  const labels: string[] = [];
  const values: number[] = [];
  resolvedData.rows.forEach((row, rowIndex) => {
    const metricValue = parseNumericValue(row?.[metricIndex]);
    if (metricValue === null) return;
    const rawCategory = row?.[categoryIndex];
    const label = isBlankValue(rawCategory)
      ? `Row ${rowIndex + 1}`
      : String(rawCategory).trim();
    labels.push(label);
    values.push(metricValue);
  });

  if (!labels.length) return null;

  return {
    chartType,
    labels,
    values,
    categoryKey,
    metricKey,
  };
};

export const resolveSpreadsheetBlock = (
  blockId: string,
): SpreadsheetViewBlock | null => {
  if (!assertValidBlockId(blockId, 'resolveSpreadsheetBlock')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'spreadsheet') return null;
  return block as SpreadsheetViewBlock;
};

export type SpreadsheetTableModel = {
  kind: 'inserted-source' | 'derived';
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
  sourceRange?: string;
};

const spreadsheetTableIndex = new Map<string, SpreadsheetTableModel>();

export const registerSpreadsheetTableModel = (
  blockId: string,
  model: SpreadsheetTableModel | null,
) => {
  if (!assertValidBlockId(blockId, 'registerSpreadsheetTableModel')) return;
  if (model === null) {
    spreadsheetTableIndex.delete(blockId);
    return;
  }
  spreadsheetTableIndex.set(blockId, model);
};

export const clearSpreadsheetTableModel = (blockId: string) => {
  if (!assertValidBlockId(blockId, 'clearSpreadsheetTableModel')) return;
  spreadsheetTableIndex.delete(blockId);
};

export const resolveSpreadsheetTableModel = (
  blockId: string,
): SpreadsheetTableModel | null => {
  if (!assertValidBlockId(blockId, 'resolveSpreadsheetTableModel')) return null;
  return spreadsheetTableIndex.get(blockId) ?? null;
};

const stringifyTableCell = (value: string | number | boolean | null) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

export const formatTableModelAsPlainText = (model: SpreadsheetTableModel) => {
  if (!model.columns.length) return '';
  const headerLine = model.columns.join(' | ');
  const rowLines = model.rows
    .map((row) => row.map((value) => stringifyTableCell(value)).join(' | '))
    .filter((line) => line.trim());
  const lines = [headerLine, ...rowLines].filter((line) => line.trim());
  return lines.join('\n');
};

export const resolveInsightBlock = (blockId: string): InsightBlock | null => {
  if (!assertValidBlockId(blockId, 'resolveInsightBlock')) return null;
  const block = blockIndex.get(blockId);
  if (!block || block.type !== 'insight') return null;
  return block as InsightBlock;
};

export const registerInsightContent = (
  blockId: string,
  content: InsightContent,
) => {
  if (!assertValidBlockId(blockId, 'registerInsightContent')) return;
  insightIndex.set(blockId, {
    title: content.title ?? '',
    paragraphs: [...(content.paragraphs ?? [])],
  });
};

export const clearInsightContent = (blockId: string) => {
  if (!assertValidBlockId(blockId, 'clearInsightContent')) return;
  insightIndex.delete(blockId);
};

export const resolveInsightContent = (blockId: string): InsightContent | null => {
  if (!assertValidBlockId(blockId, 'resolveInsightContent')) return null;
  return insightIndex.get(blockId) ?? null;
};

export const registerTextContent = (blockId: string, content: InsightContent) => {
  if (!assertValidBlockId(blockId, 'registerTextContent')) return;
  textIndex.set(blockId, {
    title: content.title ?? '',
    paragraphs: [...(content.paragraphs ?? [])],
  });
};

export const clearTextContent = (blockId: string) => {
  if (!assertValidBlockId(blockId, 'clearTextContent')) return;
  textIndex.delete(blockId);
};

export const registerSpreadsheetContent = (blockId: string, text: string) => {
  if (!assertValidBlockId(blockId, 'registerSpreadsheetContent')) return;
  spreadsheetIndex.set(blockId, text);
};

export const clearSpreadsheetContent = (blockId: string) => {
  if (!assertValidBlockId(blockId, 'clearSpreadsheetContent')) return;
  spreadsheetIndex.delete(blockId);
};

export const resolveSpreadsheetPlainText = (blockId: string): string => {
  if (!assertValidBlockId(blockId, 'resolveSpreadsheetPlainText')) return '';
  return spreadsheetIndex.get(blockId) ?? '';
};

export const resolveBlockById = (blockId: string): BaseBlock | null => {
  if (!assertValidBlockId(blockId, 'resolveBlockById')) return null;
  return blockIndex.get(blockId) ?? null;
};
