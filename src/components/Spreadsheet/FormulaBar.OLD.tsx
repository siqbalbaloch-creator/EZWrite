// FormulaBar.tsx - Formula input bar at the top

import React, { useState, useEffect } from 'react';
import { useSpreadsheetStore } from '../../stores/spreadsheetStore';
import { Calculator } from 'lucide-react';

export const FormulaBar: React.FC = () => {
  const { activeCell, getCell, setCellValue, setCellFormula } = useSpreadsheetStore();
  
  const [formulaValue, setFormulaValue] = useState('');
  
  const cell = activeCell ? getCell(activeCell) : null;
  
  // Update formula bar when active cell changes
  useEffect(() => {
    if (cell) {
      setFormulaValue(cell.formula || cell.value?.toString() || '');
    } else {
      setFormulaValue('');
    }
  }, [cell, activeCell]);
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCell) return;
    
    if (formulaValue.startsWith('=')) {
      setCellFormula(activeCell, formulaValue);
    } else {
      const numValue = parseFloat(formulaValue);
      setCellValue(activeCell, isNaN(numValue) ? formulaValue : numValue);
    }
  };
  
  const insertFunction = (func: string) => {
    setFormulaValue(prev => prev + func);
  };
  
  return (
    <div className="formula-bar">
      <div className="formula-bar-cell-ref">
        <span className="cell-ref-label">{activeCell || '—'}</span>
      </div>
      
      <div className="formula-bar-functions">
        <button
          onClick={() => insertFunction('=SUM(')}
          title="Sum"
          className="formula-btn"
        >
          ∑
        </button>
        <button
          onClick={() => insertFunction('=AVERAGE(')}
          title="Average"
          className="formula-btn"
        >
          μ
        </button>
        <button
          onClick={() => insertFunction('=COUNT(')}
          title="Count"
          className="formula-btn"
        >
          #
        </button>
        <button
          onClick={() => insertFunction('=MAX(')}
          title="Max"
          className="formula-btn"
        >
          ↑
        </button>
        <button
          onClick={() => insertFunction('=MIN(')}
          title="Min"
          className="formula-btn"
        >
          ↓
        </button>
      </div>
      
      <form onSubmit={handleSubmit} className="formula-bar-input-wrapper">
        <Calculator size={16} className="formula-icon" />
        <input
          type="text"
          value={formulaValue}
          onChange={(e) => setFormulaValue(e.target.value)}
          placeholder="Enter value or formula (=SUM(A1:A10))"
          className="formula-input"
        />
      </form>
    </div>
  );
};
