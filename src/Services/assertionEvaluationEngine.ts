import type {
  Assertion,
  DirectionalPolarity,
  RankPolarity,
  ThresholdPolarity,
  DirectionalInterpretationId,
} from '../truth/assertions';
import type {
  MetricOption,
  MeasureOption,
  SegmentOption,
  TimeRangeOption,
} from '../truth/assertionSources';
import type { TableData } from '../models/dataStore';
import type { DerivedTableBlock } from '../canvas/blockTypes';
import type { AssertionEvaluationResult } from './assertionEvaluationRegistry';
import { toA1Notation } from '../models/dataStore';

type EvaluationContext = {
  assertions: Assertion[];
  metrics: MetricOption[];
  measures: MeasureOption[];
  timeRanges: TimeRangeOption[];
  segments: SegmentOption[];
  getTable: (tableId: string) => TableData | null;
  getDerivedTable: (blockId: string) => DerivedTableBlock | null;
};

type MetricSource =
  | {
      kind: 'spreadsheet';
      tableId: string;
      columnId?: string;
      columnName?: string;
    }
  | {
      kind: 'derived_table';
      blockId: string;
      columnName?: string;
    };

type RecordEntry = {
  metric: number;
  time: Date | null;
  timeIndex?: number | null;
  timeLabel?: string | null;
  segment: string | null;
  rowIndex: number;
  categories: Record<string, string | null>;
};

const normalizeText = (value?: string | null) => value?.trim().toLowerCase() ?? '';

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'for',
  'with',
  'without',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'from',
  'over',
  'under',
  'above',
  'below',
  'between',
  'across',
  'per',
  'vs',
  'versus',
  'revenue',
  'margin',
  'sales',
  'profit',
  'loss',
  'net',
  'gross',
  'operating',
  'quarter',
  'year',
  'month',
  'week',
  'day',
  'increase',
  'increased',
  'decrease',
  'decreased',
  'stable',
  'growth',
  'decline',
]);

type CategoryColumn = { id?: string; name: string; key: string };

type EntityMatch = {
  columnKey: string;
  columnName: string;
  value: string;
};

const parseNumericValue = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') return null;
  let trimmed = value.trim();
  if (!trimmed) return null;
  const isPercent = trimmed.endsWith('%');
  if (isPercent) trimmed = trimmed.slice(0, -1);
  trimmed = trimmed.replace(/,/g, '');
  trimmed = trimmed.replace(/^\$/, '');
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    trimmed = `-${trimmed.slice(1, -1)}`;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return isPercent ? parsed / 100 : parsed;
};

const parseDateValue = (value: unknown): Date | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
};

const formatNumber = (value: number) => {
  if (!Number.isFinite(value)) return 'n/a';
  const decimals = Math.abs(value) >= 100 ? 1 : 2;
  return value.toLocaleString(undefined, { maximumFractionDigits: decimals });
};

const formatTimeLabel = (value: Date | null) =>
  value ? value.toISOString().slice(0, 10) : '';

const buildCategoryKey = (name: string) => normalizeText(name);

const extractEntityCandidates = (statement: string) => {
  const candidates = new Set<string>();
  if (!statement) return [];
  const quotedPattern = /["“”']([^"“”']+)["“”']/g;
  let match: RegExpExecArray | null;
  while ((match = quotedPattern.exec(statement)) !== null) {
    const value = match[1].trim();
    if (value) candidates.add(value);
  }
  const phrasePattern = /\b[A-Z][A-Za-z0-9&-]*(?:\s+[A-Z][A-Za-z0-9&-]*)*\b/g;
  while ((match = phrasePattern.exec(statement)) !== null) {
    const value = match[0].trim();
    if (value) candidates.add(value);
  }
  const tokens = statement.match(/[A-Za-z0-9&-]{3,}/g) ?? [];
  tokens.forEach((token) => {
    const normalized = normalizeText(token);
    if (!normalized || STOP_WORDS.has(normalized)) return;
    if (token !== token.toLowerCase()) {
      candidates.add(token);
    }
  });
  return Array.from(candidates);
};

const collectCategoryMatches = (
  statement: string,
  categoryColumns: CategoryColumn[],
  records: RecordEntry[],
) => {
  const normalizedStatement = normalizeText(statement);
  const candidates = extractEntityCandidates(statement);
  const matches: EntityMatch[] = [];
  const valuesByColumn = new Map<string, Set<string>>();
  records.forEach((record) => {
    categoryColumns.forEach((column) => {
      const value = record.categories[column.key];
      if (!value) return;
      const list = valuesByColumn.get(column.key) ?? new Set<string>();
      list.add(value);
      valuesByColumn.set(column.key, list);
    });
  });
  categoryColumns.forEach((column) => {
    const values = valuesByColumn.get(column.key);
    if (!values) return;
    values.forEach((value) => {
      const normalizedValue = normalizeText(value);
      if (!normalizedValue) return;
      if (normalizedStatement.includes(normalizedValue)) {
        matches.push({ columnKey: column.key, columnName: column.name, value });
      }
    });
  });
  const unique = new Map<string, EntityMatch>();
  matches.forEach((matchItem) => {
    const key = `${matchItem.columnKey}:${normalizeText(matchItem.value)}`;
    if (!unique.has(key)) {
      unique.set(key, matchItem);
    }
  });
  const sorted = Array.from(unique.values()).sort((a, b) => {
    const nameCompare = a.columnName.localeCompare(b.columnName);
    if (nameCompare !== 0) return nameCompare;
    return a.value.localeCompare(b.value);
  });
  return {
    matches: sorted,
    hasCandidates: candidates.length > 0,
  };
};

const buildEntityLabel = (match: EntityMatch) => `${match.columnName}: ${match.value}`;

