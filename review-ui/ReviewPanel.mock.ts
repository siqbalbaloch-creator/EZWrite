import type { ReviewPanelProps } from './types';

export const mockReviewPanelProps: ReviewPanelProps = {
  integrity: {
    lockEligible: false,
    blockingReasons: ['CONTRADICTED_ASSERTIONS', 'TEMPLATE_INCOMPLETE'],
  },
  assertions: [
    {
      id: 'assertion-1',
      text: 'Revenue increased',
      status: 'TRUE',
      classification: 'OK',
      logic: {
        predicate: 'increased',
        metric: 'Revenue',
        computed: { lastValue: 120, priorValue: 100 },
        explanation: ['Compared latest two values.'],
      },
    },
    {
      id: 'assertion-2',
      text: 'Cost decreased',
      status: 'FALSE',
      classification: 'CONTRADICTED',
      logic: {
        predicate: 'decreased',
        metric: 'Cost',
        computed: { lastValue: 90, priorValue: 100 },
        explanation: ['Observed increase, not decrease.'],
      },
    },
  ],
  template: {
    complete: false,
    missingSections: ['Financial Performance'],
    missingBlocks: ['Key Insights → insight'],
    missingBindings: ['Insight must reference derived_table'],
  },
};
