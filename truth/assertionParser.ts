import { ASSERTION_PATTERNS } from './assertionGrammar.v1';
import type { AssertionGrammar } from './types';

const normalizeMetric = (metric: string) =>
  metric
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(' ')
    .trim();

const splitSentences = (text: string): string[] =>
  text
    .split(/[.\n]/)
    .map((segment) => segment.trim())
    .filter(Boolean);

export const parseAssertions = (text: string): AssertionGrammar[] => {
  const sentences = splitSentences(text);
  const assertions: AssertionGrammar[] = [];

  sentences.forEach((sentence) => {
    for (const pattern of ASSERTION_PATTERNS) {
      const match = sentence.match(pattern.regex);
      if (!match) continue;
      const metric = normalizeMetric(match[1]);
      if (!metric) continue;
      const grammar: AssertionGrammar = {
        metric,
        predicate: pattern.predicate,
        originalText: sentence,
      };
      if (pattern.requiresThreshold && match[2]) {
        grammar.threshold = Number(match[2]);
      }
      assertions.push(grammar);
      break;
    }
  });

  return assertions;
};