const prefixEvaluation = (
  evaluation: Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'>,
  label?: string,
) => {
  if (!label) return evaluation;
  const prefix = `${label}: `;
  return {
    ...evaluation,
    expected: `${prefix}${evaluation.expected}`,
    actual: `${prefix}${evaluation.actual}`,
    explanation: `${prefix}${evaluation.explanation}`,
  };
};

const combineEvaluations = (
  evaluations: Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'>[],
) => {
  if (evaluations.length === 1) return evaluations[0];
  const hasContradicted = evaluations.some((entry) => entry.status === 'contradicted');
  const hasInsufficient = evaluations.some((entry) => entry.status === 'insufficient_data');
  const status = hasContradicted
    ? 'contradicted'
    : hasInsufficient
      ? 'insufficient_data'
      : 'valid';
  return {
    status,
    expected: evaluations.map((entry) => entry.expected).join(' | '),
    actual: evaluations.map((entry) => entry.actual).join(' | '),
    explanation: evaluations.map((entry) => entry.explanation).join(' | '),
  };
};

const filterRecordsByCategory = (records: RecordEntry[], match: EntityMatch) => {
  const target = normalizeText(match.value);
  return records.filter(
    (record) => normalizeText(record.categories[match.columnKey]) === target,
  );
};

const buildScopeLabel = (segment?: SegmentOption | null, timeRange?: TimeRangeOption | null) => {
  const pieces = [];
  if (segment?.label) pieces.push(segment.label);
  if (timeRange?.label) pieces.push(timeRange.label);
  return pieces.length ? ` (${pieces.join(' | ')})` : '';
};

const buildTimeLabel = (timeRange?: TimeRangeOption | null) =>
  timeRange?.label ? ` (${timeRange.label})` : '';

const collectCategoryColumnsFromTable = (table: TableData): CategoryColumn[] =>
  (table.columns ?? [])
    .filter((column) => column.type === 'category')
    .map((column) => ({
      id: column.id,
      name: column.name,
      key: buildCategoryKey(column.name),
    }));

const collectCategoryColumnsFromDerived = (block: DerivedTableBlock): CategoryColumn[] =>
  (block.schema ?? [])
    .filter((column) => column.type === 'category')
    .map((column) => ({
      name: column.name,
      key: buildCategoryKey(column.name),
    }));

const collectDerivedGroupByCategories = (block: DerivedTableBlock): CategoryColumn[] => {
  const groupBy = block.logic?.groupBy ?? [];
  if (!groupBy.length) return [];
  return groupBy.map((name) => ({ name, key: buildCategoryKey(name) }));
};

const collectCategoryColumnsFromDerivedData = (
  block: DerivedTableBlock,
  excludeColumns: string[] = [],
): CategoryColumn[] => {
  const columns = block.resolvedData?.columns ?? block.columns ?? [];
  const rows = block.resolvedData?.rows ?? block.rows ?? [];
  const excluded = new Set(excludeColumns.map((name) => normalizeText(name)));
  return columns
    .map((name, index) => ({ name, index }))
    .filter(({ name }) => !excluded.has(normalizeText(name)))
    .filter(({ index }) => {
      let hasValue = false;
      let hasNonNumeric = false;
      rows.forEach((row) => {
        const value = row?.[index];
        if (value === null || value === undefined || value === '') return;
        hasValue = true;
        if (parseNumericValue(value) === null) {
          hasNonNumeric = true;
        }
      });
      return hasValue && hasNonNumeric;
    })
    .map(({ name }) => ({ name, key: buildCategoryKey(name) }));
};

const parseMetricId = (metricId: string): MetricSource | null => {
  const parts = metricId.split(':');
  if (parts.length < 3) return null;
  if (parts[0] === 'table') {
    return {
      kind: 'spreadsheet',
      tableId: parts[1],
      columnId: parts.slice(2).join(':'),
    };
  }
  if (parts[0] === 'derived') {
    return {
      kind: 'derived_table',
      blockId: parts[1],
      columnName: parts.slice(2).join(':'),
    };
  }
  return null;
};

const parseSegmentId = (segmentId: string | undefined): SegmentOption | null => {
  if (!segmentId) return null;
  const parts = segmentId.split(':');
  if (parts.length < 4 || parts[0] !== 'segment') return null;
  return {
    id: segmentId,
    label: `${parts[2]}: ${parts.slice(3).join(':')}`,
    sourceBlockId: parts[1],
    sourceTableIds: [],
    columnName: parts[2],
    value: parts.slice(3).join(':'),
  };
};

const parseTimeRangeId = (timeRangeId: string | undefined): TimeRangeOption | null => {
  if (!timeRangeId) return null;
  const parts = timeRangeId.split(':');
  if (parts.length < 5 || parts[0] !== 'time') return null;
  const start = parts[parts.length - 2];
  const end = parts[parts.length - 1];
  const columnName = parts.slice(2, -2).join(':');
  return {
    id: timeRangeId,
    label: `${columnName}: ${start} to ${end}`,
    sourceBlockId: parts[1],
    sourceTableIds: [],
    columnName,
    start,
    end,
  };
};

const resolveMetricSource = (
  assertion: Assertion,
  metricsById: Map<string, MetricOption>,
): MetricSource | null => {
  const option = metricsById.get(assertion.metricId);
  if (option) {
    if (option.sourceKind === 'spreadsheet') {
      const tableId = option.sourceTableIds[0];
      return tableId
        ? {
            kind: 'spreadsheet',
            tableId,
            columnId: option.columnId,
            columnName: option.columnName,
          }
        : null;
    }
    return {
      kind: 'derived_table',
      blockId: option.sourceBlockId,
      columnName: option.columnName,
    };
  }
  return parseMetricId(assertion.metricId);
};

const resolveColumnId = (
  table: TableData,
  columnId?: string,
  columnName?: string,
) => {
  if (columnId && table.columns?.some((column) => column.id === columnId)) return columnId;
  if (!columnName || !table.columns?.length) return null;
  const normalized = normalizeText(columnName);
  const match =
    table.columns.find((column) => normalizeText(column.name) === normalized) ??
    table.columns.find((column) => normalizeText(column.id) === normalized);
  return match?.id ?? null;
};

