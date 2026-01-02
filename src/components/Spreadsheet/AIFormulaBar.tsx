// AIFormulaBar.tsx - Natural language to formula conversion

import React, { useState, useEffect } from 'react';
import { useSpreadsheetStore } from '../../stores/spreadsheetStore';
import { Sparkles, Calculator, Send } from 'lucide-react';
import { aiProvider } from '../../Services/aiProvider';

export const AIFormulaBar: React.FC = () => {
  const { activeCell, getCell, setCellValue, setCellFormula, selectedCells } = useSpreadsheetStore();
  
  const [promptValue, setPromptValue] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [generatedFormula, setGeneratedFormula] = useState('');
  
  const cell = activeCell ? getCell(activeCell) : null;
  
  // Update prompt when active cell changes (show current formula)
  useEffect(() => {
    if (cell?.formula) {
      // Don't overwrite user's prompt
      if (!promptValue) {
        setPromptValue(cell.formula);
      }
    }
  }, [cell, activeCell]);
  
  // ✅ FEATURE #3: Convert natural language to formula
  const handleAIRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCell || !promptValue.trim()) return;
    
    setIsProcessing(true);
    setShowPreview(false);
    
    try {
      // Check if it's already a formula
      if (promptValue.startsWith('=')) {
        // Direct formula - just apply it
        setCellFormula(activeCell, promptValue);
        setPromptValue('');
        setIsProcessing(false);
        return;
      }
      
      // ✅ Build context for AI
      const context = buildSpreadsheetContext();
      
      // ✅ Ask AI to convert to formula
      const systemPrompt = `You are a spreadsheet formula expert. Convert natural language requests into Excel/Google Sheets formulas.

Rules:
1. Return ONLY the formula, starting with =
2. Use correct syntax: =SUM(A1:A10), =AVERAGE(B1:B20), =MAX(C1:C15)
3. Common formulas: SUM, AVERAGE, COUNT, MIN, MAX, IF, VLOOKUP, COUNTIF, SUMIF
4. If the request mentions specific cells or ranges, use them exactly
5. If no cells mentioned, suggest a reasonable range

Examples:
"sum column A" → =SUM(A:A)
"average of B1 to B10" → =AVERAGE(B1:B10)
"maximum value from B7 to B17" → =MAX(B7:B17)
"total from B13 to B23" → =SUM(B13:B23)
"count numbers in C column" → =COUNT(C:C)
"if A1 greater than 100" → =IF(A1>100,"Yes","No")

Context:
${context}`;

      const result = await aiProvider.executeCommand(
        promptValue,
        '',
        undefined,
        systemPrompt
      );
      
      const formula = result.newContent || result.message || '';
      const cleanFormula = formula.trim();
      
      // ✅ Show preview
      setGeneratedFormula(cleanFormula);
      setShowPreview(true);
      
    } catch (error) {
      console.error('AI formula generation error:', error);
      alert('Failed to generate formula. Please try rephrasing your request.');
    } finally {
      setIsProcessing(false);
    }
  };
  
  // ✅ Build context about current spreadsheet state
  const buildSpreadsheetContext = (): string => {
    const parts: string[] = [];
    
    parts.push(`Active cell: ${activeCell}`);
    
    if (selectedCells.size > 1) {
      const cellList = Array.from(selectedCells).slice(0, 10).join(', ');
      parts.push(`Selected cells: ${cellList}${selectedCells.size > 10 ? '...' : ''}`);
    }
    
    // Get some sample data from nearby cells
    // TODO: Implement this based on your needs
    
    return parts.join('\n');
  };
  
  // ✅ Apply generated formula
  const applyFormula = () => {
    if (!activeCell || !generatedFormula) return;
    
    setCellFormula(activeCell, generatedFormula);
    setPromptValue('');
    setShowPreview(false);
    setGeneratedFormula('');
  };
  
  // ✅ Regenerate with different phrasing
  const handleRegenerate = () => {
    setShowPreview(false);
    handleAIRequest(new Event('submit') as any);
  };
  
  return (
    <div className="ai-formula-bar">
      {/* Main input bar */}
      <div className="formula-bar-main">
        <div className="formula-bar-cell-ref">
          <span className="cell-ref-label">{activeCell || '—'}</span>
        </div>
        
        <form onSubmit={handleAIRequest} className="formula-bar-input-wrapper">
          <Sparkles size={18} className="formula-icon ai-icon" />
          <input
            type="text"
            value={promptValue}
            onChange={(e) => setPromptValue(e.target.value)}
            placeholder="Ask AI: 'sum B7 to B17' or '=SUM(A1:A10)'"
            className="formula-input"
            disabled={isProcessing}
          />
          <button
            type="submit"
            disabled={!promptValue.trim() || isProcessing}
            className="formula-send-btn"
            title="Generate formula (Enter)"
          >
            {isProcessing ? (
              <div className="loading-spinner" />
            ) : (
              <Send size={16} />
            )}
          </button>
        </form>
        
        {/* Quick formula buttons */}
        <div className="formula-bar-quick-buttons">
          <button
            onClick={() => setPromptValue('=SUM(')}
            title="Sum"
            className="formula-quick-btn"
          >
            Σ
          </button>
          <button
            onClick={() => setPromptValue('=AVERAGE(')}
            title="Average"
            className="formula-quick-btn"
          >
            μ
          </button>
          <button
            onClick={() => setPromptValue('=COUNT(')}
            title="Count"
            className="formula-quick-btn"
          >
            #
          </button>
        </div>
      </div>
      
      {/* ✅ Formula preview and actions */}
      {showPreview && generatedFormula && (
        <div className="formula-preview-panel">
          <div className="formula-preview-content">
            <Calculator size={16} />
            <span className="preview-label">Generated formula:</span>
            <code className="preview-formula">{generatedFormula}</code>
          </div>
          <div className="formula-preview-actions">
            <button
              onClick={applyFormula}
              className="preview-btn preview-btn-apply"
            >
              Apply to {activeCell}
            </button>
            <button
              onClick={handleRegenerate}
              className="preview-btn preview-btn-regenerate"
            >
              Regenerate
            </button>
            <button
              onClick={() => {
                setShowPreview(false);
                setGeneratedFormula('');
              }}
              className="preview-btn preview-btn-cancel"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      
      {/* ✅ Examples for guidance */}
      <div className="formula-examples">
        <span className="examples-label">Examples:</span>
        <button 
          onClick={() => setPromptValue('maximum value from B7 to B17')}
          className="example-chip"
        >
          max from B7 to B17
        </button>
        <button 
          onClick={() => setPromptValue('total from B13 to B23')}
          className="example-chip"
        >
          total B13:B23
        </button>
        <button 
          onClick={() => setPromptValue('average of column C')}
          className="example-chip"
        >
          avg column C
        </button>
      </div>
    </div>
  );
};
