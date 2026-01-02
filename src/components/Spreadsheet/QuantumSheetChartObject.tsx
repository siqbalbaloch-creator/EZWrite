import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  ComposedChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Settings, X } from 'lucide-react';
import { getCellId, parseCellId, useSpreadsheetStore } from '../../stores/spreadsheetStore';
import './QuantumSheetChartOverlay.css';
import type { ChartData } from '../../models/dataStore';

export interface SheetChartPlacement {
  id: string;
  chartId: string;
  range: string;
  title: string;
  kind: 'bar' | 'line';
  x: number;
  y: number;
  w: number;
  h: number;
}

const isNumeric = (value: any) => {
  if (value === null || value === undefined || value === '') return false;
  const num = typeof value === 'number' ? value : parseFloat(String(value));
  return !Number.isNaN(num) && Number.isFinite(num);
};

const toNumberOrNull = (value: any) => {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isNaN(num) ? null : num;
};

const isEmptyCell = (value: any) => value === null || value === undefined || String(value).trim() === '';

const looksLikeDate = (text: string) => {
  const t = text.trim();
  if (!t) return false;
  // Avoid JS Date quirks: `new Date("35")` is treated as a valid date by some engines.
  if (/^[+-]?\d+(\.\d+)?$/.test(t)) return false;
  // Month abbreviations by themselves should be treated as categorical labels, not dates.
  if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)$/i.test(t)) return false;

  const iso = /^\d{4}-\d{1,2}-\d{1,2}$/;
  const ymdSlash = /^\d{4}\/\d{1,2}\/\d{1,2}$/;
  const dmy = /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/;
  const monthName = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(tember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i;
  const monthNameWithYear = new RegExp(`${monthName.source}\\s+\\d{4}$`, 'i');
  const monthNameWithDayYear = new RegExp(`${monthName.source}\\s+\\d{1,2}(,?\\s+\\d{2,4})?$`, 'i');

  if (iso.test(t) || ymdSlash.test(t) || dmy.test(t) || monthNameWithYear.test(t) || monthNameWithDayYear.test(t)) {
    return true;
  }

  // Final fallback: parse, but require that the string has separators or letters (otherwise numeric strings slip through).
  if (!/[a-zA-Z]/.test(t) && !/[\/\-\.]/.test(t)) return false;
  const parsed = Date.parse(t);
  return !Number.isNaN(parsed);
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

interface QuantumSheetChartObjectProps {
  placement: SheetChartPlacement;
  isSelected: boolean;
  onChange: (next: SheetChartPlacement) => void;
  onCommit: (next: SheetChartPlacement) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  chartConfig?: ChartData['config'];
  onUpdateChart?: (chartId: string, updates: Partial<ChartData>) => void;
}

export const QuantumSheetChartObject: React.FC<QuantumSheetChartObjectProps> = ({
  placement,
  isSelected,
  onChange,
  onCommit,
  onSelect,
  onDelete,
  chartConfig,
  onUpdateChart,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; w: number; h: number } | null>(null);
  const latestPlacementRef = useRef(placement);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    latestPlacementRef.current = placement;
  }, [placement]);

  useEffect(() => {
    if (!isSelected) setShowSettings(false);
  }, [isSelected]);

  const { getCell } = useSpreadsheetStore();
  const dataVersion = useSpreadsheetStore((s) => s.dataVersion);

  const selectionBounds = useMemo(() => {
    const [start, end] = placement.range.split(':');
    const s = parseCellId(start);
    const e = parseCellId(end || start);
    return {
      minRow: Math.min(s.row, e.row),
      maxRow: Math.max(s.row, e.row),
      minCol: Math.min(s.col, e.col),
      maxCol: Math.max(s.col, e.col),
    };
  }, [placement.range]);

  const { data, seriesKeys, xKeyLabel, suggestedKind } = useMemo(() => {
    const rowCount = selectionBounds.maxRow - selectionBounds.minRow + 1;
    const colCount = selectionBounds.maxCol - selectionBounds.minCol + 1;

    const read = (r: number, c: number) => {
      const id = getCellId(r, c);
      const cell = getCell(id);
      return cell?.value ?? '';
    };

    const grid: any[][] = [];
    for (let r = selectionBounds.minRow; r <= selectionBounds.maxRow; r++) {
      const rowVals: any[] = [];
      for (let c = selectionBounds.minCol; c <= selectionBounds.maxCol; c++) {
        rowVals.push(read(r, c));
      }
      grid.push(rowVals);
    }

    // Detect header row (Excel-like).
    let hasHeader = false;
    if (rowCount > 1) {
      const firstRow = grid[0];
      const rest = grid.slice(1);

      const firstNonEmpty = firstRow.filter((v) => !isEmptyCell(v)).length;
      const restNonEmpty = rest.flat().filter((v) => !isEmptyCell(v)).length;

      const headerIndicators = new Array(colCount).fill(false).map((_, colIdx) => {
        const firstVal = firstRow[colIdx];
        const below = rest.map((r) => r[colIdx]).filter((v) => !isEmptyCell(v));

        if (below.length === 0) return false;

        const firstText = String(firstVal ?? '').trim();
        const firstIsNum = isNumeric(firstVal);
        const belowNumericRatio = below.length ? below.filter(isNumeric).length / below.length : 0;

        // Strong numeric indicator: header cell is text, below values are numeric.
        if (!firstIsNum && firstText && belowNumericRatio >= 0.6) return true;

        // Categorical-only: header labels tend to be longer than the values below.
        const firstHasLetters = /[A-Za-z]/.test(firstText);
        const firstLen = firstText.length;
        const belowStrings = below
          .map((v) => String(v))
          .map((s) => s.trim())
          .filter((s) => /[A-Za-z]/.test(s));

        if (!firstHasLetters || firstLen < 2 || belowStrings.length === 0) return false;

        const avgBelowLen = belowStrings.reduce((acc, s) => acc + s.length, 0) / belowStrings.length;
        return avgBelowLen > 0 && firstLen >= avgBelowLen * 1.3 + 2;
      });

      const indicatorsCount = headerIndicators.filter(Boolean).length;
      hasHeader = firstNonEmpty >= Math.min(2, colCount) && restNonEmpty > 0 && indicatorsCount >= 1;
    }

    const dataRows = hasHeader ? grid.slice(1) : grid;

    // Choose X column: prefer date-like or mostly non-numeric with high uniqueness.
    const colStats = new Array(colCount).fill(null).map((_, idx) => {
      const values = dataRows.map((r) => r[idx]).filter((v) => v !== null && v !== undefined);
      const asStrings = values.map((v) => String(v));
      const numericCount = values.filter(isNumeric).length;
      const dateLikeCount = asStrings.filter(looksLikeDate).length;
      const uniqueCount = new Set(asStrings.filter((s) => s.trim() !== '')).size;
      return {
        idx,
        numericRatio: values.length ? numericCount / values.length : 0,
        dateLikeRatio: asStrings.length ? dateLikeCount / asStrings.length : 0,
        uniqueCount,
      };
    });

    const dateCol = colStats
      .filter((s) => s.dateLikeRatio >= 0.6 && s.uniqueCount >= Math.min(3, dataRows.length))
      .sort((a, b) => b.dateLikeRatio - a.dateLikeRatio)[0];

    const categoricalCol = colStats
      .filter((s) => s.numericRatio <= 0.2 && s.uniqueCount >= Math.min(3, dataRows.length))
      .sort((a, b) => b.uniqueCount - a.uniqueCount)[0];

    const xCol = (dateCol ?? categoricalCol)?.idx ?? 0;

    // Series = numeric columns excluding X column.
    const seriesCols = colStats.filter((s) => s.idx !== xCol && s.numericRatio >= 0.6).map((s) => s.idx);
    const effectiveSeriesCols = seriesCols.length
      ? seriesCols
      : colStats
          .filter((s) => s.idx !== xCol)
          .map((s) => s.idx)
          .slice(0, 1);

    const labelForCol = (colIdx: number) => {
      if (hasHeader) return String(grid[0][colIdx] || `Series ${colIdx + 1}`);
      return colIdx === xCol ? 'Category' : `Series ${colIdx + 1}`;
    };

    const xLabel = hasHeader ? String(grid[0][xCol] || 'Category') : 'Category';

    // If there is no numeric series, fall back to Excel-like frequency chart (Count of Category).
    // Example: grades (A/B/C) -> bar chart counts.
    if (seriesCols.length === 0) {
      const categoricalCandidates = colStats
        .filter((s) => s.numericRatio <= 0.2)
        .map((s) => ({
          ...s,
          nonEmptyCount: dataRows.map((r) => r[s.idx]).filter((v) => !isEmptyCell(v)).length,
        }))
        .filter((s) => s.nonEmptyCount > 0);

      const chosenCategoryCol =
        categoricalCandidates.sort((a, b) => a.uniqueCount - b.uniqueCount)[0]?.idx ??
        categoricalCandidates[0]?.idx ??
        xCol;

      const categoryLabel = hasHeader ? String(grid[0][chosenCategoryCol] || 'Category') : 'Category';
      const countLabel = `Count of ${categoryLabel}`;

      const counts = new Map<string, number>();
      dataRows.forEach((r) => {
        const raw = r[chosenCategoryCol];
        if (isEmptyCell(raw)) return;
        const key = String(raw).trim();
        counts.set(key, (counts.get(key) || 0) + 1);
      });

      const rows: any[] = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([category, count]) => ({ [categoryLabel]: category, [countLabel]: count }));

      return { data: rows, seriesKeys: [countLabel], xKeyLabel: categoryLabel, suggestedKind: 'bar' as const };
    }

    const seriesNames = effectiveSeriesCols.map((c) => labelForCol(c));

    const rows: any[] = [];
    for (let r = 0; r < dataRows.length; r++) {
      const rowVals = dataRows[r];
      const categoryRaw = rowVals[xCol];
      const rowObj: any = { [xLabel]: categoryRaw === '' ? `${r + 1}` : String(categoryRaw) };
      effectiveSeriesCols.forEach((c, i) => {
        rowObj[seriesNames[i]] = toNumberOrNull(rowVals[c]);
      });
      rows.push(rowObj);
    }

    const firstX = rows[0]?.[xLabel] ? String(rows[0][xLabel]) : '';
    const kind = looksLikeDate(firstX) ? 'line' : 'bar';

    return { data: rows, seriesKeys: seriesNames, xKeyLabel: xLabel, suggestedKind: kind as 'bar' | 'line' };
  }, [getCell, selectionBounds.maxCol, selectionBounds.maxRow, selectionBounds.minCol, selectionBounds.minRow, dataVersion]);

  const effectiveConfig = useMemo(() => {
    return {
      title: chartConfig?.title ?? placement.title,
      xAxisLabel: chartConfig?.xAxisLabel ?? '',
      yAxisLabel: chartConfig?.yAxisLabel ?? '',
      legend: chartConfig?.legend ?? true,
      grid: chartConfig?.grid ?? true,
      trendline: chartConfig?.trendline ?? false,
      colors: chartConfig?.colors,
    };
  }, [chartConfig, placement.title]);

  const trendKey = '__trend';
  const dataWithTrend = useMemo(() => {
    if (!effectiveConfig.trendline) return data;
    if (!data || data.length < 2) return data;
    const seriesKey = seriesKeys[0];
    if (!seriesKey) return data;

    const ys = data
      .map((row) => (row as any)?.[seriesKey])
      .map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null))
      .filter((v): v is number => v !== null);
    if (ys.length < 2) return data;

    // Simple linear regression over point index (Excel-like trendline for categorical X).
    let n = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumXY = 0;

    data.forEach((row, idx) => {
      const y = (row as any)?.[seriesKey];
      if (typeof y !== 'number' || !Number.isFinite(y)) return;
      const x = idx + 1;
      n += 1;
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumXY += x * y;
    });

    if (n < 2) return data;
    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return data;
    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;

    return data.map((row, idx) => {
      const x = idx + 1;
      return { ...(row as any), [trendKey]: intercept + slope * x };
    });
  }, [data, effectiveConfig.trendline, seriesKeys]);

  useEffect(() => {
    if (placement.kind !== suggestedKind) return;
    // keep as is
  }, [placement.kind, suggestedKind]);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { startX: e.clientX, startY: e.clientY, x: latestPlacementRef.current.x, y: latestPlacementRef.current.y };

    const onMove = (ev: MouseEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const next = {
        ...latestPlacementRef.current,
        x: cur.x + (ev.clientX - cur.startX),
        y: cur.y + (ev.clientY - cur.startY),
      };
      latestPlacementRef.current = next;
      onChange(next);
    };

    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      onCommit(latestPlacementRef.current);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = { startX: e.clientX, startY: e.clientY, w: latestPlacementRef.current.w, h: latestPlacementRef.current.h };

    const onMove = (ev: MouseEvent) => {
      const cur = resizeRef.current;
      if (!cur) return;
      const next = {
        ...latestPlacementRef.current,
        w: clamp(cur.w + (ev.clientX - cur.startX), 260, 900),
        h: clamp(cur.h + (ev.clientY - cur.startY), 220, 700),
      };
      latestPlacementRef.current = next;
      onChange(next);
    };

    const onUp = () => {
      resizeRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      onCommit(latestPlacementRef.current);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={containerRef}
      className={`qs-chart-overlay ${isSelected ? 'qs-chart-selected' : 'qs-chart-embedded'}`}
      style={{
        left: placement.x,
        top: placement.y,
        width: placement.w,
        height: placement.h,
        right: 'auto',
        bottom: 'auto',
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        onSelect(placement.id);
      }}
    >
      {!isSelected && <div className="qs-chart-embedded-title">{placement.title}</div>}

      {isSelected && (
        <div
          className="qs-chart-header"
          onMouseDown={(e) => {
            startDrag(e);
          }}
          style={{ cursor: 'move', userSelect: 'none' }}
        >
          <input
            className="qs-chart-title"
            value={placement.title}
            onChange={(e) => {
              const nextTitle = e.target.value;
              onChange({ ...placement, title: nextTitle });
              onUpdateChart?.(placement.chartId, {
                name: nextTitle,
                config: { ...(chartConfig || {}), title: nextTitle },
              });
            }}
            style={{
              border: 'none',
              background: 'transparent',
              outline: 'none',
              width: '100%',
            }}
          />
          <div className="qs-chart-controls" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qs-chart-icon-btn"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Chart settings"
              title="Chart settings"
            >
              <Settings size={16} />
            </button>
            <button
              type="button"
              className={`qs-chart-kind ${placement.kind === 'bar' ? 'active' : ''}`}
              onClick={() => {
                onChange({ ...placement, kind: 'bar' });
                onUpdateChart?.(placement.chartId, { type: 'bar' });
              }}
            >
              Bar
            </button>
            <button
              type="button"
              className={`qs-chart-kind ${placement.kind === 'line' ? 'active' : ''}`}
              onClick={() => {
                onChange({ ...placement, kind: 'line' });
                onUpdateChart?.(placement.chartId, { type: 'line' });
              }}
            >
              Line
            </button>
            <button
              type="button"
              className="qs-chart-close"
              onClick={() => onDelete(placement.id)}
              aria-label="Delete chart"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {isSelected && showSettings && (
        <div className="qs-chart-settings" onMouseDown={(e) => e.stopPropagation()}>
          <div className="qs-chart-settings-row">
            <label className="qs-chart-settings-label">X label</label>
            <input
              className="qs-chart-settings-input"
              value={effectiveConfig.xAxisLabel}
              onChange={(e) =>
                onUpdateChart?.(placement.chartId, {
                  config: { ...(chartConfig || {}), xAxisLabel: e.target.value },
                })
              }
              placeholder="(optional)"
            />
          </div>
          <div className="qs-chart-settings-row">
            <label className="qs-chart-settings-label">Y label</label>
            <input
              className="qs-chart-settings-input"
              value={effectiveConfig.yAxisLabel}
              onChange={(e) =>
                onUpdateChart?.(placement.chartId, {
                  config: { ...(chartConfig || {}), yAxisLabel: e.target.value },
                })
              }
              placeholder="(optional)"
            />
          </div>
          <div className="qs-chart-settings-row qs-chart-settings-toggles">
            <label className="qs-chart-settings-toggle">
              <input
                type="checkbox"
                checked={!!effectiveConfig.grid}
                onChange={(e) =>
                  onUpdateChart?.(placement.chartId, {
                    config: { ...(chartConfig || {}), grid: e.target.checked },
                  })
                }
              />
              Grid
            </label>
            <label className="qs-chart-settings-toggle">
              <input
                type="checkbox"
                checked={!!effectiveConfig.trendline}
                onChange={(e) =>
                  onUpdateChart?.(placement.chartId, {
                    config: { ...(chartConfig || {}), trendline: e.target.checked },
                  })
                }
              />
              Trend line
            </label>
          </div>
        </div>
      )}

      <div className="qs-chart-body">
        {data.length === 0 || seriesKeys.length === 0 ? (
          <div className="qs-chart-empty">No numeric data found in the selected range.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {placement.kind === 'bar' ? (
              effectiveConfig.trendline ? (
                <ComposedChart data={dataWithTrend}>
                  {effectiveConfig.grid && <CartesianGrid strokeDasharray="3 3" />}
                  <XAxis
                    dataKey={xKeyLabel}
                    label={
                      effectiveConfig.xAxisLabel
                        ? { value: effectiveConfig.xAxisLabel, position: 'insideBottom', offset: -6 }
                        : undefined
                    }
                  />
                  <YAxis
                    label={
                      effectiveConfig.yAxisLabel
                        ? { value: effectiveConfig.yAxisLabel, angle: -90, position: 'insideLeft' }
                        : undefined
                    }
                  />
                  <Tooltip />
                  {effectiveConfig.legend && <Legend />}
                  {seriesKeys.map((key, idx) => (
                    <Bar key={key} dataKey={key} fill={['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c'][idx % 5]} />
                  ))}
                  <Line type="monotone" dataKey={trendKey} stroke="#111827" strokeWidth={2} dot={false} />
                </ComposedChart>
              ) : (
                <BarChart data={data}>
                  {effectiveConfig.grid && <CartesianGrid strokeDasharray="3 3" />}
                  <XAxis
                    dataKey={xKeyLabel}
                    label={
                      effectiveConfig.xAxisLabel
                        ? { value: effectiveConfig.xAxisLabel, position: 'insideBottom', offset: -6 }
                        : undefined
                    }
                  />
                  <YAxis
                    label={
                      effectiveConfig.yAxisLabel
                        ? { value: effectiveConfig.yAxisLabel, angle: -90, position: 'insideLeft' }
                        : undefined
                    }
                  />
                  <Tooltip />
                  {effectiveConfig.legend && <Legend />}
                  {seriesKeys.map((key, idx) => (
                    <Bar key={key} dataKey={key} fill={['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c'][idx % 5]} />
                  ))}
                </BarChart>
              )
            ) : (
              <LineChart data={dataWithTrend}>
                {effectiveConfig.grid && <CartesianGrid strokeDasharray="3 3" />}
                <XAxis
                  dataKey={xKeyLabel}
                  label={
                    effectiveConfig.xAxisLabel
                      ? { value: effectiveConfig.xAxisLabel, position: 'insideBottom', offset: -6 }
                      : undefined
                  }
                />
                <YAxis
                  label={
                    effectiveConfig.yAxisLabel
                      ? { value: effectiveConfig.yAxisLabel, angle: -90, position: 'insideLeft' }
                      : undefined
                  }
                />
                <Tooltip />
                {effectiveConfig.legend && <Legend />}
                {seriesKeys.map((key, idx) => (
                  <Line
                    key={key}
                    dataKey={key}
                    type="monotone"
                    stroke={['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c'][idx % 5]}
                    strokeWidth={2}
                    dot={false}
                  />
                ))}
                {effectiveConfig.trendline && (
                  <Line dataKey={trendKey} type="monotone" stroke="#111827" strokeWidth={2} dot={false} />
                )}
              </LineChart>
            )}
          </ResponsiveContainer>
        )}
      </div>

      {isSelected && (
        <div
          onMouseDown={startResize}
          style={{
            position: 'absolute',
            right: 2,
            bottom: 2,
            width: 14,
            height: 14,
            cursor: 'nwse-resize',
            borderRight: '2px solid rgba(0,0,0,0.25)',
            borderBottom: '2px solid rgba(0,0,0,0.25)',
            borderRadius: 2,
          }}
          title="Resize"
        />
      )}
    </div>
  );
};
