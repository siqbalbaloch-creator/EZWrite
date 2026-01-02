import React, { useEffect } from 'react';
import { Check, Undo, RotateCw, X } from 'lucide-react';
import './AIChangePopup.css';

interface AIChangePopupProps {
  original: string;
  modified: string;
  position: { x: number; y: number };
  canRetry: boolean;
  onAccept: () => void;
  onUndo: () => void;
  onRetry: () => void;
  onClose: () => void;
}

export const AIChangePopup: React.FC<AIChangePopupProps> = ({
  original,
  modified,
  position,
  canRetry,
  onAccept,
  onUndo,
  onRetry,
  onClose,
}) => {
  
  // Auto-close after 30 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 30000);
    
    return () => clearTimeout(timer);
  }, [onClose]);
  
  // ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
  
  return (
    <div
      className="ai-change-popup"
      style={{
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      {/* Header */}
      <div className="popup-header">
        <span className="popup-title">✨ AI Change Applied</span>
        <button className="popup-close" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      
      {/* Content */}
      <div className="popup-content">
        {/* Original Text */}
        <div className="change-section">
          <div className="change-label">Original:</div>
          <div className="change-text change-original">
            {original.length > 100 ? original.substring(0, 100) + '...' : original}
          </div>
        </div>
        
        {/* Arrow */}
        <div className="change-arrow">↓</div>
        
        {/* Modified Text */}
        <div className="change-section">
          <div className="change-label">Modified:</div>
          <div className="change-text change-modified">
            {modified.length > 100 ? modified.substring(0, 100) + '...' : modified}
          </div>
        </div>
      </div>
      
      {/* Actions */}
      <div className="popup-actions">
        <button
          className="popup-btn popup-accept"
          onClick={onAccept}
          title="Keep this change"
        >
          <Check size={16} />
          <span>Accept</span>
        </button>
        
        {canRetry && (
          <button
            className="popup-btn popup-retry"
            onClick={onRetry}
            title="Try a different version"
          >
            <RotateCw size={16} />
            <span>Retry</span>
          </button>
        )}
        
        <button
          className="popup-btn popup-undo"
          onClick={onUndo}
          title="Revert to original"
        >
          <Undo size={16} />
          <span>Undo</span>
        </button>
      </div>
      
      {/* Tip */}
      <div className="popup-tip">
        Press ESC to dismiss • Auto-close in 30s
      </div>
    </div>
  );
};
