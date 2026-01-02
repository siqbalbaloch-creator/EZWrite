// Suggestion Generator - Creates contextual suggestions

import { DocumentType, SelectionType } from './contextDetector';

export interface Suggestion {
  id: string;
  icon: string;
  label: string;
  description: string;
  action: string;
  needsRetry: boolean; // Can user retry for different result?
}

export class SuggestionGenerator {
  
  /**
   * Generate suggestions based on context
   */
  generateSuggestions(
    documentType: DocumentType,
    selectionType: SelectionType
  ): Suggestion[] {
    
    // PRIORITY 1: Selection-based (if something is selected)
    if (selectionType !== 'none') {
      return this.getSelectionSuggestions(selectionType);
    }
    
    // PRIORITY 2: Document type-based (if nothing selected)
    return this.getDocumentTypeSuggestions(documentType);
  }
  
  /**
   * Get suggestions based on selection type
   */
  private getSelectionSuggestions(selectionType: SelectionType): Suggestion[] {
    switch (selectionType) {
      case 'text':
        return [
          {
            id: 'rephrase',
            icon: '✨',
            label: 'Rephrase This',
            description: 'Rewrite in different words',
            action: 'rephrase',
            needsRetry: true,
          },
          {
            id: 'make-formal',
            icon: '👔',
            label: 'Make More Formal',
            description: 'Professional tone',
            action: 'make-formal',
            needsRetry: true,
          },
          {
            id: 'make-shorter',
            icon: '✂️',
            label: 'Make Shorter',
            description: 'Condense the text',
            action: 'make-shorter',
            needsRetry: true,
          },
          {
            id: 'make-longer',
            icon: '➕',
            label: 'Make Longer',
            description: 'Add more detail',
            action: 'make-longer',
            needsRetry: true,
          },
          {
            id: 'fix-grammar',
            icon: '✓',
            label: 'Fix Grammar',
            description: 'Correct errors',
            action: 'fix-grammar',
            needsRetry: false,
          },
          {
            id: 'simplify',
            icon: '💡',
            label: 'Simplify Language',
            description: 'Easier to understand',
            action: 'simplify',
            needsRetry: true,
          },
        ];
      
      case 'table':
        return [
          {
            id: 'format-table',
            icon: '📊',
            label: 'Format Table',
            description: 'Professional styling',
            action: 'format-table',
            needsRetry: false,
          },
          {
            id: 'add-table-number',
            icon: '🔢',
            label: 'Add Table Number',
            description: 'Add "Table 1", "Table 2", etc.',
            action: 'add-table-number',
            needsRetry: false,
          },
          {
            id: 'center-text',
            icon: '⊞',
            label: 'Center Text',
            description: 'Center all cell content',
            action: 'center-text',
            needsRetry: false,
          },
          {
            id: 'add-column-left',
            icon: '←',
            label: 'Add Column Left',
            description: 'Insert column before',
            action: 'add-column-left',
            needsRetry: false,
          },
          {
            id: 'add-column-right',
            icon: '→',
            label: 'Add Column Right',
            description: 'Insert column after',
            action: 'add-column-right',
            needsRetry: false,
          },
          {
            id: 'add-row-above',
            icon: '↑',
            label: 'Add Row Above',
            description: 'Insert row before',
            action: 'add-row-above',
            needsRetry: false,
          },
          {
            id: 'add-row-below',
            icon: '↓',
            label: 'Add Row Below',
            description: 'Insert row after',
            action: 'add-row-below',
            needsRetry: false,
          },
          {
            id: 'add-caption',
            icon: '📝',
            label: 'Add Caption',
            description: 'Add table description',
            action: 'add-table-caption',
            needsRetry: false,
          },
        ];
      
      case 'image':
        return [
          {
            id: 'add-figure-number',
            icon: '🔢',
            label: 'Add Figure Number',
            description: 'Add "Figure 1", "Figure 2", etc.',
            action: 'add-figure-number',
            needsRetry: false,
          },
          {
            id: 'add-image-caption',
            icon: '📝',
            label: 'Add Caption',
            description: 'Add figure description',
            action: 'add-image-caption',
            needsRetry: false,
          },
          {
            id: 'resize-image',
            icon: '↔️',
            label: 'Resize Image',
            description: 'Adjust image size',
            action: 'resize-image',
            needsRetry: false,
          },
          {
            id: 'align-center',
            icon: '⊞',
            label: 'Center Image',
            description: 'Center align',
            action: 'align-image-center',
            needsRetry: false,
          },
        ];
      
      case 'document':
        return [
          {
            id: 'format-document',
            icon: '✨',
            label: 'Format Whole Document',
            description: 'Professional formatting',
            action: 'format-whole-document',
            needsRetry: false,
          },
          {
            id: 'add-headings',
            icon: '📑',
            label: 'Add/Fix All Headings',
            description: 'Organize with headings',
            action: 'add-all-headings',
            needsRetry: false,
          },
          {
            id: 'add-toc',
            icon: '📋',
            label: 'Add Table of Contents',
            description: 'Create document outline',
            action: 'add-table-of-contents',
            needsRetry: false,
          },
          {
            id: 'number-sections',
            icon: '🔢',
            label: 'Number All Sections',
            description: '1.0, 1.1, 1.2, etc.',
            action: 'number-all-sections',
            needsRetry: false,
          },
          {
            id: 'professional-polish',
            icon: '✨',
            label: 'Professional Polish',
            description: 'Final touches',
            action: 'professional-polish',
            needsRetry: false,
          },
        ];
      
      default:
        return [];
    }
  }
  
