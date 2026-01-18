import { createAuditBundle, serializeAuditBundle } from '../audit';
import { createSourceSnapshot } from '../aggregator/SourceSnapshot';
import type { ValidationResult } from '../aggregator/types';
import type { TruthReport } from '../truth/types';
import type { ReviewResult } from '../review/types';
import type { TemplateValidationResult } from '../templates/types';
import { ActionLedger } from './ActionLedger';
import { createTimeSnapshot } from './TimeSnapshot';
import { computeVersionStamp } from './VersionStamp';
import { evaluateOfflineGuarantee } from './OfflineGuarantee';
import { createHash } from 'node:crypto';

const truthReport: TruthReport = {
  assertions: [
    {
      originalText: 'Revenue increased',
      parsed: {
        metric: 'Revenue',
        predicate: 'increased',
        originalText: 'Revenue increased',
      },
      binding: {
        blockId: 'text-block',
        columnName: 'Revenue',
        columnIndex: 0,
        rowSelection: 'last two rows',
      },
      computed: { lastValue: 200, priorValue: 180 },
      evaluation: { status: 'TRUE', classification: 'OK' },
      explain: ['Revenue moved from 180 to 200'],
    },
    {
      originalText: 'Cost decreased',
      parsed: {
        metric: 'Cost',
        predicate: 'decreased',
        originalText: 'Cost decreased',
      },
      binding: {
        blockId: 'cost-block',
        columnName: 'Cost',
        columnIndex: 1,
        rowSelection: 'last two rows',
      },
      computed: { lastValue: 90, priorValue: 95 },
      evaluation: { status: 'FALSE', classification: 'CONTRADICTED' },
      explain: ['Observed 90 after 95, contradicting the claim.'],
    },
  ],
  counts: { true: 1, false: 1, unbound: 0, stale: 0, contradicted: 1 },
};

const aggregationResults: ValidationResult[] = [
  {
    logic: {
      sources: ['source-a', 'source-b'],
      joins: [
        {
          left: 'source-a',
          right: 'source-b',
          leftKey: 'date',
          rightKey: 'date',
          type: 'inner',
        },
      ],
      unitChecks: ['Units match: USD'],
      aggregations: ['Profit: sum over source-a.Revenue & source-b.Cost'],
    },
    composedTable: {
      columns: [{ name: 'Profit', unit: 'USD' }],
      rows: [{ Profit: 30 }],
    },
    validationErrors: [],
  },
];

const snapshots = [
  createSourceSnapshot(
    'source-a',
    [
      { name: 'date' },
      { name: 'Revenue', unit: 'USD' },
    ],
    [
      { date: 1, Revenue: 180 },
      { date: 2, Revenue: 200 },
    ],
  ),
];

const templateReport: TemplateValidationResult = {
  missingSections: [],
  missingBlocks: [],
  missingBindings: [],
  isComplete: true,
};

const reviewResult: ReviewResult = {
  assertions: {
    total: truthReport.assertions.length,
    contradicted: 1,
    unbound: 0,
    stale: 0,
  },
  templates: {
    complete: templateReport.isComplete,
    missingSections: templateReport.missingSections,
    missingBlocks: templateReport.missingBlocks,
    missingBindings: templateReport.missingBindings,
  },
  lock: {
    eligible: false,
    blockingReasons: ['CONTRADICTED_ASSERTIONS'],
  },
  truth: truthReport,
  templateReport,
};

const bundle = createAuditBundle({
  sourceSnapshots: snapshots,
  truthReport,
  aggregationResults,
  reviewResult,
});

const serialized = serializeAuditBundle(bundle);
const auditHash = createHash('sha256').update(serialized).digest('hex');

const snapshot = createTimeSnapshot('v1', auditHash, '2026-02-01T00:00:00.000Z');

let ledger = ActionLedger.empty();
ledger = ledger.record({
  actor: 'user',
  actionType: 'edit',
  blockId: 'text-block',
  timestamp: '2026-02-01T00:01:00.000Z',
  details: 'Captured narrative summary',
});
ledger = ledger.record({
  actor: 'ai',
  actionType: 'review',
  blockId: 'derived-table',
  timestamp: '2026-02-01T00:02:00.000Z',
  details: 'Validated derived table refresh',
});

const versionStamp = computeVersionStamp(snapshot);
const offlineGuarantee = evaluateOfflineGuarantee(snapshot, Boolean(snapshot.auditBundleHash));

console.log('TimeSafety dev harness output:');
console.log('Audit hash:', auditHash);
console.log('Timestamp snapshot:', snapshot);
console.log('Version stamp:', versionStamp);
console.log('Ledger entries:', ledger.ledger.entries);
console.log('Offline guarantee:', offlineGuarantee);
console.log('Serialized audit bundle snippet:', serialized.slice(0, 200));
