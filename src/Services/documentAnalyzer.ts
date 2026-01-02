// Smart Document Analyzer
// Analyzes document content and suggests contextual actions

export interface DocumentAnalysis {
  // Document stats
  wordCount: number;
  headingCount: number;
  tableCount: number;
  imageCount: number;
  paragraphCount: number;
  listCount: number;
  
  // Document type detection
  detectedType: DocumentType;
  confidence: number;
  
  // Content flags
  hasIntroduction: boolean;
  hasConclusion: boolean;
  hasCitations: boolean;
  hasDateSignature: boolean;
  isStructured: boolean;
  
  // Suggestions
  suggestions: SmartSuggestion[];
  status: string;
}

export type DocumentType = 
  | 'empty'
  | 'essay'
  | 'report'
  | 'resume'
  | 'letter'
  | 'article'
  | 'academic'
  | 'notes'
  | 'general';

export interface SmartSuggestion {
  id: string;
  priority: 'high' | 'medium' | 'low';
  icon: string;
  label: string;
  description: string;
  action: string; // Action identifier
  context?: string; // Why this is suggested
}

export class DocumentAnalyzer {
  
  /**
   * Analyze entire document and return insights
   */
  analyze(htmlContent: string, textContent: string): DocumentAnalysis {
    const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
    
    // Count elements
    const headingCount = this.countHeadings(doc);
    const tableCount = doc.querySelectorAll('table').length;
    const imageCount = doc.querySelectorAll('img').length;
    const paragraphCount = doc.querySelectorAll('p').length;
    const listCount = doc.querySelectorAll('ul, ol').length;
    const wordCount = this.countWords(textContent);
    
    // Detect patterns
    const hasIntroduction = this.hasIntroduction(textContent);
    const hasConclusion = this.hasConclusion(textContent);
    const hasCitations = this.hasCitations(textContent);
    const hasDateSignature = this.hasDateSignature(textContent);
    const isStructured = headingCount >= 2;
    
    // Detect document type
    const { type: detectedType, confidence } = this.detectDocumentType({
      textContent,
      headingCount,
      hasIntroduction,
      hasConclusion,
      hasCitations,
      hasDateSignature,
      wordCount,
    });
    
    // Generate contextual suggestions
    const suggestions = this.generateSuggestions({
      wordCount,
      headingCount,
      tableCount,
      imageCount,
      detectedType,
      isStructured,
      hasIntroduction,
      hasConclusion,
    });
    
    // Determine status message
    const status = this.getStatusMessage({
      wordCount,
      headingCount,
      detectedType,
    });
    
    return {
      wordCount,
      headingCount,
      tableCount,
      imageCount,
      paragraphCount,
      listCount,
      detectedType,
      confidence,
      hasIntroduction,
      hasConclusion,
      hasCitations,
      hasDateSignature,
      isStructured,
      suggestions,
      status,
    };
  }
  
  /**
   * Count headings (h1-h6)
   */
  private countHeadings(doc: Document): number {
    return doc.querySelectorAll('h1, h2, h3, h4, h5, h6').length;
  }
  
  /**
   * Count words in text
   */
  private countWords(text: string): number {
    const cleaned = text.trim().replace(/\s+/g, ' ');
    return cleaned ? cleaned.split(' ').length : 0;
  }
  