  /**
   * Get suggestions based on document type (when nothing selected)
   */
  private getDocumentTypeSuggestions(documentType: DocumentType): Suggestion[] {
    switch (documentType) {
      case 'letter':
        return [
          {
            id: 'make-formal-letter',
            icon: '👔',
            label: 'Make More Formal',
            description: 'Professional tone',
            action: 'make-letter-formal',
            needsRetry: true,
          },
          {
            id: 'add-closing',
            icon: '✍️',
            label: 'Add Professional Closing',
            description: 'Sincerely, Best regards, etc.',
            action: 'add-professional-closing',
            needsRetry: false,
          },
          {
            id: 'fix-grammar-doc',
            icon: '✓',
            label: 'Fix Grammar',
            description: 'Correct errors',
            action: 'fix-grammar-document',
            needsRetry: false,
          },
        ];
      
      case 'essay':
        return [
          {
            id: 'add-introduction',
            icon: '📝',
            label: 'Add Introduction',
            description: 'Strong opening paragraph',
            action: 'add-introduction',
            needsRetry: true,
          },
          {
            id: 'structure-body',
            icon: '📐',
            label: 'Structure Body',
            description: 'Organize main points',
            action: 'structure-body',
            needsRetry: false,
          },
          {
            id: 'add-conclusion',
            icon: '🎯',
            label: 'Add Conclusion',
            description: 'Strong closing',
            action: 'add-conclusion',
            needsRetry: true,
          },
        ];
      
      case 'report':
        return [
          {
            id: 'add-exec-summary',
            icon: '📊',
            label: 'Add Executive Summary',
            description: 'Brief overview',
            action: 'add-executive-summary',
            needsRetry: true,
          },
          {
            id: 'format-sections',
            icon: '📑',
            label: 'Format Sections',
            description: 'Professional structure',
            action: 'format-report-sections',
            needsRetry: false,
          },
          {
            id: 'add-toc-report',
            icon: '📋',
            label: 'Add TOC',
            description: 'Table of contents',
            action: 'add-table-of-contents',
            needsRetry: false,
          },
        ];
      
      default:
        return [
          {
            id: 'improve-writing',
            icon: '✨',
            label: 'Improve Writing',
            description: 'Enhance overall quality',
            action: 'improve-writing',
            needsRetry: true,
          },
          {
            id: 'fix-grammar-general',
            icon: '✓',
            label: 'Fix Grammar',
            description: 'Correct errors',
            action: 'fix-grammar-document',
            needsRetry: false,
          },
          {
            id: 'add-structure-general',
            icon: '📐',
            label: 'Add Structure',
            description: 'Organize content',
            action: 'add-structure',
            needsRetry: false,
          },
        ];
    }
  }
}

export const suggestionGenerator = new SuggestionGenerator();
