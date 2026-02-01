import type { CanvasSection, DerivedTableBlock, SpreadsheetViewBlock } from '../canvas/blockTypes';
import type { TableData, ColumnSchema } from '../models/dataStore';

export type MetricOption = {
  id: string;
  label: string;
  sourceKind: 'derived_table' | 'spreadsheet';
  sourceBlockId: string;
  sourceTableIds: string[];
  columnName: string;
  columnId?: string;
};

export type MeasureTimeSlice = {
  id: string;
  label: string;
  columnName: string;
  columnId?: string;
  order: number;
};

export type MeasureOption = {
  id: string;
  label: string;
  sourceKind: 'derived_table' | 'spreadsheet';
  sourceBlockId: string;
  sourceTableIds: string[];
  sourceLabel: string;
  projectionKind: 'wide' | 'time_column';
  metricColumnName?: string;
  metricColumnId?: string;
  timeColumnName?: string;
  timeColumnId?: string;
  timeSlices?: MeasureTimeSlice[];
};

export type TimeRangeOption = {
  id: string;
  label: string;
  sourceBlockId: string;
  sourceTableIds: string[];
  columnName: string;
  columnId?: string;
  start: string;
  end: string;
};

export type SegmentOption = {
  id: string;
  label: string;
  sourceBlockId: string;
  sourceTableIds: string[];
  columnName: string;
  columnId?: string;
  value: string;
};

const isNumericType = (value?: string | null) =>
  value === 'number' || value === 'currency' || value === 'percent';

const isDateType = (value?: string | null) =>
  value === 'date' || value === 'datetime';

const normalizeId = (value: string) => value.trim();

const normalizeLabel = (value: string) => value.trim().replace(/\s+/g, ' ');

const MONTH_LABELS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseTimeToken = (value: string) => {
  const normalized = value.trim();
  if (!normalized) return null;
  const quarterMatch = normalized.match(/\bQ([1-4])\b/i);
  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  const monthMatch = normalized.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/i,
  );

  const quarterValue = quarterMatch ? Number(quarterMatch[1]) : null;
  const yearValue = yearMatch ? Number(yearMatch[1]) : null;
  const monthValue = monthMatch
    ? MONTH_LABELS.indexOf(monthMatch[1].slice(0, 3).toLowerCase()) + 1
    : null;

  if (yearValue && quarterValue) {
    return {
      label: `Q${quarterValue} ${yearValue}`,
      order: yearValue * 10 + quarterValue,
      tokens: [quarterMatch?.[0] ?? '', yearMatch?.[0] ?? ''].filter(Boolean),
    };
  }
  if (yearValue && monthValue) {
    return {
      label: `${monthMatch?.[0].slice(0, 3)} ${yearValue}`,
      order: yearValue * 100 + monthValue,
      tokens: [monthMatch?.[0] ?? '', yearMatch?.[0] ?? ''].filter(Boolean),
    };
  }
  if (quarterValue) {
    return {
      label: `Q${quarterValue}`,
      order: quarterValue,
      tokens: [quarterMatch?.[0] ?? ''].filter(Boolean),
    };
  }
  if (monthValue) {
    return {
      label: monthMatch?.[0].slice(0, 3) ?? '',
      order: monthValue,
      tokens: [monthMatch?.[0] ?? ''].filter(Boolean),
    };
  }
  if (yearValue) {
    return {
      label: String(yearValue),
      order: yearValue,
      tokens: [yearMatch?.[0] ?? ''].filter(Boolean),
    };
  }
  return null;
};

const extractMeasureLabel = (columnName: string, tokens: string[]) => {
  let next = columnName;
  tokens.forEach((token) => {
    const pattern = new RegExp(`\\b${escapeRegExp(token)}\\b`, 'gi');
    next = next.replace(pattern, ' ');
  });
  next = next.replace(/[-_/]+/g, ' ');
  next = next.replace(/\s+/g, ' ').trim();
  return normalizeLabel(next);
};

const formatDateLabel = (date: Date) =>
  date.toISOString().slice(0, 10);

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

const collectSourceTableIds = (
  block: DerivedTableBlock | SpreadsheetViewBlock,
): string[] => {
  if (block.type === 'spreadsheet') return [block.tableId].filter(Boolean);
  const derived = block as DerivedTableBlock;
  const ids = new Set<string>();
  if (derived.sourceTableId) ids.add(derived.sourceTableId);
  (derived.sources ?? []).forEach((source) => {
    if (source.sourceId) ids.add(source.sourceId);
  });
  return Array.from(ids);
};

const collectNumericSpreadsheetColumns = (table: TableData | null) => {
  if (!table?.columns?.length) return [];
  return table.columns.filter((column) => isNumericType(column.type));
};

