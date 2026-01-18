import { evaluateReview } from './index';
import type { TruthReport, LogicView } from '../truth/types';
import type { TemplateValidationResult } from '../templates/types';

const makeLogicView = (status: TruthReport['counts'][keyof TruthReport['counts']] extends number ? any : never): LogicView => ({
  originalText: 'Revenue increased',
  parsed: { metric: 'revenue', predicate: 'increased', originalText: 'Revenue increased' },
  binding: null,
  computed: {},
  evaluation: {
    status,
    classification: status === 'FALSE' ? 'CONTRADICTED' : 'OK',
  },
  explain: [],
});

const truthReportWithCounts = (overrides: Partial<TruthReport['counts']>): TruthReport => ({
  assertions: [makeLogicView(overrides.contradicted ? 'FALSE' : 'TRUE')],
  counts: {
    true: overrides.true ?? 0,
    false: overrides.false ?? 0,
    unbound: overrides.unbound ?? 0,
    stale: overrides.stale ?? 0,
    contradicted: overrides.contradicted ?? 0,
  },
});

const templateComplete = (complete: boolean): TemplateValidationResult => ({
  missingSections: [],
  missingBlocks: [],
  missingBindings: [],
  isComplete: complete,
});

const runScenario = (
  name: string,
  truth: TruthReport,
  template: TemplateValidationResult,
) => {
  const result = evaluateReview(truth, template);
  console.log(`${name}: eligible=${result.lock.eligible}, reasons=${result.lock.blockingReasons.join(',')}`);
};

runScenario(
  'Contradicted assertions',
  truthReportWithCounts({ contradicted: 1, true: 0, false: 1 }),
  templateComplete(true),
);

runScenario(
  'Template incomplete',
  truthReportWithCounts({ true: 1 }),
  templateComplete(false),
);

runScenario(
  'Clean report',
  truthReportWithCounts({ true: 1 }),
  templateComplete(true),
);
