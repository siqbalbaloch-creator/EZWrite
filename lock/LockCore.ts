import type { LockEligibilityResult, LockRecord } from './types';
import { buildLockRecord } from './LockRecordBuilder';

export interface LockCoreParams {
  eligibility: LockEligibilityResult;
  versionStamp: string;
  timeSnapshot: unknown;
  auditBundleHash: string;
  reviewSnapshot: unknown;
  sourceHashes: Array<{ sourceId: string; hash: string }>;
  overrideLedgerSnapshot: unknown;
  actionLedgerSnapshot: unknown[];
}

export const createLockIfEligible = (params: LockCoreParams): LockRecord => {
  if (!params.eligibility.canLock) {
    throw new Error('Lock eligibility failed');
  }
  return buildLockRecord({
    versionStamp: params.versionStamp,
    timeSnapshot: params.timeSnapshot,
    auditBundleHash: params.auditBundleHash,
    reviewSnapshot: params.reviewSnapshot,
    sourceHashes: params.sourceHashes,
    overrideLedgerSnapshot: params.overrideLedgerSnapshot,
    actionLedgerSnapshot: params.actionLedgerSnapshot,
  });
};
