import React, { useState, useEffect } from 'react';
import { Check, X, RotateCw, Undo } from 'lucide-react';
import './AIChangePreview.css';

interface AIChangePreviewProps {
  originalText: string;
  newText: string;
  position: { x: number; y: number };
  onAccept: () => void;
  onReject: () => void;
  onRetry: () => void;
  onClose: () => void;
}

export const AIChangePreview: React.FC<AIChangePreviewProps> = ({
  originalText,
  newText,
  position,
  onAccept,
  onReject,
  onRetry,
  onClose,
}) => {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    // Auto-hide after 30 seconds
    const timer = setTimeout(() => {
      setIsVisible(false);
      onClose();
    }, 30000);

    return () => clearTimeout(timer);
  }, [onClose]);

  if (!isVisible) return null;

  return (
    <div
      className="ai-change-preview"
      style={{
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        zIndex: 9999,
      }}
    >
      <div className="ai-change-header">
        <span className="ai-change-title">✨ AI Suggestion</span>
        <button className="ai-change-close" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <div className="ai-change-content">
        {/* Original Text */}
        <div className="ai-change-section">
          <div className="ai-change-label">Original:</div>
          <div className="ai-change-text ai-change-original">
            {originalText}
          </div>
        </div>

        {/* Arrow */}
        <div className="ai-change-arrow">↓</div>

        {/* New Text */}
        <div className="ai-change-section">
          <div className="ai-change-label">Suggested:</div>
          <div className="ai-change-text ai-change-new">
            {newText}
          </div>
        </div>
      </div>

      <div className="ai-change-actions">
        <button
          className="ai-change-btn ai-change-accept"
          onClick={onAccept}
          title="Accept change"
        >
          <Check size={16} />
          <span>Accept</span>
        </button>

        <button
          className="ai-change-btn ai-change-retry"
          onClick={onRetry}
          title="Try again"
        >
          <RotateCw size={16} />
          <span>Retry</span>
        </button>

        <button
          className="ai-change-btn ai-change-reject"
          onClick={onReject}
          title="Undo change"
        >
          <Undo size={16} />
          <span>Undo</span>
        </button>
      </div>

      <div className="ai-change-tip">
        Press ESC to dismiss • Auto-hide in 30s
      </div>
    </div>
  );
};
