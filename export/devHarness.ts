import { buildExportPayload } from './ExportPayloadBuilder';
import type { ExportPayloadInput } from './types';
import type { LockRecord } from '../lock/types';

const sampleLockRecord: LockRecord = {
  lockedAt: '2026-01-30T12:00:00.000Z',
  reviewerId: 'local-user',
  versionStamp: 'v1',
  timeSnapshot: { timestamp: '2026-01-30T12:00:00.000Z' },
  auditBundleHash: 'hash-abc',
  reviewSnapshot: { review: 'snapshot' },
  sourceHashes: [{ sourceId: 'source-a', hash: 'hash-a' }],
  overrideLedgerSnapshot: { overrides: [] },
  actionLedgerSnapshot: [{ actor: 'user', action: 'edit', timestamp: '2026-01-30T11:00:00.000Z' }],
};

const baseInput: Partial<ExportPayloadInput> = {
  documentSnapshot: { canvasId: 'mock', blocks: [] },
  versionStamp: 'version-1',
  sourceHashes: [{ sourceId: 'source-a', hash: 'hash-a' }],
};

const runCase = (name: string, input: ExportPayloadInput) => {
  console.log(`Running case: ${name}`);
  try {
    const payload = buildExportPayload(input);
    console.log('Payload constructed successfully:', payload);
  } catch (error) {
    console.log(`Case ${name} failed as expected:`, (error as Error).message);
  }
};

const runHarness = () => {
  console.log('Export payload dev harness running...');
  runCase('Not locked', {
    ...baseInput,
    isLocked: false,
    lockRecord: sampleLockRecord,
    auditBundle: { audit: 'bundle' },
  } as ExportPayloadInput);

  runCase('Audit missing', {
    ...baseInput,
    isLocked: true,
    lockRecord: sampleLockRecord,
  } as ExportPayloadInput);

  runCase('Locked + audit', {
    ...baseInput,
    isLocked: true,
    lockRecord: sampleLockRecord,
    auditBundle: { audit: 'bundle' },
  } as ExportPayloadInput);
};

runHarness();
