import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { type Suggestion } from '../../commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from '../../ai/previewTypes';
import type { GuidanceHint } from '../../ai/guidance/guidanceAnalyzer';
import { useAssertionStore } from '../../stores/assertionStore';
import type { Assertion } from '../../truth/assertions';
import './AIAssistantPanel.css';

interface AIAssistantPanelProps {
  canvasSuggestions?: Suggestion[];
  guidanceHints?: GuidanceHint[];
  preview?: TextPreviewPayload | null;
  onSuggestionSelect?: (suggestion: Suggestion) => void;
  onPreviewApply?: () => void;
  onPreviewCancel?: () => void;
  assertionFilter?: 'all' | 'flagged';
  onClearAssertionFilter?: () => void;
  onAssertionSelect?: (assertion: Assertion) => void;
  presentationSuggestion?: {
    isVisible: boolean;
    isPreviewOpen: boolean;
    onPreview: () => void;
    onDismiss: () => void;
  };
  hasDenseSlides?: boolean;
  previewRevisionKey?: string;
  hasPresentationIntent?: boolean;
}

export const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  canvasSuggestions = [],
  guidanceHints = [],
  preview = null,
  onSuggestionSelect,
  onPreviewApply,
  onPreviewCancel,
  assertionFilter = 'all',
  onClearAssertionFilter,
  onAssertionSelect,
  presentationSuggestion,
  hasDenseSlides = false,
  previewRevisionKey = '',
  hasPresentationIntent = false,
}) => {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const assertions = useAssertionStore((state) => state.assertions);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const guidance = guidanceHints;
  const [dismissedGuidanceIds, setDismissedGuidanceIds] = useState<string[]>([]);
  const guidanceKeyRef = useRef<string>('');
  const guidanceKey = guidance.map((hint) => hint.id).join('|');
  const dismissedGuidanceSet = useMemo(() => new Set(dismissedGuidanceIds), [dismissedGuidanceIds]);
  const visibleGuidance = useMemo(
    () => guidance.filter((hint) => !dismissedGuidanceSet.has(hint.id)),
    [guidance, dismissedGuidanceSet],
  );
  const [dismissedDenseKey, setDismissedDenseKey] = useState<string | null>(null);
  const iconTint = useMemo(() => {
    const typeColor: Record<string, string> = {
      spreadsheet: '#10b981',
      presentation: '#f59e0b',
      report: '#6366f1',
    };
    return typeColor[activeDoc?.type || 'report'] ?? '#6366f1';
  }, [activeDoc?.type]);

  const safeSuggestions = canvasSuggestions ?? [];
  const visibleSuggestions = useMemo(() => {
    if (!preview?.suggestionId) return safeSuggestions;
    return safeSuggestions.filter((suggestion) => suggestion.id !== preview.suggestionId);
  }, [preview?.suggestionId, safeSuggestions]);
  const isFreshCanvas =
    activeDoc?.type === 'canvas' &&
    !activeDoc?.isModified &&
    (activeDoc.content ?? '').trim() === '<p></p>';
  const displaySuggestions = useMemo(
    () => (isFreshCanvas ? visibleSuggestions.slice(0, 1) : visibleSuggestions),
    [isFreshCanvas, visibleSuggestions],
  );
  const displayGuidance = useMemo(
    () => (isFreshCanvas ? [] : visibleGuidance),
    [isFreshCanvas, visibleGuidance],
  );
  const handleSuggestionClick = (suggestion: Suggestion) => {
    if (preview) {
      onPreviewCancel?.();
    }
    onSuggestionSelect?.(suggestion);
  };
  const handleGuidanceDismiss = (id: string) => {
    setDismissedGuidanceIds((prev) =>
      prev.includes(id) ? prev : [...prev, id],
    );
  };
  const panelClasses = 'ai-panel';
  const showPresentationSuggestion = presentationSuggestion?.isVisible ?? false;
  const presentationPreviewOpen = presentationSuggestion?.isPreviewOpen ?? false;
  const presentationPreviewLabel = 'Preview outline';
  const showDenseSuggestion =
    hasPresentationIntent &&
    Boolean(hasDenseSlides) &&
    Boolean(previewRevisionKey) &&
    dismissedDenseKey !== previewRevisionKey;
  const showReadinessCard = !hasPresentationIntent && showPresentationSuggestion;
  const assertionTypeLabel = useMemo(
    () => ({
      directional: 'Directional',
      threshold: 'Threshold',
      rank: 'Rank',
    }),
    [],
  );
  const sortedAssertions = useMemo(
    () => assertions.slice().sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
    [assertions],
  );
  const resolveAssertionStatus = useCallback(
    (assertion: Assertion) => {
      const evaluation = evaluationResults.get(assertion.id);
      if (evaluation?.status === 'insufficient_data') return 'insufficient_data';
      if (evaluation?.status === 'contradicted' || assertion.status === 'CONTRADICTED') {
        return 'contradicted';
      }
      return 'valid';
    },
    [evaluationResults],
  );

  const filteredAssertions = useMemo(() => {
    if (assertionFilter !== 'flagged') return sortedAssertions;
    return sortedAssertions.filter((assertion) => {
      const status = resolveAssertionStatus(assertion);
      return status === 'contradicted' || status === 'insufficient_data';
    });
  }, [assertionFilter, resolveAssertionStatus, sortedAssertions]);
  const truncateStatement = useCallback((text: string, limit = 88) => {
    const safe = text.trim();
    if (safe.length <= limit) return safe;
    return `${safe.slice(0, Math.max(0, limit - 3))}...`;
  }, []);

  const handleAssertionJump = useCallback((assertion: Assertion) => {
    if (onAssertionSelect) {
      onAssertionSelect(assertion);
      return;
    }
    if (typeof document === 'undefined') return;
    const target =
      document.querySelector<HTMLElement>(
        `.qs-block-shell[data-block-id="${assertion.textBlockId}"]`,
      ) ??
      document.querySelector<HTMLElement>(
        `.canvas-block[data-block-id="${assertion.textBlockId}"]`,
      );
    if (!target) return;
    target.classList.add('traceability-highlight');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
    window.setTimeout(() => {
      target.classList.remove('traceability-highlight');
    }, 1600);
  }, [onAssertionSelect]);

  useEffect(() => {
    if (!previewRevisionKey) {
      if (dismissedDenseKey !== null) {
        setDismissedDenseKey(null);
      }
      return;
    }
    if (dismissedDenseKey && dismissedDenseKey !== previewRevisionKey) {
      setDismissedDenseKey(null);
    }
  }, [dismissedDenseKey, previewRevisionKey]);

  useEffect(() => {
    if (guidanceKeyRef.current !== guidanceKey) {
      guidanceKeyRef.current = guidanceKey;
      setDismissedGuidanceIds([]);
    }
  }, [guidanceKey]);

  return (
    <div className={panelClasses}>
      <header className="ai-panel-header">
        <div className="ai-panel-heading">
          <span className="ai-panel-glyph" aria-hidden="true" />
          <div>
            <div className="ai-panel-title">AI Assistant</div>
            <p className="ai-panel-subtitle">Calm workspace assistance</p>
          </div>
        </div>
        <button
          type="button"
          className="ai-panel-settings"
          aria-label="Assistant settings"
        >
          <Settings size={16} />
        </button>
      </header>

      <p className="ai-guidance">
        Ask questions, explore insights, or use suggestions based on your work.
      </p>

      <div className="ai-panel-body">
        {preview && (
          <section className="ai-preview-panel">
            <div className="ai-preview-header">
              <div>
                <p className="ai-preview-title">{preview.suggestionLabel}</p>
                <p className="ai-preview-subtitle">Block: {preview.blockId}</p>
              </div>
              <span className="ai-preview-range">
                Selection {preview.selectionStart}-{preview.selectionEnd}
              </span>
            </div>
            <p className="ai-preview-reason">{preview.reason}</p>
            <div className="ai-preview-diff">
              <div className="ai-preview-column">
                <div className="ai-preview-column-label">Original</div>
                <div className="ai-preview-text">{preview.originalText}</div>
              </div>
              <div className="ai-preview-column">
                <div className="ai-preview-column-label">Proposed</div>
                <div className="ai-preview-text ai-preview-text--highlight">
                  {preview.proposedText}
                </div>
              </div>
            </div>
            <div className="ai-preview-actions">
              <button
                type="button"
                className="ai-preview-button"
                onClick={() => onPreviewCancel?.()}
              >
                Reject
              </button>
              <button
                type="button"
                className="ai-preview-button ai-preview-button--apply"
                onClick={() => onPreviewApply?.()}
              >
                Accept
              </button>
            </div>
          </section>
        )}
        <section className="ai-assertions-section" id="assertions-panel">
          <div className="ai-section-heading">
            <span>Assertions</span>
            <span className="ai-section-pill">
              {sortedAssertions.length} total
            </span>
          </div>
          {assertionFilter === 'flagged' && (
            <div className="ai-assertions-filter">
              <span>Showing flagged assertions</span>
              <button
                type="button"
                className="ai-assertions-filter-reset"
                onClick={() => onClearAssertionFilter?.()}
              >
                Show all
              </button>
            </div>
          )}
          {filteredAssertions.length === 0 ? (
            <p className="ai-empty-state">
              {assertionFilter === 'flagged'
                ? 'No flagged assertions right now.'
                : 'No assertions captured yet.'}
            </p>
          ) : (
            <div className="ai-assertions-list">
              {filteredAssertions.map((assertion) => {
                const statusKey = resolveAssertionStatus(assertion);
                const statusLabel =
                  statusKey === 'insufficient_data'
                    ? 'Insufficient data'
                    : statusKey === 'contradicted'
                      ? 'Contradicted'
                      : 'Valid';
                return (
                <button
                  key={assertion.id}
                  type="button"
                  className="ai-assertion-item"
                  onClick={() => handleAssertionJump(assertion)}
                >
                  <div className="ai-assertion-row">
                    <span className="ai-assertion-text">
                      {truncateStatement(
                        assertion.statement?.trim() ||
                          'Assertion sentence unavailable',
                      )}
                    </span>
                    <span className={`ai-assertion-status ai-assertion-status--${statusKey}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <span className="ai-assertion-meta">
                    {assertion.metricLabel || 'Metric'} |{' '}
                    {assertionTypeLabel[assertion.type] ?? 'Assertion'}
                  </span>
                </button>
                );
              })}
            </div>
          )}
        </section>
        {showDenseSuggestion && (
          <section className="ai-presentation-card">
            <p className="ai-presentation-card-title">
              This presentation contains text-heavy slides
            </p>
            <p className="ai-presentation-card-subtitle">
              Some slides may be difficult to read in presentation format.
            </p>
            <div className="ai-presentation-card-actions">
              <button
                type="button"
                className="ai-presentation-action ai-presentation-action--primary"
                onClick={() => {}}
              >
                Preview bullet version
              </button>
              <button
                type="button"
                className="ai-presentation-action"
                onClick={() => setDismissedDenseKey(previewRevisionKey)}
              >
                Dismiss
              </button>
            </div>
          </section>
        )}
        {showReadinessCard && (
          <section className="ai-presentation-card">
            <p className="ai-presentation-card-title">
              This document is ready to become a presentation.
            </p>
            <p className="ai-presentation-card-subtitle">
              Preview presentation outline
            </p>
            <div className="ai-presentation-card-actions">
              <button
                type="button"
                className="ai-presentation-action ai-presentation-action--primary"
                onClick={() => presentationSuggestion?.onPreview()}
                disabled={presentationPreviewOpen}
              >
                {presentationPreviewLabel}
              </button>
              <button
                type="button"
                className="ai-presentation-action"
                onClick={() => presentationSuggestion?.onDismiss()}
              >
                Dismiss
              </button>
            </div>
          </section>
        )}
        {displayGuidance.length > 0 && (
          <section className="ai-guidance-section">
            <div className="ai-section-heading">
              <span>Guidance</span>
              <span className="ai-section-pill">Optional</span>
            </div>
            <div className="ai-guidance-list">
              {displayGuidance.map((hint) => (
                <article key={hint.id} className="ai-guidance-item">
                  <div>
                    <p className="ai-guidance-title">{hint.title}</p>
                    <p className="ai-guidance-message">{hint.message}</p>
                    <p className="ai-guidance-target">{hint.target}</p>
                  </div>
                  <button
                    type="button"
                    className="ai-guidance-dismiss"
                    onClick={() => handleGuidanceDismiss(hint.id)}
                  >
                    Dismiss
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        <section className="ai-panel-suggestions">
          <div className="ai-section-heading">
            <span>Suggestions</span>
            <span className="ai-section-pill">Read-only</span>
          </div>
          {displaySuggestions.length === 0 ? (
            <p className="ai-empty-state">Select content to see suggestions.</p>
          ) : (
            <div className="ai-suggestion-stack">
              {displaySuggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="ai-suggestion-button"
                  onClick={() => handleSuggestionClick(suggestion)}
                >
                  <span className="ai-suggestion-chip-title">
                    {suggestion.label}
                  </span>
                  {suggestion.description && (
                    <span className="ai-suggestion-chip-subtitle">
                      {suggestion.description}
                    </span>
                  )}
                  <span className="ai-suggestion-chip-cta">
                    Preview
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  );
};
