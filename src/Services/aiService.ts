// aiService.ts — OpenAI GPT-4o + GPT-4o-mini
// Supports: document analysis, improvements, quick fixes,
// filename suggestion, and ChatGPT-style prompts that can
// read uploaded files (PDF, Word, etc.) and modify the editor
// HTML accordingly.

import OpenAI from "openai";

const apiKey = import.meta.env.VITE_OPENAI_API_KEY || "";

if (!apiKey) {
  console.error("❌ Missing OpenAI API key (VITE_OPENAI_API_KEY).");
  alert(
    "OpenAI API key is missing! Please set VITE_OPENAI_API_KEY in your .env.",
  );
}

const client = new OpenAI({
  apiKey,
  // We’re in a Tauri/Vite frontend; this must be true
  dangerouslyAllowBrowser: true,
});

// ---------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------

export type DocumentType =
  | "cv"
  | "resume"
  | "cover-letter"
  | "business-letter"
  | "report"
  | "essay"
  | "blog-post"
  | "email"
  | "general";

export interface Suggestion {
  id: string;
  type: "improvement" | "formatting" | "structure" | "content";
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

type ModelName = "gpt-4o" | "gpt-4o-mini";

// ---------------------------------------------------------------------
// Helper: safe JSON extraction from model output
// ---------------------------------------------------------------------

function extractJsonObject(text: string | null | undefined): any {
  if (!text) {
    console.error("❌ No text provided to extractJsonObject");
    return {};
  }
  
  // Remove markdown code blocks if present
  let cleaned = text.trim();
  cleaned = cleaned.replace(/```json\s*/g, '').replace(/```\s*/g, '');
  
  // Try to find JSON object
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    console.error("❌ No JSON object found in text:", text.substring(0, 200));
    return {};
  }
  
  try {
    const parsed = JSON.parse(match[0]);
    console.log("✅ Successfully parsed JSON:", parsed);
    return parsed;
  } catch (e) {
    console.error("❌ Failed to parse JSON:", e);
    console.error("Raw text:", text.substring(0, 500));
    console.error("Matched text:", match[0].substring(0, 500));
    return {};
  }
}

