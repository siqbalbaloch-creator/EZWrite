const normalizeForComparison = (value: string) =>
  value
    .replace(/\s+/g, ' ')
    .trim();

export const assertNoSemanticMutation = (
  originalPlain: string,
  proposedPlain: string,
): void => {
  const originalNormalized = normalizeForComparison(originalPlain);
  const proposedNormalized = normalizeForComparison(proposedPlain);
  if (originalNormalized !== proposedNormalized) {
    throw new Error(
      'Semantic mutation detected: Normalize Structure must not change lexical content.',
    );
  }
};
