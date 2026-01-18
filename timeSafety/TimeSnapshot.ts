import type { TimeSnapshot } from './types';

export const createTimeSnapshot = (
  documentVersion: string,
  auditBundleHash?: string,
  timestamp?: string,
): TimeSnapshot => ({
  timestamp: timestamp ?? new Date().toISOString(),
  documentVersion,
  auditBundleHash,
});