const buildRowsFromCells = (table: TableData) => {
  if (!table.columns?.length || !table.rows) return [];
  const rows = [];
  for (let rowIndex = 0; rowIndex < table.rows; rowIndex += 1) {
    const values: Record<string, unknown> = {};
    table.columns.forEach((column, colIndex) => {
      const cellKey = toA1Notation({ row: rowIndex, col: colIndex });
      const cell = table.cells?.[cellKey];
      if (cell?.value !== undefined) {
        values[column.id] = cell.value;
      }
    });
    rows.push({ id: `row_${rowIndex}`, values });
  }
  return rows;
};

const collectSpreadsheetRecords = (
  table: TableData,
  metricColumnId: string,
  timeColumnId?: string | null,
  segmentColumnId?: string | null,
  categoryColumns: CategoryColumn[] = [],
) => {
  const records: RecordEntry[] = [];
  const rows = table.rowData?.length ? table.rowData : buildRowsFromCells(table);
  rows.forEach((row, index) => {
    const metricValue = parseNumericValue(row.values?.[metricColumnId]);
    if (metricValue === null) return;
    const timeValue = timeColumnId ? parseDateValue(row.values?.[timeColumnId]) : null;
    const timeLabel = timeValue ? formatTimeLabel(timeValue) : null;
    const segmentRaw = segmentColumnId ? row.values?.[segmentColumnId] : null;
    const segmentValue =
      segmentRaw === null || segmentRaw === undefined ? null : String(segmentRaw).trim();
    const categories: Record<string, string | null> = {};
    categoryColumns.forEach((column) => {
      if (!column.id) return;
      const raw = row.values?.[column.id];
      const value = raw === null || raw === undefined ? null : String(raw).trim();
      categories[column.key] = value || null;
    });
    records.push({
      metric: metricValue,
      time: timeValue,
      timeLabel,
      segment: segmentValue || null,
      rowIndex: index,
      categories,
    });
  });
  return records;
};

const resolveDerivedColumnIndex = (columns: string[], target?: string) => {
  if (!target) return null;
  const normalized = normalizeText(target);
  const index = columns.findIndex((column) => normalizeText(column) === normalized);
  return index >= 0 ? index : null;
};

const collectDerivedRecords = (
  block: DerivedTableBlock,
  metricColumnName: string,
  timeColumnName?: string | null,
  segmentColumnName?: string | null,
  categoryColumns: CategoryColumn[] = [],
) => {
  const records: RecordEntry[] = [];
  const columns = block.resolvedData?.columns?.length
    ? block.resolvedData.columns
    : block.columns ?? [];
  const rows = block.resolvedData?.rows?.length ? block.resolvedData.rows : block.rows ?? [];
  const metricIndex = resolveDerivedColumnIndex(columns, metricColumnName);
  if (metricIndex === null) return records;
  const timeIndex = resolveDerivedColumnIndex(columns, timeColumnName ?? undefined);
  const segmentIndex = resolveDerivedColumnIndex(columns, segmentColumnName ?? undefined);
  const categoryIndices = categoryColumns.map((column) => ({
    key: column.key,
    index: resolveDerivedColumnIndex(columns, column.name),
  }));
  rows.forEach((row, index) => {
    const metricValue = parseNumericValue(row?.[metricIndex]);
    if (metricValue === null) return;
    const timeValue = timeIndex !== null ? parseDateValue(row?.[timeIndex]) : null;
    const timeLabel = timeValue ? formatTimeLabel(timeValue) : null;
    const segmentRaw = segmentIndex !== null ? row?.[segmentIndex] : null;
    const segmentValue =
      segmentRaw === null || segmentRaw === undefined ? null : String(segmentRaw).trim();
    const categories: Record<string, string | null> = {};
    categoryIndices.forEach((entry) => {
      if (entry.index === null) return;
      const raw = row?.[entry.index];
      const value = raw === null || raw === undefined ? null : String(raw).trim();
      categories[entry.key] = value || null;
    });
    records.push({
      metric: metricValue,
      time: timeValue,
      timeLabel,
      segment: segmentValue || null,
      rowIndex: index,
      categories,
    });
  });
  return records;
};

const collectWideRecordsFromTable = (
  table: TableData,
  timeSlices: Array<{ columnName: string; columnId?: string; order: number; label: string }>,
  segmentColumnId?: string | null,
  categoryColumns: CategoryColumn[] = [],
) => {
  const records: RecordEntry[] = [];
  const rows = table.rowData?.length ? table.rowData : buildRowsFromCells(table);
  timeSlices.forEach((slice) => {
    const columnId = resolveColumnId(table, slice.columnId, slice.columnName);
    if (!columnId) return;
    rows.forEach((row, index) => {
      const metricValue = parseNumericValue(row.values?.[columnId]);
      if (metricValue === null) return;
      const segmentRaw = segmentColumnId ? row.values?.[segmentColumnId] : null;
      const segmentValue =
        segmentRaw === null || segmentRaw === undefined ? null : String(segmentRaw).trim();
      const categories: Record<string, string | null> = {};
      categoryColumns.forEach((column) => {
        if (!column.id) return;
        const raw = row.values?.[column.id];
        const value = raw === null || raw === undefined ? null : String(raw).trim();
        categories[column.key] = value || null;
      });
      records.push({
        metric: metricValue,
        time: null,
        timeIndex: slice.order,
        timeLabel: slice.label,
        segment: segmentValue || null,
        rowIndex: index,
        categories,
      });
    });
  });
  return records;
};

