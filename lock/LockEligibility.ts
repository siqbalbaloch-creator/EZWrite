import type { LockEligibilityInput, LockEligibilityResult } from './types';

export const evaluateLockEligibility = (input: LockEligibilityInput): LockEligibilityResult => {
  const reasons: string[] = [];
  if (!input.reviewLockEligible) {
    reasons.push(...input.reviewBlockingReasons);
  }
  if (!input.auditReady) {
    reasons.push('Audit bundle missing');
  }
  if (!input.offlineSafe) {
    reasons.push(input.offlineBlockingReason ?? 'Offline safety check failed');
  }
  const normalizedReasons = reasons.filter((value, index, array) => array.indexOf(value) === index);
  const stableReasons = normalizedReasons.slice().sort();
  return {
    canLock: input.reviewLockEligible && input.auditReady && input.offlineSafe,
    blockingReasons: stableReasons,
  };
};
