import { createHash } from 'node:crypto';
import type { TimeSnapshot, VersionStamp } from './types';

export const computeVersionStamp = (snapshot: TimeSnapshot): VersionStamp => {
  const payload = `${snapshot.timestamp ?? ''}|${snapshot.documentVersion ?? ''}|${snapshot.auditBundleHash ?? ''}`;
  const stamp = createHash('sha256').update(payload).digest('hex');
  return {
    stamp,
    derivedFrom: {
      timestamp: snapshot.timestamp,
      documentVersion: snapshot.documentVersion,
      auditBundleHash: snapshot.auditBundleHash,
    },
  };
};
