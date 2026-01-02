import React, { useState, useEffect } from 'react';
import { Editor } from '@tiptap/react';
import { Sparkles, ChevronDown, Zap, Loader2 } from 'lucide-react';
import { documentAnalyzer, DocumentAnalysis, SmartSuggestion } from '../../Services/documentAnalyzer';
import { aiService } from '../../Services/aiService';
import './AdaptiveAISidebar.css';

interface AdaptiveAISidebarProps {
  editor: Editor | null;
  isVisible?: boolean;
}

export const AdaptiveAISidebar: React.FC<AdaptiveAISidebarProps> = ({
  editor,
  isVisible = true,
}) => {
  const [analysis, setAnalysis] = useState<DocumentAnalysis | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingAction, setProcessingAction] = useState<string>('');
  const [showDocTypes, setShowDocTypes] = useState(false);

  // Analyze document every 2 seconds
  useEffect(() => {
    if (!editor || !isVisible) return;

    const analyzeDoc = () => {
      const html = editor.getHTML();
      const text = editor.getText();
      const result = documentAnalyzer.analyze(html, text);
      setAnalysis(result);
    };

    analyzeDoc();

    let timeout: NodeJS.Timeout;
    const handleUpdate = () => {
      clearTimeout(timeout);
      timeout = setTimeout(analyzeDoc, 2000);
    };

    editor.on('update', handleUpdate);

    return () => {
      editor.off('update', handleUpdate);
      clearTimeout(timeout);
    };
  }, [editor, isVisible]);

  const executeSuggestion = async (suggestion: SmartSuggestion) => {
    if (!editor || isProcessing) return;

    setIsProcessing(true);
    setProcessingAction(suggestion.id);

    try {
      await executeAction(suggestion.action, editor);
    } catch (error) {
      console.error('Action failed:', error);
      alert('Action failed: ' + (error as Error).message);
    } finally {
      setIsProcessing(false);
      setProcessingAction('');
    }
  };

  const getSuggestionIcon = (icon: string) => {
    return <span className="suggestion-emoji">{icon}</span>;
  };

  if (!isVisible || !editor) return null;

  return (
    <div className="adaptive-ai-sidebar-clean">
      {/* Minimal Header */}
      <div className="ai-header-minimal">
        <div className="ai-title-row">
          <Sparkles size={16} className="sparkle-icon" />
          <span className="ai-title">AI Assistant</span>
        </div>
      </div>

      {/* Status - Very minimal */}
      {analysis && analysis.wordCount > 0 && (
        <div className="ai-status-minimal">
          <span className="status-text">{analysis.status}</span>
        </div>
      )}

      {/* Smart Suggestions - Only when relevant */}
      {analysis && analysis.suggestions.length > 0 && (
        <div className="ai-suggestions-clean">
          <div className="suggestions-label">Suggestions</div>
          
          {analysis.suggestions.map((suggestion) => (
            <button
              key={suggestion.id}
              className="suggestion-btn-clean"
              onClick={() => executeSuggestion(suggestion)}
              disabled={isProcessing}
            >
              <div className="suggestion-left">
                {processingAction === suggestion.id ? (
                  <Loader2 size={14} className="spinner" />
                ) : (
                  getSuggestionIcon(suggestion.icon)
                )}
                <span className="suggestion-text">{suggestion.label}</span>
              </div>
              <span className="suggestion-arrow">→</span>
            </button>
          ))}
        </div>
      )}

      {/* Document Type Dropdown - Only for empty docs */}
      {analysis && analysis.detectedType === 'empty' && (
        <div className="doc-type-section">
          <button 
            className="doc-type-dropdown"
            onClick={() => setShowDocTypes(!showDocTypes)}
          >
            <span>Choose document type</span>
            <ChevronDown size={14} className={showDocTypes ? 'rotated' : ''} />
          </button>

          {showDocTypes && (
            <div className="doc-type-list">
              {[
                { type: 'essay', icon: '📄', label: 'Essay' },
                { type: 'report', icon: '📊', label: 'Report' },
                { type: 'letter', icon: '✉️', label: 'Letter' },
                { type: 'resume', icon: '📋', label: 'Resume' },
                { type: 'article', icon: '📰', label: 'Article' },
                { type: 'notes', icon: '📝', label: 'Notes' },
              ].map((docType) => (
                <button
                  key={docType.type}
                  className="doc-type-item"
                  onClick={() => {
                    executeAction(`format-${docType.type}`, editor);
                    setShowDocTypes(false);
                  }}
                >
                  <span className="doc-icon">{docType.icon}</span>
                  <span>{docType.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Empty state - Very minimal */}
      {analysis && analysis.suggestions.length === 0 && analysis.detectedType !== 'empty' && (
        <div className="ai-empty-minimal">
          <span className="empty-text">Keep writing...</span>
        </div>
      )}

      {/* Word count at bottom - minimal */}
      {analysis && analysis.wordCount > 0 && (
        <div className="ai-stats-minimal">
          <div className="stat-minimal">
            <span className="stat-number">{analysis.wordCount}</span>
            <span className="stat-label">words</span>
          </div>
          {analysis.headingCount > 0 && (
            <div className="stat-minimal">
              <span className="stat-number">{analysis.headingCount}</span>
              <span className="stat-label">sections</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Execute action based on action identifier
 */
async function executeAction(action: string, editor: Editor): Promise<void> {
  console.log('Executing action:', action);

  switch (action) {
    case 'add-table-of-contents':
      await addTableOfContents(editor);
      break;

    case 'auto-format-document':
      await autoFormatDocument(editor);
      break;

    case 'number-tables':
      await numberTables(editor);
      break;

    case 'number-figures':
      await numberFigures(editor);
      break;

    case 'create-list-of-tables':
      await createListOfTables(editor);
      break;

    case 'create-list-of-figures':
      await createListOfFigures(editor);
      break;

    case 'final-polish':
      await finalPolish(editor);
      break;

    case 'add-structure':
      await addStructure(editor);
      break;

    case 'format-essay':
      await formatAsEssay(editor);
      break;

    case 'format-report':
      await formatAsReport(editor);
      break;

    case 'format-letter':
      await formatAsLetter(editor);
      break;

    case 'format-resume':
      await formatAsResume(editor);
      break;

    case 'format-article':
      editor.commands.insertContent('<h1>Article Title</h1><p class="lead">Engaging introduction...</p><h2>Section 1</h2><p>Content...</p>');
      break;

    case 'format-notes':
      editor.commands.insertContent('<h2>Notes</h2><ul><li>Point 1</li><li>Point 2</li></ul>');
      break;

    default:
      console.warn('Unknown action:', action);
  }
}

// Action implementations
async function addTableOfContents(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Create a table of contents at the beginning of this document. Extract all headings and create clickable links.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function autoFormatDocument(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Format this document professionally: apply proper heading styles, fix spacing, organize sections, and improve overall structure.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function numberTables(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Number all tables in this document as "Table 1:", "Table 2:", etc. Add captions above each table.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function numberFigures(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Number all images/figures in this document as "Figure 1:", "Figure 2:", etc. Add captions below each figure.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function createListOfTables(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Create a "List of Tables" section after the table of contents. List all tables with their numbers and captions.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function createListOfFigures(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Create a "List of Figures" section after the table of contents. List all figures with their numbers and captions.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function finalPolish(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Apply final polish to this document: perfect formatting, consistent styling, proper spacing, professional appearance. Make it publication-ready.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function addStructure(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Add structure to this document: create appropriate sections with headings, organize content logically.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function formatAsEssay(editor: Editor): Promise<void> {
  const content = editor.getHTML();
  const result = await aiService.executeCommand(
    'Format this as an essay with: Introduction, Body paragraphs (organized with subheadings), and Conclusion. Add proper structure.',
    content
  );

  if (result.success && result.newContent) {
    editor.commands.setContent(result.newContent);
  }
}

async function formatAsReport(editor: Editor): Promise<void> {
  editor.commands.insertContent('<h1>Report Title</h1><h2>Executive Summary</h2><p>Summary goes here...</p><h2>Introduction</h2><h2>Findings</h2><h2>Conclusion</h2><h2>Recommendations</h2>');
}

async function formatAsLetter(editor: Editor): Promise<void> {
  const today = new Date().toLocaleDateString();
  editor.commands.insertContent(`<p>${today}</p><p><br></p><p>Dear [Recipient],</p><p><br></p><p>Body of letter...</p><p><br></p><p>Sincerely,</p><p>[Your Name]</p>`);
}

async function formatAsResume(editor: Editor): Promise<void> {
  editor.commands.insertContent('<h1>[Your Name]</h1><p>[Contact Information]</p><h2>Professional Summary</h2><p>...</p><h2>Experience</h2><p>...</p><h2>Education</h2><p>...</p><h2>Skills</h2><p>...</p>');
}