const collectDateSpreadsheetColumns = (table: TableData | null) => {
  if (!table?.columns?.length) return [];
  return table.columns.filter((column) => isDateType(column.type));
};

const collectSegmentSpreadsheetColumns = (table: TableData | null) => {
  if (!table?.columns?.length) return [];
  return table.columns.filter((column) => column.type === 'category');
};

const collectDistinctColumnValues = (
  table: TableData | null,
  column: ColumnSchema,
  limit = 25,
) => {
  if (!table?.rowData?.length) return [];
  const values = new Set<string>();
  table.rowData.forEach((row) => {
    const raw = row.values?.[column.id];
    if (raw === null || raw === undefined) return;
    const normalized = String(raw).trim();
    if (!normalized) return;
    values.add(normalized);
  });
  return Array.from(values).slice(0, limit);
};

const isNumericLike = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  let normalized = trimmed.replace(/,/g, '');
  if (normalized.endsWith('%')) normalized = normalized.slice(0, -1);
  normalized = normalized.replace(/^\$/, '');
  if (normalized.startsWith('(') && normalized.endsWith(')')) {
    normalized = `-${normalized.slice(1, -1)}`;
  }
  return /^[-+]?(\d+(\.\d+)?|\.\d+)$/.test(normalized);
};

const isDateLikeString = (value: unknown) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (isNumericLike(trimmed)) return false;
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed);
};

const inferDerivedSegmentColumns = (block: DerivedTableBlock) => {
  const columns = block.resolvedData?.columns ?? block.columns ?? [];
  const rows = block.resolvedData?.rows ?? block.rows ?? [];
  const candidates: string[] = [];
  columns.forEach((columnName, index) => {
    let total = 0;
    let numericCount = 0;
    let dateCount = 0;
    let hasNonNumeric = false;
    rows.forEach((row) => {
      const value = row?.[index];
      if (value === null || value === undefined || value === '') return;
      total += 1;
      if (isNumericLike(value)) {
        numericCount += 1;
        return;
      }
      if (isDateLikeString(value)) {
        dateCount += 1;
        return;
      }
      hasNonNumeric = true;
    });
    if (total === 0) return;
    if (numericCount === total) return;
    if (dateCount / total >= 0.6) return;
    if (hasNonNumeric) {
      candidates.push(columnName);
    }
  });
  return candidates;
};

const collectDerivedTableSegments = (
  block: DerivedTableBlock,
  limit = 25,
) => {
  const segments: SegmentOption[] = [];
  const schemaColumns = (block.schema ?? [])
    .filter((column) => column.type === 'category')
    .map((column) => column.name);
  const groupByColumns = block.logic?.groupBy ?? [];
  const columns =
    schemaColumns.length > 0
      ? schemaColumns
      : groupByColumns.length > 0
        ? groupByColumns
        : inferDerivedSegmentColumns(block);
  if (!columns.length) return segments;
  const resolvedColumns = block.resolvedData?.columns ?? block.columns ?? [];
  const resolvedRows = block.resolvedData?.rows ?? block.rows ?? [];
  const columnIndex = new Map(
    resolvedColumns.map((name, index) => [name, index]),
  );
  columns.forEach((columnName) => {
    const index = columnIndex.get(columnName);
    if (typeof index !== 'number') return;
    const values = new Set<string>();
    resolvedRows.forEach((row) => {
      const raw = row[index];
      if (raw === null || raw === undefined) return;
      const normalized = String(raw).trim();
      if (!normalized) return;
      values.add(normalized);
    });
    Array.from(values)
      .slice(0, limit)
      .forEach((value) => {
        segments.push({
          id: `segment:${block.id}:${columnName}:${value}`,
          label: `${columnName}: ${value}`,
          sourceBlockId: block.id,
          sourceTableIds: collectSourceTableIds(block),
          columnName,
          value,
        });
      });
  });
  return segments;
};

const collectDerivedTableTimeRanges = (block: DerivedTableBlock) => {
  const ranges: TimeRangeOption[] = [];
  if (!block.schema?.length) return ranges;
  const resolvedColumns = block.resolvedData?.columns ?? block.columns ?? [];
  const resolvedRows = block.resolvedData?.rows ?? block.rows ?? [];
  const columnIndex = new Map(
    resolvedColumns.map((name, index) => [name, index]),
  );
  block.schema.forEach((column) => {
    if (!isDateType(column.type)) return;
    const index = columnIndex.get(column.name);
    if (typeof index !== 'number') return;
    let minDate: Date | null = null;
    let maxDate: Date | null = null;
    resolvedRows.forEach((row) => {
      const parsed = parseDateValue(row[index]);
      if (!parsed) return;
      if (!minDate || parsed < minDate) minDate = parsed;
      if (!maxDate || parsed > maxDate) maxDate = parsed;
    });
    if (!minDate || !maxDate) return;
    const start = formatDateLabel(minDate);
    const end = formatDateLabel(maxDate);
    ranges.push({
      id: `time:${block.id}:${column.name}:${start}:${end}`,
      label: `${column.name}: ${start} – ${end}`,
      sourceBlockId: block.id,
      sourceTableIds: collectSourceTableIds(block),
      columnName: column.name,
      start,
      end,
    });
  });
  return ranges;
};

