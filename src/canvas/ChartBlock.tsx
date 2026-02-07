import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DEFAULT_DERIVED_TABLE_INTENT } from './blockTypes';
import type { ChartBlock, DerivedTableBlock } from './blockTypes';
import { registerChartBlock, unregisterChartBlock } from './chartRegistry';
import {
  getDerivedTableBlock,
  getDerivedTableBlocks,
  subscribeDerivedTableBlocks,
} from './derivedTableRegistry';
import { useIsDocumentLocked } from '../lockState';

type ChartKind = 'bar' | 'line' | 'pie';

type ResolvedData = DerivedTableBlock['resolvedData'];

type ChartSeries =
  | {
      status: 'ready';
      data: Array<Record<string, string | number>>;
      categoryKey: string;
      metricKeys: string[];
    }
  | { status: 'empty' | 'invalid' };

const CHART_COLORS = ['#2563eb', '#0f766e', '#f59e0b', '#ef4444', '#22c55e'];
const BAR_ANIMATION_MS = 550;
const LINE_ANIMATION_MS = 600;
const PIE_ANIMATION_MS = 550;
const CHART_EASING = 'ease-out';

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
    return Number.isFinite(value)
      ? { kind: 'numeric', value }
      : { kind: 'invalid' };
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

const usePrefersReducedMotion = () => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(media.matches);
    update();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);
  return prefersReducedMotion;
};

