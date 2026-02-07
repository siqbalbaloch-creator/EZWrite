export type DerivedSummaryModel = {
  columns: string[];
  rows: string[][];
  sourceRange?: string;
  rowCount?: number;
};

export type DerivedSummaryRowMeta = {
  emphasized?: boolean;
};

export type IntentExecutionPlan = {
  kind: 'averages_only' | 'extremes' | 'trend_summary' | 'metrics_only';
  matchedSignals: string[];
};

const normalize = (value: string) => value.trim().toLowerCase();

const hasAny = (value: string, patterns: RegExp[]) =>
  patterns.some((pattern) => pattern.test(value));

const getRowLabel = (row: string[]) => String(row[0] ?? '').trim();
const getRowSummary = (row: string[]) => String(row[1] ?? '').trim();
const normalizeLabel = (value: string) => value.trim().toLowerCase();
const SOURCE_RANGE_LABEL = 'source range';
const ROW_COUNT_LABEL = 'row count';
const IDENTIFIER_LABEL_PATTERN =
  /\b(id|ids|identifier|identifiers|name|names)\b/i;

const isLabeledRow = (row: string[], label: string) =>
  normalizeLabel(getRowLabel(row)) === label;

const isIdentifierLabel = (label: string) =>
  IDENTIFIER_LABEL_PATTERN.test(label);

const extractAggregateParts = (summary: string) => {
  const averageMatch = summary.match(/\baverage\b\s*([-+]?\d+(?:\.\d+)?)/i);
  const minMatch = summary.match(/\bmin\b\s*([-+]?\d+(?:\.\d+)?)/i);
  const maxMatch = summary.match(/\bmax\b\s*([-+]?\d+(?:\.\d+)?)/i);
  return {
    average: averageMatch?.[1],
    min: minMatch?.[1],
    max: maxMatch?.[1],
  };
};

const hasAggregateParts = (summary: string) => {
  const parts = extractAggregateParts(summary);
  return Boolean(parts.average || parts.min || parts.max);
};

const isBooleanSummary = (summary: string) =>
  /^\d+\s*\/\s*\d+\s+true$/i.test(summary);

const isMetricSummary = (summary: string) =>
  hasAggregateParts(summary) || isBooleanSummary(summary);

const averageSignals = [/\baverage\b/i, /\baverages\b/i, /\bavg\b/i, /\bmean\b/i];
const onlySignals = [/\bonly\b/i, /\bjust\b/i, /\bshow\b/i];
const extremesSignals = [
  /\bhighest\b/i,
  /\blowest\b/i,
  /\bextremes?\b/i,
  /\bmax\b/i,
  /\bmin\b/i,
  /\bbest\b/i,
  /\bworst\b/i,
];
const trendSignals = [
  /\btrend\b/i,
  /\btrends\b/i,
  /\bover time\b/i,
  /\btrajectory\b/i,
  /\bperformance trend\b/i,
];
const metricsSignals = [
  /\bremove identifiers?\b/i,
  /\bremove ids?\b/i,
  /\bhide identifiers?\b/i,
  /\bkeep metrics\b/i,
  /\bmetrics only\b/i,
];

export const buildDerivedTableIntentExecutionPlan = (
  intent: string,
  derivedSummary: DerivedSummaryModel,
): IntentExecutionPlan | null => {
  const normalized = normalize(intent);
  if (!normalized) return null;

  void derivedSummary;

  const matches: IntentExecutionPlan[] = [];

  if (hasAny(normalized, averageSignals) && hasAny(normalized, onlySignals)) {
    matches.push({
      kind: 'averages_only',
      matchedSignals: ['average', 'only'],
    });
  }

  if (hasAny(normalized, extremesSignals)) {
    matches.push({
      kind: 'extremes',
      matchedSignals: ['extremes'],
    });
  }

  if (hasAny(normalized, trendSignals)) {
    matches.push({
      kind: 'trend_summary',
      matchedSignals: ['trend'],
    });
  }

  if (hasAny(normalized, metricsSignals)) {
    matches.push({
      kind: 'metrics_only',
      matchedSignals: ['metrics'],
    });
  }

  if (matches.length !== 1) return null;
  return matches[0];
};

const applyAveragesOnly = (
  derivedSummary: DerivedSummaryModel,
): { summary: DerivedSummaryModel } | null => {
  const nextRows: string[][] = [];
  derivedSummary.rows.forEach((row) => {
    const summary = getRowSummary(row);
    const parts = extractAggregateParts(summary);
    if (!parts.average) return;
    const nextRow = row.slice();
    nextRow[1] = `Average ${parts.average}`;
    nextRows.push(nextRow);
  });
  if (nextRows.length === 0) return null;
  return {
    summary: {
      ...derivedSummary,
      rows: nextRows,
    },
  };
};

const applyExtremes = (
  derivedSummary: DerivedSummaryModel,
): { summary: DerivedSummaryModel; rowMeta: DerivedSummaryRowMeta[] } | null => {
  const rowMeta = derivedSummary.rows.map((row) => {
    const summary = getRowSummary(row);
    const parts = extractAggregateParts(summary);
    return {
      emphasized: Boolean(parts.min || parts.max),
    };
  });
  const hasEmphasis = rowMeta.some((meta) => meta.emphasized);
  if (!hasEmphasis) return null;
  return {
    summary: derivedSummary,
    rowMeta,
  };
};

const applyMetricsOnly = (
  derivedSummary: DerivedSummaryModel,
  options: {
    includeSourceRange: boolean;
    includeRowCount: boolean;
    excludeIdentifiers: boolean;
  },
): { summary: DerivedSummaryModel } | null => {
  const nextRows = derivedSummary.rows.filter((row) => {
    if (options.includeSourceRange && isLabeledRow(row, SOURCE_RANGE_LABEL)) {
      return true;
    }
    if (options.includeRowCount && isLabeledRow(row, ROW_COUNT_LABEL)) {
      return true;
    }
    const label = getRowLabel(row);
    if (options.excludeIdentifiers && isIdentifierLabel(label)) {
      return false;
    }
    return isMetricSummary(getRowSummary(row));
  });
  const hasMetrics = nextRows.some((row) => isMetricSummary(getRowSummary(row)));
  if (!hasMetrics) return null;
  return {
    summary: {
      ...derivedSummary,
      rows: nextRows,
    },
  };
};

export const applyDerivedTableIntentExecutionPlan = (
  plan: IntentExecutionPlan,
  derivedSummary: DerivedSummaryModel,
): { summary: DerivedSummaryModel; rowMeta?: DerivedSummaryRowMeta[] } | null => {
  try {
    switch (plan.kind) {
      case 'averages_only':
        return applyAveragesOnly(derivedSummary);
      case 'extremes':
        return applyExtremes(derivedSummary);
      case 'metrics_only':
        return applyMetricsOnly(derivedSummary, {
          includeSourceRange: true,
          includeRowCount: true,
          excludeIdentifiers: true,
        });
      case 'trend_summary':
        return applyMetricsOnly(derivedSummary, {
          includeSourceRange: false,
          includeRowCount: true,
          excludeIdentifiers: false,
        });
      default:
        return null;
    }
  } catch {
    return null;
  }
};
