import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Zap, 
  Type, 
  AlignLeft, 
  AlignCenter, 
  AlignRight, 
  AlignJustify,
  List,
  ListOrdered,
  Bold,
  Italic,
  Underline,
  MoreHorizontal,
  ChevronDown,
  ChevronUp,
  Loader2,
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import { Editor } from '@tiptap/react';
//import { aiService, DocumentType } from '../../Services/aiService';
import { aiProvider, DocumentType } from '../../Services/aiProvider';
import './AISidebar.css';

interface AISidebarProps {
  editor: Editor | null;
  documentType: DocumentType;
  isVisible?: boolean;
}

interface Suggestion {
  id: string;
  category: 'quick' | 'format' | 'enhance' | 'smart';
  icon: React.ReactNode;
  label: string;
  action: () => void;
  description?: string;
}

interface SuggestionCategory {
  title: string;
  icon: React.ReactNode;
  suggestions: Suggestion[];
  expanded: boolean;
}

export const AISidebar: React.FC<AISidebarProps> = ({
  editor,
  documentType,
  isVisible = true,
}) => {
  const [suggestions, setSuggestions] = useState<SuggestionCategory[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingAction, setProcessingAction] = useState<string>('');
  const [currentContext, setCurrentContext] = useState<string>('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(['quick'])
  );
  const [documentQuality, setDocumentQuality] = useState<number>(0);
  const [issuesFound, setIssuesFound] = useState<number>(0);

  // Update suggestions based on current context
  useEffect(() => {
    if (!editor || !isVisible) return;

    const updateSuggestions = () => {
      const { from, to } = editor.state.selection;
      const selectedText = editor.state.doc.textBetween(from, to);
      const isEmpty = editor.isEmpty;
      const allText = editor.getText();

      // Determine context
      let context = 'idle';
      if (selectedText.length > 0) {
        if (selectedText.length < 50) context = 'short-selection';
        else if (selectedText.length < 200) context = 'paragraph-selection';
        else context = 'long-selection';
      } else if (isEmpty) {
        context = 'empty';
      } else if (allText.length > 0) {
        context = 'typing';
      }

      setCurrentContext(context);

      // Generate contextual suggestions
      const newSuggestions = generateSuggestions(
        editor,
        context,
        selectedText,
        documentType,
        allText
      );

      setSuggestions(newSuggestions);
    };

    // Update on selection change or content change
    editor.on('selectionUpdate', updateSuggestions);
    editor.on('update', updateSuggestions);

    // Initial update
    updateSuggestions();

    return () => {
      editor.off('selectionUpdate', updateSuggestions);
      editor.off('update', updateSuggestions);
    };
  }, [editor, documentType, isVisible]);

  // Analyze document quality (background)
  useEffect(() => {
    if (!editor || editor.isEmpty) return;

    const analyzeQuality = async () => {
      try {
        const analysis = await aiService.analyzeDocument(editor.getHTML());
        setDocumentQuality(analysis.quality.overall);
        
        // Count issues
        const issues = analysis.suggestions.filter(
          s => s.type === 'improvement'
        ).length;
        setIssuesFound(issues);
      } catch (error) {
        console.error('Quality analysis failed:', error);
      }
    };

    // Analyze every 30 seconds
    const interval = setInterval(analyzeQuality, 30000);
    
    // Initial analysis after 5 seconds
    const timeout = setTimeout(analyzeQuality, 5000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [editor]);

  // Toggle category expansion
  const toggleCategory = (category: string) => {
    setExpandedCategories(prev => {
      const newSet = new Set(prev);
      if (newSet.has(category)) {
        newSet.delete(category);
      } else {
        newSet.add(category);
      }
      return newSet;
    });
  };

  // Execute AI action
  const executeAction = async (action: () => void | Promise<void>, actionId: string) => {
    setIsProcessing(true);
    setProcessingAction(actionId);
    try {
      await action();
    } catch (error) {
      console.error('Action failed:', error);
    } finally {
      setIsProcessing(false);
      setProcessingAction('');
    }
  };

  if (!isVisible || !editor) return null;

  return (
    <div className="ai-sidebar">
      {/* Header */}
      <div className="ai-sidebar-header">
        <div className="ai-sidebar-title">
          <Sparkles size={18} className="sparkle-icon" />
          <span>AI Assistant</span>
        </div>
        <div className="ai-sidebar-context">
          {getContextLabel(currentContext)}
        </div>
      </div>

      {/* Document Quality (if analyzed) */}
      {documentQuality > 0 && (
        <div className="ai-quality-card">
          <div className="quality-header">
            <span>Document Quality</span>
            <span className="quality-score">{documentQuality}/100</span>
          </div>
          <div className="quality-bar">
            <div 
              className="quality-fill"
              style={{ 
                width: `${documentQuality}%`,
                backgroundColor: documentQuality > 80 ? '#10B981' : documentQuality > 60 ? '#F59E0B' : '#EF4444'
              }}
            />
          </div>
          {issuesFound > 0 && (
            <div className="quality-issues">
              <AlertCircle size={14} />
              <span>{issuesFound} issue{issuesFound > 1 ? 's' : ''} found</span>
            </div>
          )}
        </div>
      )}

      {/* Suggestions by Category */}
      <div className="ai-suggestions-container">
        {suggestions.map((category) => (
          <div key={category.title} className="ai-category">
            <button
              className="ai-category-header"
              onClick={() => toggleCategory(category.title)}
            >
              <div className="category-title">
                {category.icon}
                <span>{category.title}</span>
                <span className="category-count">
                  {category.suggestions.length}
                </span>
              </div>
              {expandedCategories.has(category.title) ? (
                <ChevronUp size={16} />
              ) : (
                <ChevronDown size={16} />
              )}
            </button>

            {expandedCategories.has(category.title) && (
              <div className="ai-category-content">
                {category.suggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    className="ai-suggestion-btn"
                    onClick={() => executeAction(suggestion.action, suggestion.id)}
                    disabled={isProcessing}
                    title={suggestion.description}
                  >
                    <span className="suggestion-icon">{suggestion.icon}</span>
                    <span className="suggestion-label">{suggestion.label}</span>
                    {processingAction === suggestion.id && (
                      <Loader2 size={14} className="spinner spin" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Empty State */}
      {suggestions.length === 0 && (
        <div className="ai-empty-state">
          <Sparkles size={32} className="empty-icon" />
          <p>Start writing to see AI suggestions!</p>
        </div>
      )}
    </div>
  );
};

// Generate contextual suggestions based on current state
function generateSuggestions(
  editor: Editor,
  context: string,
  selectedText: string,
  documentType: DocumentType,
  allText: string
): SuggestionCategory[] {
  const categories: SuggestionCategory[] = [];

  // QUICK ACTIONS (always visible)
  const quickActions: Suggestion[] = [];

  if (selectedText || allText) {
    quickActions.push({
      id: 'fix-grammar',
      category: 'quick',
      icon: <CheckCircle size={16} />,
      label: 'Fix Grammar',
      description: 'Fix all grammar errors',
      action: async () => {
        const text = selectedText || allText;
        const fixed = await aiService.quickFix(text, 'grammar');
        if (selectedText) {
          editor.commands.insertContent(fixed);
        } else {
          editor.commands.setContent(fixed);
        }
      },
    });

    quickActions.push({
      id: 'improve-clarity',
      category: 'quick',
      icon: <Zap size={16} />,
      label: 'Improve Clarity',
      description: 'Make text clearer and easier to read',
      action: async () => {
        const text = selectedText || allText;
        const improved = await aiService.quickFix(text, 'clarity');
        if (selectedText) {
          editor.commands.insertContent(improved);
        } else {
          editor.commands.setContent(improved);
        }
      },
    });

    quickActions.push({
      id: 'make-shorter',
      category: 'quick',
      icon: '↓',
      label: 'Make Shorter',
      description: 'Reduce word count while keeping meaning',
      action: async () => {
        const text = selectedText || allText;
        const shorter = await aiService.quickFix(text, 'conciseness');
        if (selectedText) {
          editor.commands.insertContent(shorter);
        } else {
          editor.commands.setContent(shorter);
        }
      },
    });
  }

  if (quickActions.length > 0) {
    categories.push({
      title: 'quick',
      icon: <Zap size={16} />,
      suggestions: quickActions,
      expanded: true,
    });
  }

  // FORMAT OPTIONS
  const formatActions: Suggestion[] = [];

  if (selectedText) {
    formatActions.push(
      {
        id: 'align-left',
        category: 'format',
        icon: <AlignLeft size={16} />,
        label: 'Align Left',
        action: () => editor.chain().focus().setTextAlign('left').run(),
      },
      {
        id: 'align-center',
        category: 'format',
        icon: <AlignCenter size={16} />,
        label: 'Center',
        action: () => editor.chain().focus().setTextAlign('center').run(),
      },
      {
        id: 'align-right',
        category: 'format',
        icon: <AlignRight size={16} />,
        label: 'Align Right',
        action: () => editor.chain().focus().setTextAlign('right').run(),
      },
      {
        id: 'make-bold',
        category: 'format',
        icon: <Bold size={16} />,
        label: 'Make Bold',
        action: () => editor.chain().focus().toggleBold().run(),
      },
      {
        id: 'make-italic',
        category: 'format',
        icon: <Italic size={16} />,
        label: 'Make Italic',
        action: () => editor.chain().focus().toggleItalic().run(),
      }
    );

    // Add heading option for short selections
    if (selectedText.length < 100) {
      formatActions.unshift({
        id: 'make-heading',
        category: 'format',
        icon: <Type size={16} />,
        label: 'Make Heading',
        action: () => editor.chain().focus().setHeading({ level: 1 }).run(),
      });
    }

    // Add list options for multi-line selections
    if (selectedText.includes('\n')) {
      formatActions.push(
        {
          id: 'add-bullets',
          category: 'format',
          icon: <List size={16} />,
          label: 'Bullet List',
          action: () => editor.chain().focus().toggleBulletList().run(),
        },
        {
          id: 'add-numbers',
          category: 'format',
          icon: <ListOrdered size={16} />,
          label: 'Numbered List',
          action: () => editor.chain().focus().toggleOrderedList().run(),
        }
      );
    }
  }

  if (formatActions.length > 0) {
    categories.push({
      title: 'format',
      icon: <Type size={16} />,
      suggestions: formatActions,
      expanded: true,
    });
  }

  // ENHANCE OPTIONS
  const enhanceActions: Suggestion[] = [];

  if (selectedText) {
    enhanceActions.push(
      {
        id: 'rephrase',
        category: 'enhance',
        icon: '🔄',
        label: 'Rephrase',
        description: 'Rewrite in different words',
        action: async () => {
          const result = await aiService.executeCommand(
            'rephrase this',
            editor.getHTML(),
            selectedText
          );
          if (result.success && result.newContent) {
            editor.commands.insertContent(result.newContent);
          }
        },
      },
      {
        id: 'simplify',
        category: 'enhance',
        icon: '💡',
        label: 'Simplify',
        description: 'Use simpler language',
        action: async () => {
          const result = await aiService.executeCommand(
            'simplify this',
            editor.getHTML(),
            selectedText
          );
          if (result.success && result.newContent) {
            editor.commands.insertContent(result.newContent);
          }
        },
      },
      {
        id: 'make-professional',
        category: 'enhance',
        icon: '👔',
        label: 'Make Professional',
        description: 'Use professional tone',
        action: async () => {
          const result = await aiService.executeCommand(
            'make this more professional',
            editor.getHTML(),
            selectedText
          );
          if (result.success && result.newContent) {
            editor.commands.insertContent(result.newContent);
          }
        },
      },
      {
        id: 'expand',
        category: 'enhance',
        icon: '📈',
        label: 'Expand',
        description: 'Add more details',
        action: async () => {
          const result = await aiService.executeCommand(
            'expand this with more details',
            editor.getHTML(),
            selectedText
          );
          if (result.success && result.newContent) {
            editor.commands.insertContent(result.newContent);
          }
        },
      }
    );
  }

  if (enhanceActions.length > 0) {
    categories.push({
      title: 'enhance',
      icon: <Sparkles size={16} />,
      suggestions: enhanceActions,
      expanded: false,
    });
  }

  // DOCUMENT-SPECIFIC SMART SUGGESTIONS
  const smartActions = getDocumentSpecificSuggestions(
    editor,
    documentType,
    context,
    selectedText
  );

  if (smartActions.length > 0) {
    categories.push({
      title: 'smart',
      icon: <Sparkles size={16} />,
      suggestions: smartActions,
      expanded: false,
    });
  }

  return categories;
}

// Get document-type specific suggestions
function getDocumentSpecificSuggestions(
  editor: Editor,
  documentType: DocumentType,
  context: string,
  selectedText: string
): Suggestion[] {
  const suggestions: Suggestion[] = [];

  switch (documentType) {
    case 'cv':
    case 'resume':
      suggestions.push(
        {
          id: 'add-action-verbs',
          category: 'smart',
          icon: '⚡',
          label: 'Add Action Verbs',
          description: 'Use strong action verbs',
          action: async () => {
            const result = await aiService.executeCommand(
              'improve this with strong action verbs',
              editor.getHTML(),
              selectedText
            );
            if (result.success && result.newContent) {
              editor.commands.insertContent(result.newContent);
            }
          },
        },
        {
          id: 'quantify',
          category: 'smart',
          icon: '📊',
          label: 'Quantify Achievement',
          description: 'Add numbers and metrics',
          action: async () => {
            const result = await aiService.executeCommand(
              'add quantifiable metrics to this achievement',
              editor.getHTML(),
              selectedText
            );
            if (result.success && result.newContent) {
              editor.commands.insertContent(result.newContent);
            }
          },
        },
        {
          id: 'add-skills',
          category: 'smart',
          icon: '🎯',
          label: 'Add Skills Section',
          action: async () => {
            const result = await aiService.executeCommand(
              'add a professional skills section',
              editor.getHTML()
            );
            if (result.success && result.newContent) {
              editor.commands.setContent(result.newContent);
            }
          },
        }
      );
      break;

    case 'cover-letter':
      suggestions.push(
        {
          id: 'strengthen-opening',
          category: 'smart',
          icon: '🎯',
          label: 'Strengthen Opening',
          action: async () => {
            const result = await aiService.executeCommand(
              'improve the opening paragraph to be more compelling',
              editor.getHTML()
            );
            if (result.success && result.newContent) {
              editor.commands.setContent(result.newContent);
            }
          },
        },
        {
          id: 'add-example',
          category: 'smart',
          icon: '💡',
          label: 'Add Specific Example',
          action: async () => {
            const result = await aiService.executeCommand(
              'add a specific example to support this point',
              editor.getHTML(),
              selectedText
            );
            if (result.success && result.newContent) {
              editor.commands.insertContent(result.newContent);
            }
          },
        }
      );
      break;

    case 'business-letter':
      suggestions.push(
        {
          id: 'make-formal',
          category: 'smart',
          icon: '👔',
          label: 'Make More Formal',
          action: async () => {
            const result = await aiService.executeCommand(
              'make this more formal and professional',
              editor.getHTML(),
              selectedText
            );
            if (result.success && result.newContent) {
              if (selectedText) {
                editor.commands.insertContent(result.newContent);
              } else {
                editor.commands.setContent(result.newContent);
              }
            }
          },
        },
        {
          id: 'add-cta',
          category: 'smart',
          icon: '📞',
          label: 'Add Call to Action',
          action: async () => {
            const result = await aiService.executeCommand(
              'add a clear call to action at the end',
              editor.getHTML()
            );
            if (result.success && result.newContent) {
              editor.commands.setContent(result.newContent);
            }
          },
        }
      );
      break;
  }

  return suggestions;
}

// Get user-friendly context label
function getContextLabel(context: string): string {
  const labels: Record<string, string> = {
    'empty': '✍️ Start writing...',
    'typing': '📝 Writing',
    'short-selection': '🎯 Text selected',
    'paragraph-selection': '📄 Paragraph selected',
    'long-selection': '📚 Long text selected',
    'idle': '💭 Ready',
  };
  return labels[context] || '✨ AI Ready';
}
