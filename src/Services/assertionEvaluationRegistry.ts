export type AssertionEvaluationStatus = 'valid' | 'contradicted' | 'insufficient_data';

export interface AssertionEvaluationResult {
  assertionId: string;
  scopeKey: string;
  status: AssertionEvaluationStatus;
  expected: string;
  actual: string;
  explanation: string;
  evaluatedAt: number;
}

const normalizeId = (value: string) => value.trim();

const buildProjectionKey = (projection?: {
  kind: 'wide' | 'time_column';
  timeColumnName?: string;
  timeColumnId?: string;
  timeSlices?: Array<{ label: string; columnName: string; columnId?: string; order: number }>;
}) => {
  if (!projection) return 'projection:none';
  if (projection.kind === 'wide') {
    const slices =
      projection.timeSlices?.map((slice) => slice.columnId ?? slice.columnName ?? slice.label) ?? [];
    const sliceKey = slices.filter(Boolean).join(',');
    return `projection:wide:${sliceKey || 'none'}`;
  }
  const timeKey = projection.timeColumnId ?? projection.timeColumnName ?? 'none';
  return `projection:time_column:${timeKey}`;
};

export const buildAssertionScopeKey = (input: {
  metricId: string;
  scope?: { timeRangeId?: string; timeRangeLabel?: string; segmentId?: string; segmentLabel?: string };
  projection?: {
    kind: 'wide' | 'time_column';
    timeColumnName?: string;
    timeColumnId?: string;
    timeSlices?: Array<{ label: string; columnName: string; columnId?: string; order: number }>;
  };
}) => {
  const metricKey = normalizeId(input.metricId ?? '');
  const timeKey =
    input.scope?.timeRangeId || input.scope?.timeRangeLabel || 'latest-period';
  const segmentKey =
    input.scope?.segmentId || input.scope?.segmentLabel || 'all-segments';
  return [metricKey, timeKey, segmentKey, buildProjectionKey(input.projection)].join('|');
};

export const buildAssertionEvaluationKey = (assertionId: string, scopeKey: string) =>
  `${normalizeId(assertionId)}|${normalizeId(scopeKey)}`;

let evaluationResults = new Map<string, AssertionEvaluationResult>();

export const setAssertionEvaluationResults = (results: AssertionEvaluationResult[]) => {
  const next = new Map<string, AssertionEvaluationResult>();
  results.forEach((result) => {
    const id = normalizeId(result.assertionId);
    const scopeKey = normalizeId(result.scopeKey ?? '');
    if (!id) return;
    const key = buildAssertionEvaluationKey(id, scopeKey || 'scope:none');
    next.set(key, { ...result, assertionId: id, scopeKey: scopeKey || 'scope:none' });
  });
  evaluationResults = next;
};

export const clearAssertionEvaluationResults = () => {
  evaluationResults = new Map();
};

export const getAssertionEvaluationResult = (assertionId: string, scopeKey?: string | null) => {
  const id = normalizeId(assertionId);
  if (!id) return null;
  if (scopeKey) {
    const key = buildAssertionEvaluationKey(id, scopeKey);
    return evaluationResults.get(key) ?? null;
  }
  return null;
};

export const getContradictedAssertionIds = () => {
  const ids = new Set<string>();
  evaluationResults.forEach((result, id) => {
    if (result.status === 'contradicted') {
      ids.add(result.assertionId);
    }
  });
  return ids;
};

export const getInsufficientAssertionIds = () => {
  const ids = new Set<string>();
  evaluationResults.forEach((result, id) => {
    if (result.status === 'insufficient_data') {
      ids.add(result.assertionId);
    }
  });
  return ids;
};
