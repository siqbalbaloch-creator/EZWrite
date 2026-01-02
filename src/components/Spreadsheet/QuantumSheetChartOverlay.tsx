import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { X } from 'lucide-react';
import { getCellId, parseCellId, useSpreadsheetStore } from '../../stores/spreadsheetStore';
import './QuantumSheetChartOverlay.css';

type ChartKind = 'bar' | 'line';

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

interface QuantumSheetChartOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
}

export const QuantumSheetChartOverlay: React.FC<QuantumSheetChartOverlayProps> = ({
  isOpen,
  onClose,
  title = 'Chart',
}) => {
  const [kind, setKind] = useState<ChartKind>('bar');
  const { selectedCells, activeCell, getCell } = useSpreadsheetStore();

  const selectionBounds = useMemo(() => {
    const ids = selectedCells.size > 0 ? Array.from(selectedCells) : activeCell ? [activeCell] : [];
    if (ids.length < 2) return null;

    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;

    ids.forEach((id) => {
      const { row, col } = parseCellId(id);
      minRow = Math.min(minRow, row);
      maxRow = Math.max(maxRow, row);
      minCol = Math.min(minCol, col);
      maxCol = Math.max(maxCol, col);
    });

    return { minRow, maxRow, minCol, maxCol };
  }, [activeCell, selectedCells]);

  const { data, seriesKeys, xKeyLabel } = useMemo(() => {
    if (!selectionBounds) return { data: [], seriesKeys: [] as string[], xKeyLabel: 'x' };

    const rowCount = selectionBounds.maxRow - selectionBounds.minRow + 1;
    const colCount = selectionBounds.maxCol - selectionBounds.minCol + 1;

    const read = (r: number, c: number) => {
      const id = getCellId(r, c);
      const cell = getCell(id);
      return cell?.value ?? '';
    };

    // Detect header row: first row is "mostly non-numeric" and there are multiple rows
    let hasHeader = false;
    if (rowCount > 1) {
      const firstRowValues = Array.from({ length: colCount }).map((_, i) =>
        read(selectionBounds.minRow, selectionBounds.minCol + i),
      );
      const numericCount = firstRowValues.filter(isNumeric).length;
      hasHeader = numericCount === 0;
    }

    const headerRow = hasHeader ? selectionBounds.minRow : null;
    const dataStartRow = hasHeader ? selectionBounds.minRow + 1 : selectionBounds.minRow;

    const seriesNames: string[] = [];
    for (let c = selectionBounds.minCol + 1; c <= selectionBounds.maxCol; c++) {
      const label =
        headerRow !== null ? String(read(headerRow, c) || `Series ${c - selectionBounds.minCol}`) : `Series ${c - selectionBounds.minCol}`;
      seriesNames.push(label);
    }

    const xLabel = headerRow !== null ? String(read(headerRow, selectionBounds.minCol) || 'Category') : 'Category';

    const rows: any[] = [];
    for (let r = dataStartRow; r <= selectionBounds.maxRow; r++) {
      const category = read(r, selectionBounds.minCol);
      const rowObj: any = { [xLabel]: category === '' ? `${r + 1}` : String(category) };

      for (let c = selectionBounds.minCol + 1; c <= selectionBounds.maxCol; c++) {
        const idx = c - (selectionBounds.minCol + 1);
        const key = seriesNames[idx];
        rowObj[key] = toNumberOrNull(read(r, c));
      }
      rows.push(rowObj);
    }

    return { data: rows, seriesKeys: seriesNames, xKeyLabel: xLabel };
  }, [getCell, selectionBounds]);

  if (!isOpen) return null;

  return (
    <div className="qs-chart-overlay">
      <div className="qs-chart-header">
        <div className="qs-chart-title">{title}</div>
        <div className="qs-chart-controls">
          <button
            type="button"
            className={`qs-chart-kind ${kind === 'bar' ? 'active' : ''}`}
            onClick={() => setKind('bar')}
          >
            Bar
          </button>
          <button
            type="button"
            className={`qs-chart-kind ${kind === 'line' ? 'active' : ''}`}
            onClick={() => setKind('line')}
          >
            Line
          </button>
          <button type="button" className="qs-chart-close" onClick={onClose} aria-label="Close chart">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="qs-chart-body">
        {data.length === 0 || seriesKeys.length === 0 ? (
          <div className="qs-chart-empty">Select a 2+ cell range (labels + numbers) to create a chart.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {kind === 'bar' ? (
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey={xKeyLabel} />
                <YAxis />
                <Tooltip />
                <Legend />
                {seriesKeys.map((key, idx) => (
                  <Bar key={key} dataKey={key} fill={['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c'][idx % 5]} />
                ))}
              </BarChart>
            ) : (
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey={xKeyLabel} />
                <YAxis />
                <Tooltip />
                <Legend />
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
              </LineChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

