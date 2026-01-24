// claudeService.ts - Claude API Integration for faster AI responses
// This service provides the same interface as OpenAI but uses Claude's API
// Claude is typically 2-3x faster than GPT-4 for writing tasks

import Anthropic from '@anthropic-ai/sdk';

const apiKey = import.meta.env.VITE_CLAUDE_API_KEY || '';

if (!apiKey) {
  console.warn('⚠️ Claude API key not found. Using OpenAI as fallback.');
}

const client = apiKey ? new Anthropic({
  apiKey,
  dangerouslyAllowBrowser: true, // Required for Tauri/Vite
}) : null;

// Types matching your existing aiService.ts
export type DocumentType =
  | 'cv'
  | 'resume'
  | 'cover-letter'
  | 'business-letter'
  | 'report'
  | 'essay'
  | 'blog-post'
  | 'email'
  | 'general';

export interface Suggestion {
  id: string;
  type: 'improvement' | 'formatting' | 'structure' | 'content';
  title: string;
  description: string;
  preview?: string;
  action: () => void;
}

export interface DocumentAnalysis {
  type: DocumentType;
  confidence: number;
  sections: string[];
  suggestions: Suggestion[];
  quality: {
    grammar: number;
    clarity: number;
    structure: number;
    overall: number;
  };
  missingElements?: string[];
}

export interface ContextualHint {
  text: string;
  icon: string;
  action: string;
}

// Helper: Extract JSON from Claude's response
function extractJsonObject(text: string | null | undefined): any {
  if (!text) {
    console.error('❌ No text provided to extractJsonObject');
    return {};
  }

  let cleaned = text.trim();
  cleaned = cleaned.replace(/```json\s*/g, '').replace(/```\s*/g, '');

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    console.error('❌ No JSON object found in text:', text.substring(0, 200));
    return {};
  }

  try {
    // Try parsing directly first
    return JSON.parse(match[0]);
  } catch (e) {
    // If direct parse fails, try to clean up common JSON issues
    try {
      let fixedJson = match[0]
        // Remove trailing commas before closing braces/brackets
        .replace(/,(\s*[}\]])/g, '$1')
        // Remove JavaScript-style comments
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*/g, '');
      
      return JSON.parse(fixedJson);
    } catch (e2) {
      console.error('❌ Failed to parse JSON even after cleanup:', e);
      console.error('Raw JSON (first 300 chars):', match[0].substring(0, 300));
      // Return empty object with default structure
      return {};
    }
  }
}

function extractJsonArray(text: string | null | undefined): any[] {
  if (!text) return [];
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    return JSON.parse(match[0]);
  } catch (e) {
    console.error('Failed to parse JSON array:', e);
    return [];
  }
}

const MUTATION_SYSTEM_PROMPT = `You are a spreadsheet mutation engine.

You MUST return a JSON object with a non-empty 'updates' array whenever the user
requests a calculation, aggregation, or spreadsheet modification.

Rules:
- Natural language answers alone are NOT allowed.
- If the user asks to sum, average, calculate, or modify selected cells,
  you MUST return spreadsheet mutations.
- If no valid mutation is possible, return:
  { \"updates\": [] }

Allowed response format ONLY:

{
  \"updates\": [
    {
      \"row\": number,
      \"col\": number,
      \"formula\": string
    }
  ],
  \"explanation\"?: string
}

Do NOT return plain text.
Do NOT omit the 'updates' field.`;

const isMutationContext = (documentContent: string) => {
  if (!documentContent) return false;
  try {
    const parsed = JSON.parse(documentContent);
    return parsed?.intent === "mutation";
  } catch {
    return documentContent.includes('"intent": "mutation"');
  }
};

export class ClaudeService {
  private analysisCache = new Map<string, { analysis: DocumentAnalysis; timestamp: number }>();
  private lastAnalysisTime = 0;
  private readonly ANALYSIS_THROTTLE = 60_000; // 60 seconds (increased from 30)
  private readonly CACHE_TTL = 300_000; // 5 minutes cache lifetime
  private readonly MAX_CACHE_SIZE = 50; // Maximum cached documents

