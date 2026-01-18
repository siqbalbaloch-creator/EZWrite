import { createAuditBundle, serializeAuditBundle } from './index';
import { createSourceSnapshot } from '../aggregator/SourceSnapshot';
import type { TruthReport } from '../truth/types';
import type { ValidationResult } from '../aggregator/types';
import type { ReviewResult } from '../review/types';
import type { TemplateValidationResult } from '../templates/types';

const truthReport: TruthReport = {
  assertions: [
    {
      originalText: 'Revenue increased',
      parsed: { metric: 'Revenue', predicate: 'increased', originalText: 'Revenue increased' },
      binding: {
        blockId: 'block-revenue',
        tableId: 'table-revenue',
        columnName: 'Revenue',
        columnIndex: 1,
        rowSelection: 'last two rows',
      },
      computed: { lastValue: 120, priorValue: 100 },
      evaluation: { status: 'TRUE', classification: 'OK' },
      explain: ['Revenue moved from 100 to 120.'],
    },
    {
      originalText: 'Cost decreased',
      parsed: { metric: 'Cost', predicate: 'decreased', originalText: 'Cost decreased' },
      binding: {
        blockId: 'block-cost',
        tableId: 'table-revenue',
        columnName: 'Cost',
        columnIndex: 2,
        rowSelection: 'last two rows',
      },
      computed: { lastValue: 90, priorValue: 120 },
      evaluation: { status: 'FALSE', classification: 'CONTRADICTED' },
      explain: ['Cost fell from 120 to 90.'],
    },
  ],
  counts: { true: 1, false: 1, unbound: 0, stale: 0, contradicted: 1 },
};

const aggregationResult: ValidationResult = {
  logic: {
    sources: ['sourceA', 'sourceB'],
    joins: [
      { left: 'sourceA', right: 'sourceB', leftKey: 'date', rightKey: 'date', type: 'inner' },
    ],
    unitChecks: ['Unit check: USD vs USD'],
    aggregations: ['Profit: sum over sourceA.Revenue, sourceB.Cost'],
  },
  composedTable: {
    columns: [{ name: 'Profit', unit: 'USD' }],
    rows: [{ Profit: 30 }],
  },
  validationErrors: [],
};

const snapshots = [
  createSourceSnapshot(
    'sourceA',
    [
      { name: 'date' },
      { name: 'Revenue', unit: 'USD' },
    ],
    [
      { date: 1, Revenue: 100 },
      { date: 2, Revenue: 120 },
    ],
  ),
  createSourceSnapshot(
    'sourceB',
    [
      { name: 'date' },
      { name: 'Cost', unit: 'USD' },
    ],
    [
      { date: 1, Cost: 80 },
      { date: 2, Cost: 90 },
    ],
  ),
];

const templateReport: TemplateValidationResult = {
  missingSections: ['Key Insights'],
  missingBlocks: ['Insight'],
  missingBindings: [],
  isComplete: false,
};

const reviewResult: ReviewResult = {
  assertions: {
    total: 2,
    contradicted: 1,
    unbound: 0,
    stale: 0,
  },
  templates: {
    complete: false,
    missingSections: templateReport.missingSections,
    missingBlocks: templateReport.missingBlocks,
    missingBindings: templateReport.missingBindings,
  },
  lock: {
    eligible: false,
    blockingReasons: ['CONTRADICTED_ASSERTIONS', 'TEMPLATE_INCOMPLETE'],
  },
  truth: truthReport,
  templateReport,
};

const overrides = [
  {
    assertionId: 'Cost decreased',
    justification: 'Reviewed manually but waiting for data refresh.',
    timestamp: new Date().toISOString(),
    reviewerId: 'reviewer-placeholder',
  },
];

const bundle = createAuditBundle({
  sourceSnapshots: snapshots,
  truthReport,
  aggregationResults: [aggregationResult],
  reviewResult,
  overrides,
});

console.log('Audit bundle serialized output:');
console.log(serializeAuditBundle(bundle));
