import type { NormalizationContract, NormalizationOperation } from './types';

const unionOperations = (
  contract: NormalizationContract,
): Set<NormalizationOperation> => {
  return new Set([
    ...contract.user_accepted_operations,
    ...contract.user_rejected_operations,
  ]);
};

export const validateNormalizationContract = (
  contract: NormalizationContract,
): void => {
  if (contract.semantic_mutation !== false) {
    throw new Error('Normalization contract must prohibit semantic mutation.');
  }
  if (contract.version !== 'v1') {
    throw new Error('Normalization contract version mismatch.');
  }

  const appliedSet = new Set(contract.applied_operations);
  const resolvedUnion = unionOperations(contract);

  for (const accepted of contract.user_accepted_operations) {
    if (!appliedSet.has(accepted)) {
      throw new Error('Accepted operations must be part of applied operations.');
    }
  }

  for (const rejected of contract.user_rejected_operations) {
    if (!appliedSet.has(rejected)) {
      throw new Error('Rejected operations must be part of applied operations.');
    }
  }

  if (appliedSet.size !== resolvedUnion.size) {
    throw new Error('All applied operations must be resolved as accepted or rejected.');
  }

  for (const operation of appliedSet) {
    if (!resolvedUnion.has(operation)) {
      throw new Error('Applied operation is unresolved.');
    }
  }
};

export const requireNormalizationResolvedOrThrow = (docMeta: any): void => {
  if (!docMeta?.normalizationApplied) {
    return;
  }
  const contract = docMeta.normalizationContract as
    | NormalizationContract
    | undefined;
  if (!contract) {
    throw new Error('Normalization contract missing for resolved document.');
  }
  validateNormalizationContract(contract);
};
