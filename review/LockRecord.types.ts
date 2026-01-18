import type { TruthReport } from '../truth/types';
import type { TemplateValidationResult } from '../templates/types';

export interface LockRecord {
  timestamp: string;
  reviewerId: string;
  truthSnapshot: TruthReport;
  templateSnapshot: TemplateValidationResult;
  overrides: Array<{
    assertionId: string;
    justification: string;
    timestamp: string;
  }>;
}
