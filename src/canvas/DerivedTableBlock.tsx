import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DEFAULT_BLOCK_TITLES, type DerivedTableBlock } from './blockTypes';
import { useIsDocumentLocked } from '../lockState';

const DERIVED_TOOLTIP = 'This table is derived from a source range.';
const STALE_TOOLTIP =
  'Source schema changed since this table was generated. Regenerate to update.';
const REGENERATE_TOOLTIP = 'Regenerate from latest source data.';

const formatDate = (value: string | undefined) => {
  if (!value) return '—';
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString();
  } catch {
    return value;
  }
};

interface DerivedTableBlockViewProps {
  block: DerivedTableBlock;
  onRequestRegenerate?: (intent?: string) => void;
  onRequestTitleChange?: (title: string) => void;
  onNavigateToSource?: (sourceBlockId: string) => boolean;
}

export const DerivedTableBlockView: React.FC<DerivedTableBlockViewProps> = ({
  block,
  onRequestRegenerate,
  onRequestTitleChange,
  onNavigateToSource,
}) => {
  const titlePlaceholder = DEFAULT_BLOCK_TITLES.derived_table;
  const rawTitle = block.title ?? '';
  const displayTitle = rawTitle === titlePlaceholder ? '' : rawTitle;
  const hasExternalTitle = block.showTitle === true;
  const showInternalTitle = !hasExternalTitle;
  const normalizeSourceId = (candidate?: string | null) =>
    candidate && candidate !== 'unknown' ? candidate : null;
  const primarySourceId =
    normalizeSourceId(block.sources?.[0]?.blockId) ??
    normalizeSourceId(block.sources?.[0]?.sourceId) ??
    normalizeSourceId(block.sourceBlockId);
  const sourceLabel = block.sources?.[0]?.label ?? 'Source data';
  const showStale = Boolean(block.isStale);
  const [isWorkOpen, setIsWorkOpen] = useState(false);
  const resolvedColumns = block.resolvedData?.columns ?? [];
  const resolvedRows = block.resolvedData?.rows ?? [];
  const logic = block.logic ?? {
    selectedColumns: [],
    filters: [],
    groupBy: [],
    aggregations: [],
    renames: {},
    sortBy: [],
  };
  const operationDescriptions = useMemo(() => {
    const entries: string[] = [];
    const {
      selectedColumns,
      filters,
      groupBy,
      aggregations,
      renames,
      sortBy,
    } = logic;
    if (selectedColumns.length > 0) {
      entries.push(`Columns: ${selectedColumns.join(', ')}`);
    }
    if (filters.length > 0) {
      const filterText = filters
        .map((filter) => {
          const parts = [`${filter.column} ${filter.operator.replace('_', ' ')}`];
          if (filter.value) {
            parts.push(filter.value);
          }
          return parts.join(' ');
        })
        .join('; ');
      entries.push(`Filters: ${filterText}`);
    }
    if (groupBy.length > 0) {
      entries.push(`Group by: ${groupBy.join(', ')}`);
    }
    if (aggregations.length > 0) {
      const aggText = aggregations
        .map(
          (aggregation) =>
            `${aggregation.op.toUpperCase()}(${aggregation.column})${
              aggregation.alias ? ` as ${aggregation.alias}` : ''
            }`,
        )
        .join(', ');
      entries.push(`Aggregations: ${aggText}`);
    }
    if (Object.keys(renames).length > 0) {
      const renameText = Object.entries(renames)
        .map(([from, to]) => `${from} → ${to}`)
        .join('; ');
      entries.push(`Renames: ${renameText}`);
    }
    if (sortBy.length > 0) {
      const sortText = sortBy
        .map((sort) => `${sort.column} ${sort.direction}`)
        .join(', ');
      entries.push(`Sort: ${sortText}`);
    }
    if (entries.length === 0) {
      entries.push('No explicit operations recorded');
    }
    return entries;
  }, [logic]);

  const isLocked = useIsDocumentLocked();

  const handleRegenerateClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const intent = block.lastRegeneratedIntent || block.originalIntent || undefined;
    if (!isLocked) {
      onRequestRegenerate?.(intent);
    }
  };

  const handleSourceClick = (sourceBlockId?: string | null) => {
    if (!sourceBlockId || !onNavigateToSource) return;
    onNavigateToSource(sourceBlockId);
  };

  const resolvedSources = (() => {
    const entries: Array<{ label: string; blockId?: string | null }> = [];
    const definedSources = block.sources ?? [];
    definedSources.forEach((source) => {
      const label = source.label || 'Source data';
      const sourceBlockId = normalizeSourceId(source.blockId ?? source.sourceId ?? null);
      if (sourceBlockId) {
        entries.push({ label, blockId: sourceBlockId });
      }
    });
    if (!entries.length && primarySourceId) {
      entries.push({ label: sourceLabel, blockId: primarySourceId });
    }
    return entries;
  })();

  return (
    <div
      className={`derived-table-block${hasExternalTitle ? ' has-external-title' : ''}`}
    >
      <div className="derived-table-header">
        <div className="derived-table-title-row">
          {showInternalTitle ? (
            <input
              className="derived-table-title"
              value={displayTitle}
              placeholder={titlePlaceholder}
              onChange={(event) => onRequestTitleChange?.(event.target.value)}
            />
          ) : null}
          <div className="derived-table-badge-row">
            <span className="derived-table-badge derived" title={DERIVED_TOOLTIP}>
              DERIVED
            </span>
            {primarySourceId && (
              <button
                type="button"
                className="derived-table-pill derived-table-source-pill"
                onClick={() => handleSourceClick(primarySourceId)}
              >
                {sourceLabel}
              </button>
            )}
            {showStale && (
              <>
                <span className="derived-table-badge stale" title={STALE_TOOLTIP}>
                  STALE
                </span>
                <button
                  type="button"
                  className="derived-table-regenerate"
                  onClick={handleRegenerateClick}
                  title={REGENERATE_TOOLTIP}
                  disabled={isLocked}
                >
                  <RefreshCw size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="derived-table-metadata">
        Generated {formatDate(block.generatedAt)}
      </div>

      <div className="derived-table-content">
        {block.rows.length > 0 && block.columns.length > 0 ? (
          <div className="derived-table-grid">
            <table>
              <thead>
                <tr>
                  {block.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={`${rowIndex}-${row.join('-')}`}>
                    {row.map((cell, cellIndex) => (
                      <td key={`${rowIndex}-${cellIndex}`}>{cell ?? '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="derived-table-empty">Derived data pending</div>
        )}
      </div>

      <div className="derived-table-work">
        <button
          type="button"
          className="derived-table-work-toggle"
          onClick={() => setIsWorkOpen((prev) => !prev)}
        >
          {isWorkOpen ? 'Hide my work' : 'Show my work'}
        </button>
        {isWorkOpen && (
          <div className="derived-table-work-content">
            <div>
                <div className="derived-table-section-label">Sources</div>
                <div className="derived-table-pill-row">
                  {resolvedSources.map((source, index) => (
                    <button
                      type="button"
                      key={`${source.label}-${index}`}
                      className="derived-table-pill"
                      onClick={() => handleSourceClick(source.blockId)}
                    >
                      {source.label}
                    </button>
                  ))}
                </div>
            </div>
            <div>
              <div className="derived-table-section-label">Operations</div>
              <ul className="derived-table-operation-list">
                {operationDescriptions.map((description) => (
                  <li key={description}>{description}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="derived-table-section-label">Resolved data</div>
              {resolvedColumns.length > 0 ? (
                <div className="derived-table-schema-wrapper">
                  <table className="derived-table-schema">
                    <thead>
                      <tr>
                        {resolvedColumns.map((column) => (
                          <th key={column}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {resolvedRows.slice(0, 4).map((row, rowIndex) => (
                        <tr key={`resolved-row-${rowIndex}`}>
                          {resolvedColumns.map((_, columnIndex) => (
                            <td key={`${columnIndex}-${rowIndex}`}>
                              {row[columnIndex] ?? '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {resolvedRows.length > 4 && (
                        <tr>
                          <td colSpan={resolvedColumns.length}>
                            {`+${resolvedRows.length - 4} more row${
                              resolvedRows.length - 4 === 1 ? '' : 's'
                            }`}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="derived-table-empty">No resolved data to show</div>
              )}
            </div>
            <div>
              <div className="derived-table-section-label">Schema</div>
              <div className="derived-table-schema-wrapper">
                <table className="derived-table-schema">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Unit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {block.schema.map((column) => (
                      <tr key={column.name}>
                        <td>{column.name}</td>
                        <td>{column.type}</td>
                        <td>{column.unit ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