const collectWideRecordsFromDerived = (
  block: DerivedTableBlock,
  timeSlices: Array<{ columnName: string; order: number; label: string }>,
  segmentColumnName?: string | null,
  categoryColumns: CategoryColumn[] = [],
) => {
  const records: RecordEntry[] = [];
  const columns = block.resolvedData?.columns?.length
    ? block.resolvedData.columns
    : block.columns ?? [];
  const rows = block.resolvedData?.rows?.length ? block.resolvedData.rows : block.rows ?? [];
  const columnIndex = new Map(columns.map((name, index) => [normalizeText(name), index]));
  const segmentIndex =
    segmentColumnName ? columnIndex.get(normalizeText(segmentColumnName)) ?? null : null;
  const categoryIndices = categoryColumns.map((column) => ({
    key: column.key,
    index: columnIndex.get(normalizeText(column.name)) ?? null,
  }));

  timeSlices.forEach((slice) => {
    const metricIndex = columnIndex.get(normalizeText(slice.columnName));
    if (metricIndex === undefined) return;
    rows.forEach((row, index) => {
      const metricValue = parseNumericValue(row?.[metricIndex]);
      if (metricValue === null) return;
      const segmentRaw = segmentIndex !== null ? row?.[segmentIndex] : null;
      const segmentValue =
        segmentRaw === null || segmentRaw === undefined ? null : String(segmentRaw).trim();
      const categories: Record<string, string | null> = {};
      categoryIndices.forEach((entry) => {
        if (entry.index === null) return;
        const raw = row?.[entry.index];
        const value = raw === null || raw === undefined ? null : String(raw).trim();
        categories[entry.key] = value || null;
      });
      records.push({
        metric: metricValue,
        time: null,
        timeIndex: slice.order,
        timeLabel: slice.label,
        segment: segmentValue || null,
        rowIndex: index,
        categories,
      });
    });
  });
  return records;
};

const applyScopeFilters = (
  records: RecordEntry[],
  segment?: SegmentOption | null,
  timeRange?: TimeRangeOption | null,
) => {
  let filtered = records;
  if (segment?.value) {
    const target = normalizeText(segment.value);
    filtered = filtered.filter((record) => normalizeText(record.segment) === target);
  }
  if (timeRange?.start && timeRange?.end) {
    const start = parseDateValue(timeRange.start);
    const end = parseDateValue(timeRange.end);
    if (start && end) {
      filtered = filtered.filter(
        (record) =>
          record.time &&
          record.time.getTime() >= start.getTime() &&
          record.time.getTime() <= end.getTime(),
      );
    }
  }
  return filtered;
};

const sortRecords = (records: RecordEntry[]) => {
  const hasTime = records.some(
    (record) => record.time || Number.isFinite(record.timeIndex ?? NaN),
  );
  if (hasTime) {
    return [...records].sort((a, b) => {
      const aTime = a.time?.getTime();
      const bTime = b.time?.getTime();
      if (typeof aTime === 'number' && typeof bTime === 'number' && aTime !== bTime) {
        return aTime - bTime;
      }
      const aIndex = Number.isFinite(a.timeIndex ?? NaN) ? (a.timeIndex as number) : null;
      const bIndex = Number.isFinite(b.timeIndex ?? NaN) ? (b.timeIndex as number) : null;
      if (aIndex !== null && bIndex !== null && aIndex !== bIndex) {
        return aIndex - bIndex;
      }
      return a.rowIndex - b.rowIndex;
    });
  }
  return [...records].sort((a, b) => a.rowIndex - b.rowIndex);
};

const selectLatestRecord = (records: RecordEntry[]) => {
  if (!records.length) return null;
  const sorted = sortRecords(records);
  return sorted[sorted.length - 1] ?? null;
};

type DirectionalObservation = {
  first: RecordEntry;
  last: RecordEntry;
  startLabel: string;
  endLabel: string;
  delta: number;
  direction: DirectionalPolarity;
};

const resolveObservationLabel = (record: RecordEntry) =>
  record.timeLabel ?? (record.time ? formatTimeLabel(record.time) : '');

const buildDirectionalObservation = (
  records: RecordEntry[],
  interpretation?: DirectionalInterpretationId,
): DirectionalObservation | null => {
  const timeRecords = records.filter(
    (record) => record.time || Number.isFinite(record.timeIndex ?? NaN),
  );
  if (timeRecords.length < 2) return null;
  const sorted = sortRecords(timeRecords);
  const epsilon = 1e-6;
  let first = sorted[0];
  let last = sorted[sorted.length - 1];
  let startLabel = resolveObservationLabel(first);
  let endLabel = resolveObservationLabel(last);

  if (interpretation === 'average_trend') {
    const mid = Math.floor(sorted.length / 2);
    if (mid === 0 || mid >= sorted.length) return null;
    const early = sorted.slice(0, mid);
    const late = sorted.slice(mid);
    const avg = (items: RecordEntry[]) =>
      items.reduce((sum, item) => sum + item.metric, 0) / items.length;
    first = { ...first, metric: avg(early) };
    last = { ...last, metric: avg(late) };
    startLabel = 'Average (early)';
    endLabel = 'Average (late)';
  } else if (interpretation === 'peak_end') {
    const peak = sorted.reduce((current, item) =>
      item.metric > current.metric ? item : current,
    );
    first = peak;
    last = sorted[sorted.length - 1];
    startLabel = resolveObservationLabel(peak) || 'Peak';
    endLabel = resolveObservationLabel(last);
  }

  const delta = last.metric - first.metric;
  const direction: DirectionalPolarity =
    delta > epsilon ? 'increase' : delta < -epsilon ? 'decrease' : 'stable';

  return {
    first,
    last,
    startLabel,
    endLabel,
    delta,
    direction,
  };
};

