import type { TruthReport } from '../truth/types';
import type { TemplateValidationResult } from '../templates/types';
import type { ReviewResult } from './types';
import { LOCK_BLOCKING_REASONS } from './LockEligibility';

const buildAssertionsSummary = (truth: TruthReport) => ({
  total: truth.assertions.length,
  contradicted: truth.counts.contradicted,
  unbound: truth.counts.unbound,
  stale: truth.counts.stale,
});

const buildTemplateSummary = (template: TemplateValidationResult) => ({
  complete: template.isComplete,
  missingSections: [...template.missingSections],
  missingBlocks: [...template.missingBlocks],
  missingBindings: [...template.missingBindings],
});

const computeBlockingReasons = (
  assertionsSummary: ReturnType<typeof buildAssertionsSummary>,
  templateSummary: ReturnType<typeof buildTemplateSummary>,
): string[] => {
  const reasons: string[] = [];
  if (assertionsSummary.contradicted > 0) {
    reasons.push(LOCK_BLOCKING_REASONS.contradicted);
  }
  if (assertionsSummary.unbound > 0) {
    reasons.push(LOCK_BLOCKING_REASONS.unbound);
  }
  if (assertionsSummary.stale > 0) {
    reasons.push(LOCK_BLOCKING_REASONS.stale);
  }
  if (!templateSummary.complete) {
    reasons.push(LOCK_BLOCKING_REASONS.template);
  }
  return reasons;
};

export const evaluateReview = (
  truthReport: TruthReport,
  templateReport: TemplateValidationResult,
): ReviewResult => {
  const assertions = buildAssertionsSummary(truthReport);
  const templates = buildTemplateSummary(templateReport);
  const blockingReasons = computeBlockingReasons(assertions, templates);
  const lock = {
    eligible: blockingReasons.length === 0,
    blockingReasons,
  };
  return {
    assertions,
    templates,
    lock,
    truth: truthReport,
    templateReport,
  };
};