const formatDerivedTableLabel = (table: DerivedTableBlock) => {
  const category = table.chartSpec?.categoryKey?.trim();
  const metrics =
    table.chartSpec?.metricKeys?.length
      ? table.chartSpec.metricKeys
      : table.chartSpec?.metricKey
        ? [table.chartSpec.metricKey]
        : [];
  const metricLabel =
    metrics.length > 1
      ? `${metrics[0]} +${metrics.length - 1}`
      : metrics[0];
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

const formatDerivedTableOptionLabel = (table: DerivedTableBlock) => {
  const base = formatDerivedTableLabel(table);
  if (table.isChartable) return base;
  if (base.includes('(Derived)')) {
    return base.replace('(Derived)', '(Derived - Not chartable)');
  }
  return `${base} - Not chartable`;
};

const buildChartSeries = (
  resolvedData: ResolvedData | null,
  chartSpec: DerivedTableBlock['chartSpec'],
): ChartSeries => {
  if (
    !resolvedData ||
    !chartSpec ||
    resolvedData.rows.length === 0 ||
    resolvedData.columns.length === 0
  ) {
    return { status: 'empty' };
  }

  const categoryKey = chartSpec.categoryKey;
  const metricKeys = Array.from(
    new Set(
      (chartSpec.metricKeys?.length ? chartSpec.metricKeys : [chartSpec.metricKey])
        .map((key) => String(key ?? '').trim())
        .filter(Boolean),
    ),
  );
  const categoryIndex = resolvedData.columns.findIndex(
    (column) => String(column ?? '').trim() === categoryKey,
  );
  const metricIndices = metricKeys
    .map((metricKey) => ({
      metricKey,
      index: resolvedData.columns.findIndex(
        (column) => String(column ?? '').trim() === metricKey,
      ),
    }))
    .filter((entry) => entry.index !== -1);

  if (categoryIndex === -1 || metricIndices.length === 0) {
    return { status: 'invalid' };
  }

  const data: Array<Record<string, string | number>> = [];
  resolvedData.rows.forEach((row, rowIndex) => {
    const rawCategory = row?.[categoryIndex];
    const category = isBlank(rawCategory)
      ? `Row ${rowIndex + 1}`
      : String(rawCategory).trim();
    const rowEntry: Record<string, string | number> = {
      [categoryKey]: category,
    };
    let hasNumeric = false;
    metricIndices.forEach(({ metricKey, index }) => {
      const metricCell = parseCell(row?.[index]);
      if (metricCell.kind === 'numeric') {
        rowEntry[metricKey] = metricCell.value;
        hasNumeric = true;
      }
    });
    if (hasNumeric) {
      data.push(rowEntry);
    }
  });

  if (data.length === 0) return { status: 'empty' };

  return {
    status: 'ready',
    data,
    categoryKey,
    metricKeys: metricIndices.map((entry) => entry.metricKey),
  };
};

const useDerivedTables = () => {
  const [, setVersion] = useState(0);
  useEffect(
    () =>
      subscribeDerivedTableBlocks(() => {
        setVersion((prev) => prev + 1);
      }),
    [],
  );
  return {
    tables: getDerivedTableBlocks(),
    getById: getDerivedTableBlock,
  };
};

export const ChartBlockView: React.FC<{
  block: ChartBlock;
  onRequestUpdate?: (
    updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
  ) => void;
}> = ({ block, onRequestUpdate }) => {
  const isLocked = useIsDocumentLocked();
  const { tables, getById } = useDerivedTables();
  const prefersReducedMotion = usePrefersReducedMotion();
  const [selectedTableId, setSelectedTableId] = useState(
    () => block.derivedTableBlockId ?? block.sourceTableId ?? '',
  );
  const [chartKind, setChartKind] = useState<ChartKind>(block.chartType ?? 'bar');
  const [linkedUpdatedAt, setLinkedUpdatedAt] = useState<string | null>(
    block.derivedTableUpdatedAt ?? block.derivedTableVersion ?? null,
  );
  const [allowAnimation, setAllowAnimation] = useState(true);

  const chartSnapshot = useMemo(
    () => ({
      id: block.id,
      chartType: chartKind,
      derivedTableId: selectedTableId,
    }),
    [block.id, chartKind, selectedTableId],
  );

  useEffect(() => {
    registerChartBlock(chartSnapshot);
  }, [chartSnapshot]);

  useEffect(() => {
    return () => {
      unregisterChartBlock(block.id);
    };
  }, [block.id]);

  useEffect(() => {
    const nextId = block.derivedTableBlockId ?? block.sourceTableId ?? '';
    if (nextId) {
      setSelectedTableId(nextId);
    }
  }, [block.derivedTableBlockId, block.sourceTableId]);

  useEffect(() => {
    if (block.chartType) {
      setChartKind(block.chartType);
    }
  }, [block.chartType]);

  useEffect(() => {
    if (!onRequestUpdate || isLocked) return;
    const normalizedTableId = selectedTableId.trim() || undefined;
    const currentTableId = block.derivedTableBlockId?.trim() || undefined;
    const updates: Partial<ChartBlock> = {};
    if (currentTableId !== normalizedTableId) {
      updates.derivedTableBlockId = normalizedTableId;
    }
    if (block.chartType !== chartKind) {
      updates.chartType = chartKind;
    }
    if (Object.keys(updates).length === 0) return;
    onRequestUpdate(updates);
  }, [
    block.chartType,
    block.derivedTableBlockId,
    chartKind,
    isLocked,
    onRequestUpdate,
    selectedTableId,
  ]);

  useEffect(() => {
    const nextUpdatedAt =
      block.derivedTableUpdatedAt ?? block.derivedTableVersion ?? null;
    if (nextUpdatedAt) {
      setLinkedUpdatedAt(nextUpdatedAt);
    }
  }, [block.derivedTableUpdatedAt, block.derivedTableVersion]);

  useEffect(() => {
    if (selectedTableId) return;
    if (tables.length === 1) {
      const only = tables[0];
      setSelectedTableId(only.id);
      setLinkedUpdatedAt(only.generatedAt ?? null);
    }
  }, [selectedTableId, tables]);

  const derivedTable = selectedTableId ? getById(selectedTableId) : null;

  const animationKey = useMemo(
    () => `${selectedTableId || 'unassigned'}:${chartKind}`,
    [selectedTableId, chartKind],
  );

  useEffect(() => {
    setAllowAnimation(true);
  }, [animationKey]);

  useEffect(() => {
    if (!allowAnimation) return;
    if (prefersReducedMotion || typeof window === 'undefined') {
      setAllowAnimation(false);
      return;
    }
    const duration =
      chartKind === 'line'
        ? LINE_ANIMATION_MS
        : chartKind === 'pie'
          ? PIE_ANIMATION_MS
          : BAR_ANIMATION_MS;
    const timer = window.setTimeout(() => {
      setAllowAnimation(false);
    }, duration + 50);
    return () => window.clearTimeout(timer);
  }, [allowAnimation, chartKind, prefersReducedMotion]);

  useEffect(() => {
    if (!derivedTable?.generatedAt) return;
    setLinkedUpdatedAt(derivedTable.generatedAt);
  }, [derivedTable?.generatedAt]);

  const isChartable = Boolean(derivedTable?.isChartable && derivedTable.chartSpec);
  const series = useMemo(() => {
    if (!derivedTable || !isChartable) return null;
    return buildChartSeries(derivedTable.resolvedData ?? null, derivedTable.chartSpec);
  }, [derivedTable, isChartable]);

  const sourceUnavailable = Boolean(selectedTableId && !derivedTable);
  const chartToggleDisabled = Boolean(derivedTable && !derivedTable.isChartable);
  const chartToggleTooltip = chartToggleDisabled
    ? "This summary doesn't contain a single numeric metric suitable for charting."
    : undefined;
  const shouldAnimate = allowAnimation && !prefersReducedMotion;

  const updatedLabel = useMemo(() => {
    if (!linkedUpdatedAt) return null;
    const date = new Date(linkedUpdatedAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString();
  }, [linkedUpdatedAt]);

  const controlsStyle: React.CSSProperties = {
    display: 'grid',
    gap: '8px',
    padding: '0 12px',
  };

  const controlsRowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  };

  const sourceRowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  };

  const labelStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: '#6b7280',
  };

  const selectorStyle: React.CSSProperties = {
    padding: '4px 10px',
    borderRadius: '999px',
    border: '1px solid rgba(15, 23, 42, 0.12)',
    background: 'transparent',
    fontSize: '0.82rem',
    color: '#111827',
  };

  const chartWrapperStyle: React.CSSProperties = {
    width: '100%',
    minHeight: '300px',
    borderRadius: 0,
    border: 'none',
    background: 'transparent',
    padding: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const chartHintStyle: React.CSSProperties = {
    color: '#6b7280',
    fontSize: '0.9rem',
  };

  const updatedStyle: React.CSSProperties = {
    fontSize: '0.85rem',
    color: '#475569',
  };

  const buttonStyle = (active: boolean): React.CSSProperties => ({
    padding: '4px 10px',
    borderRadius: '999px',
    border: '1px solid rgba(15, 23, 42, 0.12)',
    background: active ? '#111827' : 'transparent',
    color: active ? '#ffffff' : '#1f2937',
    fontSize: '0.75rem',
    cursor: 'pointer',
  });

  const renderChartBody = () => {
    if (!selectedTableId) {
      return (
        <div style={chartHintStyle}>Chart placeholder (source: unassigned)</div>
      );
    }
    if (sourceUnavailable) {
      return <div style={chartHintStyle}>Source unavailable</div>;
    }
    if (derivedTable && !derivedTable.isChartable) {
      return (
        <div style={chartHintStyle}>
          This summary can't be visualized as a chart.
        </div>
      );
    }
    if (!series) {
      return <div style={chartHintStyle}>No data to display</div>;
    }
    if (series.status === 'empty') {
      return <div style={chartHintStyle}>No data to display</div>;
    }
    if (series.status === 'invalid') {
      return (
        <div style={chartHintStyle}>
          This summary can't be visualized as a chart.
        </div>
      );
    }

    const primaryMetricKey = series.metricKeys[0];
    if (!primaryMetricKey) {
      return <div style={chartHintStyle}>No data to display</div>;
    }

    if (chartKind === 'pie') {
      const pieData = series.data
        .map((row) => {
          const value = row[primaryMetricKey];
          if (typeof value !== 'number') return null;
          return {
            name: String(row[series.categoryKey]),
            value,
          };
        })
        .filter((entry): entry is { name: string; value: number } => Boolean(entry));

      if (pieData.length === 0) {
        return <div style={chartHintStyle}>No data to display</div>;
      }

      return (
        <ResponsiveContainer width="100%" height={280}>
          <PieChart key={animationKey}>
            <Pie
              data={pieData}
              dataKey="value"
              nameKey="name"
              innerRadius={48}
              outerRadius={92}
              isAnimationActive={shouldAnimate}
              animationDuration={PIE_ANIMATION_MS}
              animationEasing={CHART_EASING}
            >
              {pieData.map((slice, sliceIndex) => (
                <Cell
                  key={`${slice.name}-${sliceIndex}`}
                  fill={CHART_COLORS[sliceIndex % CHART_COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    if (chartKind === 'line') {
      return (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart key={animationKey} data={series.data}>
            <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" />
            <XAxis dataKey={series.categoryKey} />
            <YAxis />
            <Tooltip />
            {series.metricKeys.map((metricKey, metricIndex) => (
              <Line
                key={metricKey}
                type="monotone"
                dataKey={metricKey}
                stroke={CHART_COLORS[metricIndex % CHART_COLORS.length]}
                strokeWidth={2}
                dot={{ r: 3 }}
                isAnimationActive={shouldAnimate}
                animationDuration={LINE_ANIMATION_MS}
                animationEasing={CHART_EASING}
              />
            ))}
            {series.metricKeys.length > 1 && <Legend />}
          </LineChart>
        </ResponsiveContainer>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={280}>
        <BarChart key={animationKey} data={series.data}>
          <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" />
          <XAxis dataKey={series.categoryKey} />
          <YAxis />
          <Tooltip />
          {series.metricKeys.map((metricKey, metricIndex) => (
            <Bar
              key={metricKey}
              dataKey={metricKey}
              fill={CHART_COLORS[metricIndex % CHART_COLORS.length]}
              radius={[4, 4, 0, 0]}
              isAnimationActive={shouldAnimate}
              animationDuration={BAR_ANIMATION_MS}
              animationEasing={CHART_EASING}
            />
          ))}
          {series.metricKeys.length > 1 && <Legend />}
        </BarChart>
      </ResponsiveContainer>
    );
  };

  return (
    <div
      className="canvas-block-placeholder"
      data-derived-table-id={selectedTableId || undefined}
      data-derived-table-updated-at={linkedUpdatedAt || undefined}
    >
      <div style={controlsStyle}>
        <div style={controlsRowStyle}>
          <div style={sourceRowStyle}>
            <span style={labelStyle}>Source</span>
            <select
              value={selectedTableId}
              onChange={(event) => setSelectedTableId(event.target.value)}
              style={selectorStyle}
              disabled={tables.length === 0 || isLocked}
              aria-label="Derived table source"
            >
              <option value="">Unassigned</option>
              {tables.map((table) => (
                <option
                  key={table.id}
                  value={table.id}
                  disabled={!table.isChartable}
                  title={
                    table.isChartable
                      ? undefined
                      : "This summary can't be visualized as a chart."
                  }
                >
                  {formatDerivedTableOptionLabel(table)}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setChartKind('bar')}
            style={buttonStyle(chartKind === 'bar')}
            disabled={chartToggleDisabled || isLocked}
            title={chartToggleTooltip}
          >
            Bar
          </button>
          <button
            type="button"
            onClick={() => setChartKind('line')}
            style={buttonStyle(chartKind === 'line')}
            disabled={chartToggleDisabled || isLocked}
            title={chartToggleTooltip}
          >
            Line
          </button>
          <button
            type="button"
            onClick={() => setChartKind('pie')}
            style={buttonStyle(chartKind === 'pie')}
            disabled={chartToggleDisabled || isLocked}
            title={chartToggleTooltip}
          >
            Pie
          </button>
        </div>
        </div>
        {updatedLabel && derivedTable && (
          <div style={updatedStyle}>Updated {updatedLabel}</div>
        )}
      </div>
      <div style={chartWrapperStyle}>{renderChartBody()}</div>
    </div>
  );
};