  /**
   * Check if document has introduction
   */
  private hasIntroduction(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      lower.includes('introduction') ||
      lower.includes('overview') ||
      lower.includes('abstract')
    );
  }
  
  /**
   * Check if document has conclusion
   */
  private hasConclusion(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      lower.includes('conclusion') ||
      lower.includes('summary') ||
      lower.includes('closing')
    );
  }
  
  /**
   * Check if document has citations
   */
  private hasCitations(text: string): boolean {
    return (
      text.includes('[') ||
      text.includes('et al') ||
      text.includes('(19') ||
      text.includes('(20')
    );
  }
  
  /**
   * Check if document has date/signature (letter format)
   */
  private hasDateSignature(text: string): boolean {
    const hasDate = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(text);
    const hasSalutation = /dear|sincerely|regards/i.test(text);
    return hasDate && hasSalutation;
  }
  
  /**
   * Detect document type based on patterns
   */
  private detectDocumentType(params: {
    textContent: string;
    headingCount: number;
    hasIntroduction: boolean;
    hasConclusion: boolean;
    hasCitations: boolean;
    hasDateSignature: boolean;
    wordCount: number;
  }): { type: DocumentType; confidence: number } {
    const { 
      textContent, 
      headingCount, 
      hasIntroduction, 
      hasConclusion, 
      hasCitations,
      hasDateSignature,
      wordCount 
    } = params;
    
    // Empty document
    if (wordCount < 10) {
      return { type: 'empty', confidence: 100 };
    }
    
    // Letter (date + salutation)
    if (hasDateSignature) {
      return { type: 'letter', confidence: 90 };
    }
    
    // Academic (citations + structured)
    if (hasCitations && headingCount >= 4) {
      return { type: 'academic', confidence: 85 };
    }
    
    // Essay (intro + conclusion + moderate length)
    if (hasIntroduction && hasConclusion && wordCount >= 300 && wordCount <= 2000) {
      return { type: 'essay', confidence: 80 };
    }
    
    // Report (many headings + structured)
    if (headingCount >= 5 && wordCount >= 1000) {
      return { type: 'report', confidence: 85 };
    }
    
    // Resume (specific keywords)
    const resumeKeywords = /experience|education|skills|employment/i;
    if (resumeKeywords.test(textContent) && headingCount >= 3) {
      return { type: 'resume', confidence: 75 };
    }
    
    // Article (moderate structure + length)
    if (headingCount >= 2 && wordCount >= 500 && wordCount <= 3000) {
      return { type: 'article', confidence: 70 };
    }
    
    // Notes (short + minimal structure)
    if (wordCount < 300 && headingCount <= 2) {
      return { type: 'notes', confidence: 60 };
    }
    
    // Default: general
    return { type: 'general', confidence: 50 };
  }
  
  /**
   * Generate smart suggestions based on document state
   */
  private generateSuggestions(params: {
    wordCount: number;
    headingCount: number;
    tableCount: number;
    imageCount: number;
    detectedType: DocumentType;
    isStructured: boolean;
    hasIntroduction: boolean;
    hasConclusion: boolean;
  }): SmartSuggestion[] {
    const suggestions: SmartSuggestion[] = [];
    const { 
      wordCount, 
      headingCount, 
      tableCount, 
      imageCount, 
      detectedType,
      isStructured 
    } = params;
    
    // RULE 1: Empty document - show document type options
    if (wordCount < 10) {
      suggestions.push({
        id: 'choose-type',
        priority: 'high',
        icon: '📝',
        label: 'What are you writing?',
        description: 'Choose a document type to get started',
        action: 'show-document-types',
      });
      return suggestions; // Only show this for empty docs
    }
    
    // RULE 2: Has 3+ headings - suggest TOC
    if (headingCount >= 3) {
      suggestions.push({
        id: 'add-toc',
        priority: 'high',
        icon: '📑',
        label: 'Add Table of Contents',
        description: `Found ${headingCount} headings`,
        action: 'add-table-of-contents',
        context: `${headingCount} headings detected`,
      });
    }
    
    // RULE 3: Has 2-3 headings - suggest formatting
    if (headingCount >= 2 && headingCount < 3) {
      suggestions.push({
        id: 'format-headings',
        priority: 'high',
        icon: '🎯',
        label: 'Format Document',
        description: 'Apply professional formatting',
        action: 'auto-format-document',
        context: 'Document has structure',
      });
    }
    
    // RULE 4: Has 1+ tables - suggest numbering
    if (tableCount >= 1) {
      suggestions.push({
        id: 'number-tables',
        priority: 'high',
        icon: '📊',
        label: tableCount === 1 ? 'Number This Table' : 'Number All Tables',
        description: `${tableCount} table${tableCount > 1 ? 's' : ''} found`,
        action: 'number-tables',
        context: `${tableCount} table(s) detected`,
      });
    }
    
    // RULE 5: Has 2+ tables - suggest list of tables
    if (tableCount >= 2) {
      suggestions.push({
        id: 'create-table-list',
        priority: 'medium',
        icon: '📋',
        label: 'Create List of Tables',
        description: 'Add table index',
        action: 'create-list-of-tables',
      });
    }
    
    // RULE 6: Has 1+ images - suggest numbering
    if (imageCount >= 1) {
      suggestions.push({
        id: 'number-figures',
        priority: 'high',
        icon: '🖼️',
        label: imageCount === 1 ? 'Number This Figure' : 'Number All Figures',
        description: `${imageCount} image${imageCount > 1 ? 's' : ''} found`,
        action: 'number-figures',
        context: `${imageCount} figure(s) detected`,
      });
    }
    
    // RULE 7: Has 2+ images - suggest list of figures
    if (imageCount >= 2) {
      suggestions.push({
        id: 'create-figure-list',
        priority: 'medium',
        icon: '🎨',
        label: 'Create List of Figures',
        description: 'Add figure index',
        action: 'create-list-of-figures',
      });
    }
    
    // RULE 8: Document is substantial and structured - suggest final polish
    if (wordCount >= 500 && isStructured) {
      suggestions.push({
        id: 'final-polish',
        priority: 'high',
        icon: '✨',
        label: 'Final Polish',
        description: 'Professional formatting & cleanup',
        action: 'final-polish',
        context: 'Document looks complete',
      });
    }
    
    // RULE 9: Short text (50-200 words) - suggest structure
    if (wordCount >= 50 && wordCount < 200 && headingCount === 0) {
      suggestions.push({
        id: 'add-structure',
        priority: 'medium',
        icon: '📐',
        label: 'Add Structure',
        description: 'Create sections and headings',
        action: 'add-structure',
      });
    }
    
    // RULE 10: Document type specific suggestions
    if (detectedType === 'essay' && headingCount < 3) {
      suggestions.push({
        id: 'essay-format',
        priority: 'medium',
        icon: '📄',
        label: 'Format as Essay',
        description: 'Add intro, body, conclusion',
        action: 'format-essay',
      });
    }
    
    if (detectedType === 'report' && !tableCount) {
      suggestions.push({
        id: 'report-enhancements',
        priority: 'low',
        icon: '📊',
        label: 'Enhance Report',
        description: 'Add executive summary, tables',
        action: 'enhance-report',
      });
    }
    
    // Sort by priority (high → medium → low)
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    suggestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    
    // Return top 3 suggestions only
    return suggestions.slice(0, 3);
  }
  
  /**
   * Get status message for AI bar
   */
  private getStatusMessage(params: {
    wordCount: number;
    headingCount: number;
    detectedType: DocumentType;
  }): string {
    const { wordCount, headingCount, detectedType } = params;
    
    if (wordCount < 10) {
      return '📝 Start writing...';
    }
    
    if (wordCount < 50) {
      return `📝 Writing... ${wordCount} words`;
    }
    
    const typeEmoji = {
      essay: '📄',
      report: '📊',
      resume: '📋',
      letter: '✉️',
      article: '📰',
      academic: '🎓',
      notes: '📝',
      general: '📝',
      empty: '📝',
    };
    
    const typeName = detectedType.charAt(0).toUpperCase() + detectedType.slice(1);
    
    if (headingCount >= 3) {
      return `${typeEmoji[detectedType]} ${typeName} · ${wordCount} words · ${headingCount} sections`;
    }
    
    return `${typeEmoji[detectedType]} ${typeName} · ${wordCount} words`;
  }
}

// Singleton instance
export const documentAnalyzer = new DocumentAnalyzer();
