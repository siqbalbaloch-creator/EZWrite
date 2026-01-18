import type { ConflictClassification } from './types';

export const classifyConflict = (status: string): ConflictClassification => {
  if (status === 'FALSE') return 'CONTRADICTED';
  return 'OK';
};
