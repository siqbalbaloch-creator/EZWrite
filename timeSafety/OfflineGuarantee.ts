import type { OfflineGuarantee, TimeSnapshot } from './types';

export const evaluateOfflineGuarantee = (
  snapshot?: TimeSnapshot,
  auditBundleHashPresent?: boolean,
): OfflineGuarantee => {
  const reasons: string[] = [];
  if (!snapshot) {
    reasons.push('Snapshot missing');
  } else if (!snapshot.auditBundleHash && !auditBundleHashPresent) {
    reasons.push('Audit bundle hash missing');
  }

  return {
    ready: reasons.length === 0,
    reasons,
    snapshot,
  };
};