const evaluateDirectional = (
  polarity: DirectionalPolarity,
  records: RecordEntry[],
  scopeLabel: string,
  timeLabel: string,
  interpretation?: DirectionalInterpretationId,
): Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'> => {
  const expected = `Direction ${polarity}${scopeLabel}`;
  const observation = buildDirectionalObservation(records, interpretation);
  if (!observation) {
    return {
      status: 'insufficient_data',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation:
        'Insufficient data to evaluate directional change (requires at least two time-ordered values).',
    };
  }
  const { first, last, delta, direction, startLabel, endLabel } = observation;
  const labelSuffix =
    startLabel || endLabel
      ? ` (${startLabel || 'Start'} -> ${endLabel || 'End'})`
      : timeLabel;
  const actual = `Observed change: ${formatNumber(first.metric)} -> ${formatNumber(last.metric)}${labelSuffix}`;
  if (direction === polarity) {
    return {
      status: 'valid',
      expected,
      actual,
      explanation: 'Directional assertion matches observed values.',
    };
  }
  const actualVerb =
    direction === 'increase'
      ? 'increased'
      : direction === 'decrease'
        ? 'declined'
        : 'remained stable';
  const explanation = `Expected ${polarity} across period, but values ${actualVerb} from ${formatNumber(
    first.metric,
  )} -> ${formatNumber(last.metric)}.`;
  return {
    status: 'contradicted',
    expected,
    actual,
    explanation,
  };
};

const evaluateThreshold = (
  polarity: ThresholdPolarity,
  thresholdValue: number,
  records: RecordEntry[],
  scopeLabel: string,
  timeLabel: string,
): Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'> => {
  const expected = `Value ${polarity} ${formatNumber(thresholdValue)}${scopeLabel}`;
  const latest = selectLatestRecord(records);
  if (!latest) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'Insufficient data to evaluate threshold.',
    };
  }
  const actual = `Observed value: ${formatNumber(latest.metric)}${timeLabel}`;
  const matches =
    polarity === 'above'
      ? latest.metric >= thresholdValue
      : latest.metric <= thresholdValue;
  if (matches) {
    return {
      status: 'valid',
      expected,
      actual,
      explanation: 'Threshold assertion matches observed value.',
    };
  }
  const explanation = `Expected value ${polarity} ${formatNumber(
    thresholdValue,
  )}, but observed ${formatNumber(latest.metric)}.`;
  return {
    status: 'contradicted',
    expected,
    actual,
    explanation,
  };
};

const evaluateRank = (
  polarity: RankPolarity,
  rankValue: number,
  records: RecordEntry[],
  segment: SegmentOption | null,
  scopeLabel: string,
): Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'> => {
  const expected = `${polarity === 'top' ? 'Top' : 'Bottom'} ${rankValue}${scopeLabel}`;
  if (!segment?.value) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'Rank assertions require a segment to evaluate.',
    };
  }
  const grouped = new Map<string, RecordEntry[]>();
  records.forEach((record) => {
    if (!record.segment) return;
    const key = normalizeText(record.segment);
    if (!key) return;
    const list = grouped.get(key) ?? [];
    list.push(record);
    grouped.set(key, list);
  });
  if (!grouped.size) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'No segment data available to compute ranks.',
    };
  }
  const entries = Array.from(grouped.entries()).map(([key, list]) => {
    const latest = selectLatestRecord(list) ?? list[list.length - 1];
    return {
      key,
      value: latest.metric,
    };
  });
  entries.sort((a, b) => b.value - a.value);
  const targetKey = normalizeText(segment.value);
  const targetIndex = entries.findIndex((entry) => entry.key === targetKey);
  if (targetIndex === -1) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'Selected segment not found in data.',
    };
  }
  const rank = targetIndex + 1;
  const total = entries.length;
  const actual = `Observed rank: ${rank} of ${total} (${segment.label ?? segment.value})`;
  const passes =
    polarity === 'top'
      ? rank <= rankValue
      : rank > total - rankValue;
  if (passes) {
    return {
      status: 'valid',
      expected,
      actual,
      explanation: 'Rank assertion matches observed position.',
    };
  }
  const explanation = `Expected ${segment.label ?? segment.value} to rank in the ${
    polarity === 'top' ? 'top' : 'bottom'
  } ${rankValue}, but it ranked ${rank} of ${total}.`;
  return {
    status: 'contradicted',
    expected,
    actual,
    explanation,
  };
};

const evaluateRankByCategory = (
  polarity: RankPolarity,
  rankValue: number,
  records: RecordEntry[],
  match: EntityMatch,
  scopeLabel: string,
): Omit<AssertionEvaluationResult, 'assertionId' | 'evaluatedAt'> => {
  const expected = `${polarity === 'top' ? 'Top' : 'Bottom'} ${rankValue}${scopeLabel}`;
  const grouped = new Map<string, RecordEntry[]>();
  records.forEach((record) => {
    const raw = record.categories[match.columnKey];
    if (!raw) return;
    const key = normalizeText(raw);
    if (!key) return;
    const list = grouped.get(key) ?? [];
    list.push(record);
    grouped.set(key, list);
  });
  if (!grouped.size) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'No category data available to compute ranks.',
    };
  }
  const entries = Array.from(grouped.entries()).map(([key, list]) => {
    const latest = selectLatestRecord(list) ?? list[list.length - 1];
    return { key, value: latest.metric };
  });
  entries.sort((a, b) => b.value - a.value);
  const targetKey = normalizeText(match.value);
  const targetIndex = entries.findIndex((entry) => entry.key === targetKey);
  if (targetIndex === -1) {
    return {
      status: 'valid',
      expected,
      actual: 'Insufficient data to evaluate.',
      explanation: 'Selected category not found in data.',
    };
  }
  const rank = targetIndex + 1;
  const total = entries.length;
  const actual = `Observed rank: ${rank} of ${total} (${match.value})`;
  const passes =
    polarity === 'top'
      ? rank <= rankValue
      : rank > total - rankValue;
  if (passes) {
    return {
      status: 'valid',
      expected,
      actual,
      explanation: 'Rank assertion matches observed position.',
    };
  }
  const explanation = `Expected ${match.value} to rank in the ${
    polarity === 'top' ? 'top' : 'bottom'
  } ${rankValue}, but it ranked ${rank} of ${total}.`;
  return {
    status: 'contradicted',
    expected,
    actual,
    explanation,
  };
};

