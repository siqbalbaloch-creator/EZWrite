import React, { useMemo } from 'react';
import type { TraceabilityHandlePayload } from './TraceabilitySurfaceController';
import { getDerivedTableBlock } from '../../canvas/derivedTableRegistry';
import { getChartBlock } from '../../canvas/chartRegistry';
import { formatChartLabel, formatDerivedTableLabel } from '../../Services/insightAdapters';
import './TraceabilitySurface.css';

interface TraceabilitySurfaceProps {
  model: TraceabilityHandlePayload | null;
  onClose: () => void;
}

type LineageEntry = {
  id: string;
  label: string;
  meta: string;
};

const buildLineageEntry = (id: string): LineageEntry => {
  const chart = getChartBlock(id);
  if (chart) {
    const table = chart.derivedTableId ? getDerivedTableBlock(chart.derivedTableId) : null;
    return {
      id,
      label: formatChartLabel(chart, table),
      meta: `Chart • ${id}`,
    };
  }
  const derived = getDerivedTableBlock(id);
  if (derived) {
    return {
      id,
      label: formatDerivedTableLabel(derived),
      meta: `Derived table • ${id}`,
    };
  }
  return {
    id,
    label: `Block ${id}`,
    meta: `Block • ${id}`,
  };
};

const renderLineage = (
  label: string,
  entries: LineageEntry[],
  onNavigate: (id: string) => void,
) => {
  if (entries.length === 0) {
    return (
      <div className="traceability-list">
        <span className="traceability-label">{label}</span>
        <span className="traceability-empty">No entries.</span>
      </div>
    );
  }
  return (
    <div className="traceability-list">
      <span className="traceability-label">{label}</span>
      {entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className="traceability-lineage-item"
          onClick={() => onNavigate(entry.id)}
        >
          <span className="traceability-lineage-title">{entry.label}</span>
          <span className="traceability-lineage-meta">{entry.meta}</span>
        </button>
      ))}
    </div>
  );
};

export const TraceabilitySurface: React.FC<TraceabilitySurfaceProps> = ({
  model,
  onClose,
}) => {
  if (!model) return null;
  const sourceBlockIds = model.handle.sourceBlockIds ?? [];
  const metricText = model.handle.metricName.trim() || 'Not available.';
  const aggregationText = model.handle.aggregation.trim() || 'Not available.';
  const timeWindowText = model.handle.timeWindow.trim() || 'Not available.';
  const lineageEntries = useMemo(() => {
    const uniqueIds = Array.from(
      new Set(sourceBlockIds.map((id) => id.trim()).filter(Boolean)),
    );
    return uniqueIds.map(buildLineageEntry);
  }, [sourceBlockIds]);

  const handleNavigate = (targetId: string) => {
    if (typeof document === 'undefined') return;
    const shell = document.querySelector<HTMLElement>(
      `.qs-block-shell[data-block-id="${targetId}"]`,
    );
    const block =
      shell ??
      document.querySelector<HTMLElement>(
        `.canvas-block[data-block-id="${targetId}"]`,
      );
    if (!block) return;
    block.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const highlightTarget = shell ?? block;
    highlightTarget.classList.add('traceability-highlight');
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        highlightTarget.classList.remove('traceability-highlight');
      }, 1600);
    }
  };

  return (
    <aside className="traceability-surface" aria-label="Show my work">
      <header className="traceability-surface-header">
        <span className="traceability-surface-title">Show my work</span>
        <button
          type="button"
          className="traceability-surface-close"
          onClick={onClose}
        >
          Close
        </button>
      </header>
      <div className="traceability-surface-body">
        <section className="traceability-section">
          <div className="traceability-section-title">Insight</div>
          <div className="traceability-statement">{model.title}</div>
        </section>

        <section className="traceability-section">
          <div className="traceability-section-title">Traceability</div>
          <div className="traceability-grid">
            <span className="traceability-label">Metric</span>
            <span>{metricText}</span>
            <span className="traceability-label">Aggregation</span>
            <span>{aggregationText}</span>
            <span className="traceability-label">Time window</span>
            <span>{timeWindowText}</span>
          </div>
        </section>

        <section className="traceability-section">
          <div className="traceability-section-title">Data lineage</div>
          {renderLineage('Source blocks', lineageEntries, handleNavigate)}
        </section>

        <section className="traceability-section">
          <div className="traceability-section-title">Statement</div>
          <div className="traceability-statement">
            {lineageEntries.length > 0
              ? 'This insight is derived from the data artifacts listed above.'
              : 'This insight summarizes derived data artifacts.'}
          </div>
        </section>
      </div>
    </aside>
  );
};
