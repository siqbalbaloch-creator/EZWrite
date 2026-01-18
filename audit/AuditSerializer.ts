import type { AuditBundle } from './types';

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const body = entries.map(([key, val]) => `"${key}":${stableStringify(val)}`).join(',');
    return `{${body}}`;
  }

  return JSON.stringify(value);
};

export const serializeAuditBundle = (bundle: AuditBundle): string => stableStringify(bundle);
