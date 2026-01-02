import React, { useState, useEffect } from 'react';
import { Editor } from '@tiptap/react';
import { Sparkles, Loader2, ChevronDown, ChevronRight, Check, X, RotateCw } from 'lucide-react';
import { 
  contextDetector, 
  DetectedContext, 
  ContextSuggestion,
  IMPROVE_AI_SUGGESTIONS,
  FORMATTING_SUGGESTIONS,
} from '../../Services/intelligentContextDetector';
import './MagicalAISidebar.css';

interface MagicalAISidebarProps {
  editor: Editor | null;
  isVisible?: boolean;
}

interface InlineWidget {
  id: string;
  position: number;
  canRetry: boolean;
  action: string;
  from: number;
  to: number;
}

export const MagicalAISidebar: React.FC<MagicalAISidebarProps> = ({
  editor,
  isVisible = true,
}) => {
  const [contexts, setContexts] = useState<DetectedContext[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingId, setProcessingId] = useState<string>('');
  const [inlineWidgets, setInlineWidgets] = useState<InlineWidget[]>([]);
  const [expandedDropdown, setExpandedDropdown] = useState<string | null>(null);
  
  const [showTableCreator, setShowTableCreator] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  
  const [showFontSize, setShowFontSize] = useState(false);
  const [fontSize, setFontSize] = useState(16);

  useEffect(() => {
    if (!editor || !isVisible) return;

    const analyze = () => {
      const detectedContexts = contextDetector.analyzeContext(editor);
      setContexts(detectedContexts);
    };

    analyze();

    let timeout: NodeJS.Timeout;
    const handleUpdate = () => {
      clearTimeout(timeout);
      timeout = setTimeout(analyze, 300);
    };

    editor.on('update', handleUpdate);
    editor.on('selectionUpdate', handleUpdate);

    return () => {
      editor.off('update', handleUpdate);
      editor.off('selectionUpdate', handleUpdate);
      clearTimeout(timeout);
    };
  }, [editor, isVisible]);

  const executeSuggestion = async (suggestion: ContextSuggestion, context?: DetectedContext) => {
    if (!editor || isProcessing) return;

    if (suggestion.action === 'improve-group') {
      setExpandedDropdown(expandedDropdown === 'improve' ? null : 'improve');
      return;
    }
    if (suggestion.action === 'formatting-group') {
      setExpandedDropdown(expandedDropdown === 'formatting' ? null : 'formatting');
      return;
    }
    if (suggestion.action === 'insert-table') {
      setShowTableCreator(true);
      return;
    }
    if (suggestion.action === 'font-size') {
      setShowFontSize(true);
      return;
    }

    setIsProcessing(true);
    setProcessingId(suggestion.id);

    try {
      let from, to, selectedText;
      
      if (context?.errorRange) {
        from = context.errorRange.from;
        to = context.errorRange.to;
        selectedText = context.errorRange.text;
      } else {
        const selection = editor.state.selection;
        from = selection.from;
        to = selection.to;
        selectedText = editor.state.doc.textBetween(from, to);
      }

      const result = await performAction(suggestion.action, selectedText, editor, context);

      if (result.success && result.modified && suggestion.canRetry !== undefined) {
        // FIXED: Use replaceRange to preserve structure
        editor
          .chain()
          .focus()
          .insertContentAt({ from, to }, result.modified, {
            updateSelection: false,
          })
          .run();

        // Get NEW position after replacement
        const newTo = from + result.modified.length;

        const widget: InlineWidget = {
          id: Date.now().toString(),
          position: newTo,
          canRetry: suggestion.canRetry,
          action: suggestion.action,
          from,
          to: newTo,
        };

        setInlineWidgets(prev => [...prev, widget]);

        setTimeout(() => {
          setInlineWidgets(prev => prev.filter(w => w.id !== widget.id));
        }, 15000);
      }
    } catch (error) {
      console.error('Action failed:', error);
    } finally {
      setIsProcessing(false);
      setProcessingId('');
    }
  };

  const handleCreateTable = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertTable({ rows: tableRows, cols: tableCols, withHeaderRow: false })
      .run();
    setShowTableCreator(false);
    setTableRows(3);
    setTableCols(3);
  };

  const handleFontSize = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .setFontSize(`${fontSize}px`)
      .run();
    setShowFontSize(false);
  };

  const handleReject = (widgetId: string) => {
    const widget = inlineWidgets.find(w => w.id === widgetId);
    if (!widget || !editor) return;

    // Use stored positions
    editor.commands.undo();
    setInlineWidgets(prev => prev.filter(w => w.id !== widgetId));
  };

  const handleRedo = async (widgetId: string) => {
    const widget = inlineWidgets.find(w => w.id === widgetId);
    if (!widget || !editor) return;

    setIsProcessing(true);

    try {
      const currentText = editor.state.doc.textBetween(widget.from, widget.to);
      const result = await performAction(widget.action, currentText, editor);

      if (result.success && result.modified) {
        editor
          .chain()
          .focus()
          .insertContentAt({ from: widget.from, to: widget.to }, result.modified, {
            updateSelection: false,
          })
          .run();

        setInlineWidgets(prev =>
          prev.map(w =>
            w.id === widgetId ? { ...w, to: widget.from + result.modified!.length } : w
          )
        );
      }
    } catch (error) {
      console.error('Redo failed:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isVisible || !editor) return null;

  const primaryContext = contexts.length > 0 ? contexts[0] : null;

  return (
    <>
      <div className="magical-ai-sidebar">
        <div className="sidebar-header">
          <div className="header-icon">
            <Sparkles size={18} className="sparkle" />
          </div>
          <span className="sidebar-title">AI Assistant</span>
        </div>

        {!primaryContext && (
          <div className="sidebar-empty">
            <div className="empty-gradient">
              <Sparkles size={40} className="empty-sparkle" />
            </div>
            <div className="empty-title">Start writing...</div>
            <div className="empty-hints">
              <div className="hint-item">💬 Type "insert a table"</div>
              <div className="hint-item">✨ Select text to improve</div>
              <div className="hint-item">🎨 Choose formatting options</div>
            </div>
          </div>
        )}

        {primaryContext && (
          <div className="sidebar-context">
            <div className="context-badge">{primaryContext.message}</div>

            {showTableCreator && (
              <div className="modern-panel">
                <div className="panel-title">Create Table</div>
                <div className="control-group">
                  <label>Rows</label>
                  <div className="stepper">
                    <button onClick={() => setTableRows(Math.max(1, tableRows - 1))}>−</button>
                    <span>{tableRows}</span>
                    <button onClick={() => setTableRows(tableRows + 1)}>+</button>
                  </div>
                </div>
                <div className="control-group">
                  <label>Columns</label>
                  <div className="stepper">
                    <button onClick={() => setTableCols(Math.max(1, tableCols - 1))}>−</button>
                    <span>{tableCols}</span>
                    <button onClick={() => setTableCols(tableCols + 1)}>+</button>
                  </div>
                </div>
                <div className="panel-actions">
                  <button className="btn-primary" onClick={handleCreateTable}>Create</button>
                  <button className="btn-secondary" onClick={() => setShowTableCreator(false)}>Cancel</button>
                </div>
              </div>
            )}

            {showFontSize && (
              <div className="modern-panel">
                <div className="panel-title">Font Size</div>
                <div className="control-group">
                  <label>Size (px)</label>
                  <div className="stepper">
                    <button onClick={() => setFontSize(Math.max(8, fontSize - 2))}>−</button>
                    <span>{fontSize}</span>
                    <button onClick={() => setFontSize(Math.min(72, fontSize + 2))}>+</button>
                  </div>
                </div>
                <div className="panel-actions">
                  <button className="btn-primary" onClick={handleFontSize}>Apply</button>
                  <button className="btn-secondary" onClick={() => setShowFontSize(false)}>Cancel</button>
                </div>
              </div>
            )}

            {!showTableCreator && !showFontSize && (
              <div className="suggestions-modern">
                {primaryContext.suggestions.map((suggestion) => (
                  <div key={suggestion.id} className="suggestion-item">
                    <button
                      className="modern-btn"
                      onClick={() => executeSuggestion(suggestion, primaryContext)}
                      disabled={isProcessing}
                    >
                      <span className="btn-icon">{suggestion.icon}</span>
                      <span className="btn-label">{suggestion.label}</span>
                      {(suggestion.action === 'improve-group' || suggestion.action === 'formatting-group') && (
                        expandedDropdown === suggestion.action.replace('-group', '') ? 
                          <ChevronDown size={16} className="btn-arrow" /> :
                          <ChevronRight size={16} className="btn-arrow" />
                      )}
                      {processingId === suggestion.id && <Loader2 size={16} className="btn-spinner" />}
                    </button>

                    {suggestion.action === 'improve-group' && expandedDropdown === 'improve' && (
                      <div className="dropdown-modern">
                        {IMPROVE_AI_SUGGESTIONS.map((sub) => (
                          <button
                            key={sub.id}
                            className="dropdown-item"
                            onClick={() => executeSuggestion(sub)}
                            disabled={isProcessing}
                          >
                            <span className="item-icon">{sub.icon}</span>
                            <span className="item-label">{sub.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {suggestion.action === 'formatting-group' && expandedDropdown === 'formatting' && (
                      <div className="dropdown-modern">
                        {FORMATTING_SUGGESTIONS.map((sub) => (
                          <button
                            key={sub.id}
                            className="dropdown-item"
                            onClick={() => executeSuggestion(sub)}
                            disabled={isProcessing}
                          >
                            <span className="item-icon">{sub.icon}</span>
                            <span className="item-label">{sub.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {inlineWidgets.map((widget) => (
        <InlineWidgetModern
          key={widget.id}
          widgetId={widget.id}
          editor={editor}
          position={widget.position}
          canRetry={widget.canRetry}
          onReject={() => handleReject(widget.id)}
          onRedo={() => handleRedo(widget.id)}
        />
      ))}
    </>
  );
};

interface InlineWidgetProps {
  widgetId: string;
  editor: Editor;
  position: number;
  canRetry: boolean;
  onReject: () => void;
  onRedo: () => void;
}

const InlineWidgetModern: React.FC<InlineWidgetProps> = ({
  editor,
  position,
  canRetry,
  onReject,
  onRedo,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });

  useEffect(() => {
    try {
      const resolved = editor.view.coordsAtPos(position);
      setCoords({ x: resolved.right + 4, y: resolved.top });
    } catch (e) {
      console.error('Failed to get coordinates:', e);
    }
  }, [editor, position]);

  return (
    <span 
      className="inline-widget-modern"
      style={{
        position: 'absolute',
        left: `${coords.x}px`,
        top: `${coords.y}px`,
        zIndex: 10000,
      }}
    >
      <button
        className="widget-trigger"
        onClick={() => setIsOpen(!isOpen)}
      >
        <Sparkles size={12} />
      </button>

      {isOpen && (
        <div className="widget-menu">
          <button className="widget-action reject" onClick={onReject}>
            <X size={14} />
            <span>Reject</span>
          </button>
          {canRetry && (
            <button className="widget-action redo" onClick={onRedo}>
              <RotateCw size={14} />
              <span>Redo</span>
            </button>
          )}
        </div>
      )}
    </span>
  );
};

async function performAction(
  action: string,
  text: string,
  editor: Editor,
  context?: DetectedContext
): Promise<{ success: boolean; modified?: string }> {
  
  await new Promise(resolve => setTimeout(resolve, 800));

  switch (action) {
    case 'fix-grammar':
      if (context?.details?.fix) {
        return { success: true, modified: context.details.fix };
      }
      let fixed = text;
      fixed = fixed.replace(/\b(she|She)\s+(is|was)\s+a\s+(boy|man)\b/gi, (match) => {
        return match.replace(/\b(she|She)/gi, 'he');
      });
      fixed = fixed.replace(/\b(he|He)\s+(is|was)\s+a\s+(girl|woman)\b/gi, (match) => {
        return match.replace(/\b(he|He)/gi, 'she');
      });
      return { success: true, modified: fixed };

    case 'rephrase':
      return { success: true, modified: text + ' [rephrased]' };

    case 'make-formal':
      return { success: true, modified: 'It is noteworthy that ' + text.toLowerCase() };

    case 'make-shorter':
      const words = text.split(' ');
      return { success: true, modified: words.slice(0, Math.ceil(words.length * 0.6)).join(' ') + '...' };

    case 'make-longer':
      return { success: true, modified: text + ', elaborating further on this matter' };

    case 'simplify':
      return { success: true, modified: text.toLowerCase().replace(/\b(utilize|implement)\b/gi, 'use') };

    case 'toggle-bold':
      editor.chain().focus().toggleBold().run();
      return { success: true };

    case 'toggle-italic':
      editor.chain().focus().toggleItalic().run();
      return { success: true };

    case 'toggle-underline':
      editor.chain().focus().toggleUnderline().run();
      return { success: true };

    case 'align-left':
      editor.chain().focus().setTextAlign('left').run();
      return { success: true };

    case 'align-center':
      editor.chain().focus().setTextAlign('center').run();
      return { success: true };

    case 'align-right':
      editor.chain().focus().setTextAlign('right').run();
      return { success: true };

    case 'toggle-bullet-list':
      editor.chain().focus().toggleBulletList().run();
      return { success: true };

    case 'toggle-numbered-list':
      editor.chain().focus().toggleOrderedList().run();
      return { success: true };

    default:
      return { success: false };
  }
}