const collectNumericDerivedColumnNames = (block: DerivedTableBlock) => {
  const columns = block.resolvedData?.columns ?? block.columns ?? [];
  if (!columns.length) return [];
  const rows = block.resolvedData?.rows ?? block.rows ?? [];
  return columns.filter((columnName, index) => {
    let hasNumber = false;
    let hasNonNumber = false;
    rows.forEach((row) => {
      const value = row?.[index];
      if (value === null || value === undefined) return;
      if (typeof value === 'string' && value.trim() === '') return;
      if (isNumericLike(value)) {
        hasNumber = true;
        return;
      }
      hasNonNumber = true;
    });
    return hasNumber && !hasNonNumber;
  });
};

const collectDerivedMetricColumnNames = (block: DerivedTableBlock) => {
  const schemaColumns = (block.schema ?? [])
    .filter((column) => isNumericType(column.type))
    .map((column) => column.name);
  const numericColumns = collectNumericDerivedColumnNames(block);
  if (schemaColumns.length > 0) {
    const numericSet = new Set(numericColumns);
    const matched = schemaColumns.filter((columnName) => numericSet.has(columnName));
    return matched.length > 0 ? matched : numericColumns;
  }
  return numericColumns;
};

const buildMeasureGroupKey = (value: string) => normalizeLabel(value).toLowerCase();

const collectTimeSliceMeasures = (
  columns: Array<{ name: string; id?: string }>,
  sourceBlockId: string,
  sourceTableIds: string[],
  sourceKind: 'derived_table' | 'spreadsheet',
  sourceLabel: string,
) => {
  const groups = new Map<
    string,
    { label: string; slices: MeasureTimeSlice[] }
  >();
  const usedColumns = new Set<string>();

  columns.forEach((column) => {
    const token = parseTimeToken(column.name);
    if (!token) return;
    const measureLabel = extractMeasureLabel(column.name, token.tokens);
    if (!measureLabel) return;
    const key = buildMeasureGroupKey(measureLabel);
    const entry = groups.get(key) ?? { label: measureLabel, slices: [] };
    entry.slices.push({
      id: `slice:${sourceBlockId}:${column.name}`,
      label: token.label,
      columnName: column.name,
      columnId: column.id,
      order: token.order,
    });
    groups.set(key, entry);
    usedColumns.add(column.name);
  });

  const measures: MeasureOption[] = [];
  groups.forEach((group, key) => {
    if (group.slices.length < 2) return;
    const sorted = [...group.slices].sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label);
    });
    measures.push({
      id: `measure:${sourceKind}:${sourceBlockId}:${normalizeId(key)}`,
      label: group.label,
      sourceKind,
      sourceBlockId,
      sourceTableIds: [...sourceTableIds],
      sourceLabel,
      projectionKind: 'wide',
      timeSlices: sorted,
    });
  });

  return { measures, usedColumns };
};

const collectTimeColumnMeasures = (
  columns: Array<{ name: string; id?: string }>,
  timeColumns: Array<{ name: string; id?: string }>,
  sourceBlockId: string,
  sourceTableIds: string[],
  sourceKind: 'derived_table' | 'spreadsheet',
  sourceLabel: string,
  skipColumns: Set<string>,
) => {
  if (!timeColumns.length) return [];
  const defaultTime = timeColumns.length === 1 ? timeColumns[0] : null;
  return columns
    .filter((column) => !skipColumns.has(column.name))
    .map((column) => ({
      id: `measure:${sourceKind}:${sourceBlockId}:${normalizeId(column.name)}`,
      label: normalizeLabel(column.name),
      sourceKind,
      sourceBlockId,
      sourceTableIds: [...sourceTableIds],
      sourceLabel,
      projectionKind: 'time_column' as const,
      metricColumnName: column.name,
      metricColumnId: column.id,
      timeColumnName: defaultTime?.name,
      timeColumnId: defaultTime?.id,
    }));
};

