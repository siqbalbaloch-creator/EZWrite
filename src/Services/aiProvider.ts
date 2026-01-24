// aiProvider.ts - Unified AI Provider
// Switches between Claude (fast) and OpenAI (fallback) automatically

import { aiService as openAIService, type DocumentType, type DocumentAnalysis, type Suggestion, type ContextualHint } from './aiService';
import { claudeService } from './claudeService';

export type AIProviderType = 'claude' | 'openai';

// User preferences - can be changed in settings
let currentProvider: AIProviderType = 'claude'; // Default to Claude for speed

// Set the provider (call this from settings)
export function setAIProvider(provider: AIProviderType) {
  currentProvider = provider;
  console.log(`🔄 AI Provider switched to: ${provider}`);
}

// Get current provider name
export function getCurrentProvider(): AIProviderType {
  return currentProvider;
}

// Unified AI Service Interface
class UnifiedAIService {
  // Get the active service based on current provider
  private getActiveService() {
    if (currentProvider === 'claude' && claudeService.isAvailable()) {
      return {
        type: 'claude' as const,
        service: claudeService,
        isOpenAI: false,
      };
    }
    
    // Fallback to OpenAI
    if (currentProvider === 'claude' && !claudeService.isAvailable()) {
      console.warn('⚠️ Claude not available, falling back to OpenAI');
    }
    
    return {
      type: 'openai' as const,
      service: openAIService,
      isOpenAI: true,
    };
  }

