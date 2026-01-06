export type DerivedSummaryModel = {
  columns: string[];
  rows: string[][];
  sourceRange?: string;
  rowCount?: number;
};

export type IntentExecutionPlan = {
  kind: 'averages_only' | 'extremes' | 'trend_summary' | 'metrics_only';
  matchedSignals: string[];
};

const normalize = (value: string) => value.trim().toLowerCase();

const hasAny = (value: string, patterns: RegExp[]) =>
  patterns.some((pattern) => pattern.test(value));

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