  // Helper: Generate hash for content (for cache key)
  private hashContent(content: string): string {
    // Simple hash function for cache keys
    let hash = 0;
    for (let i = 0; i < content.length; i++) {
      const char = content.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return hash.toString(36);
  }

  // Helper: Clean expired cache entries
  private cleanCache(): void {
    const now = Date.now();
    const entries = Array.from(this.analysisCache.entries());
    
    // Remove expired entries
    entries.forEach(([key, value]) => {
      if (now - value.timestamp > this.CACHE_TTL) {
        this.analysisCache.delete(key);
      }
    });
    
    // If still too large, remove oldest entries
    if (this.analysisCache.size > this.MAX_CACHE_SIZE) {
      const sortedEntries = entries
        .sort((a, b) => a[1].timestamp - b[1].timestamp)
        .slice(0, this.analysisCache.size - this.MAX_CACHE_SIZE);
      
      sortedEntries.forEach(([key]) => this.analysisCache.delete(key));
    }
  }

  // Check if Claude is available
  isAvailable(): boolean {
    return client !== null;
  }

  // -------------------------------------------------------------------
  // 1) Document analysis
  // -------------------------------------------------------------------
  async analyzeDocument(content: string): Promise<DocumentAnalysis> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    // Generate content hash for cache lookup
    const contentHash = this.hashContent(content);
    const now = Date.now();
    
    // Check cache first
    const cached = this.analysisCache.get(contentHash);
    if (cached) {
      // Cache hit - check if still valid
      if (now - cached.timestamp < this.CACHE_TTL) {
        console.log('📦 Using cached analysis (saves tokens!)');
        return cached.analysis;
      } else {
        // Cache expired - remove it
        this.analysisCache.delete(contentHash);
      }
    }

    // Check throttle (prevent too frequent analysis even for new content)
    if (now - this.lastAnalysisTime < this.ANALYSIS_THROTTLE) {
      console.log('⏱️ Analysis throttled (too soon since last request)');
      // Return cached result if available, otherwise return default
      if (cached) return cached.analysis;
      
      return {
        type: 'general',
        confidence: 0,
        sections: [],
        suggestions: [],
        quality: { grammar: 0, clarity: 0, structure: 0, overall: 0 },
      };
    }

    const prompt = `
You are analyzing a document inside an AI-powered word processor (EZWrite).
Return ONLY a JSON object in this exact structure:

{
  "type": "cv|resume|cover-letter|business-letter|report|essay|blog-post|email|general",
  "confidence": 0-100,
  "sections": ["section1", "section2"],
  "quality": {
    "grammar": 0-100,
    "clarity": 0-100,
    "structure": 0-100,
    "overall": 0-100
  },
  "suggestions": [
    {
      "type": "improvement|formatting|structure|content",
      "title": "Short title",
      "description": "What to improve",
      "preview": "Example change"
    }
  ],
  "missingElements": ["element1", "element2"]
}

Document HTML (may contain tags):
${content}
`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      });

      const text = response.content[0].type === 'text' ? response.content[0].text : '{}';
      if (isMutationContext(documentContent)) {
        return {
          success: true,
          newContent: text,
          message: '',
        };
      }
      const json = extractJsonObject(text);

      json.suggestions = (json.suggestions || []).map(
        (s: any, i: number): Suggestion => ({
          ...s,
          id: `suggestion-${i}-${Date.now()}`,
          action: () => {},
        })
      );

      const analysis: DocumentAnalysis = {
        type: json.type || 'general',
        confidence: json.confidence ?? 0,
        sections: json.sections ?? [],
        suggestions: json.suggestions ?? [],
        quality: json.quality ?? {
          grammar: 0,
          clarity: 0,
          structure: 0,
          overall: 0,
        },
        missingElements: json.missingElements ?? [],
      };

      // Store in cache with timestamp
      this.analysisCache.set(contentHash, {
        analysis,
        timestamp: now,
      });
      
      // Clean old cache entries
      this.cleanCache();
      
      this.lastAnalysisTime = now;
      console.log('✅ Document analyzed and cached');
      return analysis;
    } catch (err) {
      console.error('Claude document analysis failed:', err);
      return {
        type: 'general',
        confidence: 0,
        sections: [],
        suggestions: [],
        quality: { grammar: 0, clarity: 0, structure: 0, overall: 0 },
      };
    }
  }

  // -------------------------------------------------------------------
  // 2) Execute command on document
  // -------------------------------------------------------------------
  async executeCommand(
    command: string,
    documentContent: string,
    selectedText?: string
  ): Promise<{ success: boolean; newContent?: string; message: string }> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const prompt = isMutationContext(documentContent)
      ? `User request:
${command}

Context JSON:
${documentContent}`
      : `
You are a document editor inside EZWrite (a Word-like app).
You receive the HTML of the current document and a user command.
Update the HTML if needed and return ONLY JSON:

{
  "success": true/false,
  "newContent": "<html>...</html>",
  "message": "What you changed (or why nothing changed)"
}

Command: "${command}"
${selectedText ? `Selected text: "${selectedText}"` : ''}

Document HTML:
${documentContent}
`;

    try {
      const system = isMutationContext(documentContent) ? MUTATION_SYSTEM_PROMPT : undefined;
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content: prompt }],
      });

      const text = response.content[0].type === 'text' ? response.content[0].text : '{}';
      const json = extractJsonObject(text);

      return {
        success: !!json.success,
        newContent: json.newContent,
        message:
          json.message ||
          (json.success ? 'Document updated.' : 'No changes were made.'),
      };
    } catch (err) {
      console.error('Claude command execution failed:', err);
      return {
        success: false,
        message: 'Failed to execute command. Please try again.',
      };
    }
  }

  // -------------------------------------------------------------------
  // 2b) Execute a raw prompt (used for Insight generation)
  // -------------------------------------------------------------------
  async runPrompt(prompt: string, temperature: number = 0.4, maxTokens: number = 2000): Promise<string> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      ...(temperature !== undefined ? { temperature } : {}),
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    return text.trim();
  }

  // -------------------------------------------------------------------
  // 3) Inline completion suggestions (for ghost text)
  // -------------------------------------------------------------------
  async getInlineCompletion(
    textBeforeCursor: string,
    documentContext: string
  ): Promise<string> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    // ✅ OPTIMIZATION: Only send last 300 chars before cursor
    // This dramatically reduces token usage while maintaining quality
    const recentText = textBeforeCursor.slice(-300);

    const prompt = `
Complete the following text naturally. Return ONLY the completion text, no explanations.
The completion should be 1-2 sentences maximum.

Text to complete:
${recentText}

Completion:`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 150,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
      });

      const text = response.content[0].type === 'text' ? response.content[0].text : '';
      return text.trim();
    } catch (err) {
      console.error('Claude inline completion failed:', err);
      return '';
    }
  }

  // -------------------------------------------------------------------
  // 4) Improve entire document
  // -------------------------------------------------------------------
  async improveDocument(
    content: string,
    documentType: DocumentType
  ): Promise<{
    success: boolean;
    improvedContent?: string;
    changes: string[];
  }> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const prompt = `
Improve this ${documentType} document while preserving structure and formatting.
The input is HTML. Return ONLY JSON:

{
  "success": true/false,
  "improvedContent": "<html>...</html>",
  "changes": ["Change 1", "Change 2", "Change 3"]
}

Document HTML:
${content}
`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        messages: [{ role: 'user', content: prompt }],
      });

      const text = response.content[0].type === 'text' ? response.content[0].text : '{}';
      const json = extractJsonObject(text);

      return {
        success: !!json.success,
        improvedContent: json.improvedContent,
        changes: json.changes ?? [],
      };
    } catch (err) {
      console.error('Claude document improvement failed:', err);
      return {
        success: false,
        changes: [],
      };
    }
  }

  // -------------------------------------------------------------------
  // 5) Quick fixes
  // -------------------------------------------------------------------
  async quickFix(
    content: string,
    fixType: 'grammar' | 'spelling' | 'clarity' | 'conciseness'
  ): Promise<string> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const prompts = {
      grammar: 'Fix ALL grammar issues. Return ONLY the corrected text.',
      spelling: 'Fix ALL spelling mistakes. Return ONLY the corrected text.',
      clarity: 'Improve clarity and readability. Return ONLY the improved text.',
      conciseness: 'Make this more concise (no loss of meaning). Return ONLY the concise text.',
    };

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [
          {
            role: 'user',
            content: `${prompts[fixType]}\n\nText:\n${content}`,
          },
        ],
      });

      const text = response.content[0].type === 'text' ? response.content[0].text : '';
      return text.trim() || content;
    } catch (err) {
      console.error('Claude quick fix failed:', err);
      return content;
    }
  }

  // -------------------------------------------------------------------
  // 6) Generate alternative versions
  // -------------------------------------------------------------------
  async generateAlternatives(
    text: string,
    count: number = 3
  ): Promise<string[]> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const prompt = `
Generate ${count} alternative versions of this text.
Each version should have a noticeably different style or tone.
Return ONLY a JSON array of strings, e.g.:

["version 1", "version 2", "version 3"]

Text:
${text}
`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.9,
      });

      const content = response.content[0].type === 'text' ? response.content[0].text : '[]';
      const json = extractJsonArray(content);
      return json;
    } catch (err) {
      console.error('Claude generate alternatives failed:', err);
      return [];
    }
  }

  // -------------------------------------------------------------------
  // 7) Filename suggestion
  // -------------------------------------------------------------------
  async getFilenameSuggestion(content: string): Promise<string> {
    if (!client) {
      throw new Error('Claude API not configured');
    }

    const prompt = `
Generate a short filename based STRICTLY on the document content.

Rules:
- Use ONLY the main heading or first meaningful line.
- 1–4 words.
- Do NOT add words like: submission, placeholder, version, draft, notes.
- Do NOT summarize or invent new wording.
- Use only letters, numbers, spaces, and hashtag (#).
- Return ONLY the filename, no quotes, no extra text.

Content:
${content}
`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 50,
        messages: [{ role: 'user', content: prompt }],
      });

      let name = response.content[0].type === 'text' ? response.content[0].text : 'Untitled';
      name = name.replace(/[^a-zA-Z0-9 #]/g, '').replace(/\s+/g, ' ').trim();
      if (!name) return 'Untitled';
      return name;
    } catch (err) {
      console.error('Claude filename suggestion failed:', err);
      return 'Untitled';
    }
  }
}

export const claudeService = new ClaudeService();
