import { describe, expect, it } from 'vitest';
import { NormalizationOperation, NormalizationContract } from '../types';
import { validateNormalizationContract } from '../validators';

describe('validateNormalizationContract', () => {
  const baseContract: NormalizationContract = {
    allowed_operations: [
      NormalizationOperation.HEADING_INFERENCE,
      NormalizationOperation.LIST_NORMALIZATION,
      NormalizationOperation.WHITESPACE_NORMALIZATION,
      NormalizationOperation.STRUCTURAL_GROUPING,
    ],
    forbidden_operations: ['SEMANTIC_REWRITE'],
    applied_operations: [NormalizationOperation.HEADING_INFERENCE],
    user_accepted_operations: [],
    user_rejected_operations: [],
    semantic_mutation: false,
    createdAt: new Date().toISOString(),
    sourceBlockId: 'block-1',
    version: 'v1',
  };

  it('throws when applied operations remain unresolved', () => {
    expect(() => validateNormalizationContract(baseContract)).toThrow(
      /resolved/,
    );
  });

  it('passes when applied operations are resolved', () => {
    const contract: NormalizationContract = {
      ...baseContract,
      user_accepted_operations: [NormalizationOperation.HEADING_INFERENCE],
      user_rejected_operations: [],
    };
    expect(() => validateNormalizationContract(contract)).not.toThrow();
  });
});
