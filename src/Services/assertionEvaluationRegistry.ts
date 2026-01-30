export type AssertionEvaluationStatus = 'valid' | 'contradicted' | 'insufficient_data';

export interface AssertionEvaluationResult {
  assertionId: string;
  status: AssertionEvaluationStatus;
  expected: string;
  actual: string;
  explanation: string;
  evaluatedAt: number;
}

const normalizeId = (value: string) => value.trim();

let evaluationResults = new Map<string, AssertionEvaluationResult>();

export const setAssertionEvaluationResults = (results: AssertionEvaluationResult[]) => {
  const next = new Map<string, AssertionEvaluationResult>();
  results.forEach((result) => {
    const id = normalizeId(result.assertionId);
    if (!id) return;
    next.set(id, { ...result, assertionId: id });
  });
  evaluationResults = next;
};

export const clearAssertionEvaluationResults = () => {
  evaluationResults = new Map();
};

export const getAssertionEvaluationResult = (assertionId: string) => {
  const id = normalizeId(assertionId);
  if (!id) return null;
  return evaluationResults.get(id) ?? null;
};

export const getContradictedAssertionIds = () => {
  const ids = new Set<string>();
  evaluationResults.forEach((result, id) => {
    if (result.status === 'contradicted') {
      ids.add(id);
    }
  });
  return ids;
};

export const getInsufficientAssertionIds = () => {
  const ids = new Set<string>();
  evaluationResults.forEach((result, id) => {
    if (result.status === 'insufficient_data') {
      ids.add(id);
    }
  });
  return ids;
};
