export type AssertionStatus = 'UNBOUND' | 'BOUND' | 'CONTRADICTED' | 'OVERRIDDEN';

export type AssertionType = 'directional' | 'threshold' | 'rank';

export type DirectionalPolarity = 'increase' | 'decrease' | 'stable';
export type ThresholdPolarity = 'above' | 'below';
export type RankPolarity = 'top' | 'bottom';

export type DirectionalInterpretationId = 'start_end' | 'average_trend' | 'peak_end';

export type DirectionalInterpretation = {
  id: DirectionalInterpretationId;
  label: string;
};

export type DirectionalProjection = {
  kind: 'wide' | 'time_column';
  timeColumnName?: string;
  timeColumnId?: string;
  timeSlices?: Array<{
    label: string;
    columnName: string;
    columnId?: string;
    order: number;
  }>;
};

export type AssertionScope = {
  timeRangeId?: string;
  timeRangeLabel?: string;
  segmentId?: string;
  segmentLabel?: string;
};

export type AssertionLogicBlock = {
  id: string;
  label: string;
  value: string;
};

export type AssertionSentenceAnchor = {
  start: number;
  end: number;
  hash: string;
  text: string;
  nodeId?: string;
  mode: 'doc' | 'paragraph';
};

export type AssertionSentenceStatus = 'ok' | 'needs_review';

export type AssertionOverride = {
  justification: string;
  timestamp: number;
  userId?: string;
};

export interface Assertion {
  id: string;
  type: AssertionType;
  textBlockId: string;
  statement: string;
  anchor: { kind: 'paragraph'; nodeId?: string };
  selectionStart: number;
  selectionEnd: number;
  sentenceAnchor?: AssertionSentenceAnchor;
  sentenceStatus?: AssertionSentenceStatus;
  metricId: string;
  metricLabel: string;
  scope: AssertionScope;
  sourceTableIds: string[];
  logicBlocks: AssertionLogicBlock[];
  status: AssertionStatus;
  polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
  thresholdValue?: number;
  rankValue?: number;
  interpretation?: DirectionalInterpretation;
  projection?: DirectionalProjection;
  override?: AssertionOverride;
  createdAt: number;
  updatedAt: number;
}
