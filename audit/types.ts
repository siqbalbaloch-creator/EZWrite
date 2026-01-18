
import type { SourceSnapshot } from '../aggregator/types';
import type { LogicView as AggregationLogicView } from '../aggregator/LogicView';
import type { TruthReport } from '../truth/types';
import type { ReviewResult } from '../review/types';

export interface SourceHash {
  sourceId: string;
  hash: string;
  columns: string[];
  rowCount: number;
}

export interface AssertionEntry {
  originalText: string;
  parsed: TruthReport['assertions'][0]['parsed'];
  binding: TruthReport['assertions'][0]['binding'];
  computed: TruthReport['assertions'][0]['computed'];
  evaluation: TruthReport['assertions'][0]['evaluation'];
  explanation: string[];
}

export interface AssertionAppendix {
  entries: AssertionEntry[];
}

export interface AggregationEntry {
  sources: AggregationLogicView['sources'];
  joins: AggregationLogicView['joins'];
  unitChecks: AggregationLogicView['unitChecks'];
  aggregations: AggregationLogicView['aggregations'];
  composedTable?: {
    columns: Array<{ name: string; unit?: string }>;
    rows: Array<Record<string, number>>;
  };
  validationErrors: string[];
}

export interface AggregationAppendix {
  entries: AggregationEntry[];
}

export interface OverrideEntry {
  assertionId: string;
  justification: string;
  timestamp: string;
  reviewerId: string;
}

export interface OverrideLedger {
  entries: OverrideEntry[];
}

export interface AuditMetadata {
  generatedAt: string;
  documentId: string;
  version: string;
}

export interface AuditBundle {
  metadata: AuditMetadata;
  sourceHashes: SourceHash[];
  assertions: AssertionAppendix;
  aggregations: AggregationAppendix;
  overrides: OverrideLedger;
  reviewSummary: ReviewResult;
}

export interface AuditInputs {
  sourceSnapshots: SourceSnapshot[];
  truthReport: TruthReport;
  aggregationResults: Array<{
    logic: AggregationLogicView;
    composedTable?: AggregationEntry['composedTable'];
    validationErrors: string[];
  }>; 
  reviewResult: ReviewResult;
  overrides?: OverrideEntry[];
}
