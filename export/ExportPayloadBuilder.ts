import type { ExportPayload, ExportPayloadInput } from './types';

const LOCK_ERROR = 'Document must be locked before export';
const LOCK_RECORD_ERROR = 'Lock record missing';
const AUDIT_ERROR = 'Audit bundle missing';

export const buildExportPayload = (input: ExportPayloadInput): ExportPayload => {
  if (!input.isLocked) {
    throw new Error(LOCK_ERROR);
  }
  if (!input.lockRecord) {
    throw new Error(LOCK_RECORD_ERROR);
  }
  if (!input.auditBundle) {
    throw new Error(AUDIT_ERROR);
  }
  return {
    documentSnapshot: input.documentSnapshot,
    lockRecord: input.lockRecord,
    auditBundle: input.auditBundle,
    versionStamp: input.versionStamp,
    sourceHashes: input.sourceHashes,
    generatedAt: new Date().toISOString(),
  };
};
