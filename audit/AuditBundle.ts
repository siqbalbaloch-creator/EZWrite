import type { AuditBundle, AuditInputs } from './types';
import { buildAssertionAppendix } from './AssertionAppendix';
import { buildAggregationAppendixFromValidation } from './AggregationAppendix';
import { buildOverrideLedger } from './OverrideLedger';
import { hashSourceSnapshot } from './SourceHash';

const METADATA_VERSION = '1.0';
const FALLBACK_DOCUMENT_ID = 'document-placeholder';

export const createAuditBundle = (inputs: AuditInputs): AuditBundle => ({
  metadata: {
    generatedAt: new Date().toISOString(),
    documentId: FALLBACK_DOCUMENT_ID,
    version: METADATA_VERSION,
  },
  sourceHashes: inputs.sourceSnapshots.map(hashSourceSnapshot),
  assertions: buildAssertionAppendix(inputs.truthReport),
  aggregations: buildAggregationAppendixFromValidation(inputs.aggregationResults),
  overrides: buildOverrideLedger(inputs.overrides),
  reviewSummary: inputs.reviewResult,
});
