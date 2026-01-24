export const isStructureAuthoritative = (docMeta: any): boolean =>
  Boolean(docMeta?.normalizationApplied);

export const assertAIMayNotProposeStructureChanges = (docMeta: any): void => {
  if (isStructureAuthoritative(docMeta)) {
    throw new Error('Structural normalization is authoritative; AI may not propose structural changes.');
  }
};
