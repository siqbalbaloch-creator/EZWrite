import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '../../stores/editorStore';
import { type Suggestion } from '../../commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from '../../ai/previewTypes';
import { formatBlockReferenceLabel } from '../../utils/blockDisplay';
import type { GuidanceHint } from '../../ai/guidance/guidanceAnalyzer';
import { useAssertionStore } from '../../stores/assertionStore';
import { useLogicViewSurfaceController } from '../Traceability/TraceabilitySurfaceController';
import {
  buildAssertionEvaluationKey,
  buildAssertionScopeKey,
} from '../../Services/assertionEvaluationRegistry';
import type { Assertion } from '../../truth/assertions';
import { Search } from 'lucide-react';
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
  onAssertionSelect?: (assertion: Assertion, mode?: 'view' | 'edit') => void;
  onAssertionRemove?: (assertion: Assertion) => void;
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
  onAssertionRemove,
  presentationSuggestion,
  hasDenseSlides = false,
  previewRevisionKey = '',
  hasPresentationIntent = false,
}) => {
  const resolveBlockMetaFromDom = (blockId: string) => {
    if (typeof document === 'undefined') return { title: null, type: null };
    const node = document.querySelector<HTMLElement>(
      `.qs-block-shell[data-block-id="${blockId}"]`,
    );
    const titleInput = node?.querySelector<HTMLInputElement>(
      '.canvas-block-title-input',
    );
    const title = titleInput?.value?.trim() ?? '';
    const type = node?.getAttribute('data-block-type');
    return { title: title || null, type };
  };

  const previewBlockLabel = useMemo(() => {
    if (!preview) return '';
    if (preview.blockId === 'spreadsheet') {
      return formatBlockReferenceLabel({
        title: 'Spreadsheet',
        type: 'spreadsheet',
      });
    }
    const meta = resolveBlockMetaFromDom(preview.blockId);
    return formatBlockReferenceLabel({
      title: meta.title,
      type: meta.type ?? 'text',
      blockId: preview.blockId,
    });
  }, [preview]);
  const PANEL_MOTION_MS = 240;
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const assertions = useAssertionStore((state) => state.assertions);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const { openLogicView, closeLogicView, activeModel } = useLogicViewSurfaceController();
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
  const hasAssertions = sortedAssertions.length > 0;
  const hasSuggestions = displaySuggestions.length > 0;
  const hasGuidance = displayGuidance.length > 0;
  const hasPanelContent =
    Boolean(preview) ||
    hasAssertions ||
    hasSuggestions ||
    hasGuidance ||
    showDenseSuggestion ||
    showReadinessCard;
  const [panelMounted, setPanelMounted] = useState(hasPanelContent);
  const [panelVisible, setPanelVisible] = useState(hasPanelContent);
  const hideTimerRef = useRef<number | null>(null);
  const resolveAssertionStatus = useCallback(
    (assertion: Assertion) => {
      if (assertion.sentenceStatus === 'needs_review') return 'needs_review';
      const evaluation = evaluationResults.get(
        buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
      );
      if (evaluation?.status === 'insufficient_data') return 'insufficient_data';
      if (evaluation?.status === 'contradicted') return 'contradicted';
      if (evaluation?.status === 'valid') return 'valid';
      return assertion.status === 'CONTRADICTED' ? 'contradicted' : 'valid';
    },
    [evaluationResults],
  );

  const filteredAssertions = useMemo(() => {
    if (assertionFilter !== 'flagged') return sortedAssertions;
    return sortedAssertions.filter((assertion) => {
      const status = resolveAssertionStatus(assertion);
      return (
        status === 'contradicted' ||
        status === 'insufficient_data' ||
        status === 'needs_review'
      );
    });
  }, [assertionFilter, resolveAssertionStatus, sortedAssertions]);
  const truncateStatement = useCallback((text: string, limit = 88) => {
    const safe = text.trim();
    if (safe.length <= limit) return safe;
    return `${safe.slice(0, Math.max(0, limit - 3))}...`;
  }, []);

  const handleAssertionJump = useCallback((assertion: Assertion, mode?: 'view' | 'edit') => {
    if (onAssertionSelect) {
      onAssertionSelect(assertion, mode);
      return;
    }
    if (typeof document === 'undefined') return;
    if (mode === 'edit') {
      window.dispatchEvent(
        new CustomEvent('assertion-open', {
          detail: { assertionId: assertion.id, mode: 'edit' },
        }),
      );
      return;
    }
    const target =
      document.querySelector<HTMLElement>(
        `.qs-block-shell[data-block-id="${assertion.textBlockId}"]`,
      ) ??
      document.querySelector<HTMLElement>(
        `.canvas-block[data-block-id="${assertion.textBlockId}"]`,
      );
    if (!target) return;
    const nodeId = assertion.anchor?.nodeId ?? '';
    const sentenceTarget =
      (nodeId
        ? target.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`)
        : null) ??
      target.querySelector<HTMLElement>('.paragraph-has-assertion') ??
      target.querySelector<HTMLElement>('p[data-node-id]') ??
      null;
    if (!sentenceTarget) return;
    sentenceTarget.classList.add('assertion-sentence-highlight');
    sentenceTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      sentenceTarget.classList.remove('assertion-sentence-highlight');
    }, 900);
  }, [onAssertionSelect]);

  const handleAssertionRemove = useCallback(
    (assertion: Assertion) => {
      onAssertionRemove?.(assertion);
    },
    [onAssertionRemove],
  );

  const handleAssertionInspect = useCallback(
    (assertion: Assertion) => {
      if (activeModel?.kind === 'assertion' && activeModel.assertionId === assertion.id) {
        closeLogicView();
        return;
      }
      openLogicView({ kind: 'assertion', assertionId: assertion.id });
    },
    [activeModel, closeLogicView, openLogicView],
  );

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

  useEffect(() => {
    if (typeof window === 'undefined') {
      setPanelMounted(hasPanelContent);
      setPanelVisible(hasPanelContent);
      return undefined;
    }
    if (hasPanelContent) {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setPanelMounted(true);
      window.requestAnimationFrame(() => {
        setPanelVisible(true);
      });
    } else if (panelMounted) {
      setPanelVisible(false);
      hideTimerRef.current = window.setTimeout(() => {
        setPanelMounted(false);
        hideTimerRef.current = null;
      }, PANEL_MOTION_MS);
    }
    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [hasPanelContent, panelMounted]);

  if (!panelMounted) {
    return null;
  }

  const panelClasses = `ai-panel ${panelVisible ? 'ai-panel--open' : 'ai-panel--closed'}`;
  const shellClasses = `ai-panel-shell ${
    panelVisible ? 'ai-panel-shell--open' : 'ai-panel-shell--closed'
  }`;

  return (
    <div className={shellClasses}>
      <div className={panelClasses}>
      <header className="ai-panel-header">
        <div className="ai-panel-heading">
          <span className="ai-panel-glyph" aria-hidden="true">
            <svg
              className="ai-panel-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="6" y="3" width="12" height="18" rx="1.6" />
              <path d="M9 7h6" />
              <path d="M9 11h6" />
              <path d="m9 15 2 2 4-4" />
            </svg>
          </span>
          <div>
            <div className="ai-panel-title">Suggestions &amp; Assertions</div>
            <p className="ai-panel-subtitle">Review surface for prepared findings</p>
          </div>
        </div>
      </header>

      <p className="ai-guidance">
        Status and proposals are listed for review.
      </p>

      <div className="ai-panel-body">
        {preview && (
          <section className="ai-preview-panel">
            <div className="ai-preview-header">
              <div>
                <p className="ai-preview-title">{preview.suggestionLabel}</p>
                <p className="ai-preview-subtitle">Block: {previewBlockLabel}</p>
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
        {hasAssertions && (
          <section
            className="ai-assertions-section"
            id="assertions-panel"
            tabIndex={-1}
            aria-label="Assertions panel"
          >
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
            <div className="ai-assertions-list">
              {filteredAssertions.map((assertion) => {
                const statusKey = resolveAssertionStatus(assertion);
                const statusLabel =
                  statusKey === 'insufficient_data'
                    ? 'Insufficient data'
                    : statusKey === 'contradicted'
                      ? 'Contradicted'
                      : statusKey === 'needs_review'
                        ? 'Needs review'
                      : 'Valid';
                const statement =
                  assertion.statement?.trim() || 'Assertion sentence unavailable';
                return (
                  <div
                    key={assertion.id}
                    className={`ai-assertion-item ${
                      statusKey !== 'valid' ? 'ai-assertion-item--flagged' : ''
                    } ai-assertion-item--status-${statusKey}`}
                  >
                    <div className="ai-assertion-content">
                      <button
                        type="button"
                        className="ai-assertion-main"
                        onClick={() => handleAssertionJump(assertion)}
                        title={statement}
                      >
                        <span className="ai-assertion-text">
                          {truncateStatement(statement)}
                        </span>
                      </button>
                      <span className="ai-assertion-meta">
                        {assertion.metricLabel || 'Metric'} &middot;{' '}
                        {assertionTypeLabel[assertion.type] ?? 'Assertion'} &middot;{' '}
                        <span className={`ai-assertion-meta-status ai-assertion-meta-status--${statusKey}`}>
                          {statusLabel}
                        </span>
                      </span>
                    </div>
                    <div className="ai-assertion-actions">
                      <button
                        type="button"
                        className="ai-assertion-inspect"
                        onClick={() => handleAssertionInspect(assertion)}
                        aria-label="Show my work"
                        data-tooltip="Show my work"
                      >
                        <Search size={14} strokeWidth={1.6} />
                      </button>
                      <button
                        type="button"
                        className="ai-assertion-edit"
                        onClick={() => handleAssertionJump(assertion, 'edit')}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="ai-assertion-remove"
                        onClick={() => handleAssertionRemove(assertion)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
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
              <span>Notes</span>
              <span className="ai-section-pill">Reference</span>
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
        {hasSuggestions && (
          <section className="ai-panel-suggestions">
            <div className="ai-section-heading">
              <span>Suggestions</span>
              <span className="ai-section-pill">Read-only</span>
            </div>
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
                    Review
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

      </div>
    </div>
    </div>
  );
};
