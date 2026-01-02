// FIXED: Grammar detection that preserves document structure
import { Editor } from '@tiptap/react';

export type ContextType = 
  | 'command-table'
  | 'command-image'
  | 'grammar-error'
  | 'selection-text'
  | 'none';

export interface DetectedContext {
  type: ContextType;
  priority: 'high' | 'medium' | 'low';
  message: string;
  suggestions: ContextSuggestion[];
  errorRange?: { from: number; to: number; text: string };
  details?: any;
}

export interface ContextSuggestion {
  id: string;
  icon: string;
  label: string;
  action: string;
  needsInput?: boolean;
  canRetry?: boolean;
}

export class IntelligentContextDetector {
  
  analyzeContext(editor: Editor): DetectedContext[] {
    const contexts: DetectedContext[] = [];
    
    const text = editor.getText();
    const selection = editor.state.selection;
    const selectedText = selection.empty ? '' : editor.state.doc.textBetween(selection.from, selection.to);
    
    // PRIORITY 1: Selection
    if (!selection.empty) {
      const selectionContext = this.analyzeSelection(selectedText, selection, editor);
      if (selectionContext) {
        contexts.push(selectionContext);
      }
      return contexts;
    }
    
    // PRIORITY 2: Commands
    const commandContext = this.detectCommands(text, editor);
    if (commandContext) {
      contexts.push(commandContext);
      return contexts;
    }
    
    // PRIORITY 3: Grammar (only last sentence to avoid false positives)
    const grammarContext = this.detectGrammarIssues(editor);
    if (grammarContext) {
      contexts.push(grammarContext);
      return contexts;
    }
    
    return contexts;
  }
  
  private detectCommands(text: string, editor: Editor): DetectedContext | null {
    const lastChars = this.getLastChars(text, 50).toLowerCase();
    
    // Table commands
    if (this.matchesPattern(lastChars, [
      'insert a table', 'insert table', 'add a table', 'add table',
      'create a table', 'create table', 'make a table', 'make table',
    ])) {
      return {
        type: 'command-table',
        priority: 'high',
        message: '📊 Create Table',
        suggestions: [
          {
            id: 'create-table',
            icon: '📊',
            label: 'Insert Table',
            action: 'insert-table',
            needsInput: true,
          },
        ],
      };
    }
    
    // Image commands
    if (this.matchesPattern(lastChars, [
      'insert image', 'insert an image', 'add image', 'add an image',
    ])) {
      return {
        type: 'command-image',
        priority: 'high',
        message: '🖼️ Insert Image',
        suggestions: [
          {
            id: 'upload-image',
            icon: '📤',
            label: 'Upload Image',
            action: 'upload-image',
          },
        ],
      };
    }
    
    return null;
  }
  
  /**
   * FIXED: Detect grammar in last sentence only
   */
  private detectGrammarIssues(editor: Editor): DetectedContext | null {
    const doc = editor.state.doc;
    const fullText = doc.textBetween(0, doc.content.size);
    
    // Get last sentence (after last period or from start)
    const lastPeriodIndex = fullText.lastIndexOf('.');
    const lastSentence = lastPeriodIndex === -1 
      ? fullText 
      : fullText.substring(lastPeriodIndex + 1).trim();
    
    // Only check if last sentence is recent (user just typed it)
    if (lastSentence.length < 5 || lastSentence.length > 100) {
      return null;
    }
    
    const grammarPatterns = [
      { 
        pattern: /\b(she|She)\s+(is|was)\s+a\s+(boy|man)\b/gi,
        issue: 'Gender mismatch',
        fix: (match: string) => match.replace(/\b(she|She)/gi, 'he')
      },
      { 
        pattern: /\b(he|He)\s+(is|was)\s+a\s+(girl|woman)\b/gi,
        issue: 'Gender mismatch',
        fix: (match: string) => match.replace(/\b(he|He)/gi, 'she')
      },
      { 
        pattern: /\b(he|she|it)\s+are\b/gi,
        issue: 'Subject-verb agreement',
        fix: (match: string) => match.replace(/are/gi, 'is')
      },
    ];
    
    for (const { pattern, issue, fix } of grammarPatterns) {
      const match = pattern.exec(lastSentence);
      if (match) {
        // Find position in full document
        const sentenceStartInDoc = lastPeriodIndex === -1 ? 0 : lastPeriodIndex + 1;
        const errorStart = sentenceStartInDoc + match.index;
        const errorEnd = errorStart + match[0].length;
        
        return {
          type: 'grammar-error',
          priority: 'high',
          message: `⚠️ ${issue} detected`,
          suggestions: [
            {
              id: 'fix-grammar',
              icon: '✓',
              label: 'Fix Grammar',
              action: 'fix-grammar',
              canRetry: false,
            },
          ],
          errorRange: {
            from: errorStart,
            to: errorEnd,
            text: match[0],
          },
          details: { issue, fix: fix(match[0]) },
        };
      }
    }
    
    return null;
  }
  
  private analyzeSelection(selectedText: string, selection: any, editor: Editor): DetectedContext | null {
    const wordCount = selectedText.split(/\s+/).filter(w => w).length;
    
    return {
      type: 'selection-text',
      priority: 'high',
      message: `✨ ${wordCount} word${wordCount > 1 ? 's' : ''} selected`,
      suggestions: [
        {
          id: 'improve-group',
          icon: '✨',
          label: 'Improve with AI',
          action: 'improve-group',
        },
        {
          id: 'formatting-group',
          icon: '🎨',
          label: 'Formatting',
          action: 'formatting-group',
        },
      ],
    };
  }
  
  private getLastChars(text: string, n: number): string {
    return text.slice(-n).trim();
  }
  
  private matchesPattern(text: string, patterns: string[]): boolean {
    return patterns.some(pattern => text.includes(pattern));
  }
}

export const contextDetector = new IntelligentContextDetector();

// Improve AI suggestions
export const IMPROVE_AI_SUGGESTIONS: ContextSuggestion[] = [
  { id: 'rephrase', icon: '✨', label: 'Rephrase', action: 'rephrase', canRetry: true },
  { id: 'make-formal', icon: '👔', label: 'Make Formal', action: 'make-formal', canRetry: true },
  { id: 'make-shorter', icon: '✂️', label: 'Make Shorter', action: 'make-shorter', canRetry: true },
  { id: 'make-longer', icon: '➕', label: 'Make Longer', action: 'make-longer', canRetry: true },
  { id: 'simplify', icon: '💡', label: 'Simplify', action: 'simplify', canRetry: true },
];

// Formatting suggestions
export const FORMATTING_SUGGESTIONS: ContextSuggestion[] = [
  { id: 'bold', icon: '𝐁', label: 'Bold', action: 'toggle-bold' },
  { id: 'italic', icon: '𝘐', label: 'Italic', action: 'toggle-italic' },
  { id: 'underline', icon: 'U̲', label: 'Underline', action: 'toggle-underline' },
  { id: 'align-left', icon: '⬅', label: 'Align Left', action: 'align-left' },
  { id: 'align-center', icon: '↔', label: 'Center', action: 'align-center' },
  { id: 'align-right', icon: '➡', label: 'Align Right', action: 'align-right' },
  { id: 'bullet-list', icon: '•', label: 'Bullet List', action: 'toggle-bullet-list' },
  { id: 'numbered-list', icon: '1.', label: 'Numbered List', action: 'toggle-numbered-list' },
  { id: 'font-size', icon: '📐', label: 'Font Size', action: 'font-size', needsInput: true },
];
