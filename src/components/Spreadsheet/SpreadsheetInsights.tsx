import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnSchema, TableData } from '../../models/dataStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';

interface SpreadsheetInsightsProps {
  tableId: string;
}

type ColumnType = 'number' | 'percentage' | 'date' | 'text' | 'unknown';

const MAX_CATEGORY_BARS = 8;
const MAX_CATEGORY_LIST = 6;
const MAX_RECENT_ROWS = 5;

const isEmptyValue = (val: any) =>
  val === null || val === undefined || (typeof val === 'string' && val.trim() === '');

const parseNumber = (val: any) => {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

const parsePercentage = (val: any) => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed.endsWith('%')) return null;
  const num = Number(trimmed.slice(0, -1));
  if (!Number.isFinite(num)) return null;
  return num;
};

const isValidDateParts = (year: number, month: number, day: number) => {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const fullYear = year < 100 ? 2000 + year : year;
  const daysInMonth = new Date(fullYear, month, 0).getDate();
  return day <= daysInMonth;
};

const getSlashDateStatus = (raw: string) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw);
  if (!match) return { isValid: false, isAmbiguous: false, date: null as Date | null };
  const part1 = Number(match[1]);
  const part2 = Number(match[2]);
  const year = Number(match[3]);
  if (!Number.isFinite(part1) || !Number.isFinite(part2) || !Number.isFinite(year)) {
    return { isValid: false, isAmbiguous: false, date: null };
  }
  const ddMmValid = isValidDateParts(year, part2, part1);
  const mmDdValid = isValidDateParts(year, part1, part2);
  const isAmbiguous = ddMmValid && mmDdValid;
  if (!ddMmValid && !mmDdValid) {
    return { isValid: false, isAmbiguous: false, date: null };
  }
  if (isAmbiguous) {
    return { isValid: true, isAmbiguous: true, date: null };
  }
  const month = ddMmValid ? part2 : part1;
  const day = ddMmValid ? part1 : part2;
  const fullYear = year < 100 ? 2000 + year : year;
  return { isValid: true, isAmbiguous: false, date: new Date(fullYear, month - 1, day) };
};

const parseDateValue = (val: any) => {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return { date: val, isAmbiguous: false, isValid: true };
  const raw = String(val ?? '').trim();
  if (raw === '') return { date: null, isAmbiguous: false, isValid: false };

  const slashStatus = getSlashDateStatus(raw);
  if (slashStatus.isValid) {
    return { date: slashStatus.date, isAmbiguous: slashStatus.isAmbiguous, isValid: true };
  }

  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const isoDateTime = /^\d{4}-\d{2}-\d{2}[tT ]\d{2}:\d{2}(:\d{2})?(\.\d+)?([zZ]|[+-]\d{2}:\d{2})?$/.test(raw);
  if (!isoDate && !isoDateTime) return { date: null, isAmbiguous: false, isValid: false };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return { date: null, isAmbiguous: false, isValid: false };
  return { date: parsed, isAmbiguous: false, isValid: true };
};

const formatNumber = (value: number, digits = 2) => {
  if (!Number.isFinite(value)) return '—';
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
};

const formatDate = (value: Date) => value.toISOString().slice(0, 10);

