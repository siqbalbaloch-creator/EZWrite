import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { LogicViewPayload } from './TraceabilitySurfaceController';
import type { DerivedTableBlock } from '../../canvas/blockTypes';
import { getDerivedTableBlock } from '../../canvas/derivedTableRegistry';
import { getChartBlock } from '../../canvas/chartRegistry';
import { useAssertionStore } from '../../stores/assertionStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import {
  buildAssertionEvaluationKey,
  buildAssertionScopeKey,
} from '../../Services/assertionEvaluationRegistry';
import type { InsightPayload } from '../../Services/insightService';
import {
  buildChartPayload,
  buildDerivedSummaryPayload,
} from '../../Services/insightAdapters';
import {
  formatBlockReferenceLabel,
  formatTableReferenceLabel,
} from '../../utils/blockDisplay';
import './TraceabilitySurface.css';

interface TraceabilitySurfaceProps {
  model: LogicViewPayload | null;
  onClose: () => void;
}

type EvidenceItem = {
  label: string;
  value: string;
};

type EvidenceModel = {
  measures: EvidenceItem[];
  scope: EvidenceItem[];
  deltas: EvidenceItem[];
  selection: EvidenceItem[];
  timeContext: EvidenceItem[];
};

type ColumnStats = {
  min: number;
  max: number;
  avg: number;
};

const normalizeList = (items: string[]) =>
  items.map((item) => item.trim()).filter(Boolean);

const joinList = (items: string[], fallback = 'None') => {
  const normalized = normalizeList(items);
  return normalized.length ? normalized.join(', ') : fallback;
};

const resolveBlockTitleFromDom = (blockId?: string | null) => {
  if (!blockId || typeof document === 'undefined') return null;
  const node = document.querySelector<HTMLElement>(
    `.qs-block-shell[data-block-id="${blockId}"]`,
  );
  const input = node?.querySelector<HTMLInputElement>('.canvas-block-title-input');
  const title = input?.value?.trim() ?? '';
  return title || null;
};

const formatNumber = (value: number) => {
  if (!Number.isFinite(value)) return '';
  const fixed = value.toFixed(2);
  return fixed.replace(/\.?0+$/, '');
};

const formatSigned = (value: number) => {
  const formatted = formatNumber(Math.abs(value));
  if (!formatted) return '';
  return `${value >= 0 ? '+' : '-'}${formatted}`;
};

const formatSignedPercent = (value: number) => {
  const formatted = formatSigned(value);
  return formatted ? `${formatted}%` : '';
};

const parseNumericValue = (value: unknown) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const normalized = value.replace(/,/g, '').trim();
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const computeNumericStats = (table: DerivedTableBlock) => {
  const columns = table.resolvedData?.columns ?? [];
  const rows = table.resolvedData?.rows ?? [];
  const stats = new Map<string, { min: number; max: number; sum: number; count: number }>();
  rows.forEach((row) => {
    columns.forEach((column, index) => {
      const value = parseNumericValue(row?.[index]);
      if (value === null) return;
      const existing = stats.get(column);
      if (!existing) {
        stats.set(column, { min: value, max: value, sum: value, count: 1 });
        return;
      }
      existing.min = Math.min(existing.min, value);
      existing.max = Math.max(existing.max, value);
      existing.sum += value;
      existing.count += 1;
    });
  });
  const finalized = new Map<string, ColumnStats>();
  stats.forEach((entry, key) => {
    finalized.set(key, {
      min: entry.min,
      max: entry.max,
      avg: entry.sum / entry.count,
    });
  });
  return finalized;
};

const resolveRange = (table: DerivedTableBlock, columnName: string) => {
  const columns = table.resolvedData?.columns ?? [];
  const rows = table.resolvedData?.rows ?? [];
  const index = columns.findIndex(
    (column) => String(column ?? '').trim() === columnName,
  );
  if (index === -1) return null;
  let first: string | null = null;
  let last: string | null = null;
  rows.forEach((row) => {
    const raw = row?.[index];
    const value = String(raw ?? '').trim();
    if (!value) return;
    if (!first) first = value;
    last = value;
  });
  if (!first && !last) return null;
  if (first && last && first !== last) {
    return `${first} to ${last}`;
  }
  return first || last;
};

