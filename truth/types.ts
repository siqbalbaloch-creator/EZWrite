import type { AssertionBinding } from './bindingResolver';

export type Predicate =
  | 'increased'
  | 'decreased'
  | 'exceeded'
  | 'fell_below'
  | 'remained_flat';

export type AssertionStatus = 'TRUE' | 'FALSE' | 'UNBOUND' | 'STALE';

export type ConflictClassification = 'OK' | 'CONTRADICTED' | 'NONE';

export interface AssertionBinding {
  blockId: string;
  tableId?: string;
  columnName: string;
  columnIndex: number;
  rowSelection: string;
}

export interface AssertionGrammar {
  metric: string;
  predicate: Predicate;
  threshold?: number;
  originalText: string;
}

export interface LogicView {
  originalText: string;
  parsed: AssertionGrammar;
  binding: AssertionBinding | null;
  computed: {
    lastValue?: number;
    priorValue?: number;
  };
  evaluation: {
    status: AssertionStatus;
    classification: ConflictClassification;
  };
  explain: string[];
}

export interface TruthReport {
  assertions: LogicView[];
  counts: {
    true: number;
    false: number;
    unbound: number;
    stale: number;
    contradicted: number;
  };
}