const evaluateAssertion = (
  assertion: Assertion,
  metricsById: Map<string, MetricOption>,
  measuresById: Map<string, MeasureOption>,
  timeRangesById: Map<string, TimeRangeOption>,
  segmentsById: Map<string, SegmentOption>,
  getTable: (tableId: string) => TableData | null,
  getDerivedTable: (blockId: string) => DerivedTableBlock | null,
) => {
  if (assertion.status === 'UNBOUND' || assertion.status === 'OVERRIDDEN') return null;
  const measure = measuresById.get(assertion.metricId);
  const metricSource = measure ? null : resolveMetricSource(assertion, metricsById);
  if (!measure && !metricSource) {
    return {
      assertionId: assertion.id,
      status: 'valid',
      expected: 'Metric source unavailable.',
      actual: 'Metric source unavailable.',
      explanation: 'Metric source unavailable.',
      evaluatedAt: Date.now(),
    };
  }
  const timeRange =
    timeRangesById.get(assertion.scope.timeRangeId ?? '') ??
    parseTimeRangeId(assertion.scope.timeRangeId);
  const segment =
    segmentsById.get(assertion.scope.segmentId ?? '') ??
    parseSegmentId(assertion.scope.segmentId);
  const scopeLabel = buildScopeLabel(segment, timeRange);
  const timeLabel = buildTimeLabel(timeRange);
  let records: RecordEntry[] = [];
  let categoryColumns: CategoryColumn[] = [];

  if (measure) {
    if (measure.sourceKind === 'spreadsheet') {
      const tableId = measure.sourceTableIds[0];
      const table = tableId ? getTable(tableId) : null;
      if (!table) {
        return {
          assertionId: assertion.id,
          status: 'valid',
          expected: 'Spreadsheet source unavailable.',
          actual: 'Spreadsheet source unavailable.',
          explanation: 'Spreadsheet source unavailable.',
          evaluatedAt: Date.now(),
        };
      }
      categoryColumns = collectCategoryColumnsFromTable(table);
      const segmentColumnId = segment
        ? resolveColumnId(table, segment.columnId, segment.columnName)
        : null;
      if (measure.projectionKind === 'wide' && measure.timeSlices?.length) {
        records = collectWideRecordsFromTable(
          table,
          measure.timeSlices,
          segmentColumnId,
          categoryColumns,
        );
      } else {
        const metricColumnId = resolveColumnId(
          table,
          measure.metricColumnId,
          measure.metricColumnName ?? assertion.metricLabel,
        );
        if (!metricColumnId) {
          return {
            assertionId: assertion.id,
            status: 'valid',
            expected: 'Metric column unavailable.',
            actual: 'Metric column unavailable.',
            explanation: 'Metric column unavailable.',
            evaluatedAt: Date.now(),
          };
        }
        const timeColumnId = timeRange
          ? resolveColumnId(table, timeRange.columnId, timeRange.columnName)
          : null;
        records = collectSpreadsheetRecords(
          table,
          metricColumnId,
          timeColumnId,
          segmentColumnId,
          categoryColumns,
        );
      }
    } else {
      const block = getDerivedTable(measure.sourceBlockId);
      if (!block) {
        return {
          assertionId: assertion.id,
          status: 'valid',
          expected: 'Derived table unavailable.',
          actual: 'Derived table unavailable.',
          explanation: 'Derived table unavailable.',
          evaluatedAt: Date.now(),
        };
      }
      const schemaCategories = collectCategoryColumnsFromDerived(block);
      const groupByCategories = collectDerivedGroupByCategories(block);
      const dataCategories = collectCategoryColumnsFromDerivedData(
        block,
        [],
      );
      categoryColumns =
        schemaCategories.length > 0
          ? schemaCategories
          : groupByCategories.length > 0
            ? groupByCategories
            : dataCategories;
      if (measure.projectionKind === 'wide' && measure.timeSlices?.length) {
        records = collectWideRecordsFromDerived(
          block,
          measure.timeSlices.map((slice) => ({
            columnName: slice.columnName,
            order: slice.order,
            label: slice.label,
          })),
          segment?.columnName ?? null,
          categoryColumns,
        );
      } else {
        const metricColumnName = measure.metricColumnName ?? assertion.metricLabel;
        records = collectDerivedRecords(
          block,
          metricColumnName,
          timeRange?.columnName ?? null,
          segment?.columnName ?? null,
          categoryColumns,
        );
      }
    }
  } else if (metricSource.kind === 'spreadsheet') {
    const table = getTable(metricSource.tableId);
    if (!table) {
      return {
        assertionId: assertion.id,
        status: 'valid',
        expected: 'Spreadsheet source unavailable.',
        actual: 'Spreadsheet source unavailable.',
        explanation: 'Spreadsheet source unavailable.',
        evaluatedAt: Date.now(),
      };
    }
    categoryColumns = collectCategoryColumnsFromTable(table);
    const metricColumnId = resolveColumnId(
      table,
      metricSource.columnId,
      metricSource.columnName ?? assertion.metricLabel,
    );
    if (!metricColumnId) {
      return {
        assertionId: assertion.id,
        status: 'valid',
        expected: 'Metric column unavailable.',
        actual: 'Metric column unavailable.',
        explanation: 'Metric column unavailable.',
        evaluatedAt: Date.now(),
      };
    }
    const timeColumnId = timeRange
      ? resolveColumnId(table, timeRange.columnId, timeRange.columnName)
      : null;
    const segmentColumnId = segment
      ? resolveColumnId(table, segment.columnId, segment.columnName)
      : null;
    records = collectSpreadsheetRecords(
      table,
      metricColumnId,
      timeColumnId,
      segmentColumnId,
      categoryColumns,
    );
  } else {
    const block = getDerivedTable(metricSource.blockId);
    if (!block) {
      return {
        assertionId: assertion.id,
        status: 'valid',
        expected: 'Derived table unavailable.',
        actual: 'Derived table unavailable.',
        explanation: 'Derived table unavailable.',
        evaluatedAt: Date.now(),
      };
    }
    const schemaCategories = collectCategoryColumnsFromDerived(block);
    const metricColumnName = metricSource.columnName ?? assertion.metricLabel;
    const groupByCategories = collectDerivedGroupByCategories(block);
    const dataCategories = collectCategoryColumnsFromDerivedData(block, [
      metricColumnName,
      timeRange?.columnName ?? '',
      segment?.columnName ?? '',
    ]);
    categoryColumns =
      schemaCategories.length > 0
        ? schemaCategories
        : groupByCategories.length > 0
          ? groupByCategories
          : dataCategories;
    records = collectDerivedRecords(
      block,
      metricColumnName,
      timeRange?.columnName ?? null,
      segment?.columnName ?? null,
      categoryColumns,
    );
  }

  const scopedRecords = applyScopeFilters(records, segment, timeRange);
  const timeScopedRecords = applyScopeFilters(records, null, timeRange);
  const shouldCheckEntities = !segment?.value && categoryColumns.length > 0;
  const entityContext = shouldCheckEntities
    ? collectCategoryMatches(assertion.statement, categoryColumns, records)
    : { matches: [], hasCandidates: false };

  if (shouldCheckEntities && entityContext.matches.length === 0 && entityContext.hasCandidates) {
    const categoryNames = categoryColumns.map((column) => column.name).join(', ');
    return {
      assertionId: assertion.id,
      status: 'contradicted',
      expected: 'Entity scope required.',
      actual: 'No matching entity found in data.',
      explanation: categoryNames
        ? `Unable to scope assertion to an entity in categorical columns: ${categoryNames}.`
        : 'Unable to scope assertion to an entity in categorical data.',
      evaluatedAt: Date.now(),
    };
  }

  if (assertion.type === 'directional') {
    const polarity = assertion.polarity as DirectionalPolarity | undefined;
    if (!polarity) return null;
    if (shouldCheckEntities && entityContext.matches.length > 0) {
      const evaluations = entityContext.matches.map((match) =>
        prefixEvaluation(
          evaluateDirectional(
            polarity,
            filterRecordsByCategory(timeScopedRecords, match),
            scopeLabel,
            timeLabel,
            assertion.interpretation?.id,
          ),
          buildEntityLabel(match),
        ),
      );
      const evaluation = combineEvaluations(evaluations);
      return {
        assertionId: assertion.id,
        evaluatedAt: Date.now(),
        ...evaluation,
      };
    }
    const evaluation = evaluateDirectional(
      polarity,
      scopedRecords,
      scopeLabel,
      timeLabel,
      assertion.interpretation?.id,
    );
    return {
      assertionId: assertion.id,
      evaluatedAt: Date.now(),
      ...evaluation,
    };
  }
  if (assertion.type === 'threshold') {
    const polarity = assertion.polarity as ThresholdPolarity | undefined;
    if (!polarity || !Number.isFinite(assertion.thresholdValue)) return null;
    if (shouldCheckEntities && entityContext.matches.length > 0) {
      const evaluations = entityContext.matches.map((match) =>
        prefixEvaluation(
          evaluateThreshold(
            polarity,
            assertion.thresholdValue ?? 0,
            filterRecordsByCategory(timeScopedRecords, match),
            scopeLabel,
            timeLabel,
          ),
          buildEntityLabel(match),
        ),
      );
      const evaluation = combineEvaluations(evaluations);
      return {
        assertionId: assertion.id,
        evaluatedAt: Date.now(),
        ...evaluation,
      };
    }
    const evaluation = evaluateThreshold(
      polarity,
      assertion.thresholdValue ?? 0,
      scopedRecords,
      scopeLabel,
      timeLabel,
    );
    return {
      assertionId: assertion.id,
      evaluatedAt: Date.now(),
      ...evaluation,
    };
  }
  if (assertion.type === 'rank') {
    const polarity = assertion.polarity as RankPolarity | undefined;
    if (!polarity || !Number.isFinite(assertion.rankValue)) return null;
    if (shouldCheckEntities && entityContext.matches.length > 0) {
      const evaluations = entityContext.matches.map((match) =>
        prefixEvaluation(
          evaluateRankByCategory(
            polarity,
            assertion.rankValue ?? 0,
            timeScopedRecords,
            match,
            scopeLabel,
          ),
          buildEntityLabel(match),
        ),
      );
      const evaluation = combineEvaluations(evaluations);
      return {
        assertionId: assertion.id,
        evaluatedAt: Date.now(),
        ...evaluation,
      };
    }
    const evaluation = evaluateRank(
      polarity,
      assertion.rankValue ?? 0,
      timeScopedRecords,
      segment ?? null,
      scopeLabel,
    );
    return {
      assertionId: assertion.id,
      evaluatedAt: Date.now(),
      ...evaluation,
    };
  }
  return null;
};