const buildChartEvidence = (
  payload: Extract<InsightPayload, { kind: 'chart' }>,
  fallbackMetric: string,
  fallbackTime: string,
): EvidenceModel => {
  const points = payload.points ?? [];
  const categories = points.map((point) => String(point.category ?? '').trim()).filter(Boolean);
  const start = points[0];
  const end = points[points.length - 1];
  const minPoint = points.reduce(
    (current, point) => (point.value < current.value ? point : current),
    points[0],
  );
  const maxPoint = points.reduce(
    (current, point) => (point.value > current.value ? point : current),
    points[0],
  );
  const change = end.value - start.value;
  const percentChange =
    start.value !== 0 ? (change / Math.abs(start.value)) * 100 : null;
  const direction =
    change === 0 ? 'Stable' : change > 0 ? 'Increase' : 'Decrease';
  const metricFallback = fallbackMetric.trim();
  const timeFallback = fallbackTime.trim();
  const metricLabel = payload.yLabel?.trim() || metricFallback || 'Measure';
  const axisLabel = payload.xLabel?.trim() || timeFallback || 'Axis';

  return {
    measures: [{ label: 'Measure', value: metricLabel }],
    scope: [
      { label: 'Category axis', value: axisLabel },
      { label: 'Categories', value: joinList(categories) },
    ],
    deltas: [
      { label: `Start (${start.category})`, value: formatNumber(start.value) },
      { label: `End (${end.category})`, value: formatNumber(end.value) },
      { label: 'Change', value: formatSigned(change) },
      ...(percentChange !== null
        ? [{ label: 'Change %', value: formatSignedPercent(percentChange) }]
        : []),
      { label: 'Direction', value: direction },
      { label: `Min (${minPoint.category})`, value: formatNumber(minPoint.value) },
      { label: `Max (${maxPoint.category})`, value: formatNumber(maxPoint.value) },
    ],
    selection: [
      { label: 'Basis', value: 'Chart series' },
      { label: 'Criteria', value: 'None' },
      { label: 'Thresholds', value: 'None' },
    ],
    timeContext: [
      { label: 'Axis', value: axisLabel },
      {
        label: 'Range',
        value: categories.length > 1
          ? `${categories[0]} to ${categories[categories.length - 1]}`
          : categories[0] || String(start.category ?? ''),
      },
      { label: 'Observations', value: String(points.length) },
    ],
  };
};

