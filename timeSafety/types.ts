export type ActionType = 'edit' | 'regenerate' | 'approve' | 'insert' | 'delete' | 'review';

export type Actor = 'user' | 'ai';

export interface TimeSnapshot {
  timestamp: string;
  documentVersion: string;
  auditBundleHash?: string;
}

export interface ActionRecord {
  actor: Actor;
  actionType: ActionType;
  blockId?: string;
  timestamp: string;
  details?: string;
}

export interface ActionLedgerData {
  entries: ActionRecord[];
}

export interface VersionStamp {
  stamp: string;
  derivedFrom: Pick<TimeSnapshot, 'timestamp' | 'documentVersion' | 'auditBundleHash'>;
}

export interface OfflineGuarantee {
  ready: boolean;
  reasons: string[];
  snapshot?: TimeSnapshot;
}