export const evaluateAssertions = (context: EvaluationContext): AssertionEvaluationResult[] => {
  const metricsById = new Map(context.metrics.map((metric) => [metric.id, metric]));
  const measuresById = new Map(context.measures.map((measure) => [measure.id, measure]));
  const timeRangesById = new Map(context.timeRanges.map((range) => [range.id, range]));
  const segmentsById = new Map(context.segments.map((segment) => [segment.id, segment]));
  const results: AssertionEvaluationResult[] = [];
  context.assertions.forEach((assertion) => {
    const result = evaluateAssertion(
      assertion,
      metricsById,
      measuresById,
      timeRangesById,
      segmentsById,
      context.getTable,
      context.getDerivedTable,
    );
    if (result) {
      results.push(result);
    }
  });
  return results;
};

export type DirectionalPreviewResult = {
  status: 'ready' | 'insufficient_data';
  summary: string;
  detail?: string;
};

const formatObservationValue = (label: string, value: number) =>
  label ? `${label} (${formatNumber(value)})` : formatNumber(value);

const formatDirectionalSummary = (
  subject: string,
  polarity: DirectionalPolarity,
  observation: DirectionalObservation,
) => {
  const verb =
    polarity === 'increase'
      ? 'increased'
      : polarity === 'decrease'
        ? 'decreased'
        : 'remained stable';
  const startText = formatObservationValue(observation.startLabel, observation.first.metric);
  const endText = formatObservationValue(observation.endLabel, observation.last.metric);
  const percentChange =
    Math.abs(observation.first.metric) > 0
      ? (observation.delta / Math.abs(observation.first.metric)) * 100
      : null;
  const changeText =
    percentChange === null
      ? 'n/a'
      : `${percentChange >= 0 ? '+' : ''}${formatNumber(percentChange)}%`;
  return `${subject} ${verb} from ${startText} to ${endText}. Change: ${changeText}`;
};