const buildDerivedEvidence = (
  payload: Extract<InsightPayload, { kind: 'derived_table' }>,
  table: DerivedTableBlock,
  fallbackMetric: string,
  fallbackTime: string,
): EvidenceModel => {
  const metricFallback = fallbackMetric.trim();
  const timeFallback = fallbackTime.trim();
  const rowCount =
    typeof payload.rowCount === 'number'
      ? payload.rowCount
      : table.resolvedData?.rows?.length ?? 0;
  const statsByColumn = computeNumericStats(table);
  const numericColumns = normalizeList(payload.numericColumns ?? []);
  const derivedNumericColumns =
    numericColumns.length > 0 ? numericColumns : Array.from(statsByColumn.keys());
  const categoricalColumns = normalizeList(payload.categoricalColumns ?? []);
  const measures: EvidenceItem[] = [];
  if (derivedNumericColumns.length > 0) {
    measures.push({
      label: derivedNumericColumns.length > 1 ? 'Measures' : 'Measure',
      value: joinList(derivedNumericColumns),
    });
  } else if (metricFallback) {
    measures.push({ label: 'Measure', value: metricFallback });
  } else if (rowCount > 0) {
    measures.push({ label: 'Measure', value: 'Row count' });
  }
  if (payload.sourceLabel) {
    measures.push({ label: 'Source', value: payload.sourceLabel });
  }

  const scope: EvidenceItem[] = [];
  if (categoricalColumns.length > 0) {
    scope.push({
      label: categoricalColumns.length > 1 ? 'Segments' : 'Segment',
      value: joinList(categoricalColumns),
    });
  } else if (table.resolvedData?.columns?.length) {
    scope.push({
      label: 'Fields',
      value: joinList(table.resolvedData.columns.map((column) => String(column ?? ''))),
    });
  }
  scope.push({ label: 'Rows', value: formatNumber(rowCount) });

  const deltas: EvidenceItem[] = [];
  derivedNumericColumns.forEach((column) => {
    const aggregates = payload.aggregates?.[column];
    const stats = statsByColumn.get(column);
    const avg = aggregates?.average ?? stats?.avg;
    const min = aggregates?.min ?? stats?.min;
    const max = aggregates?.max ?? stats?.max;
    if (typeof avg === 'number') {
      deltas.push({ label: `${column} avg`, value: formatNumber(avg) });
    }
    if (typeof min === 'number') {
      deltas.push({ label: `${column} min`, value: formatNumber(min) });
    }
    if (typeof max === 'number') {
      deltas.push({ label: `${column} max`, value: formatNumber(max) });
    }
    if (typeof min === 'number' && typeof max === 'number') {
      const delta = max - min;
      deltas.push({ label: `${column} delta`, value: formatSigned(delta) });
      if (min !== 0) {
        const percent = (delta / Math.abs(min)) * 100;
        deltas.push({ label: `${column} delta %`, value: formatSignedPercent(percent) });
      }
    }
  });
  if (deltas.length === 0) {
    deltas.push({ label: 'Row count', value: formatNumber(rowCount) });
  }

  const selection: EvidenceItem[] = [
    { label: 'Basis', value: payload.intent?.trim() || 'Derived summary' },
    { label: 'Ranking', value: 'None' },
    { label: 'Thresholds', value: 'None' },
  ];

  const timeField =
    table.chartSpec?.categoryKey?.trim() ||
    timeFallback ||
    String(table.resolvedData?.columns?.[0] ?? '').trim();
  const range = timeField ? resolveRange(table, timeField) : null;
  const timeContext: EvidenceItem[] = [
    { label: 'Field', value: timeField || 'None' },
  ];
  if (range) {
    timeContext.push({ label: 'Range', value: range });
  }
  timeContext.push({ label: 'Observations', value: formatNumber(rowCount) });

  return {
    measures,
    scope,
    deltas,
    selection,
    timeContext,
  };
};

const buildInsightEvidence = (
  handle: Extract<LogicViewPayload, { kind: 'insight' }>['handle'],
): EvidenceModel | null => {
  const sourceIds = handle.sourceBlockIds ?? [];
  const chart = sourceIds
    .map((id) => getChartBlock(id))
    .find((entry) => Boolean(entry));
  if (chart) {
    const table = getDerivedTableBlock(chart.derivedTableId);
    const payload = table ? buildChartPayload(chart, table) : null;
    return payload
      ? buildChartEvidence(payload, handle.metricName, handle.timeWindow)
      : null;
  }
  const derived = sourceIds
    .map((id) => getDerivedTableBlock(id))
    .find((entry) => Boolean(entry));
  if (!derived) return null;
  const payload = buildDerivedSummaryPayload(derived);
  return payload
    ? buildDerivedEvidence(payload, derived, handle.metricName, handle.timeWindow)
    : null;
};

const formatSnapshot = (value?: string | null) => {
  if (!value) return 'Snapshot unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const formatLabelValue = (value?: string | null, fallback = 'Not available') => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
};

const formatTitleCase = (value?: string | null, fallback = 'Not specified') => {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
};

const parseObservedChange = (actual?: string | null) => {
  if (!actual) return null;
  const match = actual.match(/Observed change:\s*(.+?)\s*->\s*(.+?)(?:\s*\(|$)/i);
  if (!match) return null;
  const windowMatch = actual.match(/\(([^)]+)\)\s*$/);
  return {
    startValue: match[1]?.trim() ?? '',
    endValue: match[2]?.trim() ?? '',
    windowLabel: windowMatch?.[1]?.trim() ?? '',
  };
};

