export interface SourceColumn {
  name: string;
  unit?: string;
}

export interface SourceSnapshot {
  sourceId: string;
  schemaHash: string;
  columns: SourceColumn[];
  rows: Array<Record<string, number>>;
}

export type JoinType = 'inner' | 'left';

export interface JoinSpec {
  leftSourceId: string;
  rightSourceId: string;
  leftKey: string;
  rightKey: string;
  joinType: JoinType;
}

export interface AggregationTerm {
  sourceId: string;
  column: string;
  multiplier?: number;
}

export interface Aggregation {
  alias: string;
  type: 'sum' | 'avg';
  terms: AggregationTerm[];
}

export interface AggregationPlan {
  sources: SourceSnapshot[];
  joins: JoinSpec[];
  aggregations: Aggregation[];
}

export interface AggregationColumn {
  name: string;
  unit?: string;
}

export interface AggregatedTable {
  columns: AggregationColumn[];
  rows: Array<Record<string, number>>;
}

export interface ValidationResult {
  composedTable?: AggregatedTable;
  validationErrors: string[];
  logic: LogicView;
}
