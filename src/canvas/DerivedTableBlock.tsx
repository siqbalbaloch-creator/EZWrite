import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContextActionItem } from '../components/ContextActionPalette';
import { useContextActionPaletteController } from '../components/ContextActionPaletteController';
import { RefreshCw, Copy, Trash2, Edit3 } from 'lucide-react';
import { DEFAULT_DERIVED_TABLE_INTENT, type DerivedTableBlock } from './blockTypes';

const INTENT_PLACEHOLDER = 'Describe what this table should show...';
const ROW_COUNT_LABEL = 'row count';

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

interface DerivedTableBlockViewProps {
  block: DerivedTableBlock;
  onRequestDelete?: () => void;
  onRequestRegenerate?: (intent?: string) => void;
}

export const DerivedTableBlockView: React.FC<DerivedTableBlockViewProps> = ({
  block,
  onRequestDelete,
  onRequestRegenerate,
}) => {
  const { showContextActionPalette, hideContextActionPalette } =
    useContextActionPaletteController();
  const blockRef = useRef<HTMLDivElement | null>(null);
  const [isIntentEditorOpen, setIsIntentEditorOpen] = useState(false);
  const [intentDraft, setIntentDraft] = useState(
    block.lastRegeneratedIntent || block.originalIntent || DEFAULT_DERIVED_TABLE_INTENT,
  );
  const [isIntentInputFocused, setIsIntentInputFocused] = useState(false);
  const [suppressSuggestions, setSuppressSuggestions] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const lastGeneratedAtRef = useRef(block.generatedAt);
  const intentInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setIntentDraft(
      block.lastRegeneratedIntent || block.originalIntent || DEFAULT_DERIVED_TABLE_INTENT,
    );
  }, [block.lastRegeneratedIntent, block.originalIntent]);

  useEffect(() => {
    if (isIntentEditorOpen) {
      setSuppressSuggestions(false);
      const input = intentInputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    }
  }, [isIntentEditorOpen]);

  useEffect(() => {
    if (block.generatedAt !== lastGeneratedAtRef.current) {
      lastGeneratedAtRef.current = block.generatedAt;
      setIsRegenerating(false);
    }
  }, [block.generatedAt]);

  const handleCopyTable = useCallback(async () => {
    const headers = block.columns.join('\t');
    const rows = block.rows
      .map((row) =>
        row
          .map((cell) => (typeof cell === 'string' ? cell : String(cell ?? '')))
          .join('\t'),
      )
      .join('\n');
    const payload = [headers, rows].filter(Boolean).join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(payload);
      } catch {
        // ignore clipboard failures
      }
    }
  }, [block]);

  const currentIntent =
    block.lastRegeneratedIntent || block.originalIntent || DEFAULT_DERIVED_TABLE_INTENT;

  const handleRegenerate = useCallback(() => {
    setIsRegenerating(true);
    onRequestRegenerate?.(currentIntent);
  }, [currentIntent, onRequestRegenerate]);

  const handleStartIntentEdit = useCallback(() => {
    setIntentDraft(currentIntent);
    setIsIntentEditorOpen(true);
  }, [currentIntent]);

  const handleSubmitIntent = useCallback(() => {
    const trimmedIntent = intentDraft.trim();
    if (!trimmedIntent) return;
    setIsRegenerating(true);
    onRequestRegenerate?.(trimmedIntent);
    setIsIntentEditorOpen(false);
  }, [intentDraft, onRequestRegenerate]);

  const handleCancelIntentEdit = useCallback(() => {
    setIntentDraft(currentIntent);
    setIsIntentEditorOpen(false);
  }, [currentIntent]);

  const handleIntentFocus = useCallback(() => {
    setIsIntentInputFocused(true);
  }, []);

  const handleIntentBlur = useCallback(() => {
    setIsIntentInputFocused(false);
  }, []);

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
        return;
      }
    },
    [handleSubmitIntent, handleCancelIntentEdit],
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

  const coreActions = useMemo<ContextActionItem[]>(
    () => [
      {
        id: 'derived-core-regenerate',
        label: 'Regenerate',
        icon: <RefreshCw size={16} />,
        onClick: () => {
          hideContextActionPalette();
          handleRegenerate();
        },
        disabled: !onRequestRegenerate,
      },
      {
        id: 'derived-core-regenerate-new-intent',
        label: 'Regenerate with new intent',
        icon: <Edit3 size={16} />,
        onClick: () => {
          hideContextActionPalette();
          handleStartIntentEdit();
        },
        disabled: !onRequestRegenerate,
      },
      {
        id: 'derived-core-copy-table',
        label: 'Copy table',
        icon: <Copy size={16} />,
        onClick: handleCopyTable,
      },
      {
        id: 'derived-core-delete',
        label: 'Delete block',
        icon: <Trash2 size={16} />,
        onClick: () => onRequestDelete?.(),
        disabled: !onRequestDelete,
      },
    ],
    [
      handleCopyTable,
      handleRegenerate,
      handleStartIntentEdit,
      hideContextActionPalette,
      onRequestDelete,
      onRequestRegenerate,
    ],
  );

  const showPalette = useCallback(() => {
    const node = blockRef.current;
    if (!node || isRegenerating) return;
    const rect = node.getBoundingClientRect();
    showContextActionPalette({
      source: 'spreadsheet',
      rect: {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      },
      coreActions,
      portalRoot: blockRef.current,
      renderInBlock: true,
    });
  }, [coreActions, isRegenerating, showContextActionPalette]);

  useEffect(() => {
    if (isRegenerating) {
      hideContextActionPalette();
      return;
    }
    if (isHovered) {
      showPalette();
    }
  }, [hideContextActionPalette, isHovered, isRegenerating, showPalette]);

  const handlePointerEnter = useCallback(() => {
    setIsHovered(true);
    if (!isRegenerating) {
      showPalette();
    }
  }, [isRegenerating, showPalette]);

  const handlePointerLeave = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const next = event.relatedTarget;
      const nextNode =
        typeof Node !== 'undefined' && next instanceof Node ? next : null;
      if (nextNode && blockRef.current?.contains(nextNode)) return;
      setIsHovered(false);
      hideContextActionPalette();
    },
    [hideContextActionPalette],
  );

  const formattedGeneratedAt = useMemo(() => {
    const date = new Date(block.generatedAt);
    if (Number.isNaN(date.getTime())) return 'Unknown time';
    return date.toLocaleString();
  }, [block.generatedAt]);

  return (
    <div
      ref={blockRef}
      className="derived-table-block"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <div className="derived-table-wrapper">
        {block.hasData ? (
          <table className="derived-table-block-table">
            <thead>
              <tr>
                {block.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={`derived-row-${rowIndex}`}>
                  {row.map((cell, cellIndex) => (
                    <td key={`derived-cell-${rowIndex}-${cellIndex}`}>
                      {typeof cell === 'string' ? cell : String(cell ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="derived-table-block-placeholder">
            Derived data pending
          </div>
        )}
      </div>
      <div className="derived-table-block-meta">
        <span>Intent: {currentIntent}</span>
        <span className="derived-table-meta-original">
          Original intent: {block.originalIntent}
        </span>
        <span>Derived from {block.sourceRange}</span>
        <span>Generated {formattedGeneratedAt}</span>
      </div>
      {isIntentEditorOpen && (
        <div className="derived-table-intent-editor">
          <button
            type="button"
            className="derived-table-intent-cancel"
            onClick={handleCancelIntentEdit}
            title="Cancel editing"
            aria-label="Cancel editing"
          >
            ✕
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
            onFocus={handleIntentFocus}
            onBlur={handleIntentBlur}
          />
          {showIntentSuggestions && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                marginTop: '8px',
              }}
            >
              {intentSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onMouseDown={handleSuggestionMouseDown}
                  onClick={() => handleSuggestionClick(suggestion)}
                  style={{
                    border: '1px solid #d1d5db',
                    background: '#f9fafb',
                    color: '#4b5563',
                    fontSize: '0.85rem',
                    padding: '4px 8px',
                    borderRadius: '999px',
                    cursor: 'pointer',
                  }}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginTop: '8px',
            }}
          >
            <span className="derived-table-intent-hint">
              Enter to regenerate / Esc to cancel
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
