import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLogicViewSurfaceController } from '../components/Traceability/TraceabilitySurfaceController';
import type { TraceabilityHandle } from './blockTypes';
import type { AudienceVariant } from './audienceVariants';
import { useIsDocumentLocked } from '../lockState';

export type InsightSourceOption = { id: string; label: string };
const INSIGHT_ACTION_EVENT = 'insight-block-action';

export type InsightDisplay = {
  mode: 'placeholder' | 'loading' | 'content';
  message?: string;
  title?: string;
  paragraphs?: string[];
};

interface InsightBlockViewProps {
  blockId: string;
  traceabilityHandle?: TraceabilityHandle | null;
  selectedValue: string;
  derivedOptions: InsightSourceOption[];
  chartOptions: InsightSourceOption[];
  display: InsightDisplay;
  canRegenerate: boolean;
  isRegenerating: boolean;
  onSourceChange: (value: string) => void;
  onRegenerate: () => void;
}

export const InsightBlockView: React.FC<InsightBlockViewProps> = ({
  blockId,
  traceabilityHandle,
  selectedValue,
  derivedOptions,
  chartOptions,
  display,
  canRegenerate,
  isRegenerating,
  onSourceChange,
  onRegenerate,
}) => {
  const { openLogicView, closeLogicView, activeModel } = useLogicViewSurfaceController();
  const blockRef = useRef<HTMLDivElement | null>(null);
  const [variantMode, setVariantMode] = useState<AudienceVariant>('detailed');
  const insightTitle = useMemo(
    () => display.title?.trim() || 'Insight',
    [display.title],
  );

  const isLocked = useIsDocumentLocked();

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const isSameHandle = (
      left?: TraceabilityHandle | null,
      right?: TraceabilityHandle | null,
    ) => {
      if (!left || !right) return false;
      if (left.metricName !== right.metricName) return false;
      if (left.aggregation !== right.aggregation) return false;
      if (left.timeWindow !== right.timeWindow) return false;
      if (left.sourceBlockIds.length !== right.sourceBlockIds.length) return false;
      for (let i = 0; i < left.sourceBlockIds.length; i += 1) {
        if (left.sourceBlockIds[i] !== right.sourceBlockIds[i]) return false;
      }
      return true;
    };
    const handleInsightAction = (event: Event) => {
      const detail = (event as CustomEvent<{ blockId?: string; action?: string }>).detail;
      if (!detail?.blockId || detail.blockId !== blockId) return;
      if (detail.action === 'regenerate') {
        if (!canRegenerate || isRegenerating || isLocked) return;
        onRegenerate();
      }
      if (detail.action === 'traceability') {
        if (!traceabilityHandle) return;
        if (
          activeModel?.kind === 'insight' &&
          activeModel.title === insightTitle &&
          isSameHandle(activeModel.handle, traceabilityHandle)
        ) {
          closeLogicView();
          return;
        }
        openLogicView({
          kind: 'insight',
          title: insightTitle,
          handle: traceabilityHandle,
        });
      }
    };
    window.addEventListener(INSIGHT_ACTION_EVENT, handleInsightAction as EventListener);
    return () => {
      window.removeEventListener(INSIGHT_ACTION_EVENT, handleInsightAction as EventListener);
    };
  }, [
    activeModel,
    canRegenerate,
    closeLogicView,
    insightTitle,
    isLocked,
    isRegenerating,
    onRegenerate,
    openLogicView,
    traceabilityHandle,
  ]);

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
