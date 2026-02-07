import React from 'react';
import { AUDIENCE_VARIANTS, type AudienceVariant } from '../../canvas/audienceVariants';
import type { UndoRedoState } from './types';
import './SystemTopBar.css';

interface SystemTopBarProps {
  undoRedoState: UndoRedoState | null;
  currentView: AudienceVariant;
  onViewChange: (variant: AudienceVariant) => void;
  onReviewSummaryOpen?: () => void;
  reviewSummaryActive?: boolean;
}

const VIEW_ORDER: AudienceVariant[] = ['detailed', 'board', 'executive'];

export const SystemTopBar: React.FC<SystemTopBarProps> = ({
  undoRedoState,
  currentView,
  onViewChange,
  onReviewSummaryOpen,
  reviewSummaryActive = false,
}) => {
  const orderedVariants = VIEW_ORDER.map((target) =>
    AUDIENCE_VARIANTS.find((variant) => variant.id === target),
  ).filter(Boolean) as typeof AUDIENCE_VARIANTS;

  return (
    <div className="system-top-bar">
      <div className="system-top-bar-group">
        <button
          type="button"
          className="system-top-bar-btn"
          onClick={undoRedoState?.handleUndo}
          disabled={!undoRedoState?.canUndo}
          aria-label="Undo"
          title="Undo"
        >
          <span aria-hidden="true">↺</span>
        </button>
        <button
          type="button"
          className="system-top-bar-btn"
          onClick={undoRedoState?.handleRedo}
          disabled={!undoRedoState?.canRedo}
          aria-label="Redo"
          title="Redo"
        >
          <span aria-hidden="true">↻</span>
        </button>
      </div>
      <div className="system-top-bar-filler" />
      <div className="system-top-bar-group">
        {onReviewSummaryOpen && (
          <button
            type="button"
            className={`system-top-bar-review-btn ${
              reviewSummaryActive ? 'active' : ''
            }`}
            onClick={onReviewSummaryOpen}
          >
            Reviewer Summary
          </button>
        )}
        {orderedVariants.map((variant) => (
          <button
            key={variant.id}
            type="button"
            className={`system-top-bar-view-btn ${currentView === variant.id ? 'active' : ''}`}
            onClick={() => onViewChange(variant.id)}
          >
            {variant.label}
          </button>
        ))}
      </div>
    </div>
  );
};