const parseObservedValue = (actual?: string | null) => {
  if (!actual) return null;
  const match = actual.match(/Observed value:\s*([^\(]+)/i);
  return match?.[1]?.trim() ?? null;
};

const buildSourceItems = (ids: string[]) => {
  const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return [{ label: 'Source blocks', value: 'None' }];
  }
  return uniqueIds.map((id) => {
    const chart = getChartBlock(id);
    if (chart) {
      const displayLabel = formatBlockReferenceLabel({
        title: resolveBlockTitleFromDom(id),
        type: 'chart',
        blockId: id,
      });
      return {
        label: 'Chart',
        value: `${displayLabel} - Snapshot: ${formatSnapshot(
          chart.derivedTableUpdatedAt,
        )}`,
      };
    }
    const derived = getDerivedTableBlock(id);
    if (derived) {
      const displayLabel = formatBlockReferenceLabel({
        title: derived.title?.trim() || resolveBlockTitleFromDom(id),
        type: 'derived_table',
        blockId: id,
        createdAt: derived.generatedAt,
      });
      return {
        label: 'Derived table',
        value: `${displayLabel} - Snapshot: ${formatSnapshot(derived.generatedAt)}`,
      };
    }
    const displayLabel = formatBlockReferenceLabel({
      title: resolveBlockTitleFromDom(id),
      type: 'block',
      blockId: id,
    });
    return {
      label: 'Block',
      value: `${displayLabel} - Snapshot: unavailable`,
    };
  });
};

const renderSection = (title: string, items: EvidenceItem[]) => {
  if (items.length === 0) return null;
  return (
    <section className="traceability-section">
      <div className="traceability-section-title">{title}</div>
      <div className="traceability-grid">
        {items.map((item, index) => (
          <React.Fragment key={`${title}-${item.label}-${index}`}>
            <span className="traceability-label">{item.label}</span>
            <span className="traceability-value">{item.value}</span>
          </React.Fragment>
        ))}
      </div>
    </section>
  );
};

