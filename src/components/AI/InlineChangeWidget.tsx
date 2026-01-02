import React, { useState, useEffect } from 'react';
import { RotateCw, Undo2 } from 'lucide-react';
import './InlineChangeWidget.css';

interface InlineChangeWidgetProps {
  position: { x: number; y: number };
  onReject: () => void;
  onRedo: () => void;
  canRetry: boolean;
}

export const InlineChangeWidget: React.FC<InlineChangeWidgetProps> = ({
  position,
  onReject,
  onRedo,
  canRetry,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(true);

  // Auto-hide after 15 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
    }, 15000);

    return () => clearTimeout(timer);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.inline-change-widget')) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [isOpen]);

  if (!isVisible) return null;

  return (
    <span 
      className="inline-change-widget"
      style={{
        position: 'absolute',
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      {/* Small icon */}
      <button
        className="change-icon"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        title="Change options"
      >
        ⚙️
      </button>

      {/* Dropdown menu */}
      {isOpen && (
        <div className="change-dropdown">
          <button
            className="change-option reject"
            onClick={(e) => {
              e.stopPropagation();
              onReject();
              setIsVisible(false);
            }}
          >
            <Undo2 size={14} />
            <span>Reject</span>
          </button>

          {canRetry && (
            <button
              className="change-option redo"
              onClick={(e) => {
                e.stopPropagation();
                onRedo();
                setIsOpen(false);
              }}
            >
              <RotateCw size={14} />
              <span>Redo</span>
            </button>
          )}
        </div>
      )}
    </span>
  );
};