  // -------------------------------------------------------------------
  // Document Analysis
  // -------------------------------------------------------------------
  async analyzeDocument(content: string): Promise<DocumentAnalysis> {
    const { service, type } = this.getActiveService();
    console.log(`📊 Analyzing document with ${type}`);
    
    try {
      return await service.analyzeDocument(content);
    } catch (error) {
      console.error(`❌ ${type} analysis failed:`, error);
      
      // If Claude failed, try OpenAI as fallback
      if (type === 'claude') {
        console.log('🔄 Falling back to OpenAI for analysis');
        return await openAIService.analyzeDocument(content);
      }
      
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // Execute Command
  // -------------------------------------------------------------------
  async executeCommand(
    command: string,
    documentContent: string,
    selectedText?: string
  ): Promise<{ success: boolean; newContent?: string; message: string }> {
    const { service, type } = this.getActiveService();
    console.log(`⚡ Executing command with ${type}`);
    const isMutationContext = (() => {
      if (!documentContent) return false;
      try {
        const parsed = JSON.parse(documentContent);
        return parsed?.intent === 'mutation';
      } catch {
        return documentContent.includes('"intent": "mutation"');
      }
    })();
    
    // ✅ ULTRA-STRICT EDITING INSTRUCTIONS
    const enhancedCommand = `USER REQUEST: ${command}

⚠️ ABSOLUTE RULES - VIOLATION WILL FAIL:
1. The document ALREADY EXISTS with content below
2. You MUST return the COMPLETE ORIGINAL document
3. You MUST make ONLY the change the user requested
4. You MUST NOT rewrite, rephrase, or regenerate ANY other part
5. You MUST preserve ALL placeholders like [Your Name], [Date], etc EXACTLY
6. You MUST keep ALL original text that user did NOT ask to change
7. If user says "change subject to X", ONLY change the subject line, nothing else
8. If user says "enter name as Y", ONLY change that name field, nothing else

CURRENT DOCUMENT (DO NOT REGENERATE - JUST EDIT):
${documentContent}

${selectedText ? `USER SELECTED THIS TEXT: "${selectedText}"` : ''}

TASK: Make ONLY the requested change. Return the FULL document with ONLY that one change.
DO NOT regenerate. DO NOT rewrite. JUST EDIT THE SPECIFIC PART.`;
    
    try {
      return await service.executeCommand(isMutationContext ? command : enhancedCommand, documentContent, selectedText);
    } catch (error) {
      console.error(`❌ ${type} command execution failed:`, error);
      
      if (type === 'claude') {
        console.log('🔄 Falling back to OpenAI for command execution');
        return await openAIService.executeCommand(isMutationContext ? command : enhancedCommand, documentContent, selectedText);
      }
      
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // Inline Completion (for ghost text suggestions)
  // -------------------------------------------------------------------
  async getInlineCompletion(
    textBeforeCursor: string,
    documentContext: string
  ): Promise<string> {
    const { service, type, isOpenAI } = this.getActiveService();
    
    // Claude has native support for inline completions
    if (!isOpenAI) {
      try {
        return await claudeService.getInlineCompletion(textBeforeCursor, documentContext);
      } catch (error) {
        console.error('❌ Claude inline completion failed:', error);
        // Fall through to OpenAI
      }
    }
    
    // OpenAI doesn't have this method, so we'll add it to the call
    // For now, return empty string - we'll implement OpenAI version separately
    console.log('💡 Inline completion requested from OpenAI (not yet implemented)');
    return '';
  }

  // -------------------------------------------------------------------
  // Improve Document
  // -------------------------------------------------------------------
  async improveDocument(
    content: string,
    documentType: DocumentType
  ): Promise<{
    success: boolean;
    improvedContent?: string;
    changes: string[];
  }> {
    const { service, type } = this.getActiveService();
    console.log(`✨ Improving document with ${type}`);
    
    try {
      return await service.improveDocument(content, documentType);
    } catch (error) {
      console.error(`❌ ${type} document improvement failed:`, error);
      
      if (type === 'claude') {
        console.log('🔄 Falling back to OpenAI for document improvement');
        return await openAIService.improveDocument(content, documentType);
      }
      
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // Quick Fix
  // -------------------------------------------------------------------
  async quickFix(
    content: string,
    fixType: 'grammar' | 'spelling' | 'clarity' | 'conciseness'
  ): Promise<string> {
    const { service, type } = this.getActiveService();
    console.log(`🔧 Quick fix (${fixType}) with ${type}`);
    
    try {
      return await service.quickFix(content, fixType);
    } catch (error) {
      console.error(`❌ ${type} quick fix failed:`, error);
      
      if (type === 'claude') {
        console.log('🔄 Falling back to OpenAI for quick fix');
        return await openAIService.quickFix(content, fixType);
      }
      
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // Generate Alternatives
  // -------------------------------------------------------------------
  async generateAlternatives(
    text: string,
    count: number = 3
  ): Promise<string[]> {
    const { service, type } = this.getActiveService();
    console.log(`ðŸŽ¨ Generating ${count} alternatives with ${type}`);
    
    try {
      return await service.generateAlternatives(text, count);
    } catch (error) {
      console.error(`âŒ ${type} generate alternatives failed:`, error);
      
      if (type === 'claude') {
        console.log('ðŸ”„ Falling back to OpenAI for alternatives');
        return await openAIService.generateAlternatives(text, count);
      }
      
      throw error;
    }
  }
  // -------------------------------------------------------------------
  // Run prompt (shared utility)
  // -------------------------------------------------------------------
  async runPrompt(
    prompt: string,
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<string> {
    const { service, type } = this.getActiveService();
    try {
      return await service.runPrompt(
        prompt,
        options?.temperature ?? 0.4,
        options?.maxTokens ?? 600,
      );
    } catch (error) {
      console.error(`âŒ ${type} runPrompt failed:`, error);
      if (type === 'claude') {
        return await openAIService.runPrompt(
          prompt,
          options?.temperature ?? 0.4,
          options?.maxTokens ?? 600,
        );
      }
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // Filename Suggestion
  // -------------------------------------------------------------------
  async getFilenameSuggestion(content: string): Promise<string> {
    const { service, type } = this.getActiveService();
    console.log(`📝 Getting filename suggestion from ${type}`);
    
    try {
      return await service.getFilenameSuggestion(content);
    } catch (error) {
      console.error(`❌ ${type} filename suggestion failed:`, error);
      
      if (type === 'claude') {
        console.log('🔄 Falling back to OpenAI for filename');
        return await openAIService.getFilenameSuggestion(content);
      }
      
      return 'Untitled';
    }
  }

  // -------------------------------------------------------------------
  // File upload handling (OpenAI-specific for now)
  // -------------------------------------------------------------------
  async chatCompletion(
    prompt: string,
    uploadedFiles: File[] = []
  ): Promise<{ success: boolean; response?: string; newContent?: string; message: string }> {
    // This uses OpenAI's file upload capability
    console.log('💬 Chat completion with files (using OpenAI)');
    
    try {
      // Use OpenAI's runPromptWithFiles method
      const result = await openAIService.runPromptWithFiles(
        prompt,
        '', // Empty document content since we're focusing on file content
        uploadedFiles
      );
      
      return {
        success: result.success,
        response: result.response,
        newContent: result.newContent,
        message: result.message
      };
    } catch (error) {
      console.error('❌ File upload processing failed:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to process files'
      };
    }
  }

  async getContextualSuggestions(
    selectedText: string,
    documentType: DocumentType,
    surroundingContext: string
  ): Promise<ContextualHint[]> {
    // Available in both, but use active service
    const { service } = this.getActiveService();
    
    // Check if method exists
    if ('getContextualSuggestions' in service) {
      return await service.getContextualSuggestions(selectedText, documentType, surroundingContext);
    }
    
    // Fallback to OpenAI
    return await openAIService.getContextualSuggestions(selectedText, documentType, surroundingContext);
  }
}

// Export singleton instance
export const aiProvider = new UnifiedAIService();

// Re-export types for convenience
export type { DocumentType, DocumentAnalysis, Suggestion, ContextualHint };