export const SpreadsheetInsights: React.FC<SpreadsheetInsightsProps> = ({ tableId }) => {
  const getDataById = useDataStoreStore((s) => s.getDataById);
  const subscribeToData = useDataStoreStore((s) => s.subscribeToData);
  const [table, setTable] = useState<TableData | null>(() => getDataById(tableId) as TableData | null);
  const [isSwitching, setIsSwitching] = useState(false);
  const insightsCacheRef = useRef<Map<string, { version: number; data: any }>>(new Map());

  useEffect(() => {
    setTable(getDataById(tableId) as TableData | null);
    return subscribeToData(tableId, (next) => {
      setTable(next as TableData | null);
    });
  }, [getDataById, subscribeToData, tableId]);

  useEffect(() => {
    setIsSwitching(true);
    const raf = window.requestAnimationFrame(() => setIsSwitching(false));
    return () => window.cancelAnimationFrame(raf);
  }, [tableId]);
  const insightsData = useMemo(() => {
    if (!table) {
      return {
        columns: [] as ColumnSchema[],
        rows: [],
        columnStats: [],
        totalRows: 0,
        nonEmptyRows: 0,
        summaryCards: [] as Array<{ title: string; body: React.ReactNode }>,
        hasNumericLike: false,
        hasDateLike: false,
        isTextOnly: false,
        primaryViz: { type: 'empty', title: 'Not enough data to visualize' },
        secondaryInsights: { topCategories: null as any, recentRows: [] as any[] },
        aiInsights: [] as string[],
      };
    }
    const cached = insightsCacheRef.current.get(tableId);
    if (cached && cached.version === table.version) {
      return cached.data;
    }
    const columns: ColumnSchema[] = table.columns || [];
    const rows = table.rowData || [];
    const columnStats = columns.map((col) => {
      const rawValues = rows.map((row) => row.values?.[col.id]).filter((v) => !isEmptyValue(v));
      const numericValues: number[] = [];
      const percentValues: number[] = [];
      const dateValues: Date[] = [];
      let ambiguousDates = 0;
      let dateLikeCount = 0;
      rawValues.forEach((val) => {
        const num = parseNumber(val);
        if (num !== null) {
          numericValues.push(num);
          return;
        }
        const pct = parsePercentage(val);
        if (pct !== null) {
          percentValues.push(pct);
          return;
        }
        const dateInfo = parseDateValue(val);
        if (dateInfo.isValid) {
          dateLikeCount += 1;
          if (dateInfo.isAmbiguous) {
            ambiguousDates += 1;
          } else if (dateInfo.date) {
            dateValues.push(dateInfo.date);
          }
        }
      });
      const total = rawValues.length;
      const numericRatio = total ? numericValues.length / total : 0;
      const percentRatio = total ? percentValues.length / total : 0;
      const dateRatio = total ? dateLikeCount / total : 0;
      let type: ColumnType = 'unknown';
      if (percentRatio >= 0.6) type = 'percentage';
      else if (dateRatio >= 0.6) type = 'date';
      else if (numericRatio >= 0.6) type = 'number';
      else if (total > 0) type = 'text';
      const uniqueValues = new Set(rawValues.map((v) => String(v ?? '').trim())).size;
      return {
        col,
        type,
        total,
        uniqueValues,
        numericValues,
        percentValues,
        dateValues,
        dateLikeCount,
        ambiguousDates,
      };
    });
    const rowHasValues = rows.filter((row) =>
      Object.values(row.values || {}).some((val) => !isEmptyValue(val)),
    );
    const totalRows = rows.length;
    const nonEmptyRows = rowHasValues.length;
    const summaryCards: Array<{ title: string; body: React.ReactNode }> = [];
    summaryCards.push({
      title: 'Rows',
      body: (
        <div className="insights-metric">
          <strong>{nonEmptyRows}</strong>
          <span>with data</span>
          <span className="insights-subtle">{totalRows} total</span>
        </div>
      ),
    });
    columnStats
      .filter((stat) => stat.type === 'number' && stat.numericValues.length > 0)
      .forEach((stat) => {
        const vals = stat.numericValues;
        const sum = vals.reduce((acc, v) => acc + v, 0);
        const avg = sum / vals.length;
        summaryCards.push({
          title: stat.col.name,
          body: (
            <div className="insights-metric">
              <span>Avg {formatNumber(avg)}</span>
              <span>Min {formatNumber(Math.min(...vals))}</span>
              <span>Max {formatNumber(Math.max(...vals))}</span>
            </div>
          ),
        });
      });
    columnStats
      .filter((stat) => stat.type === 'percentage' && stat.percentValues.length > 0)
      .forEach((stat) => {
        const vals = stat.percentValues;
        const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
        summaryCards.push({
          title: stat.col.name,
          body: (
            <div className="insights-metric">
              <span>Avg {formatNumber(avg)}%</span>
            </div>
          ),
        });
      });
    columnStats
      .filter((stat) => stat.type === 'date' && stat.dateLikeCount > 0)
      .forEach((stat) => {
        if (stat.dateValues.length > 0) {
          const sorted = [...stat.dateValues].sort((a, b) => a.getTime() - b.getTime());
          summaryCards.push({
            title: stat.col.name,
            body: (
              <div className="insights-metric">
                <span>{formatDate(sorted[0])}</span>
                <span>{formatDate(sorted[sorted.length - 1])}</span>
              </div>
            ),
          });
        } else {
          summaryCards.push({
            title: stat.col.name,
            body: (
              <div className="insights-metric">
                <span>Locale dependent</span>
              </div>
            ),
          });
        }
      });
    const hasNumericLike = columnStats.some((stat) => stat.type === 'number' || stat.type === 'percentage');
    const hasDateLike = columnStats.some((stat) => stat.type === 'date');
    const isTextOnly = columnStats.length > 0 && !hasNumericLike && !hasDateLike;
    let primaryViz: any = { type: 'empty', title: 'Not enough data to visualize' };
    const dateCol = columnStats.find((stat) => stat.type === 'date' && stat.dateValues.length >= 2);
    const numericCol = columnStats.find(
      (stat) => (stat.type === 'number' && stat.numericValues.length >= 2) || stat.type === 'percentage',
    );
    if (dateCol && numericCol) {
      const points = rows
        .map((row) => {
          const dateInfo = parseDateValue(row.values?.[dateCol.col.id]);
          if (!dateInfo.date) return null;
          const raw = row.values?.[numericCol.col.id];
          const num = numericCol.type === 'percentage' ? parsePercentage(raw) : parseNumber(raw);
          if (num === null) return null;
          return { date: dateInfo.date, value: num };
        })
        .filter((point): point is { date: Date; value: number } => !!point)
        .sort((a, b) => a.date.getTime() - b.date.getTime());
      if (points.length >= 2) {
        primaryViz = { type: 'line', title: `${numericCol.col.name} over ${dateCol.col.name}`, points };
      }
    }
    if (primaryViz.type === 'empty') {
      const numericForBars = columnStats.find(
        (stat) => stat.type === 'number' || stat.type === 'percentage',
      );
      const categoryCol = columnStats
        .filter((stat) => stat.type === 'text' && stat.total > 0)
        .sort((a, b) => a.uniqueValues - b.uniqueValues)[0];
      if (numericForBars && categoryCol) {
        const totals = new Map<string, number>();
        rows.forEach((row) => {
          const label = String(row.values?.[categoryCol.col.id] ?? '').trim();
          if (label === '') return;
          const raw = row.values?.[numericForBars.col.id];
          const num = numericForBars.type === 'percentage' ? parsePercentage(raw) : parseNumber(raw);
          if (num === null) return;
          totals.set(label, (totals.get(label) || 0) + num);
        });
        const entries = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).slice(0, MAX_CATEGORY_BARS);
        if (entries.length >= 2) {
          primaryViz = { type: 'bar', title: `${numericForBars.col.name} by ${categoryCol.col.name}`, entries };
        }
      }
    }
    if (primaryViz.type === 'empty') {
      const numericOnly = columnStats
        .filter((stat) => stat.type === 'number' && stat.numericValues.length >= 3)
        .sort((a, b) => b.numericValues.length - a.numericValues.length)[0];
      if (numericOnly) {
        const vals = numericOnly.numericValues;
        const min = Math.min(...vals);
        const max = Math.max(...vals);
        const bins = 6;
        const span = max - min || 1;
        const bucketSize = span / bins;
        const counts = new Array(bins).fill(0);
        vals.forEach((v) => {
          const idx = Math.min(bins - 1, Math.floor((v - min) / bucketSize));
          counts[idx] += 1;
        });
        const ranges = counts.map((count, idx) => {
          const start = min + idx * bucketSize;
          const end = start + bucketSize;
          return { label: `${formatNumber(start, 1)}-${formatNumber(end, 1)}`, count };
        });
        primaryViz = { type: 'hist', title: `${numericOnly.col.name} distribution`, ranges };
      }
    }
    const topCategories = columnStats
      .filter((stat) => stat.type === 'text' && stat.total > 0)
      .map((stat) => {
        const counts = new Map<string, number>();
        rows.forEach((row) => {
          const raw = String(row.values?.[stat.col.id] ?? '').trim();
          if (raw === '') return;
          counts.set(raw, (counts.get(raw) || 0) + 1);
        });
        const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, MAX_CATEGORY_LIST);
        return { col: stat.col, entries: sorted };
      })
      .filter((entry) => entry.entries.length >= 2)
      .sort((a, b) => b.entries[0][1] - a.entries[0][1])[0];
    const recentRows = [...rows]
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => Object.values(row.values || {}).some((val) => !isEmptyValue(val)))
      .slice(-MAX_RECENT_ROWS)
      .reverse();
    const secondaryInsights = { topCategories, recentRows };
    const aiInsights: string[] = [];
    if (topCategories) {
      const [label, count] = topCategories.entries[0];
      const share = topCategories.entries.length
        ? count / topCategories.entries.reduce((acc, [, v]) => acc + v, 0)
        : 0;
      if (share >= 0.45) {
        aiInsights.push(`Most ${topCategories.col.name} entries are ${label}.`);
      } else {
        aiInsights.push(`${label} leads ${topCategories.col.name} with ${count} entries.`);
      }
    }
    const percentCol = columnStats.find((stat) => stat.type === 'percentage' && stat.percentValues.length > 0);
    if (percentCol) {
      const avg = percentCol.percentValues.reduce((acc, v) => acc + v, 0) / percentCol.percentValues.length;
      aiInsights.push(`Average ${percentCol.col.name} is ${formatNumber(avg)}%.`);
    }
    const numericInsightCol = columnStats.find(
      (stat) => stat.type === 'number' && stat.numericValues.length > 0,
    );
    if (numericInsightCol) {
      const avg =
        numericInsightCol.numericValues.reduce((acc, v) => acc + v, 0) /
        numericInsightCol.numericValues.length;
      aiInsights.push(`Average ${numericInsightCol.col.name} is ${formatNumber(avg)}.`);
    }
    const dateInsightCol = columnStats.find((stat) => stat.type === 'date' && stat.dateValues.length >= 2);
    if (dateInsightCol) {
      const sorted = [...dateInsightCol.dateValues].sort((a, b) => a.getTime() - b.getTime());
      aiInsights.push(`Dates range from ${formatDate(sorted[0])} to ${formatDate(sorted[sorted.length - 1])}.`);
    }
    const data = {
      columns,
      rows,
      columnStats,
      totalRows,
      nonEmptyRows,
      summaryCards,
      hasNumericLike,
      hasDateLike,
      isTextOnly,
      primaryViz,
      secondaryInsights,
      aiInsights: aiInsights.slice(0, 4),
    };
    insightsCacheRef.current.set(tableId, { version: table.version, data });
    return data;
  }, [table, tableId]);
  const {
    columns,
    rows,
    columnStats,
    totalRows,
    nonEmptyRows,
    summaryCards,
    hasNumericLike,
    hasDateLike,
    isTextOnly,
    primaryViz,
    secondaryInsights,
    aiInsights,
  } = insightsData;
  const isEmpty = nonEmptyRows === 0;

  return (
    <div className={`insights-view${isSwitching ? ' is-switching' : ''}`} aria-live="polite">
      <div className="insights-transition" aria-hidden="true" />
      <div className="insights-header">
        <h2>Insights</h2>
        <p>Auto-generated highlights from the active sheet.</p>
      </div>

      {isEmpty ? (
        <div className="insights-empty">
          <h3>Add data to see insights</h3>
          <p>Paste or enter data in Data mode and return here for summaries.</p>
        </div>
      ) : (
        <>
          <section className="insights-cards">
            {summaryCards.map((card, idx) => (
              <div key={`${card.title}-${idx}`} className="insights-card">
                <h4>{card.title}</h4>
                {card.body}
              </div>
            ))}
          </section>

          <section className="insights-primary">
            <div className="insights-panel">
              <div className="insights-panel-header">
                <h3>Primary visualization</h3>
                <span>{primaryViz.title}</span>
              </div>
              {primaryViz.type === 'line' && (
                <LineChart points={primaryViz.points} />
              )}
              {primaryViz.type === 'bar' && (
                <BarChart entries={primaryViz.entries} />
              )}
              {primaryViz.type === 'hist' && (
                <Histogram ranges={primaryViz.ranges} />
              )}
              {isTextOnly ? (
                <div className="insights-empty-chart">
                  This table contains only text columns. Insights are available when your data includes numeric values,
                  percentages, or dates.
                </div>
              ) : (
                primaryViz.type === 'empty' && (
                  <div className="insights-empty-chart">Not enough data to visualize.</div>
                )
              )}
            </div>
          </section>

          <section className="insights-secondary">
            <div className="insights-panel">
              <h3>Top categories</h3>
              {secondaryInsights.topCategories ? (
                <table className="insights-table">
                  <thead>
                    <tr>
                      <th>{secondaryInsights.topCategories.col.name}</th>
                      <th>Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {secondaryInsights.topCategories.entries.map(([label, count]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="insights-muted">No recurring categories detected.</div>
              )}
            </div>
            <div className="insights-panel">
              <h3>Recent rows</h3>
              {secondaryInsights.recentRows.length > 0 ? (
                <ul className="insights-recent">
                  {secondaryInsights.recentRows.map(({ row, idx }) => {
                    const parts = columns
                      .map((col) => {
                        const val = row.values?.[col.id];
                        if (isEmptyValue(val)) return null;
                        return `${col.name}: ${String(val)}`;
                      })
                      .filter(Boolean)
                      .slice(0, 3);
                    return (
                      <li key={`${row.id}-${idx}`}>
                        <strong>Row {idx + 1}</strong>
                        <span>{parts.join(' • ')}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="insights-muted">No recent rows yet.</div>
              )}
            </div>
            <div className="insights-panel">
              <h3>AI insights</h3>
              {aiInsights.length > 0 ? (
                <ul className="insights-ai">
                  {aiInsights.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <div className="insights-muted">Add more data to unlock insights.</div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};

const ChartFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="insights-chart-frame">{children}</div>
);

const LineChart: React.FC<{ points: Array<{ date: Date; value: number }> }> = ({ points }) => {
  const width = 640;
  const height = 260;
  const padding = { top: 20, right: 20, bottom: 36, left: 40 };
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const xStep = points.length > 1 ? (width - padding.left - padding.right) / (points.length - 1) : 1;
  const yFor = (val: number) =>
    padding.top + (height - padding.top - padding.bottom) * (1 - (val - min) / span);
  const pointsAttr = points
    .map((p, idx) => `${padding.left + xStep * idx},${yFor(p.value)}`)
    .join(' ');
  const startLabel = formatDate(points[0].date);
  const endLabel = formatDate(points[points.length - 1].date);

  return (
    <ChartFrame>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" rx="12" />
        <polyline fill="none" stroke="#2563eb" strokeWidth="2.5" points={pointsAttr} />
        {points.map((p, idx) => (
          <circle
            key={`${p.date.toISOString()}-${idx}`}
            cx={padding.left + xStep * idx}
            cy={yFor(p.value)}
            r="3"
            fill="#1d4ed8"
          />
        ))}
        <text x={padding.left} y={height - 12} fontSize="12" fill="#64748b">
          {startLabel}
        </text>
        <text x={width - padding.right} y={height - 12} textAnchor="end" fontSize="12" fill="#64748b">
          {endLabel}
        </text>
      </svg>
    </ChartFrame>
  );
};

const BarChart: React.FC<{ entries: Array<[string, number]> }> = ({ entries }) => {
  const width = 640;
  const height = 260;
  const padding = { top: 20, right: 20, bottom: 42, left: 40 };
  const max = Math.max(...entries.map(([, v]) => v), 1);
  const barW = (width - padding.left - padding.right) / entries.length - 10;
  return (
    <ChartFrame>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" rx="12" />
        {entries.map(([label, value], idx) => {
          const h = ((height - padding.top - padding.bottom) * value) / max;
          const x = padding.left + idx * ((width - padding.left - padding.right) / entries.length) + 4;
          const y = height - padding.bottom - h;
          return (
            <g key={label}>
              <rect x={x} y={y} width={barW} height={h} fill="#0ea5e9" rx="4" />
              <text x={x + barW / 2} y={height - 16} textAnchor="middle" fontSize="11" fill="#64748b">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
};

const Histogram: React.FC<{ ranges: Array<{ label: string; count: number }> }> = ({ ranges }) => {
  const width = 640;
  const height = 260;
  const padding = { top: 20, right: 20, bottom: 42, left: 40 };
  const max = Math.max(...ranges.map((r) => r.count), 1);
  const barW = (width - padding.left - padding.right) / ranges.length - 8;
  return (
    <ChartFrame>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" rx="12" />
        {ranges.map((range, idx) => {
          const h = ((height - padding.top - padding.bottom) * range.count) / max;
          const x = padding.left + idx * ((width - padding.left - padding.right) / ranges.length) + 4;
          const y = height - padding.bottom - h;
          return (
            <g key={range.label}>
              <rect x={x} y={y} width={barW} height={h} fill="#22c55e" rx="4" />
              <text x={x + barW / 2} y={height - 16} textAnchor="middle" fontSize="11" fill="#64748b">
                {range.label}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
};
