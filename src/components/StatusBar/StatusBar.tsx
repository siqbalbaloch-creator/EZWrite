import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import './StatusBar.css';

interface StatusBarProps {
  isDarkMode: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({ isDarkMode }) => {
  const [zoom, setZoom] = useState(100);
  const [showZoomMenu, setShowZoomMenu] = useState(false);

  const zoomLevels = [50, 75, 90, 100, 125, 150, 200];

  const handleZoomChange = (newZoom: number) => {
    setZoom(newZoom);
    const editorElement = document.querySelector('.ProseMirror') as HTMLElement;
    if (editorElement) {
      editorElement.style.transform = `scale(${newZoom / 100})`;
      editorElement.style.transformOrigin = 'top center';
    }
  };

  const zoomIn = () => {
    const currentIndex = zoomLevels.indexOf(zoom);
    if (currentIndex < zoomLevels.length - 1) {
      handleZoomChange(zoomLevels[currentIndex + 1]);
    }
  };

  const zoomOut = () => {
    const currentIndex = zoomLevels.indexOf(zoom);
    if (currentIndex > 0) {
      handleZoomChange(zoomLevels[currentIndex - 1]);
    }
  };

  return (
    <div className={`status-bar ${isDarkMode ? 'dark' : ''}`}>
      {/* Left Section - Page Info */}
      <div className="status-section">
        <span className="status-item">Page 1 of 1</span>
        <span className="status-divider">|</span>
        <span className="status-item">Words: 0</span>
      </div>

      {/* Center Section - Page Size */}
      <div className="status-section">
        <span className="status-item">Letter (8.5" × 11")</span>
      </div>

      {/* Right Section - Zoom */}
      <div className="status-section status-zoom">
        <button
          className="zoom-btn"
          onClick={zoomOut}
          disabled={zoom === zoomLevels[0]}
          title="Zoom out"
        >
          <Minus size={14} />
        </button>
        
        <div className="zoom-slider-container">
          <input
            type="range"
            min={zoomLevels[0]}
            max={zoomLevels[zoomLevels.length - 1]}
            value={zoom}
            onChange={(e) => handleZoomChange(parseInt(e.target.value))}
            className="zoom-slider"
            step="5"
          />
        </div>

        <button
          className={`zoom-level ${showZoomMenu ? 'active' : ''}`}
          onClick={() => setShowZoomMenu(!showZoomMenu)}
          title="Zoom level"
        >
          {zoom}%
        </button>

        {showZoomMenu && (
          <div className="zoom-menu">
            {zoomLevels.map((level) => (
              <button
                key={level}
                className={`zoom-menu-item ${zoom === level ? 'active' : ''}`}
                onClick={() => {
                  handleZoomChange(level);
                  setShowZoomMenu(false);
                }}
              >
                {level}%
              </button>
            ))}
          </div>
        )}

        <button
          className="zoom-btn"
          onClick={zoomIn}
          disabled={zoom === zoomLevels[zoomLevels.length - 1]}
          title="Zoom in"
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
};
