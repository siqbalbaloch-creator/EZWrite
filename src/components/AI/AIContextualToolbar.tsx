import React, { useState, useEffect } from 'react';
import { Sparkles, Zap, Type, List, AlignCenter } from 'lucide-react';
//import { aiService, type DocumentType, type ContextualHint } from '../../Services/aiService';
import { aiProvider, type DocumentType, type ContextualHint } from '../../Services/aiProvider';
import './AIContextualToolbar.css';

interface AIContextualToolbarProps {
  selectedText: string;
  documentType: DocumentType;
  surroundingContext: string;
  onAction: (action: string, text: string) => void;
  position: { x: number; y: number };
}

export const AIContextualToolbar: React.FC<AIContextualToolbarProps> = ({
  selectedText,
  documentType,
  surroundingContext,
  onAction,
  position,
}) => {
  const [suggestions, setSuggestions] = useState<ContextualHint[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Load AI suggestions when text is selected
  useEffect(() => {
    if (!selectedText.trim()) return;

    const loadSuggestions = async () => {
      setIsLoading(true);
      
      try {
        const hints = await aiService.getContextualSuggestions(
          selectedText,
          documentType,
          surroundingContext
        );
        
        setSuggestions(hints);
      } catch (error) {
        console.error('Failed to load suggestions:', error);
        // Fallback to basic suggestions
        setSuggestions(getBasicSuggestions(selectedText, documentType));
      } finally {
        setIsLoading(false);
      }
    };

    // Debounce to avoid too many API calls
    const timeout = setTimeout(loadSuggestions, 500);
    return () => clearTimeout(timeout);
  }, [selectedText, documentType, surroundingContext]);

  const handleAction = (action: string) => {
    onAction(action, selectedText);
  };

  if (!selectedText.trim()) return null;

  return (
    <div 
      className="ai-contextual-toolbar"
      style={{ 
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      {/* AI Sparkle Indicator */}
      <div className="ai-toolbar-header">
        <Sparkles size={14} className="sparkle" />
        <span>AI Suggests</span>
      </div>

      {/* Suggestions */}
      {isLoading ? (
        <div className="ai-toolbar-loading">
          <div className="spinner-small" />
          <span>Thinking...</span>
        </div>
      ) : (
        <div className="ai-toolbar-actions">
          {suggestions.map((hint, index) => (
            <button
              key={index}
              className="ai-toolbar-action"
              onClick={() => handleAction(hint.action)}
              title={hint.text}
            >
              <span className="action-icon">{hint.icon}</span>
              <span className="action-text">{hint.text}</span>
            </button>
          ))}
        </div>
      )}

      {/* Quick Actions Always Available */}
      <div className="ai-toolbar-divider" />
      <div className="ai-toolbar-quick">
        <button
          className="quick-action-btn"
          onClick={() => handleAction('improve_text')}
          title="Improve with AI"
        >
          <Zap size={14} />
        </button>
        <button
          className="quick-action-btn"
          onClick={() => handleAction('make_bold')}
          title="Make bold"
        >
          <strong>B</strong>
        </button>
        <button
          className="quick-action-btn"
          onClick={() => handleAction('make_heading')}
          title="Make heading"
        >
          <Type size={14} />
        </button>
      </div>
    </div>
  );
};

// Fallback basic suggestions if AI fails
function getBasicSuggestions(text: string, docType: DocumentType): ContextualHint[] {
  const suggestions: ContextualHint[] = [];

  // If text looks like a title
  if (text.length < 50 && /^[A-Z]/.test(text)) {
    suggestions.push(
      { text: 'Make heading', icon: '📝', action: 'make_heading' },
      { text: 'Center align', icon: '⬌', action: 'center_align' },
      { text: 'Make bold', icon: '𝗕', action: 'make_bold' }
    );
  }

  // If text is a list
  if (text.includes('\n') && text.split('\n').length > 2) {
    suggestions.push(
      { text: 'Convert to bullets', icon: '•', action: 'add_bullets' },
      { text: 'Convert to numbers', icon: '1.', action: 'add_numbers' }
    );
  }

  // CV/Resume specific
  if (docType === 'cv' || docType === 'resume') {
    if (text.toLowerCase().includes('managed') || text.toLowerCase().includes('led')) {
      suggestions.push(
        { text: 'Add action verbs', icon: '⚡', action: 'improve_text' },
        { text: 'Quantify achievement', icon: '📊', action: 'expand_text' }
      );
    }
  }

  // Always available
  suggestions.push(
    { text: 'Improve text', icon: '✨', action: 'improve_text' },
    { text: 'Make professional', icon: '👔', action: 'make_formal' }
  );

  return suggestions;
}
