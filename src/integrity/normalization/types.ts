export enum NormalizationOperation {
  HEADING_INFERENCE = 'HEADING_INFERENCE',
  LIST_NORMALIZATION = 'LIST_NORMALIZATION',
  WHITESPACE_NORMALIZATION = 'WHITESPACE_NORMALIZATION',
  STRUCTURAL_GROUPING = 'STRUCTURAL_GROUPING',
}

export type NormalizationContract = {
  allowed_operations: NormalizationOperation[];
  forbidden_operations: string[];
  applied_operations: NormalizationOperation[];
  user_accepted_operations: NormalizationOperation[];
  user_rejected_operations: NormalizationOperation[];
  semantic_mutation: false;
  createdAt: string;
  sourceBlockId: string;
  version: 'v1';
};

export type NormalizationResult = {
  proposedDoc: unknown;
  contract: NormalizationContract;
};
