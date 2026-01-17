import { claudeService } from './claudeService';
import { aiService as openAIService } from './aiService';

export type InsightPayload =
  | {
      kind: 'derived_table';
      summary: string;
      intent?: string;
      sourceLabel?: string;
      rowCount?: number;
      categoricalColumns?: string[];
      numericColumns?: string[];
      aggregates?: Record<string, { average?: number; min?: number; max?: number }>;
    }
  | {
      kind: 'chart';
      chartType: 'bar' | 'line' | 'pie';
      xLabel: string;
      yLabel: string;
      points: Array<{ category: string; value: number }>;
      sourceLabel?: string;
    };

export type InsightResult = {
  success: boolean;
  title?: string;
  paragraphs?: string[];
  message: string;
};

const buildPrompt = (payload: InsightPayload) => {
  const base = `You are an executive analyst. Write an insight based on the data provided.

Return ONLY a JSON object in this exact shape:
{
  "success": true,
  "newContent": {
    "title": "Short executive title",
    "paragraphs": ["Paragraph one", "Paragraph two"]
  },
  "message": "Insight generated."
}

Rules:
- Use a neutral, professional tone.
- Do not use first person.
- Do not ask questions.
- Do not mention AI or how the insight was generated.
- Provide 1 to 2 short paragraphs; use 3 only if necessary.
- Focus on what the data shows (patterns, ranges, stability).
- If values are uniform, state the consistency plainly.
- If the scope is small, reference it implicitly without warning language.
- If interpretation is genuinely not possible, say: "The available data does not indicate a clear pattern."`;

  if (payload.kind === 'derived_table') {
    const intentLine = payload.intent ? `Intent: ${payload.intent}` : '';
    const labelLine = payload.sourceLabel ? `Source label: ${payload.sourceLabel}` : '';
    const rowCountLine =
      typeof payload.rowCount === 'number' ? `Row count: ${payload.rowCount}` : '';
    const categoricalLine =
      payload.categoricalColumns && payload.categoricalColumns.length > 0
        ? `Categorical columns: ${payload.categoricalColumns.join(', ')}`
        : 'Categorical columns: none';
    const numericLine =
      payload.numericColumns && payload.numericColumns.length > 0
        ? `Numeric columns: ${payload.numericColumns.join(', ')}`
        : 'Numeric columns: none';
    const aggregateLines =
      payload.aggregates && Object.keys(payload.aggregates).length > 0
        ? Object.entries(payload.aggregates)
            .map(([column, values]) => {
              const parts: string[] = [];
              if (typeof values.average === 'number') parts.push(`avg ${values.average}`);
              if (typeof values.min === 'number') parts.push(`min ${values.min}`);
              if (typeof values.max === 'number') parts.push(`max ${values.max}`);
              return parts.length ? `${column}: ${parts.join(', ')}` : null;
            })
            .filter(Boolean)
            .join('\n')
        : '';
    return `${base}

SOURCE TYPE: Derived table summary
${labelLine}
${intentLine}
${rowCountLine}
${categoricalLine}
${numericLine}
${aggregateLines ? `Aggregates:\n${aggregateLines}` : ''}

SUMMARY:
${payload.summary}`;
  }

  const labelLine = payload.sourceLabel ? `Source label: ${payload.sourceLabel}` : '';
  const pointsText = payload.points
    .map((point) => `- ${point.category}: ${point.value}`)
    .join('\n');
  return `${base}

SOURCE TYPE: Chart
${labelLine}
Chart type: ${payload.chartType}
X-axis label: ${payload.xLabel}
Y-axis label: ${payload.yLabel}

VALUES:
${pointsText}`;
};

const normalizeResponseText = (value: unknown) => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  }
  return '';
};

const parseInsightResponse = (raw: string) => {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (parsed && parsed.newContent) {
      const nested = parseInsightResponse(normalizeResponseText(parsed.newContent));
      if (nested) return nested;
    }
    if (parsed && parsed.message) {
      const nested = parseInsightResponse(normalizeResponseText(parsed.message));
      if (nested) return nested;
    }
    const title =
      typeof parsed.title === 'string' ? parsed.title.trim() : '';
    const paragraphsRaw = Array.isArray(parsed.paragraphs)
      ? parsed.paragraphs
      : typeof parsed.paragraphs === 'string'
        ? [parsed.paragraphs]
        : [];
    const paragraphs = paragraphsRaw
      .map((entry: unknown) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean)
      .slice(0, 3);
    if (!title || paragraphs.length === 0) {
      return null;
    }
    return { title, paragraphs };
  } catch {
    return null;
  }
};

export const generateInsight = async (
  payload: InsightPayload,
): Promise<InsightResult> => {
  const prompt = buildPrompt(payload);
  let parsed: { title: string; paragraphs: string[] } | null = null;
  const failures: string[] = [];

  if (claudeService.isAvailable()) {
    try {
      const rawResponse = await claudeService.runPrompt(prompt);
      parsed = parseInsightResponse(rawResponse);
      if (!parsed) {
        failures.push('Claude returned invalid insight response format');
      }
    } catch (error) {
      failures.push(
        error instanceof Error ? error.message : 'Claude insight request failed',
      );
    }
  }

  if (!parsed) {
    try {
      const rawResponse = await openAIService.runPrompt(prompt);
      parsed = parseInsightResponse(rawResponse);
      if (!parsed) {
        failures.push('OpenAI returned invalid insight response format');
      }
    } catch (error) {
      failures.push(
        error instanceof Error ? error.message : 'OpenAI insight request failed',
      );
    }
  }

  if (!parsed) {
    const message = failures.filter(Boolean).join(' | ') || 'Insight generation failed';
    console.error('[Insight] Generation failed:', message);
    return {
      success: false,
      message,
    };
  }

  return {
    success: true,
    title: parsed.title,
    paragraphs: parsed.paragraphs,
    message: 'Insight generated',
  };
};
