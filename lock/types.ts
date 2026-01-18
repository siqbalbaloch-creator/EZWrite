export interface LockEligibilityInput {
  reviewLockEligible: boolean;
  reviewBlockingReasons: string[];
  auditReady: boolean;
  offlineSafe: boolean;
  offlineBlockingReason?: string;
}

export interface LockEligibilityResult {
  canLock: boolean;
  blockingReasons: string[];
}

export interface LockRecord {
  lockedAt: string;
  reviewerId: string;
  versionStamp: string;
  timeSnapshot: unknown;
  auditBundleHash: string;
  reviewSnapshot: unknown;
  sourceHashes: Array<{ sourceId: string; hash: string }>;
  overrideLedgerSnapshot: unknown;
  actionLedgerSnapshot: unknown[];
}
