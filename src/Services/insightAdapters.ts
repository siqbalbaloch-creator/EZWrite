import { DEFAULT_DERIVED_TABLE_INTENT, type DerivedTableBlock } from '../canvas/blockTypes';
import type { ChartSnapshot } from '../canvas/chartRegistry';
import type { InsightPayload } from './insightService';

const MAX_POINTS = 25;

const isBlank = (value: unknown) => {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
};

type ParsedCell =
  | { kind: 'empty' }
  | { kind: 'numeric'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'invalid' };

const parseCell = (value: unknown): ParsedCell => {
  if (value === null || value === undefined) return { kind: 'empty' };
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { kind: 'numeric', value } : { kind: 'invalid' };
  }
  const text = String(value).trim();
  if (!text) return { kind: 'empty' };
  if (/^[-+]?\d+(\.\d+)?$/.test(text)) {
    const parsed = Number(text);
    return Number.isFinite(parsed) ? { kind: 'numeric', value: parsed } : { kind: 'invalid' };
  }
  return { kind: 'text', value: text };
};

const resolveMetricKeys = (table: DerivedTableBlock) => {
  if (table.chartSpec?.metricKeys && table.chartSpec.metricKeys.length > 0) {
    return table.chartSpec.metricKeys.map((key) => String(key ?? '').trim()).filter(Boolean);
  }
  if (table.chartSpec?.metricKey) {
    const key = String(table.chartSpec.metricKey).trim();
    return key ? [key] : [];
  }
  return [];
};

export const formatDerivedTableLabel = (table: DerivedTableBlock) => {
  const category = table.chartSpec?.categoryKey?.trim();
  const metrics = resolveMetricKeys(table);
  const metricLabel =
    metrics.length > 1 ? `${metrics[0]} +${metrics.length - 1}` : metrics[0];
  if (category && metricLabel) {
    return `${category} - ${metricLabel} (Derived)`;
  }
  const intent =
    table.lastRegeneratedIntent?.trim() ||
    table.originalIntent?.trim() ||
    '';
  if (
    intent &&
    intent.toLowerCase() !== DEFAULT_DERIVED_TABLE_INTENT.toLowerCase()
  ) {
    return `${intent} (Derived)`;
  }
  const columns = (table.resolvedData?.columns || [])
    .map((column) => String(column ?? '').trim())
    .filter(Boolean);
  if (columns.length >= 2) {
    return `${columns[0]} - ${columns[1]} (Derived)`;
  }
  if (columns.length === 1) {
    return `${columns[0]} summary (Derived)`;
  }
  if (table.sourceRange) {
    return `Derived summary - ${table.sourceRange} (Derived)`;
  }
  return 'Derived summary (Derived)';
};

export const formatChartLabel = (
  chart: ChartSnapshot,
  table: DerivedTableBlock | null,
) => {
  const chartKind =
    chart.chartType.charAt(0).toUpperCase() + chart.chartType.slice(1);
  const sourceLabel = table ? formatDerivedTableLabel(table) : 'Unassigned source';
  return `${chartKind} chart - ${sourceLabel}`;
};

const buildDerivedSummary = (table: DerivedTableBlock) => {
  const header = table.columns.join(' | ');
  const rows = table.rows.map((row) =>
    row.map((cell) => String(cell ?? '')).join(' | '),
  );
  return [header, ...rows].filter(Boolean).join('\n');
};

const parseRowCount = (table: DerivedTableBlock) => {
  const rowEntry = table.rows.find(
    (row) => String(row[0] ?? '').trim().toLowerCase() === 'row count',
  );
  if (!rowEntry) return null;
  const value = String(rowEntry[1] ?? '');
  const match = value.match(/(\d+)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseAggregateValue = (summary: string, label: string) => {
  const pattern = new RegExp(`${label}\\s*[:]?\\s*([-+]?\\d+(?:\\.\\d+)?)`, 'i');
  const match = summary.match(pattern);
  if (!match) return null;
  const raw = match[1].replace(/,/g, '');
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

const extractSummaryMetadata = (table: DerivedTableBlock) => {
  const numericColumns: string[] = [];
  const categoricalColumns: string[] = [];
  const aggregates: Record<string, { average?: number; min?: number; max?: number }> = {};

  table.rows.forEach((row) => {
    const label = String(row[0] ?? '').trim();
    const summary = String(row[1] ?? '').trim();
    if (!label) return;
    const normalized = label.toLowerCase();
    if (normalized === 'source range' || normalized === 'row count') return;
    const average = parseAggregateValue(summary, 'Average');
    const min = parseAggregateValue(summary, 'Min');
    const max = parseAggregateValue(summary, 'Max');
    const hasAggregate =
      average !== null || min !== null || max !== null;
    if (hasAggregate) {
      numericColumns.push(label);
      aggregates[label] = {
        ...(average !== null ? { average } : {}),
        ...(min !== null ? { min } : {}),
        ...(max !== null ? { max } : {}),
      };
      return;
    }
    if (summary && !/^no values available$/i.test(summary)) {
      categoricalColumns.push(label);
    }
  });

  return {
    rowCount: parseRowCount(table),
    numericColumns,
    categoricalColumns,
    aggregates,
  };
};

const buildChartPoints = (table: DerivedTableBlock) => {
  if (!table.chartSpec || !table.resolvedData) return null;
  const categoryKey = table.chartSpec.categoryKey;
  const metricKey = resolveMetricKeys(table)[0];
  if (!metricKey) return null;
  const categoryIndex = table.resolvedData.columns.findIndex(
    (column) => String(column ?? '').trim() === categoryKey,
  );
  const metricIndex = table.resolvedData.columns.findIndex(
    (column) => String(column ?? '').trim() === metricKey,
  );

  if (categoryIndex === -1 || metricIndex === -1) return null;

  const points: Array<{ category: string; value: number }> = [];
  table.resolvedData.rows.forEach((row, rowIndex) => {
    const metricCell = parseCell(row?.[metricIndex]);
    if (metricCell.kind !== 'numeric') return;
    const rawCategory = row?.[categoryIndex];
    const category = isBlank(rawCategory)
      ? `Row ${rowIndex + 1}`
      : String(rawCategory).trim();
    points.push({ category, value: metricCell.value });
  });

  if (!points.length) return null;
  return points.slice(0, MAX_POINTS);
};

export const buildDerivedSummaryPayload = (
  table: DerivedTableBlock,
): InsightPayload | null => {
  const summary = buildDerivedSummary(table);
  const metadata = extractSummaryMetadata(table);
  if (!table.hasData) return null;
  if (!summary) return null;
  return {
    kind: 'derived_table',
    summary,
    intent:
      table.lastRegeneratedIntent || table.originalIntent || DEFAULT_DERIVED_TABLE_INTENT,
    sourceLabel: formatDerivedTableLabel(table),
    rowCount: metadata.rowCount ?? 0,
    categoricalColumns: metadata.categoricalColumns,
    numericColumns: metadata.numericColumns,
    aggregates: metadata.aggregates,
  };
};

export const buildChartPayload = (
  chart: ChartSnapshot,
  table: DerivedTableBlock | null,
): InsightPayload | null => {
  if (!table || !table.isChartable || !table.chartSpec) return null;
  const points = buildChartPoints(table);
  if (!points || points.length === 0) return null;
  const primaryMetric = resolveMetricKeys(table)[0] ?? table.chartSpec.metricKey;
  return {
    kind: 'chart',
    chartType: chart.chartType,
    xLabel: table.chartSpec.categoryKey,
    yLabel: primaryMetric,
    points,
    sourceLabel: formatChartLabel(chart, table),
  };
};
