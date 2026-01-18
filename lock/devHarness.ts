import { evaluateLockEligibility } from './LockEligibility';
import { buildLockRecord } from './LockRecordBuilder';
import { serializeLockRecord } from './LockSerializer';

const caseInputs = [
  {
    name: 'Review not eligible',
    input: {
      reviewLockEligible: false,
      reviewBlockingReasons: ['CONTRADICTED_ASSERTIONS'],
      auditReady: true,
      offlineSafe: true,
    },
  },
  {
    name: 'Audit missing',
    input: {
      reviewLockEligible: true,
      reviewBlockingReasons: [],
      auditReady: false,
      offlineSafe: true,
    },
  },
  {
    name: 'All eligible',
    input: {
      reviewLockEligible: true,
      reviewBlockingReasons: [],
      auditReady: true,
      offlineSafe: true,
      offlineBlockingReason: undefined,
    },
  },
];

const runCases = () => {
  console.log('Lock dev harness running...');
  caseInputs.forEach(({ name, input }) => {
    const result = evaluateLockEligibility(input);
    console.log(`${name}: canLock=${result.canLock}, blockingReasons=${result.blockingReasons.join(',')}`);
    if (name === 'All eligible') {
      const record = buildLockRecord({
        versionStamp: 'v1',
        timeSnapshot: { timestamp: '2026-01-01T00:00:00Z' },
        auditBundleHash: 'hash-abc',
        reviewSnapshot: { review: 'snapshot' },
        sourceHashes: [{ sourceId: 'source-a', hash: 'hash-a' }],
        overrideLedgerSnapshot: { overrides: [] },
        actionLedgerSnapshot: [{ actor: 'user', action: 'edit' }],
      });
      const serialized = serializeLockRecord(record);
      const serializedAgain = serializeLockRecord(record);
      console.log('Serialized lock record (deterministic check):', serialized === serializedAgain);
      console.log(serialized);
    }
  });
};

runCases();
