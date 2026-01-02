import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Send, Loader2 } from 'lucide-react';
import { aiService } from '../../Services/aiService';
//import type { DocumentType } from '../../Services/aiService';
import { DocumentType } from '../../Services/aiProvider';
import './AICommandBar.css';

interface AICommandBarProps {
  onExecuteCommand: (newContent: string) => void;
  documentContent: string;
  documentType: DocumentType;
  selectedText?: string;
}

export const AICommandBar: React.FC<AICommandBarProps> = ({
  onExecuteCommand,
  documentContent,
  documentType,
  selectedText,
}) => {
  const [command, setCommand] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [currentHintIndex, setCurrentHintIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Rotating hints based on document type
  const hints = aiService.getCommandSuggestions(documentType);

  // Rotate hints every 3 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentHintIndex((prev) => (prev + 1) % hints.length);
    }, 3000);

    return () => clearInterval(interval);
  }, [hints.length]);

  // Load suggestions when focused
  const handleFocus = () => {
    setSuggestions(hints);
    setShowSuggestions(true);
  };

  // Execute command
  const handleExecute = async () => {
    if (!command.trim() || isProcessing) return;

    setIsProcessing(true);

    try {
      const result = await aiService.executeCommand(
        command,
        documentContent,
        selectedText
      );

      if (result.success && result.newContent) {
        onExecuteCommand(result.newContent);
        setCommand('');
        setShowSuggestions(false);
        
        // Show success message
        showToast(result.message, 'success');
      } else {
        showToast(result.message, 'error');
      }
    } catch (error) {
      showToast('Failed to execute command', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle suggestion click
  const handleSuggestionClick = (suggestion: string) => {
    setCommand(suggestion);
    setShowSuggestions(false);
    inputRef.current?.focus();
  };

  // Handle keyboard
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleExecute();
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  return (
    <div className="ai-command-bar">
      {/* Suggestions Dropdown */}
      {showSuggestions && suggestions.length > 0 && (
        <div className="ai-suggestions">
          {suggestions.map((suggestion, index) => (
            <button
              key={index}
              className="ai-suggestion-item"
              onClick={() => handleSuggestionClick(suggestion)}
            >
              <Sparkles size={14} />
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}

      {/* Command Input */}
      <div className="ai-input-container">
        <div className="ai-input-icon">
          <Sparkles size={20} className="sparkle-icon" />
        </div>

        <input
          ref={inputRef}
          type="text"
          className="ai-input"
          placeholder={hints[currentHintIndex]}
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onFocus={handleFocus}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
          onKeyDown={handleKeyDown}
          disabled={isProcessing}
        />

        <button
          className="ai-submit-button"
          onClick={handleExecute}
          disabled={!command.trim() || isProcessing}
        >
          {isProcessing ? (
            <Loader2 size={20} className="spinner" />
          ) : (
            <Send size={20} />
          )}
        </button>
      </div>

      {/* Quick Actions */}
      <div className="ai-quick-actions">
        <button
          className="quick-action"
          onClick={() => setCommand('Fix grammar')}
          title="Fix grammar"
        >
          ✓ Grammar
        </button>
        <button
          className="quick-action"
          onClick={() => setCommand('Make it shorter')}
          title="Make concise"
        >
          ↓ Shorten
        </button>
        <button
          className="quick-action"
          onClick={() => setCommand('Improve this')}
          title="Improve text"
        >
          ✨ Improve
        </button>
      </div>
    </div>
  );
};

// Toast notification helper
function showToast(message: string, type: 'success' | 'error') {
  console.log(`[${type.toUpperCase()}] ${message}`);
}
