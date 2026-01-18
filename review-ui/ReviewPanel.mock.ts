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
    missingBlocks: ['Key Insights'],
    missingBindings: ['Insight must reference derived_table'],
  },
  auditReady: false,
  offlineSafe: false,
  offlineBlockingReason: 'Offline safety check failed',
  versionStamp: 'v1',
  timeSnapshot: { timestamp: '2026-01-01T00:00:00Z' },
  auditBundleHash: 'bundle-mock',
  sourceHashes: [{ sourceId: 'source-a', hash: 'hash-a' }],
  overrideLedgerSnapshot: { overrides: [] },
  actionLedgerSnapshot: [{ actor: 'user', action: 'edit' }],
  onExport: () => {
    // Mock export does nothing.
  },
};
