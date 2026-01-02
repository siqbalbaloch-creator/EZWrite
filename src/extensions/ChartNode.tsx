import { Node, mergeAttributes, ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react';
import React, { useMemo, useEffect, useCallback, useRef } from 'react';
import { useDataStoreStore } from '../stores/dataStoreStore';
import { parseRange } from '../models/dataStore';
import { CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar, LineChart, Line } from 'recharts';

// Lightweight chart renderer for reports. It reuses DataStore chart/table data and supports simple resize handles.
const ChartNodeView: React.FC<any> = (props) => {
  const { node, updateAttributes, selected } = props;
  const { chartId, embedId } = node.attrs;
  const width = Math.max(240, node.attrs.width ?? 520);
  const height = Math.max(220, node.attrs.height ?? 320);
  const kind: 'bar' | 'line' = node.attrs.kind ?? 'bar';
  const resizingRef = useRef(false);

  const getChart = useDataStoreStore((s) => s.getChart);
  const getTable = useDataStoreStore((s) => s.getTable);

  const chart = getChart(chartId);
  const table = chart ? getTable(chart.sourceTableId) : null;

  const { data, xKeyLabel, seriesKeys } = useMemo(() => {
    if (!chart || !table) return { data: [], xKeyLabel: 'Category', seriesKeys: [] };
    const range = parseRange(chart.dataRange);
    const rows = [];
    const colToLetter = (col: number) => {
      let c = col;
      let out = '';
      while (c >= 0) {
        out = String.fromCharCode((c % 26) + 65) + out;
        c = Math.floor(c / 26) - 1;
      }
      return out;
    };
    const grid: any[][] = [];
    for (let r = range.start.row; r <= range.end.row; r++) {
      const rowVals: any[] = [];
      for (let c = range.start.col; c <= range.end.col; c++) {
        const key = `${colToLetter(c)}${r + 1}`;
        rowVals.push(table.cells[key]?.value ?? '');
      }
      grid.push(rowVals);
    }

    const rowCount = grid.length;
    const colCount = grid[0]?.length ?? 0;
    const isNumeric = (v: any) => {
      if (v === null || v === undefined || v === '') return false;
      const num = typeof v === 'number' ? v : parseFloat(String(v));
      return !Number.isNaN(num) && Number.isFinite(num);
    };
    let hasHeader = false;
    if (rowCount > 1) {
      const first = grid[0];
      hasHeader = first.filter(isNumeric).length === 0;
    }
    const dataRows = hasHeader ? grid.slice(1) : grid;
    const xCol = 0;
    const yCol = colCount > 1 ? 1 : 0;
    const xLabel = hasHeader ? String(grid[0][xCol] || 'Category') : 'Category';
    const yLabel = hasHeader ? String(grid[0][yCol] || 'Value') : 'Value';
    const rowsData = dataRows.map((r, idx) => ({
      [xLabel]: r[xCol] || `${idx + 1}`,
      [yLabel]: isNumeric(r[yCol]) ? Number(r[yCol]) : 0,
    }));
    return { data: rowsData, xKeyLabel: xLabel, seriesKeys: [yLabel] };
  }, [chart, table]);

  const startResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = width;
      const startH = height;
      const onMove = (ev: MouseEvent) => {
        const w = Math.max(240, startW + (ev.clientX - startX));
        const h = Math.max(180, startH + (ev.clientY - startY));
        if (w === width && h === height) return;
        resizingRef.current = true;
        updateAttributes({ width: w, height: h });
      };
      const onUp = () => {
        resizingRef.current = false;
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [width, height, updateAttributes],
  );

  if (!chart || !table) {
    return (
      <NodeViewWrapper
        as="div"
        className="report-chart-node"
        style={{
          width,
          height: height + 32,
          margin: '16px auto',
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          position: 'relative',
          padding: '12px',
          background: '#fff',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280' }}>
          Chart data not found
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="div"
      className="report-chart-node"
      style={{
        width,
        height: height + 50,
        margin: '16px auto',
        border: selected ? '2px solid #6366f1' : '1px solid #e5e7eb',
        borderRadius: 8,
        position: 'relative',
        boxShadow: '0 10px 25px rgba(0,0,0,0.12)',
        padding: '12px 12px 8px',
        background: '#fff',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, minHeight: 30 }}>
        <div
          contentEditable
          suppressContentEditableWarning
          onBlur={(e) => updateAttributes({ title: e.currentTarget.textContent || chart.name })}
          style={{
            fontWeight: 700,
            outline: 'none',
            cursor: 'text',
            paddingLeft: 4,
            flex: 1,
          }}
        >
          {node.attrs.title || chart.config?.title || chart.name}
        </div>
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginLeft: 8,
            visibility: selected ? 'visible' : 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (kind !== 'bar') updateAttributes({ kind: 'bar' });
            }}
            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: kind === 'bar' ? '#e0e7ff' : '#fff' }}
          >
            Bar
          </button>
          <button
            type="button"
            onClick={() => {
              if (kind !== 'line') updateAttributes({ kind: 'line' });
            }}
            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: kind === 'line' ? '#e0e7ff' : '#fff' }}
          >
            Line
          </button>
        </div>
      </div>
      <div style={{ width: '100%', height: height - 10 }}>
        <ResponsiveContainer width={width - 24} height={height - 50}>
          {kind === 'bar' ? (
            <BarChart data={data} margin={{ top: 6, right: 12, left: 12, bottom: 28 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey={xKeyLabel} />
              <YAxis label={chart.config?.yAxisLabel ? { value: chart.config.yAxisLabel, angle: -90, position: 'insideLeft' } : undefined} />
              <Tooltip />
              <Legend />
              {seriesKeys.map((key, idx) => (
                <Bar key={key} dataKey={key} fill={['#2563eb', '#16a34a', '#dc2626'][idx % 3]} />
              ))}
            </BarChart>
          ) : (
            <LineChart data={data} margin={{ top: 6, right: 12, left: 12, bottom: 28 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey={xKeyLabel} label={chart.config?.xAxisLabel ? { value: chart.config.xAxisLabel, position: 'insideBottom', offset: -2 } : undefined} />
              <YAxis label={chart.config?.yAxisLabel ? { value: chart.config.yAxisLabel, angle: -90, position: 'insideLeft' } : undefined} />
              <Tooltip />
              <Legend />
              {seriesKeys.map((key, idx) => (
                <Line key={key} dataKey={key} stroke={['#2563eb', '#16a34a', '#dc2626'][idx % 3]} strokeWidth={2} dot={false} />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      {selected && (
        <div
          onMouseDown={startResize}
          style={{
            position: 'absolute',
            right: 6,
            bottom: 6,
            width: 14,
            height: 14,
            cursor: 'nwse-resize',
            borderRight: '2px solid rgba(0,0,0,0.35)',
            borderBottom: '2px solid rgba(0,0,0,0.35)',
            borderRadius: 2,
          }}
        />
      )}
    </NodeViewWrapper>
  );
};

export const ChartNode = Node.create({
  name: 'chart',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      chartId: { default: null },
      embedId: { default: null },
      width: { default: 520 },
      height: { default: 320 },
      kind: { default: 'bar' },
      title: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-node-type="chart"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    // Atom node: no content hole
    const attrs = mergeAttributes(HTMLAttributes, {
      'data-node-type': 'chart',
      'data-chart-id': HTMLAttributes.chartId,
      'data-embed-id': HTMLAttributes.embedId,
      'data-width': HTMLAttributes.width,
      'data-height': HTMLAttributes.height,
      'data-kind': HTMLAttributes.kind,
    });
    return ['div', attrs];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChartNodeView);
  },
});
