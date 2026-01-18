import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Settings, Paperclip, ArrowUp } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { type Suggestion } from '../../commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from '../../ai/previewTypes';
import type { GuidanceHint } from '../../ai/guidance/guidanceAnalyzer';
import './AIAssistantPanel.css';

interface AIAssistantPanelProps {
  canvasSuggestions?: Suggestion[];
  guidanceHints?: GuidanceHint[];
  preview?: TextPreviewPayload | null;
  onSuggestionSelect?: (suggestion: Suggestion) => void;
  onPreviewApply?: () => void;
  onPreviewCancel?: () => void;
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

const modePlaceholder = 'Tell the assistant what you are working on...';
export const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  canvasSuggestions = [],
  guidanceHints = [],
  preview = null,
  onSuggestionSelect,
  onPreviewApply,
  onPreviewCancel,
  presentationSuggestion,
  hasDenseSlides = false,
  previewRevisionKey = '',
  hasPresentationIntent = false,
}) => {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const guidance = guidanceHints;
  const [dismissedGuidanceIds, setDismissedGuidanceIds] = useState<string[]>([]);
  const guidanceKeyRef = useRef<string>('');
  const guidanceKey = guidance.map((hint) => hint.id).join('|');
  const dismissedGuidanceSet = useMemo(() => new Set(dismissedGuidanceIds), [dismissedGuidanceIds]);
  const visibleGuidance = useMemo(
    () => guidance.filter((hint) => !dismissedGuidanceSet.has(hint.id)),
    [guidance, dismissedGuidanceSet],
  );
  const [prompt, setPrompt] = useState('');
  const [dismissedDenseKey, setDismissedDenseKey] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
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
  const panelClasses = ['ai-panel', prompt ? 'ai-panel-has-input' : '']
    .filter(Boolean)
    .join(' ');
  const showPresentationSuggestion = presentationSuggestion?.isVisible ?? false;
  const presentationPreviewOpen = presentationSuggestion?.isPreviewOpen ?? false;
  const presentationPreviewLabel = 'Preview outline';
  const showDenseSuggestion =
    hasPresentationIntent &&
    Boolean(hasDenseSlides) &&
    Boolean(previewRevisionKey) &&
    dismissedDenseKey !== previewRevisionKey;
  const showReadinessCard = !hasPresentationIntent && showPresentationSuggestion;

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
    <div
      ref={panelRef}
      className={panelClasses}
    >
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
        {visibleGuidance.length > 0 && (
          <section className="ai-guidance-section">
            <div className="ai-section-heading">
              <span>Guidance</span>
              <span className="ai-section-pill">Optional</span>
            </div>
            <div className="ai-guidance-list">
              {visibleGuidance.map((hint) => (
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
          {visibleSuggestions.length === 0 ? (
            <p className="ai-empty-state">Select content to see suggestions.</p>
          ) : (
            <div className="ai-suggestion-stack">
              {visibleSuggestions.map((suggestion) => (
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

        <div className="ai-panel-chat">
          <p className="ai-chat-empty">No chat history yet.</p>
        </div>
      </div>

      <div className="ai-panel-input">
        <div className={`ai-input-pill ${prompt ? 'ai-input-pill--active' : ''}`}>
          <Paperclip
            size={18}
            className="ai-pill-icon"
            style={{ color: prompt ? '#111827' : '#cbd5f5' }}
          />
          <input
            type="text"
            className="ai-input-field"
            placeholder={modePlaceholder}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
          <button
            type="button"
            className="ai-input-button"
            disabled={!prompt.trim()}
            aria-label="Send message (disabled)"
          >
            <ArrowUp
              size={18}
              strokeWidth={2}
              className="ai-input-arrow"
              style={{
                color: prompt ? iconTint : '#cbd5f5',
              }}
            />
          </button>
        </div>
        <small className="ai-input-note">
          AI can make mistakes, so double-check it.
        </small>
      </div>
    </div>
  );
};
