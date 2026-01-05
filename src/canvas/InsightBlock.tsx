import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { ContextActionItem } from '../components/ContextActionPalette';
import { useContextActionPaletteController } from '../components/ContextActionPaletteController';

export type InsightSourceOption = { id: string; label: string };

export type InsightDisplay = {
  mode: 'placeholder' | 'loading' | 'content';
  message?: string;
  title?: string;
  paragraphs?: string[];
};

interface InsightBlockViewProps {
  selectedValue: string;
  derivedOptions: InsightSourceOption[];
  chartOptions: InsightSourceOption[];
  display: InsightDisplay;
  canRegenerate: boolean;
  isRegenerating: boolean;
  onSourceChange: (value: string) => void;
  onRegenerate: () => void;
  onRequestDelete?: () => void;
}

export const InsightBlockView: React.FC<InsightBlockViewProps> = ({
  selectedValue,
  derivedOptions,
  chartOptions,
  display,
  canRegenerate,
  isRegenerating,
  onSourceChange,
  onRegenerate,
  onRequestDelete,
}) => {
  const { showContextActionPalette, hideContextActionPalette } =
    useContextActionPaletteController();
  const blockRef = useRef<HTMLDivElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const coreActions = useMemo<ContextActionItem[]>(
    () => [
      {
        id: 'insight-core-regenerate',
        label: 'Regenerate',
        icon: <RefreshCw size={16} />,
        onClick: () => {
          hideContextActionPalette();
          onRegenerate();
        },
        disabled: !canRegenerate || isRegenerating,
      },
      {
        id: 'insight-core-delete',
        label: 'Delete block',
        icon: <Trash2 size={16} />,
        onClick: () => onRequestDelete?.(),
        disabled: !onRequestDelete,
      },
    ],
    [
      canRegenerate,
      hideContextActionPalette,
      isRegenerating,
      onRegenerate,
      onRequestDelete,
    ],
  );

  const showPalette = useCallback(() => {
    const node = blockRef.current;
    if (!node || isRegenerating) return;
    const rect = node.getBoundingClientRect();
    showContextActionPalette({
      source: 'text',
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

  const renderBody = () => {
    const paragraphs = display.paragraphs ?? [];
    const hasContent = Boolean(display.title && paragraphs.length > 0);
    const isLoading = isRegenerating;
    const statusText = hasContent ? 'Updating insight…' : 'Generating insight…';
    const statusLine = (
      <div className={`insight-block-status${isLoading ? '' : ' is-hidden'}`}>
        {statusText}
      </div>
    );
    if (hasContent) {
      return (
        <div className="insight-block-body">
          {statusLine}
          <div className={`insight-block-content${isLoading ? ' is-loading' : ''}`}>
            <h3 className="insight-block-title">{display.title}</h3>
            {paragraphs.map((paragraph, index) => (
              <p key={`insight-paragraph-${index}`} className="insight-block-paragraph">
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="insight-block-body">
        {statusLine}
        {isLoading ? null : (
          <div className="insight-block-placeholder">
            {display.message ?? 'Insight could not be generated. Try again.'}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      ref={blockRef}
      className="insight-block"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <div className="insight-block-header">
        <div className="insight-block-source">
          <span className="insight-block-label">Source</span>
          <select
            value={selectedValue}
            onChange={(event) => onSourceChange(event.target.value)}
            className="insight-block-select"
            aria-label="Insight source"
          >
            <option value="">Unassigned</option>
            {derivedOptions.length > 0 && (
              <optgroup label="Derived tables">
                {derivedOptions.map((option) => (
                  <option key={option.id} value={`derived:${option.id}`}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            )}
            {chartOptions.length > 0 && (
              <optgroup label="Charts">
                {chartOptions.map((option) => (
                  <option key={option.id} value={`chart:${option.id}`}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>
      {renderBody()}
    </div>
  );
};
