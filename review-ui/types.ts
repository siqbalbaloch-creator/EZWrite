export type AssertionStatus = 'TRUE' | 'FALSE' | 'UNBOUND' | 'STALE';

export type ConflictClassification = 'OK' | 'CONTRADICTED';

export interface AssertionSummary {
  id: string;
  text: string;
  status: AssertionStatus;
  classification: ConflictClassification;
  logic: LogicView;
}

export interface LogicView {
  predicate: string;
  metric: string;
  computed: {
    lastValue?: number;
    priorValue?: number;
  };
  explanation: string[];
}

export interface IntegritySummary {
  lockEligible: boolean;
  blockingReasons: string[];
}

export interface TemplateSummary {
  complete: boolean;
  missingSections: string[];
  missingBlocks: string[];
  missingBindings: string[];
}

export interface ReviewPanelProps {
  integrity: IntegritySummary;
  assertions: AssertionSummary[];
  template: TemplateSummary;
  auditReady: boolean;
  onExport?: () => void;
  offlineSafe: boolean;
  offlineBlockingReason?: string;
  versionStamp?: string;
  timeSnapshot?: unknown;
  auditBundleHash?: string;
  sourceHashes?: Array<{ sourceId: string; hash: string }>;
  overrideLedgerSnapshot?: unknown;
  actionLedgerSnapshot?: unknown[];
}
