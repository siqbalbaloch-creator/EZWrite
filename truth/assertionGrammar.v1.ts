export const ASSERTION_PATTERNS: Array<{
  predicate: 'increased' | 'decreased' | 'exceeded' | 'fell_below' | 'remained_flat';
  regex: RegExp;
  requiresThreshold: boolean;
}> = [
  { predicate: 'increased', regex: /^(.+?) increased$/i, requiresThreshold: false },
  { predicate: 'decreased', regex: /^(.+?) decreased$/i, requiresThreshold: false },
  { predicate: 'exceeded', regex: /^(.+?) exceeded (\d+(?:\.\d+)?)$/i, requiresThreshold: true },
  { predicate: 'fell_below', regex: /^(.+?) fell below (\d+(?:\.\d+)?)$/i, requiresThreshold: true },
  { predicate: 'remained_flat', regex: /^(.+?) remained flat$/i, requiresThreshold: false },
];
