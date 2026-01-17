export type TruthStatus = 'UNBOUND' | 'TRUE' | 'FALSE' | 'STALE';

export interface Assertion {
  id: string;
  blockId: string;
  anchor: { kind: 'paragraph'; nodeId: string };
  grammarType: 'METRIC_VALUE' | 'METRIC_DELTA';
  status: TruthStatus;
  createdAt: number;
}