export const collectAssertionSources = (
  sections: CanvasSection[],
  getTable: (tableId: string) => TableData | null,
) => {
  const metrics: MetricOption[] = [];
  const measures: MeasureOption[] = [];
  const timeRanges: TimeRangeOption[] = [];
  const segments: SegmentOption[] = [];

  sections.forEach((section) => {
    section.blocks.forEach((block) => {
      if (block.type === 'derived_table') {
        const derived = block as DerivedTableBlock;
        const derivedMetricColumns = collectDerivedMetricColumnNames(derived);
        const derivedSourceLabel = derived.title?.trim() || 'Derived table';
        const derivedColumns = derivedMetricColumns.map((name) => ({ name }));
        const derivedTimeColumns = (derived.schema ?? [])
          .filter((column) => isDateType(column.type))
          .map((column) => ({ name: column.name }));
        const derivedSourceIds = collectSourceTableIds(derived);
        const derivedTimeSlices = collectTimeSliceMeasures(
          derivedColumns,
          derived.id,
          derivedSourceIds,
          'derived_table',
          derivedSourceLabel,
        );
        measures.push(...derivedTimeSlices.measures);
        measures.push(
          ...collectTimeColumnMeasures(
            derivedColumns,
            derivedTimeColumns,
            derived.id,
            derivedSourceIds,
            'derived_table',
            derivedSourceLabel,
            derivedTimeSlices.usedColumns,
          ),
        );
        derivedMetricColumns.forEach((columnName) => {
          const metricId = `derived:${derived.id}:${normalizeId(columnName)}`;
          metrics.push({
            id: metricId,
            label: `${columnName} (${derivedSourceLabel})`,
            sourceKind: 'derived_table',
            sourceBlockId: derived.id,
            sourceTableIds: derivedSourceIds,
            columnName,
          });
        });
        timeRanges.push(...collectDerivedTableTimeRanges(derived));
        segments.push(...collectDerivedTableSegments(derived));
      }
      if (block.type === 'spreadsheet') {
        const sheet = block as SpreadsheetViewBlock;
        const table = getTable(sheet.tableId);
        const numericColumns = collectNumericSpreadsheetColumns(table);
        const dateColumns = collectDateSpreadsheetColumns(table);
        const spreadsheetSourceIds = collectSourceTableIds(sheet);
        const spreadsheetLabel = 'Spreadsheet';
        const spreadsheetTimeSlices = collectTimeSliceMeasures(
          numericColumns.map((column) => ({ name: column.name, id: column.id })),
          sheet.id,
          spreadsheetSourceIds,
          'spreadsheet',
          spreadsheetLabel,
        );
        measures.push(...spreadsheetTimeSlices.measures);
        measures.push(
          ...collectTimeColumnMeasures(
            numericColumns.map((column) => ({ name: column.name, id: column.id })),
            dateColumns.map((column) => ({ name: column.name, id: column.id })),
            sheet.id,
            spreadsheetSourceIds,
            'spreadsheet',
            spreadsheetLabel,
            spreadsheetTimeSlices.usedColumns,
          ),
        );
        numericColumns.forEach((column) => {
          const metricId = `table:${sheet.tableId}:${normalizeId(column.id)}`;
          metrics.push({
            id: metricId,
            label: `${column.name} (Spreadsheet)`,
            sourceKind: 'spreadsheet',
            sourceBlockId: sheet.id,
            sourceTableIds: spreadsheetSourceIds,
            columnName: column.name,
            columnId: column.id,
          });
        });
        dateColumns.forEach((column) => {
          let minDate: Date | null = null;
          let maxDate: Date | null = null;
          table?.rowData?.forEach((row) => {
            const parsed = parseDateValue(row.values?.[column.id]);
            if (!parsed) return;
            if (!minDate || parsed < minDate) minDate = parsed;
            if (!maxDate || parsed > maxDate) maxDate = parsed;
          });
          if (!minDate || !maxDate) return;
          const start = formatDateLabel(minDate);
          const end = formatDateLabel(maxDate);
          timeRanges.push({
            id: `time:${sheet.id}:${column.name}:${start}:${end}`,
            label: `${column.name}: ${start} – ${end}`,
            sourceBlockId: sheet.id,
            sourceTableIds: collectSourceTableIds(sheet),
            columnName: column.name,
            columnId: column.id,
            start,
            end,
          });
        });
        collectSegmentSpreadsheetColumns(table).forEach((column) => {
          const values = collectDistinctColumnValues(table, column);
          values.forEach((value) => {
            segments.push({
              id: `segment:${sheet.id}:${column.name}:${value}`,
              label: `${column.name}: ${value}`,
              sourceBlockId: sheet.id,
              sourceTableIds: collectSourceTableIds(sheet),
              columnName: column.name,
              columnId: column.id,
              value,
            });
          });
        });
      }
    });
  });

  return { metrics, measures, timeRanges, segments };
};
