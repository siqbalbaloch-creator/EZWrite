import type { ContextSnapshot } from '../context/ContextAnalyzer';

export interface Suggestion {
  id: string;
  label: string;
  description?: string;
}

export type SuggestionGenerator = (context: ContextSnapshot) => Promise<Suggestion[]>;

const isSuggestion = (value: unknown): value is Suggestion => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { id?: unknown; label?: unknown };
  return typeof candidate.id === 'string' && typeof candidate.label === 'string';
};

/* Phase 7C: Temporary static suggestions for visibility */
export const defaultSuggestionGenerator: SuggestionGenerator = async () => [
  { id: 'suggestion_average', label: 'Find average' },
  { id: 'suggestion_count', label: 'Count values' },
  { id: 'suggestion_sum', label: 'Sum values' },
];

export const getSuggestions = async (
  context: ContextSnapshot,
  generator: SuggestionGenerator = defaultSuggestionGenerator,
): Promise<Suggestion[]> => {
  try {
    const result = await generator(context);
    return Array.isArray(result) ? result.filter(isSuggestion) : [];
  } catch {
    return [];
  }
};