function extractJsonArray(text: string | null | undefined): any[] {
  if (!text) return [];
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    return JSON.parse(match[0]);
  } catch (e) {
    console.error("Failed to parse JSON array from model output:", e, text);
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

// ---------------------------------------------------------------------
// AI Service
// ---------------------------------------------------------------------

export class AIService {
  // simple cache for analysis to avoid hammering API on every keystroke
  private analysisCache = new Map<string, DocumentAnalysis>();
  private lastAnalysisTime = 0;
  private readonly ANALYSIS_THROTTLE = 30_000; // 30 seconds

  // -------------------------------------------------------------------
  // 1) Document analysis (used for “Document Type / Quality” panel)
  // -------------------------------------------------------------------
  async analyzeDocument(
    content: string,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<DocumentAnalysis> {
    const now = Date.now();
    if (now - this.lastAnalysisTime < this.ANALYSIS_THROTTLE) {
      const cached = this.analysisCache.get(content);
      if (cached) return cached;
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
      const result = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      });

      const text = result.choices[0].message?.content ?? "{}";
      const json = extractJsonObject(text);

      json.suggestions = (json.suggestions || []).map(
        (s: any, i: number): Suggestion => ({
          ...s,
          id: `suggestion-${i}-${Date.now()}`,
          action: () => {},
        }),
      );

      const analysis: DocumentAnalysis = {
        type: json.type || "general",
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

      this.analysisCache.set(content, analysis);
      this.lastAnalysisTime = now;
      return analysis;
    } catch (err) {
      console.error("Document analysis failed:", err);
      return {
        type: "general",
        confidence: 0,
        sections: [],
        suggestions: [],
        quality: { grammar: 0, clarity: 0, structure: 0, overall: 0 },
      };
    }
  }

  async runPrompt(
    prompt: string,
    temperature: number = 0.4,
    maxTokens: number = 512,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<string> {
    try {
      const response = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature,
        max_tokens: maxTokens,
      });

      return response.choices[0]?.message?.content?.trim() ?? "";
    } catch (error) {
      console.error("AI prompt failed:", error);
      throw error;
    }
  }

  // -------------------------------------------------------------------
  // 2) Execute command on document (no files)
  // -------------------------------------------------------------------
  async executeCommand(
    command: string,
    documentContent: string,
    selectedText?: string,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<{ success: boolean; newContent?: string; message: string }> {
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
${selectedText ? `Selected text: "${selectedText}"` : ""}

Document HTML:
${documentContent}
`;

    try {
      const messages = isMutationContext(documentContent)
        ? [
            { role: "system" as const, content: MUTATION_SYSTEM_PROMPT },
            { role: "user" as const, content: prompt },
          ]
        : [{ role: "user" as const, content: prompt }];
      const resp = await client.chat.completions.create({
        model: modelName,
        messages,
        temperature: 0.2,
      });

      const text = resp.choices[0].message?.content ?? "{}";
      if (isMutationContext(documentContent)) {
        return {
          success: true,
          newContent: text,
          message: "",
        };
      }
      const json = extractJsonObject(text);

      return {
        success: !!json.success,
        newContent: json.newContent,
        message:
          json.message ||
          (json.success ? "Document updated." : "No changes were made."),
      };
    } catch (err) {
      console.error("Command execution failed:", err);
      return {
        success: false,
        message: "Failed to execute command. Please try again.",
      };
    }
  }

  // -------------------------------------------------------------------
  // 2b) Execute a raw prompt (used for Insight generation)
  // -------------------------------------------------------------------
  async runPrompt(
    prompt: string,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<string> {
    const resp = await client.chat.completions.create({
      model: modelName,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
    });

    return resp.choices[0].message?.content?.trim() || "";
  }

  // -------------------------------------------------------------------
  // 3) ChatGPT-style: prompt + uploaded files + current document
  //     ✅ Reads file contents and uses Chat Completions API
  // -------------------------------------------------------------------
  async runPromptWithFiles(
    promptText: string,
    documentContent: string,
    files: File[],
    modelName: ModelName = "gpt-4o",
  ): Promise<{ success: boolean; newContent?: string; message: string }> {
    try {
      // No files? Just treat it as a normal command.
      if (!files || files.length === 0) {
        return this.executeCommand(
          promptText,
          documentContent,
          undefined,
          modelName,
        );
      }

      console.log(`📁 Processing ${files.length} file(s)...`);

      // Read and process files based on type
      const fileContents: string[] = [];

      for (const file of files) {
        const lower = file.name.toLowerCase();
        
        // Skip unsupported files
        if (lower.endsWith(".zip") || lower.endsWith(".rar")) {
          console.warn("Skipping unsupported archive file:", file.name);
          continue;
        }

        try {
          console.log(`Reading file: ${file.name}`);

          // Handle images (convert to base64)
          if (lower.match(/\.(jpg|jpeg|png|gif|webp)$/)) {
            const base64 = await this.fileToBase64(file);
            fileContents.push(`[Image: ${file.name}]\n(Image uploaded - visual analysis available)`);
            continue;
          }

          // Handle text-based files (PDF, DOCX, TXT, etc.)
          const text = await this.extractTextFromFile(file);
          fileContents.push(`[File: ${file.name}]\n${text}`);
          
        } catch (err) {
          console.error(`Failed to process file ${file.name}:`, err);
          fileContents.push(`[File: ${file.name}]\n(Error reading file)`);
        }
      }

      if (fileContents.length === 0) {
        return {
          success: false,
          message: "Could not read any of the uploaded files.",
        };
      }

      // Build the complete prompt with file contents
      const fullPrompt = `
You are helping inside an AI-powered word processor called EZWrite.

The user has:
- An existing document (HTML below - may be empty)
- Uploaded ${files.length} file(s) with extracted content
- Provided a prompt describing what to do

Your job:
- Analyze the uploaded file content(s)
- Use them together with the current document
- Insert content, summarize, rewrite, or improve the document as requested
- **IMPORTANT:** If the document is empty, you can still insert the extracted content as new content
- **IMPORTANT:** Empty documents are valid - just create new HTML content from the files
- Always return ONLY a JSON object in this exact format:

{
  "success": true,
  "newContent": "<p>Your generated HTML content here...</p>",
  "message": "Brief explanation of what you did"
}

**Rules:**
1. ALWAYS set "success": true when you can extract/process content from files
2. If document is empty, create new content from the files
3. If document has content, merge/insert the file content appropriately
4. Only set "success": false if files are unreadable or request is impossible
5. Do NOT refuse to insert into empty documents - that's a common use case!

Do NOT include anything other than JSON in your response.

User prompt:
${promptText || "Extract and insert content from the uploaded files into the document"}

Uploaded file(s) content:
${fileContents.join('\n\n---\n\n')}

Current document HTML:
${documentContent || "<p></p>"}
`;

      console.log("🤖 Sending request to OpenAI...");

      // Call Chat Completions API
      const response = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: fullPrompt }],
        temperature: 0.3,
      });

      const text = response.choices[0].message?.content ?? "{}";
      console.log("📥 Received response from OpenAI");
      console.log("Raw response (first 500 chars):", text.substring(0, 500));
      
      const json = extractJsonObject(text);
      console.log("Parsed JSON result:", { 
        success: json.success, 
        hasNewContent: !!json.newContent, 
        message: json.message 
      });

      if (!json.success || !json.newContent) {
        console.error("❌ AI did not return valid content");
        return {
          success: false,
          message:
            json.message ||
            "AI could not generate updated content based on the files.",
        };
      }

      console.log("✅ Successfully processed files and generated new content");
      return {
        success: true,
        newContent: json.newContent,
        message: json.message || "Document updated using uploaded files.",
      };
    } catch (err) {
      console.error("runPromptWithFiles failed:", err);
      return {
        success: false,
        message: `File-based AI request failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
      };
    }
  }

  // -------------------------------------------------------------------
  // Helper: Convert file to base64
  // -------------------------------------------------------------------
  private async fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // -------------------------------------------------------------------
  // Helper: Extract text from various file types
  // -------------------------------------------------------------------
  private async extractTextFromFile(file: File): Promise<string> {
    const lower = file.name.toLowerCase();

    // Plain text files
    if (lower.endsWith('.txt') || lower.endsWith('.md')) {
      return await file.text();
    }

    // PDF files - using pdf.js
    if (lower.endsWith('.pdf')) {
      try {
        return await this.extractPDFText(file);
      } catch (err) {
        console.error('PDF extraction failed:', err);
        throw new Error(`Unable to extract content from the uploaded PDF file due to the lack of a text extraction library.`);
      }
    }

    // DOCX files - using mammoth
    if (lower.endsWith('.docx')) {
      try {
        return await this.extractDOCXText(file);
      } catch (err) {
        console.error('DOCX extraction failed:', err);
        throw new Error(`Unable to extract content from the uploaded DOCX file. Install mammoth library.`);
      }
    }

    // Excel files
    if (lower.match(/\.(xlsx|xls)$/)) {
      return await this.extractExcelText(file);
    }

    // Default: try to read as text
    try {
      return await file.text();
    } catch {
      return `[Binary file ${file.name} - cannot extract text]`;
    }
  }

  // -------------------------------------------------------------------
  // Helper: Extract text from PDF using pdf.js
  // -------------------------------------------------------------------
  private async extractPDFText(file: File): Promise<string> {
    try {
      // Dynamic import to avoid bundling issues
      const pdfjsLib = await import('pdfjs-dist');
      
      // Use LOCAL worker file (no CORS issues!)
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

      console.log(`Using PDF.js version ${pdfjsLib.version}`);
      console.log('Worker source:', pdfjsLib.GlobalWorkerOptions.workerSrc);

      const arrayBuffer = await file.arrayBuffer();
      console.log(`Loading PDF: ${file.name} (${arrayBuffer.byteLength} bytes)`);
      
      try {
        const loadingTask = pdfjsLib.getDocument({ 
          data: arrayBuffer,
          // Add options to handle various PDF formats
          useWorkerFetch: false,
          isEvalSupported: false,
          useSystemFonts: true
        });
        
        const pdf = await loadingTask.promise;
        
        console.log(`✅ PDF loaded successfully: ${pdf.numPages} pages`);
        
        let fullText = '';
        
        // Extract text from each page
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          try {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            const pageText = textContent.items
              .map((item: any) => item.str)
              .join(' ');
            
            if (pageText.trim()) {
              fullText += `\n\n--- Page ${pageNum} ---\n${pageText}`;
            }
            
            console.log(`✅ Extracted page ${pageNum}/${pdf.numPages} (${pageText.length} chars)`);
          } catch (pageErr) {
            console.warn(`⚠️ Could not extract page ${pageNum}:`, pageErr);
            // Continue with other pages
          }
        }
        
        if (!fullText.trim()) {
          throw new Error('PDF appears to be empty or contains only images (scanned PDF). Only text-based PDFs are supported. Try using OCR software to convert scanned PDFs to text first.');
        }
        
        console.log(`✅ Successfully extracted ${fullText.length} characters from PDF`);
        return fullText.trim();
        
      } catch (pdfErr: any) {
        console.error('❌ PDF loading/parsing error:', pdfErr);
        
        // Check specific error types
        if (pdfErr.message?.includes('Invalid PDF structure')) {
          throw new Error('The PDF file appears to be corrupted or has an invalid structure. Try opening it in a PDF reader to verify it works correctly.');
        }
        
        if (pdfErr.message?.includes('password') || pdfErr.name === 'PasswordException') {
          throw new Error('This PDF is password-protected. Please unlock the PDF first, then try uploading again.');
        }
        
        if (pdfErr.message?.includes('XRef') || pdfErr.message?.includes('startxref')) {
          throw new Error('The PDF file structure is damaged. Try re-saving the PDF or exporting it again from the original source.');
        }
        
        // Generic PDF error
        throw new Error(`Unable to read this PDF file. The file may be corrupted, encrypted, or in an unsupported format. Error: ${pdfErr.message || 'Unknown PDF error'}`);
      }
      
    } catch (err: any) {
      console.error('❌ PDF extraction failed:', err);
      
      // Check if it's an import error (library not installed)
      if (err.message?.includes('Cannot find module') || err.code === 'MODULE_NOT_FOUND') {
        throw new Error('PDF text extraction requires pdfjs-dist library. Install it with: npm install pdfjs-dist');
      }
      
      // Check if it's a worker loading error
      if (err.message?.includes('worker') && !err.message?.includes('PDF')) {
        throw new Error('PDF worker failed to load. Make sure pdf.worker.min.js exists in the public folder.');
      }
      
      // Re-throw if it's already a formatted error
      if (err.message?.includes('PDF')) {
        throw err;
      }
      
      // Generic fallback
      throw new Error(`Unable to read the uploaded file content. Please check the file format or try uploading again.`);
    }
  }

  // -------------------------------------------------------------------
  // Helper: Extract text from DOCX using mammoth
  // -------------------------------------------------------------------
  private async extractDOCXText(file: File): Promise<string> {
    try {
      // Dynamic import to avoid bundling issues
      const mammoth = await import('mammoth');
      
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      
      return result.value;
    } catch (err) {
      console.error('mammoth not installed or failed to load:', err);
      throw new Error('DOCX text extraction requires mammoth library. Install it with: npm install mammoth');
    }
  }

  // -------------------------------------------------------------------
  // Helper: Extract text from Excel files (.xlsx, .xls)
  // -------------------------------------------------------------------
  private async extractExcelText(file: File): Promise<string> {
    try {
      // Dynamic import to avoid bundling issues
      const XLSX = await import('xlsx');
      
      console.log(`Reading Excel file: ${file.name}`);
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      
      let allText = '';
      
      // Process each sheet
      workbook.SheetNames.forEach((sheetName, index) => {
        const sheet = workbook.Sheets[sheetName];
        
        // Convert sheet to CSV format for better text extraction
        const csv = XLSX.utils.sheet_to_csv(sheet);
        
        if (csv.trim()) {
          allText += `\n\n--- Sheet ${index + 1}: ${sheetName} ---\n${csv}`;
        }
        
        console.log(`✅ Extracted sheet "${sheetName}" (${csv.length} chars)`);
      });
      
      if (!allText.trim()) {
        throw new Error('Excel file appears to be empty');
      }
      
      console.log(`✅ Successfully extracted ${allText.length} characters from Excel file`);
      return allText.trim();
      
    } catch (err: any) {
      console.error('Excel extraction failed:', err);
      
      if (err.message?.includes('Cannot find module') || err.code === 'MODULE_NOT_FOUND') {
        throw new Error('Excel file extraction requires xlsx library. Install it with: npm install xlsx');
      }
      
      throw new Error(`Unable to read Excel file: ${err.message || 'Unknown error'}`);
    }
  }


  // -------------------------------------------------------------------
  // 4) Improve entire document (no files)
  // -------------------------------------------------------------------
  async improveDocument(
    content: string,
    documentType: DocumentType,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<{
    success: boolean;
    improvedContent?: string;
    changes: string[];
  }> {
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
      const result = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
      });

      const text = result.choices[0].message?.content ?? "{}";
      const json = extractJsonObject(text);

      return {
        success: !!json.success,
        improvedContent: json.improvedContent,
        changes: json.changes ?? [],
      };
    } catch (err) {
      console.error("Document improvement failed:", err);
      return {
        success: false,
        changes: [],
      };
    }
  }

  // -------------------------------------------------------------------
  // 5) Contextual suggestions for floating toolbar
  // -------------------------------------------------------------------
  async getContextualSuggestions(
    selectedText: string,
    documentType: DocumentType,
    surroundingContext: string,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<ContextualHint[]> {
    if (!selectedText.trim()) return [];

    const prompt = `
You are providing quick editing suggestions in an AI-powered editor.
Return ONLY a JSON array of suggestions:

[
  { "text": "Action description", "icon": "emoji", "action": "action_name" }
]

Available actions:
  make_heading, make_bold, make_italic, add_bullets, add_numbers,
  center_align, improve_text, expand_text, summarize,
  make_formal, make_casual

Document type: ${documentType}
Selected text: "${selectedText}"
Context (trimmed): "${surroundingContext.substring(0, 200)}"
`;

    try {
      const resp = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      });

      const text = resp.choices[0].message?.content ?? "[]";
      const json = extractJsonArray(text);
      return json;
    } catch (err) {
      console.error("Contextual suggestions failed:", err);
      return [];
    }
  }

  // -------------------------------------------------------------------
  // 6) Quick fixes (grammar / spelling / clarity / conciseness)
  // -------------------------------------------------------------------
  async quickFix(
    content: string,
    fixType: "grammar" | "spelling" | "clarity" | "conciseness",
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<string> {
    const prompts = {
      grammar: "Fix ALL grammar issues. Return ONLY the corrected text.",
      spelling: "Fix ALL spelling mistakes. Return ONLY the corrected text.",
      clarity:
        "Improve clarity and readability. Return ONLY the improved text.",
      conciseness:
        "Make this more concise (no loss of meaning). Return ONLY the concise text.",
    } as const;

    try {
      const resp = await client.chat.completions.create({
        model: modelName,
        messages: [
          {
            role: "user",
            content: `${prompts[fixType]}\n\nText:\n${content}`,
          },
        ],
        temperature: 0.2,
      });

      return resp.choices[0].message?.content?.trim() || content;
    } catch (err) {
      console.error("Quick fix failed:", err);
      return content;
    }
  }

  // -------------------------------------------------------------------
  // 7) Generate alternative phrasings
  // -------------------------------------------------------------------
  async generateAlternatives(
    text: string,
    count: number = 3,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<string[]> {
    const prompt = `
Generate ${count} alternative versions of this text.
Each version should have a noticeably different style or tone.
Return ONLY a JSON array of strings, e.g.:

["version 1", "version 2", "version 3"]

Text:
${text}
`;

    try {
      const resp = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7,
      });

      const content = resp.choices[0].message?.content ?? "[]";
      const json = extractJsonArray(content);
      return json;
    } catch (err) {
      console.error("Generate alternatives failed:", err);
      return [];
    }
  }

  // -------------------------------------------------------------------
  // 8) Filename suggestion
  // -------------------------------------------------------------------
  async getFilenameSuggestion(
    content: string,
    modelName: ModelName = "gpt-4o-mini",
  ): Promise<string> {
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
      const resp = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      });

      let name = resp.choices[0].message?.content || "Untitled";
      name = name.replace(/[^a-zA-Z0-9 #]/g, "").replace(/\s+/g, " ").trim();
      if (!name) return "Untitled";
      return name;
    } catch (err) {
      console.error("Filename suggestion failed:", err);
      return "Untitled";
    }
  }
}

export const aiService = new AIService();
