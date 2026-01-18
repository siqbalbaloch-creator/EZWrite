export const LOCK_BLOCKING_REASONS = {
  contradicted: 'CONTRADICTED_ASSERTIONS',
  unbound: 'UNBOUND_ASSERTIONS',
  stale: 'STALE_ASSERTIONS',
  template: 'TEMPLATE_INCOMPLETE',
} as const;

export type LockBlockingReason = (typeof LOCK_BLOCKING_REASONS)[keyof typeof LOCK_BLOCKING_REASONS];