export const TraceabilitySurface: React.FC<TraceabilitySurfaceProps> = ({
  model,
  onClose,
}) => {
  if (!model) return null;

  const assertion = useAssertionStore(
    (state) =>
      model.kind === 'assertion'
        ? state.getAssertion(model.assertionId)
        : null,
  );
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const getTable = useDataStoreStore((state) => state.getTable);

  const insightEvidence = useMemo(
    () => (model.kind === 'insight' ? buildInsightEvidence(model.handle) : null),
    [model],
  );

  const derivedBlock =
    model.kind === 'derived_table' ? getDerivedTableBlock(model.blockId) : null;

  const viewModel = useMemo(() => {
    if (model.kind === 'insight' && insightEvidence) {
      return {
        title: model.title || 'Insight',
        sections: [
          { title: 'Predicate / Rule', items: insightEvidence.selection },
          {
            title: 'Variables',
            items: [...insightEvidence.measures, ...insightEvidence.scope],
          },
          {
            title: 'Sources',
            items: buildSourceItems(model.handle.sourceBlockIds ?? []),
          },
          {
            title: 'Aggregation',
            items: [{ label: 'Aggregation', value: 'None specified' }],
          },
          { title: 'Time window', items: insightEvidence.timeContext },
          {
            title: 'Rounding / Tolerances',
            items: [{ label: 'Rounding', value: 'None' }],
          },
          { title: 'Observed values', items: insightEvidence.deltas },
        ],
      };
    }
    if (model.kind === 'derived_table' && derivedBlock) {
      const logic = derivedBlock.logic ?? {
        selectedColumns: [],
        filters: [],
        groupBy: [],
        aggregations: [],
        renames: {},
        sortBy: [],
      };
      const aggregationItems: EvidenceItem[] = [];
      if (logic.aggregations.length > 0) {
        aggregationItems.push({
          label: 'Aggregations',
          value: logic.aggregations
            .map(
              (aggregation) =>
                `${aggregation.op.toUpperCase()}(${aggregation.column})${
                  aggregation.alias ? ` as ${aggregation.alias}` : ''
                }`,
            )
            .join(', '),
        });
      } else {
        aggregationItems.push({ label: 'Aggregations', value: 'None' });
      }
      const filterText = logic.filters.length
        ? logic.filters
            .map((filter) => {
              const parts = [`${filter.column} ${filter.operator.replace('_', ' ')}`];
              if (filter.value) {
                parts.push(filter.value);
              }
              return parts.join(' ');
            })
            .join('; ')
        : 'None';
      const groupByText = logic.groupBy.length ? logic.groupBy.join(', ') : 'None';
      const sortText = logic.sortBy.length
        ? logic.sortBy.map((sort) => `${sort.column} ${sort.direction}`).join(', ')
        : 'None';
      const renameText = Object.keys(logic.renames).length
        ? Object.entries(logic.renames)
            .map(([from, to]) => `${from} to ${to}`)
            .join('; ')
        : 'None';
      aggregationItems.push(
        { label: 'Filters', value: filterText },
        { label: 'Group by', value: groupByText },
        { label: 'Sort', value: sortText },
        { label: 'Renames', value: renameText },
      );
      const variables: EvidenceItem[] = [
        {
          label: 'Columns',
          value: derivedBlock.resolvedData?.columns?.join(', ') || 'None',
        },
        {
          label: 'Row count',
          value: String(derivedBlock.resolvedData?.rows?.length ?? 0),
        },
      ];
      const sources = derivedBlock.sources?.length
        ? derivedBlock.sources.map((source) => ({
            label: 'Source',
            value: `${formatBlockReferenceLabel({
              title: source.label,
              type: source.type === 'spreadsheet' ? 'spreadsheet' : 'source',
              blockId: source.blockId ?? null,
              createdAt: derivedBlock.generatedAt,
            })} - Snapshot: ${formatSnapshot(derivedBlock.generatedAt)}`,
          }))
        : [
            {
              label: 'Source',
              value: `${formatBlockReferenceLabel({
                title: resolveBlockTitleFromDom(derivedBlock.sourceBlockId),
                type: 'spreadsheet',
                blockId: derivedBlock.sourceBlockId,
                createdAt: derivedBlock.generatedAt,
              })} - Snapshot: ${formatSnapshot(derivedBlock.generatedAt)}`,
            },
          ];
      if (derivedBlock.sourceRange) {
        sources.push({
          label: 'Source range',
          value: derivedBlock.sourceRange,
        });
      }
      return {
        title: derivedBlock.title?.trim() || 'Derived table',
        sections: [
          {
            title: 'Predicate / Rule',
            items: [
              {
                label: 'Intent',
                value: derivedBlock.lastRegeneratedIntent || derivedBlock.originalIntent,
              },
            ],
          },
          { title: 'Variables', items: variables },
          { title: 'Sources', items: sources },
          { title: 'Aggregation', items: aggregationItems },
          { title: 'Time window', items: [{ label: 'Time window', value: 'Not specified' }] },
          {
            title: 'Rounding / Tolerances',
            items: [{ label: 'Rounding', value: 'None' }],
          },
        ],
      };
    }
    if (model.kind === 'assertion' && assertion) {
      const scopeKey = buildAssertionScopeKey({
        metricId: assertion.metricId,
        scope: assertion.scope,
        projection: assertion.projection,
      });
      const evaluation =
        evaluationResults.get(buildAssertionEvaluationKey(assertion.id, scopeKey)) ?? null;
      const observation = parseObservedChange(evaluation?.actual ?? null);
      const observedValue = parseObservedValue(evaluation?.actual ?? null);
      const projectionSlices = assertion.projection?.timeSlices ?? [];
      const sortedSlices = projectionSlices.length
        ? [...projectionSlices].sort((a, b) => a.order - b.order)
        : [];
      const comparisonWindow =
        formatLabelValue(observation?.windowLabel, '') ||
        (sortedSlices.length >= 2
          ? `${sortedSlices[0].label} -> ${sortedSlices[sortedSlices.length - 1].label}`
          : '') ||
        formatLabelValue(assertion.scope.timeRangeLabel, 'Not specified');

      const grammarItems: EvidenceItem[] = [
        { label: 'Assertion type', value: formatTitleCase(assertion.type) },
        {
          label: assertion.type === 'directional' ? 'Measure' : 'Metric',
          value: formatLabelValue(assertion.metricLabel, 'Metric'),
        },
        {
          label: 'Scope',
          value: formatLabelValue(assertion.scope.segmentLabel, 'All entities'),
        },
        {
          label: 'Time interpretation',
          value: formatLabelValue(
            assertion.interpretation?.label ?? assertion.scope.timeRangeLabel,
            'Not specified',
          ),
        },
      ];

      const directionalRuleItems: EvidenceItem[] = [
        {
          label: 'Expected direction',
          value:
            assertion.type === 'directional'
              ? formatTitleCase(assertion.polarity)
              : 'Not applicable',
        },
        { label: 'Comparison window', value: comparisonWindow },
        {
          label: 'Sign check',
          value: formatLabelValue(evaluation?.expected, 'Not available'),
        },
      ];

      const observedItems: EvidenceItem[] = [
        {
          label: 'Start value',
          value: formatLabelValue(observation?.startValue),
        },
        {
          label: 'End value',
          value: formatLabelValue(observation?.endValue ?? observedValue),
        },
        { label: 'Absolute change', value: 'Not available' },
        { label: 'Percentage change', value: 'Not available' },
      ];

      const evaluationStatus =
        evaluation?.status === 'valid'
          ? 'Valid'
          : evaluation?.status === 'contradicted'
            ? 'Contradicted'
            : 'Needs review';
      const evaluationItems: EvidenceItem[] = [
        { label: 'Result', value: evaluationStatus },
        {
          label: 'Reason',
          value: formatLabelValue(evaluation?.explanation, 'Evaluation unavailable.'),
        },
      ];

      const sources = assertion.sourceTableIds?.length
        ? assertion.sourceTableIds.map((id) => {
            const table = getTable(id);
            return {
              label: 'Source table',
              value: `${formatTableReferenceLabel({
                name: table?.name,
                tableId: id,
                createdAt: table?.createdAt ?? null,
              })} - Snapshot: ${formatSnapshot(
                new Date(assertion.updatedAt).toISOString(),
              )}`,
            };
          })
        : [
            {
              label: 'Text block',
              value: `${formatBlockReferenceLabel({
                title: resolveBlockTitleFromDom(assertion.textBlockId),
                type: 'text',
                blockId: assertion.textBlockId,
              })} - Snapshot: ${formatSnapshot(new Date(assertion.updatedAt).toISOString())}`,
            },
          ];
      return {
        title: assertion.statement || 'Assertion',
        sections: [
          { title: 'Assertion grammar', items: grammarItems },
          { title: 'Directional rule', items: directionalRuleItems },
          { title: 'Observed values', items: observedItems },
          { title: 'Evaluation result', items: evaluationItems },
          { title: 'Sources', items: sources },
        ],
      };
    }
    return null;
  }, [assertion, derivedBlock, getTable, insightEvidence, model]);

  if (!viewModel) return null;

  return (
    <aside className="traceability-surface" aria-label="Logic view">
      <header className="traceability-surface-header">
        <div className="traceability-surface-heading">
          <span className="traceability-surface-title">Logic view</span>
          <span className="traceability-surface-subtitle">{viewModel.title}</span>
        </div>
        <button
          type="button"
          className="traceability-surface-close"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </header>
      <div className="traceability-surface-body">
        {viewModel.sections.map((section, index) => (
          <React.Fragment key={`traceability-${section.title}-${index}`}>
            {renderSection(section.title, section.items)}
          </React.Fragment>
        ))}
      </div>
    </aside>
  );
};
