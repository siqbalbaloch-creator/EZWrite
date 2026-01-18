import type { LockRecord } from './types';

export const buildLockRecord = (
  params: Omit<LockRecord, 'lockedAt' | 'reviewerId'> & { reviewerId?: string },
): LockRecord => ({
  ...params,
  lockedAt: new Date().toISOString(),
  reviewerId: params.reviewerId ?? 'local-user',
});
