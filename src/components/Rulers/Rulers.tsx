import React from 'react';
import './Rulers.css';

interface RulersProps {
  isDarkMode: boolean;
}

export const Rulers: React.FC<RulersProps> = ({ isDarkMode }) => {
  // Generate ruler marks (in inches, 0-8 inches for standard letter)
  const horizontalMarks = Array.from({ length: 9 }, (_, i) => i);
  const verticalMarks = Array.from({ length: 12 }, (_, i) => i);

  return (
    <>
      {/* Horizontal Ruler */}
      <div className={`ruler ruler-horizontal ${isDarkMode ? 'dark' : ''}`}>
        <div className="ruler-marks">
          {horizontalMarks.map((mark) => (
            <div key={mark} className="ruler-mark">
              <div className="ruler-tick ruler-tick-major"></div>
              <span className="ruler-number">{mark}</span>
              {/* Quarter inch marks */}
              {mark < 8 && (
                <>
                  <div className="ruler-tick ruler-tick-quarter"></div>
                  <div className="ruler-tick ruler-tick-half"></div>
                  <div className="ruler-tick ruler-tick-quarter"></div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Vertical Ruler */}
      <div className={`ruler ruler-vertical ${isDarkMode ? 'dark' : ''}`}>
        <div className="ruler-marks">
          {verticalMarks.map((mark) => (
            <div key={mark} className="ruler-mark">
              <div className="ruler-tick ruler-tick-major"></div>
              <span className="ruler-number">{mark}</span>
              {/* Quarter inch marks */}
              {mark < 11 && (
                <>
                  <div className="ruler-tick ruler-tick-quarter"></div>
                  <div className="ruler-tick ruler-tick-half"></div>
                  <div className="ruler-tick ruler-tick-quarter"></div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
};
