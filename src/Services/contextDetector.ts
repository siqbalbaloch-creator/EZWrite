// Context Detector - Analyzes document type and selection type

export type DocumentType = 'letter' | 'essay' | 'report' | 'article' | 'resume' | 'notes' | 'general';
export type SelectionType = 'none' | 'text' | 'table' | 'image' | 'document';

export interface ContextAnalysis {
  documentType: DocumentType;
  selectionType: SelectionType;
  selectedText: string;
  selectedHtml: string;
  wordCount: number;
  isWholeDocument: boolean;
  hasTable: boolean;
  hasImage: boolean;
}

export class ContextDetector {
  
  /**
   * Analyze current editor state
   */
  analyzeContext(editor: any): ContextAnalysis {
    const { from, to, empty } = editor.state.selection;
    
    // Get selection info
    const selectedText = empty ? '' : editor.state.doc.textBetween(from, to);
    const selectedHtml = empty ? '' : this.getSelectedHtml(editor);
    const fullContent = editor.getText();
    
    // Detect what's selected
    const isWholeDocument = from === 0 && to === editor.state.doc.content.size;
    const hasTable = selectedHtml.includes('<table');
    const hasImage = selectedHtml.includes('<img');
    const wordCount = selectedText.split(/\s+/).filter(w => w).length;
    
    // Determine selection type
    let selectionType: SelectionType = 'none';
    if (!empty) {
      if (isWholeDocument) {
        selectionType = 'document';
      } else if (hasTable) {
        selectionType = 'table';
      } else if (hasImage) {
        selectionType = 'image';
      } else if (wordCount > 0) {
        selectionType = 'text';
      }
    }
    
    // Detect document type from full content
    const documentType = this.detectDocumentType(fullContent);
    
    return {
      documentType,
      selectionType,
      selectedText,
      selectedHtml,
      wordCount,
      isWholeDocument,
      hasTable,
      hasImage,
    };
  }
  
  /**
   * Get selected HTML
   */
  private getSelectedHtml(editor: any): string {
    const { from, to } = editor.state.selection;
    const fragment = editor.state.doc.cut(from, to);
    const div = document.createElement('div');
    const tempEditor = document.createElement('div');
    tempEditor.innerHTML = editor.getHTML();
    return tempEditor.innerHTML.substring(from, to);
  }
  
  /**
   * Detect document type from content
   */
  private detectDocumentType(content: string): DocumentType {
    const lower = content.toLowerCase();
    
    // Letter detection
    if (
      (lower.includes('dear') || lower.includes('sincerely') || lower.includes('regards')) &&
      /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(content)
    ) {
      return 'letter';
    }
    
    // Resume detection
    if (
      (lower.includes('experience') || lower.includes('education') || lower.includes('skills')) &&
      (lower.includes('employment') || lower.includes('university') || lower.includes('college'))
    ) {
      return 'resume';
    }
    
    // Essay detection
    if (
      (lower.includes('introduction') || lower.includes('conclusion')) &&
      content.split(/\s+/).length > 300 &&
      content.split(/\s+/).length < 2000
    ) {
      return 'essay';
    }
    
    // Report detection
    if (
      (lower.includes('executive summary') || lower.includes('findings') || lower.includes('recommendations')) ||
      (content.includes('Table') && content.includes('Figure'))
    ) {
      return 'report';
    }
    
    // Article detection
    if (
      content.split(/\s+/).length > 500 &&
      (lower.includes('article') || lower.includes('published'))
    ) {
      return 'article';
    }
    
    // Notes detection
    if (
      content.split(/\s+/).length < 200 &&
      (content.includes('•') || content.includes('-'))
    ) {
      return 'notes';
    }
    
    return 'general';
  }
  
  /**
   * Get document type label
   */
  getDocumentTypeLabel(type: DocumentType): string {
    const labels: Record<DocumentType, string> = {
      letter: '✉️ Letter',
      essay: '📄 Essay',
      report: '📊 Report',
      article: '📰 Article',
      resume: '📋 Resume',
      notes: '📝 Notes',
      general: '📝 Document',
    };
    return labels[type];
  }
  
  /**
   * Get selection type label
   */
  getSelectionTypeLabel(type: SelectionType): string {
    const labels: Record<SelectionType, string> = {
      none: 'Nothing selected',
      text: 'Text selected',
      table: 'Table selected',
      image: 'Image selected',
      document: 'Whole document selected',
    };
    return labels[type];
  }
}

export const contextDetector = new ContextDetector();
