import type { TruthReport } from '../truth/types';
import type { TemplateValidationResult } from '../templates/types';

export interface ReviewAssertionsSummary {
  total: number;
  contradicted: number;
  unbound: number;
  stale: number;
}

export interface ReviewTemplateSummary {
  complete: boolean;
  missingSections: string[];
  missingBlocks: string[];
  missingBindings: string[];
}

export interface LockSummary {
  eligible: boolean;
  blockingReasons: string[];
}

export interface ReviewResult {
  assertions: ReviewAssertionsSummary;
  templates: ReviewTemplateSummary;
  lock: LockSummary;
  truth: TruthReport;
  templateReport: TemplateValidationResult;
}
