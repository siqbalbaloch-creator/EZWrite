import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  DEFAULT_BLOCK_TITLES,
  DEFAULT_DERIVED_TABLE_INTENT,
  type DerivedTableBlock,
} from './blockTypes';
import { useIsDocumentLocked } from '../lockState';

const DERIVED_TOOLTIP = 'This table is derived from a source range.';
const STALE_TOOLTIP =
  'Source schema changed since this table was generated. Regenerate to update.';
const REGENERATE_TOOLTIP = 'Regenerate from latest source data.';
const INTENT_PLACEHOLDER = 'Describe what this table should show...';
const ROW_COUNT_LABEL = 'row count';
const INTENT_EDIT_EVENT = 'derived-table-intent-edit';

const normalizeIntentText = (value: string) => {
  const trimmed = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return trimmed.replace(/[.?!,:;]+$/g, '');
};

const buildIntentSuggestions = (rows: string[][]): string[] => {
  let hasAverage = false;
  let hasMin = false;
  let hasMax = false;
  let hasSamples = false;
  let hasRowCount = false;

  rows.forEach((row) => {
    const label = String(row[0] ?? '').trim().toLowerCase();
    const summary = String(row[1] ?? '').trim();
    if (label === ROW_COUNT_LABEL) {
      hasRowCount = true;
    }
    if (/^samples:/i.test(summary)) {
      hasSamples = true;
    }
    if (/\baverage\b/i.test(summary)) {
      hasAverage = true;
    }
    if (/\bmin\b/i.test(summary)) {
      hasMin = true;
    }
    if (/\bmax\b/i.test(summary)) {
      hasMax = true;
    }
  });

  const suggestions: string[] = [];
  const hasAggregates = hasAverage || hasMin || hasMax;

  if (hasAverage) {
    suggestions.push('Show only averages');
  }
  if (hasSamples) {
    suggestions.push('Remove identifiers, keep metrics');
  }
  if (hasRowCount && hasAggregates) {
    suggestions.push('Summarize trends only');
  }
  if (hasMin || hasMax) {
    suggestions.push('Highlight highest and lowest values');
  }

  return suggestions;
};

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
  const [isIntentEditorOpen, setIsIntentEditorOpen] = useState(false);
  const [intentDraft, setIntentDraft] = useState(
    block.lastRegeneratedIntent ||
      block.originalIntent ||
      DEFAULT_DERIVED_TABLE_INTENT,
  );
  const [isIntentInputFocused, setIsIntentInputFocused] = useState(false);
  const [suppressSuggestions, setSuppressSuggestions] = useState(false);
  const intentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const isLocked = useIsDocumentLocked();
  const currentIntent =
    block.lastRegeneratedIntent ||
    block.originalIntent ||
    DEFAULT_DERIVED_TABLE_INTENT;

  useEffect(() => {
    setIntentDraft(currentIntent);
  }, [currentIntent]);

  useEffect(() => {
    if (!isIntentEditorOpen) return;
    setSuppressSuggestions(false);
    const input = intentInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [isIntentEditorOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleIntentRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ blockId?: string }>).detail;
      if (!detail?.blockId || detail.blockId !== block.id) return;
      if (isLocked) return;
      setIntentDraft(currentIntent);
      setIsIntentEditorOpen(true);
    };
    window.addEventListener(INTENT_EDIT_EVENT, handleIntentRequest as EventListener);
    return () => {
      window.removeEventListener(
        INTENT_EDIT_EVENT,
        handleIntentRequest as EventListener,
      );
    };
  }, [block.id, currentIntent, isLocked]);

  const handleSubmitIntent = useCallback(() => {
    if (isLocked) return;
    const trimmedIntent = intentDraft.trim();
    if (!trimmedIntent) return;
    onRequestRegenerate?.(trimmedIntent);
    setIsIntentEditorOpen(false);
  }, [intentDraft, isLocked, onRequestRegenerate]);

  const handleCancelIntentEdit = useCallback(() => {
    setIntentDraft(currentIntent);
    setIsIntentEditorOpen(false);
  }, [currentIntent]);

  const handleIntentKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        handleSubmitIntent();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCancelIntentEdit();
      }
    },
    [handleCancelIntentEdit, handleSubmitIntent],
  );

  const intentSuggestions = useMemo(() => {
    const normalizedCurrent = normalizeIntentText(currentIntent);
    return buildIntentSuggestions(block.rows).filter(
      (suggestion) => normalizeIntentText(suggestion) !== normalizedCurrent,
    );
  }, [block.rows, currentIntent]);
  const showIntentSuggestions =
    isIntentEditorOpen &&
    isIntentInputFocused &&
    !suppressSuggestions &&
    intentSuggestions.length > 0;

  const handleSuggestionMouseDown = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
    },
    [],
  );

  const handleSuggestionClick = useCallback((suggestion: string) => {
    setIntentDraft(suggestion);
    setSuppressSuggestions(true);
    intentInputRef.current?.focus();
  }, []);

  const handleRegenerateClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const intent = currentIntent || undefined;
    if (!isLocked) {
      onRequestRegenerate?.(intent);
    }
  };

  const handleSourceClick = (sourceBlockId?: string | null) => {
    if (!sourceBlockId || !onNavigateToSource) return;
    onNavigateToSource(sourceBlockId);
  };

  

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
      <div className="derived-table-intent-row">
        <span className="derived-table-intent-label">Intent</span>
        <span className="derived-table-intent-value">{currentIntent}</span>
      </div>
      {isIntentEditorOpen && !isLocked && (
        <div className="derived-table-intent-editor">
          <button
            type="button"
            className="derived-table-intent-cancel"
            onClick={handleCancelIntentEdit}
            aria-label="Cancel intent editing"
          >
            x
          </button>
          <textarea
            ref={intentInputRef}
            className="derived-table-intent-input"
            value={intentDraft}
            onChange={(event) => {
              setIntentDraft(event.target.value);
              setSuppressSuggestions(false);
            }}
            placeholder={INTENT_PLACEHOLDER}
            rows={2}
            onKeyDown={handleIntentKeyDown}
            onFocus={() => setIsIntentInputFocused(true)}
            onBlur={() => setIsIntentInputFocused(false)}
          />
          {showIntentSuggestions ? (
            <div className="derived-table-intent-suggestions">
              {intentSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="derived-table-intent-suggestion"
                  onMouseDown={handleSuggestionMouseDown}
                  onClick={() => handleSuggestionClick(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
          <div className="derived-table-intent-hint">
            Enter to regenerate / Esc to cancel
          </div>
        </div>
      )}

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

    </div>
  );
};



