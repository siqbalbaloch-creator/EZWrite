import type { LockRecord } from '../lock/types';

export interface ExportPayload {
  documentSnapshot: unknown;
  lockRecord: LockRecord;
  auditBundle: unknown;
  versionStamp: string;
  sourceHashes: Array<{ sourceId: string; hash: string }>;
  generatedAt: string;
}

export interface ExportPayloadInput {
  isLocked: boolean;
  documentSnapshot: unknown;
  lockRecord?: LockRecord;
  auditBundle?: unknown;
  versionStamp: string;
  sourceHashes: Array<{ sourceId: string; hash: string }>;
}
