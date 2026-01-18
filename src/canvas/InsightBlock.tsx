import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Trash2, Search } from 'lucide-react';
import { ContextActionItem } from '../components/ContextActionPalette';
import { useContextActionPaletteController } from '../components/ContextActionPaletteController';
import { useTraceabilitySurfaceController } from '../components/Traceability/TraceabilitySurfaceController';
import type { TraceabilityHandle } from './blockTypes';
import type { AudienceVariant } from './audienceVariants';
import { useIsDocumentLocked } from '../lockState';

export type InsightSourceOption = { id: string; label: string };

export type InsightDisplay = {
  mode: 'placeholder' | 'loading' | 'content';
  message?: string;
  title?: string;
  paragraphs?: string[];
};

interface InsightBlockViewProps {
  traceabilityHandle?: TraceabilityHandle | null;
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
  traceabilityHandle,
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
  const { openTraceability } = useTraceabilitySurfaceController();
  const blockRef = useRef<HTMLDivElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [variantMode, setVariantMode] = useState<AudienceVariant>('detailed');
  const insightTitle = useMemo(
    () => display.title?.trim() || 'Insight',
    [display.title],
  );

  const isLocked = useIsDocumentLocked();

  const coreActions = useMemo<ContextActionItem[]>(
    () => {
      const actions: ContextActionItem[] = [
        {
          id: 'insight-core-regenerate',
          label: 'Regenerate',
          icon: <RefreshCw size={16} />,
          onClick: () => {
            hideContextActionPalette();
            if (!isLocked) {
              onRegenerate();
            }
          },
          disabled: !canRegenerate || isRegenerating || isLocked,
        },
      ];
      if (traceabilityHandle) {
        actions.push({
          id: 'insight-core-traceability',
          label: 'Show my work',
          icon: <Search size={16} />,
          onClick: () => openTraceability({
            title: insightTitle,
            handle: traceabilityHandle,
          }),
        });
      }
      actions.push({
        id: 'insight-core-delete',
        label: 'Delete block',
        icon: <Trash2 size={16} />,
        onClick: () => onRequestDelete?.(),
        disabled: !onRequestDelete,
      });
      return actions;
    },
    [
      canRegenerate,
      hideContextActionPalette,
      isRegenerating,
      openTraceability,
      onRegenerate,
      onRequestDelete,
      traceabilityHandle,
      insightTitle,
      isLocked,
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
      const container = blockRef.current;
      const target = event.relatedTarget;
      if (!container || !(target instanceof Node)) return;
      if (container.contains(target)) return;
      setIsHovered(false);
      hideContextActionPalette();
    },
    [hideContextActionPalette],
  );

  useEffect(() => {
    const node = blockRef.current?.closest('.canvas-editor-shell') as HTMLElement | null;
    if (!node) return undefined;
    const readVariant = () => {
      const raw = node.getAttribute('data-variant-mode');
      if (raw === 'executive' || raw === 'board' || raw === 'detailed') {
        setVariantMode(raw);
      } else {
        setVariantMode('detailed');
      }
    };
    readVariant();
    const observer = new MutationObserver(readVariant);
    observer.observe(node, { attributes: true, attributeFilter: ['data-variant-mode'] });
    return () => observer.disconnect();
  }, []);

  const extractFirstSentence = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const match = trimmed.match(/^(.+?[.!?])(?:\s|$)/);
    return (match ? match[1] : trimmed).trim();
  };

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
      const firstParagraph = paragraphs[0] ?? '';
      const executiveSentence = extractFirstSentence(firstParagraph);
      const visibleParagraphs =
        variantMode === 'executive'
          ? executiveSentence
            ? [executiveSentence]
            : []
          : variantMode === 'board'
            ? paragraphs.slice(0, 1)
            : paragraphs;
      const showMoreAffordance = variantMode === 'board' && paragraphs.length > 1;
      return (
        <div className="insight-block-body">
          {statusLine}
          <div className={`insight-block-content${isLoading ? ' is-loading' : ''}`}>
            <h3 className="insight-block-title">{display.title}</h3>
            {visibleParagraphs.map((paragraph, index) => (
              <p key={`insight-paragraph-${index}`} className="insight-block-paragraph">
                {paragraph}
              </p>
            ))}
            {showMoreAffordance ? (
              <div className="insight-block-more" aria-hidden="true">
                More content hidden in Board view.
              </div>
            ) : null}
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
