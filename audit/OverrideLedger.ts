import type { OverrideEntry, OverrideLedger } from './types';

export const buildOverrideLedger = (
  entries: OverrideEntry[] = [],
): OverrideLedger => ({
  entries,
});
