import React, { useMemo, useState } from 'react';
import { Settings, Paperclip, ArrowUp } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { type Suggestion } from '../../commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from '../../ai/previewTypes';
import './AIAssistantPanel.css';

interface AIAssistantPanelProps {
  canvasSuggestions?: Suggestion[];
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
}

const modePlaceholder = 'Tell the assistant what you are working on...';

export const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  canvasSuggestions = [],
  preview = null,
  onSuggestionSelect,
  onPreviewApply,
  onPreviewCancel,
  presentationSuggestion,
}) => {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const [prompt, setPrompt] = useState('');
  const iconTint = useMemo(() => {
    const typeColor: Record<string, string> = {
      spreadsheet: '#10b981',
      presentation: '#f59e0b',
      report: '#6366f1',
    };
    return typeColor[activeDoc?.type || 'report'] ?? '#6366f1';
  }, [activeDoc?.type]);

  const safeSuggestions = canvasSuggestions ?? [];
  const panelClasses = prompt ? 'ai-panel ai-panel-has-input' : 'ai-panel';
  const showPresentationSuggestion = presentationSuggestion?.isVisible ?? false;
  const presentationPreviewOpen = presentationSuggestion?.isPreviewOpen ?? false;
  const presentationPreviewLabel = 'Preview outline';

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
                Cancel
              </button>
              <button
                type="button"
                className="ai-preview-button ai-preview-button--apply"
                onClick={() => onPreviewApply?.()}
              >
                Apply
              </button>
            </div>
          </section>
        )}
        {showPresentationSuggestion && (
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
        <section className="ai-panel-suggestions">
          <div className="ai-section-heading">
            <span>Suggestions</span>
            <span className="ai-section-pill">Read-only</span>
          </div>
          {safeSuggestions.length === 0 ? (
            <p className="ai-empty-state">Select content to see suggestions.</p>
          ) : (
            <div className="ai-suggestion-stack">
              {safeSuggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="ai-suggestion-button"
                  disabled={Boolean(preview)}
                  onClick={() => onSuggestionSelect?.(suggestion)}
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
