import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import {
  buildPresentationOutlineItems,
  type PresentationPreviewSource,
  type PresentationTone,
} from '../../Services/presentationPreviewState';
import './PresentationPreviewPanel.css';

interface PresentationPreviewPanelProps {
  source: PresentationPreviewSource;
  tone: PresentationTone;
  removedSlideIds: Set<string>;
  onToggleSlide: (slideId: string) => void;
  onToneChange: (tone: PresentationTone) => void;
  onClose: () => void;
  onExport: () => void;
  exportDisabled?: boolean;
  exportStatus?: { kind: 'success' | 'error'; message: string } | null;
}

const toneOptions: PresentationTone[] = ['executive', 'academic', 'sales'];

const formatToneLabel = (tone: PresentationTone) =>
  tone.charAt(0).toUpperCase() + tone.slice(1);

export const PresentationPreviewPanel: React.FC<PresentationPreviewPanelProps> = ({
  source,
  tone,
  removedSlideIds,
  onToggleSlide,
  onToneChange,
  onClose,
  onExport,
  exportDisabled = false,
  exportStatus = null,
}) => {
  const outlineItems = useMemo(
    () => buildPresentationOutlineItems(source, removedSlideIds),
    [source, removedSlideIds],
  );
  const hasIncludedSlides = outlineItems.some((item) => !item.isRemoved);
  const isExportDisabled = exportDisabled || !hasIncludedSlides;

  return (
    <aside
      className="presentation-preview-panel"
      role="complementary"
      aria-label="Presentation outline preview"
    >
      <header className="presentation-preview-header">
        <div>
          <h2 className="presentation-preview-title">Presentation Preview</h2>
          <p className="presentation-preview-subtitle">Outline only</p>
        </div>
        <button
          type="button"
          className="presentation-preview-close"
          onClick={onClose}
          aria-label="Close presentation preview"
        >
          <X size={16} />
        </button>
      </header>

      <div className="presentation-preview-body">
        <section className="presentation-tone">
          <div className="presentation-tone-label">Tone</div>
          <div className="presentation-tone-controls">
            {toneOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`presentation-tone-button${
                  tone === option ? ' is-active' : ''
                }`}
                onClick={() => onToneChange(option)}
              >
                {formatToneLabel(option)}
              </button>
            ))}
          </div>
        </section>

        <section className="presentation-outline">
          <div className="presentation-outline-header">
            <span>Slides</span>
            <span className="presentation-outline-count">{outlineItems.length}</span>
          </div>
          <ol className="presentation-outline-list">
            {outlineItems.map((item, index) => (
              <li
                key={item.slideId}
                className={`presentation-outline-item${
                  item.isRemoved ? ' is-removed' : ''
                }`}
              >
                <div className="presentation-outline-index">{index + 1}</div>
                <div className="presentation-outline-content">
                  <div className="presentation-outline-title">{item.title}</div>
                  <div className="presentation-outline-meta">
                    {item.typeLabel} - {item.sourceLabel}
                  </div>
                </div>
                <button
                  type="button"
                  className="presentation-outline-toggle"
                  onClick={() => onToggleSlide(item.slideId)}
                >
                  {item.isRemoved ? 'Include' : 'Remove'}
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className="presentation-preview-footer">
        <button
          type="button"
          className="presentation-export-button"
          onClick={onExport}
          disabled={isExportDisabled}
        >
          Export PowerPoint (.pptx)
        </button>
        {exportStatus && (
          <p
            className={`presentation-export-status${
              exportStatus.kind === 'error' ? ' is-error' : ''
            }`}
            role="status"
            aria-live="polite"
          >
            {exportStatus.message}
          </p>
        )}
      </div>
    </aside>
  );
};
