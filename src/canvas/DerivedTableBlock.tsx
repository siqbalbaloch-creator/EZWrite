import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContextActionItem } from '../components/ContextActionPalette';
import { useContextActionPaletteController } from '../components/ContextActionPaletteController';
import { RefreshCw, Copy, Trash2, Edit3 } from 'lucide-react';
import { DEFAULT_DERIVED_TABLE_INTENT, type DerivedTableBlock } from './blockTypes';

const INTENT_PLACEHOLDER = 'Describe what this table should show...';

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
      intentInputRef.current?.focus();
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

  const handleIntentKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        handleSubmitIntent();
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCancelIntentEdit();
      }
    },
    [handleSubmitIntent, handleCancelIntentEdit],
  );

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
      const next = event.relatedTarget as Node | null;
      if (next && blockRef.current?.contains(next)) return;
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
          <textarea
            ref={intentInputRef}
            className="derived-table-intent-input"
            value={intentDraft}
            onChange={(event) => setIntentDraft(event.target.value)}
            placeholder={INTENT_PLACEHOLDER}
            rows={2}
            onKeyDown={handleIntentKeyDown}
          />
          <button
            type="button"
            className="derived-table-intent-cancel"
            onClick={handleCancelIntentEdit}
            aria-label="Cancel intent edit"
          >
            ×
          </button>
          <span className="derived-table-intent-hint">
            Enter to regenerate / Esc to cancel
          </span>
        </div>
      )}
    </div>
  );
};
