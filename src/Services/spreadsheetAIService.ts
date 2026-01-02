// spreadsheetAIService.ts - AI service specifically for spreadsheet operations

import { claudeService } from './claudeService';
import { aiService as openAIService } from './aiService';

export class SpreadsheetAIService {
  
  /**
   * Generate a formula based on user's natural language request
   */
  async generateFormula(
    userRequest: string,
    selectedCells: string[], // e.g., ["A1", "A2", "A3"]
    cellData: Map<string, any>, // All cell data for context
    activeCell: string // Where to put the result
  ): Promise<{
    success: boolean;
    formula?: string;
    explanation?: string;
    message: string;
  }> {
    console.log('🧮 Generating formula for spreadsheet');
    
    // Build context about the spreadsheet
    const contextInfo = this.buildSpreadsheetContext(selectedCells, cellData);
    
    const prompt = `You are a spreadsheet formula expert. Generate an Excel/Google Sheets formula based on the user's request.

USER REQUEST: ${userRequest}

SPREADSHEET CONTEXT:
${contextInfo}

Selected cells: ${selectedCells.join(', ')}
Active cell (where formula goes): ${activeCell}

RULES:
1. Return ONLY the formula starting with =
2. Use standard Excel functions: SUM, AVERAGE, MAX, MIN, COUNT, IF, VLOOKUP, etc.
3. Reference cells by their IDs (A1, B2, C3, etc.)
4. If the request is ambiguous, make a reasonable assumption
5. If you need a range, use colon notation (A1:A10)

EXAMPLES:
User: "sum these cells" → =SUM(A1:A10)
User: "average of column B" → =AVERAGE(B:B)
User: "find maximum" → =MAX(A1:A10)
User: "count non-empty" → =COUNTA(A1:A10)

Return format:
FORMULA: =YOUR_FORMULA_HERE
EXPLANATION: Brief explanation of what it does`;

    try {
      // Try Claude first (faster)
      let response: string;
      
      if (claudeService.isAvailable()) {
        const result = await claudeService.executeCommand(prompt, '', '');
        response = result.newContent || result.message;
      } else {
        const result = await openAIService.executeCommand(prompt, '', '');
        response = result.newContent || result.message;
      }
      
      // Extract formula and explanation
      const formulaMatch = response.match(/FORMULA:\s*(=.+?)(?:\n|$)/i);
      const explanationMatch = response.match(/EXPLANATION:\s*(.+?)(?:\n|$)/i);
      
      if (formulaMatch) {
        return {
          success: true,
          formula: formulaMatch[1].trim(),
          explanation: explanationMatch ? explanationMatch[1].trim() : 'Formula generated',
          message: 'Formula generated successfully'
        };
      }
      
      // Fallback: look for any formula in the response
      const anyFormulaMatch = response.match(/=\w+\([^)]*\)/);
      if (anyFormulaMatch) {
        return {
          success: true,
          formula: anyFormulaMatch[0],
          explanation: 'Formula extracted from response',
          message: 'Formula generated'
        };
      }
      
      return {
        success: false,
        message: 'Could not generate a valid formula. Try rephrasing your request.'
      };
      
    } catch (error) {
      console.error('❌ Formula generation failed:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to generate formula'
      };
    }
  }
  
  /**
   * Analyze spreadsheet data and provide insights
   */
  async analyzeData(
    selectedCells: string[],
    cellData: Map<string, any>
  ): Promise<{
    success: boolean;
    insights?: string[];
    summary?: string;
    message: string;
  }> {
    console.log('📊 Analyzing spreadsheet data');
    
    // Get values from selected cells
    const values: number[] = [];
    selectedCells.forEach(cellId => {
      const cell = cellData.get(cellId);
      if (cell && typeof cell.value === 'number') {
        values.push(cell.value);
      }
    });
    
    if (values.length === 0) {
      return {
        success: false,
        message: 'No numeric data in selected cells'
      };
    }
    
    // Calculate basic statistics
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = sum / values.length;
    const max = Math.max(...values);
    const min = Math.min(...values);
    const range = max - min;
    
    const insights = [
      `📊 ${values.length} values analyzed`,
      `∑ Sum: ${sum.toFixed(2)}`,
      `μ Average: ${avg.toFixed(2)}`,
      `↑ Maximum: ${max}`,
      `↓ Minimum: ${min}`,
      `↔ Range: ${range}`
    ];
    
    // Detect patterns
    if (values.length >= 3) {
      const isIncreasing = values.every((val, i) => i === 0 || val >= values[i - 1]);
      const isDecreasing = values.every((val, i) => i === 0 || val <= values[i - 1]);
      
      if (isIncreasing) {
        insights.push('📈 Trend: Increasing');
      } else if (isDecreasing) {
        insights.push('📉 Trend: Decreasing');
      }
    }
    
    // Check for outliers (simple method: >2 standard deviations)
    if (values.length >= 5) {
      const stdDev = Math.sqrt(
        values.reduce((acc, val) => acc + Math.pow(val - avg, 2), 0) / values.length
      );
      
      const outliers = values.filter(val => Math.abs(val - avg) > 2 * stdDev);
      if (outliers.length > 0) {
        insights.push(`⚠️ ${outliers.length} potential outlier(s): ${outliers.join(', ')}`);
      }
    }
    
    return {
      success: true,
      insights,
      summary: `Analysis of ${values.length} cells: Sum=${sum.toFixed(2)}, Average=${avg.toFixed(2)}`,
      message: 'Analysis complete'
    };
  }
  
  /**
   * Answer natural language questions about the spreadsheet
   */
  async answerQuestion(
    question: string,
    cellData: Map<string, any>,
    selectedCells: string[]
  ): Promise<{
    success: boolean;
    answer?: string;
    message: string;
  }> {
    console.log('❓ Answering spreadsheet question');
    
    const contextInfo = this.buildSpreadsheetContext(selectedCells, cellData);
    
    const prompt = `You are a spreadsheet data analyst. Answer the user's question about their spreadsheet data.

USER QUESTION: ${question}

SPREADSHEET DATA:
${contextInfo}

Selected cells: ${selectedCells.join(', ')}

Provide a clear, concise answer based on the data. If you need to perform calculations, show your work.

Answer:`;

    try {
      let response: string;
      
      if (claudeService.isAvailable()) {
        const result = await claudeService.executeCommand(prompt, '', '');
        response = result.newContent || result.message;
      } else {
        const result = await openAIService.executeCommand(prompt, '', '');
        response = result.newContent || result.message;
      }
      
      return {
        success: true,
        answer: response.replace(/^Answer:\s*/i, '').trim(),
        message: 'Answer generated'
      };
      
    } catch (error) {
      console.error('❌ Question answering failed:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to answer question'
      };
    }
  }
  
  /**
   * Build context string about the spreadsheet
   */
  private buildSpreadsheetContext(
    selectedCells: string[],
    cellData: Map<string, any>
  ): string {
    const lines: string[] = [];
    
    // Show selected cells and their values
    if (selectedCells.length > 0) {
      lines.push('Selected Cells:');
      selectedCells.forEach(cellId => {
        const cell = cellData.get(cellId);
        if (cell) {
          const value = cell.formula || cell.value || '(empty)';
          lines.push(`  ${cellId}: ${value}`);
        }
      });
    }
    
    // Show total cells with data
    const filledCells = Array.from(cellData.values()).filter(c => c.value !== '').length;
    lines.push(`\nTotal cells with data: ${filledCells}`);
    
    // Show cells with formulas
    const formulaCells = Array.from(cellData.values()).filter(c => c.formula).length;
    if (formulaCells > 0) {
      lines.push(`Cells with formulas: ${formulaCells}`);
    }
    
    return lines.join('\n');
  }
}

// Export singleton
export const spreadsheetAI = new SpreadsheetAIService();
