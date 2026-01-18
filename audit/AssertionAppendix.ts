import type { TruthReport } from '../truth/types';
import type { AssertionAppendix } from './types';

export const buildAssertionAppendix = (
  truthReport: TruthReport,
): AssertionAppendix => ({
  entries: truthReport.assertions.map((assertion) => ({
    originalText: assertion.originalText,
    parsed: assertion.parsed,
    binding: assertion.binding,
    computed: assertion.computed,
    evaluation: assertion.evaluation,
    explanation: assertion.explain,
  })),
});
