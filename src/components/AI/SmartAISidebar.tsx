import React, { useState, useEffect } from 'react';
import { Editor } from '@tiptap/react';
import { Sparkles, Loader2 } from 'lucide-react';
import { contextDetector, ContextAnalysis } from '../../Services/contextDetector';
import { suggestionGenerator, Suggestion } from '../../Services/suggestionGenerator';
import { AIChangePopup } from './AIChangePopup';
import './SmartAISidebar.css';

interface SmartAISidebarProps {
  editor: Editor | null;
  isVisible?: boolean;
}

interface ChangeState {
  original: string;
  modified: string;
  position: { x: number; y: number };
  canRetry: boolean;
  action: string;
  from: number;
  to: number;
}

export const SmartAISidebar: React.FC<SmartAISidebarProps> = ({
  editor,
  isVisible = true,
}) => {
  const [context, setContext] = useState<ContextAnalysis | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingId, setProcessingId] = useState<string>('');
  const [changeState, setChangeState] = useState<ChangeState | null>(null);

  // Analyze context on selection change
  useEffect(() => {
    if (!editor || !isVisible) return;

    const updateContext = () => {
      const analysis = contextDetector.analyzeContext(editor);
      setContext(analysis);

      // Generate suggestions based on context
      const newSuggestions = suggestionGenerator.generateSuggestions(
        analysis.documentType,
        analysis.selectionType
      );
      setSuggestions(newSuggestions);
    };

    // Initial analysis
    updateContext();

    // Update on selection or content change
    editor.on('selectionUpdate', updateContext);
    editor.on('update', updateContext);

    return () => {
      editor.off('selectionUpdate', updateContext);
      editor.off('update', updateContext);
    };
  }, [editor, isVisible]);

  // Execute action
  const executeAction = async (suggestion: Suggestion) => {
    if (!editor || isProcessing) return;

    setIsProcessing(true);
    setProcessingId(suggestion.id);

    try {
      const { from, to } = editor.state.selection;
      const selectedText = editor.state.doc.textBetween(from, to);

      // Simulate AI processing (replace with actual AI call)
      await new Promise(resolve => setTimeout(resolve, 1500));

      // Execute the action
      const result = await performAction(suggestion.action, selectedText, editor);

      if (result.success) {
        // Show change popup
        const rect = editor.view.coordsAtPos(from);
        setChangeState({
          original: selectedText,
          modified: result.newText || '',
          position: { x: rect.left + 20, y: rect.top + 20 },
          canRetry: suggestion.needsRetry,
          action: suggestion.action,
          from,
          to,
        });
      }
    } catch (error) {
      console.error('Action failed:', error);
      alert('Action failed: ' + (error as Error).message);
    } finally {
      setIsProcessing(false);
      setProcessingId('');
    }
  };

  // Handle Accept
  const handleAccept = () => {
    setChangeState(null);
  };

  // Handle Undo
  const handleUndo = () => {
    if (!editor || !changeState) return;

    const { from, to, original } = changeState;
    editor
      .chain()
      .focus()
      .insertContentAt({ from, to }, original)
      .run();

    setChangeState(null);
  };

  // Handle Retry
  const handleRetry = async () => {
    if (!editor || !changeState) return;

    const { action, from, to } = changeState;
    const selectedText = editor.state.doc.textBetween(from, to);

    setIsProcessing(true);

    try {
      // Simulate AI retry (replace with actual AI call)
      await new Promise(resolve => setTimeout(resolve, 1500));

      const result = await performAction(action, selectedText, editor);

      if (result.success) {
        setChangeState({
          ...changeState,
          modified: result.newText || '',
        });
      }
    } catch (error) {
      console.error('Retry failed:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isVisible || !editor) return null;

  return (
    <>
      <div className="smart-ai-sidebar">
        {/* Header */}
        <div className="sidebar-header">
          <Sparkles size={16} className="sparkle-icon" />
          <span className="sidebar-title">AI Assistant</span>
        </div>

        {/* Context Display */}
        {context && (
          <div className="context-display">
            <div className="context-type">
              {contextDetector.getDocumentTypeLabel(context.documentType)}
            </div>
            {context.selectionType !== 'none' && (
              <div className="context-selection">
                {contextDetector.getSelectionTypeLabel(context.selectionType)}
              </div>
            )}
          </div>
        )}

        {/* Suggestions */}
        <div className="suggestions-section">
          {suggestions.length > 0 ? (
            <>
              <div className="suggestions-header">Quick Actions</div>
              <div className="suggestions-list">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    className="suggestion-button"
                    onClick={() => executeAction(suggestion)}
                    disabled={isProcessing}
                    title={suggestion.description}
                  >
                    <span className="suggestion-icon">{suggestion.icon}</span>
                    <span className="suggestion-label">{suggestion.label}</span>
                    {processingId === suggestion.id && (
                      <Loader2 size={14} className="spinner" />
                    )}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="no-suggestions">
              <span className="no-suggestions-text">
                {context?.selectionType === 'none'
                  ? 'Select text to see suggestions'
                  : 'No suggestions available'}
              </span>
            </div>
          )}
        </div>

        {/* Stats */}
        {context && context.wordCount > 0 && (
          <div className="sidebar-stats">
            <div className="stat-item">
              <span className="stat-value">{context.wordCount}</span>
              <span className="stat-label">words</span>
            </div>
          </div>
        )}
      </div>

      {/* Change Popup */}
      {changeState && (
        <AIChangePopup
          original={changeState.original}
          modified={changeState.modified}
          position={changeState.position}
          canRetry={changeState.canRetry}
          onAccept={handleAccept}
          onUndo={handleUndo}
          onRetry={handleRetry}
          onClose={() => setChangeState(null)}
        />
      )}
    </>
  );
};

/**
 * Perform AI action (placeholder - replace with actual AI service)
 */
async function performAction(
  action: string,
  text: string,
  editor: Editor
): Promise<{ success: boolean; newText?: string }> {
  
  // Simulate AI processing
  switch (action) {
    case 'rephrase':
      return { success: true, newText: `${text} [rephrased]` };
    
    case 'make-formal':
      return { success: true, newText: `${text} [formal tone]` };
    
    case 'make-shorter':
      return { success: true, newText: text.substring(0, Math.floor(text.length * 0.7)) + '...' };
    
    case 'make-longer':
      return { success: true, newText: `${text} with additional context and details added for clarity and depth` };
    
    case 'fix-grammar':
      return { success: true, newText: `${text} [grammar fixed]` };
    
    case 'simplify':
      return { success: true, newText: `${text} [simplified]` };
    
    case 'add-table-number':
      editor.commands.insertContentAt(
        editor.state.selection.from,
        '<p><strong>Table 1:</strong></p>'
      );
      return { success: true };
    
    case 'add-figure-number':
      editor.commands.insertContentAt(
        editor.state.selection.from,
        '<p><strong>Figure 1:</strong></p>'
      );
      return { success: true };
    
    case 'add-column-left':
      editor.commands.addColumnBefore();
      return { success: true };
    
    case 'add-column-right':
      editor.commands.addColumnAfter();
      return { success: true };
    
    case 'add-row-above':
      editor.commands.addRowBefore();
      return { success: true };
    
    case 'add-row-below':
      editor.commands.addRowAfter();
      return { success: true };
    
    case 'center-text':
      // Apply center alignment to table cells
      return { success: true };
    
    case 'format-table':
      // Apply table formatting
      return { success: true };
    
    case 'add-table-caption':
      editor.commands.insertContentAt(
        editor.state.selection.to,
        '<p><em>Table caption goes here</em></p>'
      );
      return { success: true };
    
    case 'add-image-caption':
      editor.commands.insertContentAt(
        editor.state.selection.to,
        '<p><em>Figure caption goes here</em></p>'
      );
      return { success: true };
    
    case 'format-whole-document':
      alert('Formatting whole document... (AI integration needed)');
      return { success: true };
    
    case 'add-all-headings':
      alert('Adding headings... (AI integration needed)');
      return { success: true };
    
    case 'add-table-of-contents':
      editor.commands.insertContent(
        '<h2>Table of Contents</h2><ol><li>Section 1</li><li>Section 2</li><li>Section 3</li></ol>'
      );
      return { success: true };
    
    default:
      return { success: false };
  }
}