export const previewDirectionalInterpretation = (input: {
  statement: string;
  polarity: DirectionalPolarity;
  interpretation?: DirectionalInterpretationId;
  measure: MeasureOption;
  timeRange?: TimeRangeOption | null;
  segment?: SegmentOption | null;
  getTable: (tableId: string) => TableData | null;
  getDerivedTable: (blockId: string) => DerivedTableBlock | null;
}): DirectionalPreviewResult => {
  const { measure, timeRange, segment } = input;
  let records: RecordEntry[] = [];
  let categoryColumns: CategoryColumn[] = [];

  if (measure.sourceKind === 'spreadsheet') {
    const tableId = measure.sourceTableIds[0];
    const table = tableId ? input.getTable(tableId) : null;
    if (!table) {
      return {
        status: 'insufficient_data',
        summary: 'Spreadsheet source unavailable.',
      };
    }
    categoryColumns = collectCategoryColumnsFromTable(table);
    const segmentColumnId = segment
      ? resolveColumnId(table, segment.columnId, segment.columnName)
      : null;
    if (measure.projectionKind === 'wide' && measure.timeSlices?.length) {
      records = collectWideRecordsFromTable(
        table,
        measure.timeSlices,
        segmentColumnId,
        categoryColumns,
      );
    } else {
      const metricColumnId = resolveColumnId(
        table,
        measure.metricColumnId,
        measure.metricColumnName ?? measure.label,
      );
      if (!metricColumnId) {
        return {
          status: 'insufficient_data',
          summary: 'Metric column unavailable.',
        };
      }
      const timeColumnId = timeRange
        ? resolveColumnId(table, timeRange.columnId, timeRange.columnName)
        : null;
      records = collectSpreadsheetRecords(
        table,
        metricColumnId,
        timeColumnId,
        segmentColumnId,
        categoryColumns,
      );
    }
  } else {
    const block = input.getDerivedTable(measure.sourceBlockId);
    if (!block) {
      return {
        status: 'insufficient_data',
        summary: 'Derived table unavailable.',
      };
    }
    const schemaCategories = collectCategoryColumnsFromDerived(block);
    const groupByCategories = collectDerivedGroupByCategories(block);
    const dataCategories = collectCategoryColumnsFromDerivedData(block, []);
    categoryColumns =
      schemaCategories.length > 0
        ? schemaCategories
        : groupByCategories.length > 0
          ? groupByCategories
          : dataCategories;
    if (measure.projectionKind === 'wide' && measure.timeSlices?.length) {
      records = collectWideRecordsFromDerived(
        block,
        measure.timeSlices.map((slice) => ({
          columnName: slice.columnName,
          order: slice.order,
          label: slice.label,
        })),
        segment?.columnName ?? null,
        categoryColumns,
      );
    } else {
      const metricColumnName = measure.metricColumnName ?? measure.label;
      records = collectDerivedRecords(
        block,
        metricColumnName,
        timeRange?.columnName ?? null,
        segment?.columnName ?? null,
        categoryColumns,
      );
    }
  }

  const scopedRecords = applyScopeFilters(records, segment, timeRange);
  const timeScopedRecords = applyScopeFilters(records, null, timeRange);
  const shouldCheckEntities = !segment?.value && categoryColumns.length > 0;
  const entityContext = shouldCheckEntities
    ? collectCategoryMatches(input.statement, categoryColumns, records)
    : { matches: [], hasCandidates: false };

  const buildPreview = (recordsForPreview: RecordEntry[], label?: string) => {
    const observation = buildDirectionalObservation(
      recordsForPreview,
      input.interpretation,
    );
    if (!observation) {
      return null;
    }
    const subject = label ? `${label} ${measure.label}` : measure.label;
    return formatDirectionalSummary(subject, input.polarity, observation);
  };

  if (shouldCheckEntities && entityContext.matches.length > 0) {
    const summaries = entityContext.matches
      .map((match) =>
        buildPreview(filterRecordsByCategory(timeScopedRecords, match), match.value),
      )
      .filter(Boolean) as string[];
    if (!summaries.length) {
      return {
        status: 'insufficient_data',
        summary: 'Insufficient data to preview.',
        detail: 'Need at least two time points to evaluate this interpretation.',
      };
    }
    return {
      status: 'ready',
      summary: summaries.join(' | '),
    };
  }

  const summary = buildPreview(scopedRecords);
  if (!summary) {
    return {
      status: 'insufficient_data',
      summary: 'Insufficient data to preview.',
      detail: 'Need at least two time points to evaluate this interpretation.',
    };
  }
  return {
    status: 'ready',
    summary,
  };
};
