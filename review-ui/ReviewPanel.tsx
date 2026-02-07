import React, { useMemo, useState } from 'react';
import { LogicViewModal } from './LogicViewModal';
import type { ReviewPanelProps, AssertionSummary } from './types';
import { evaluateLockEligibility, buildLockRecord, type LockRecord } from '../lock';
import { buildExportPayload } from '../export';
import { setLockRecord, useLockRecord } from '../src/lockState';
import { useEditorStore } from '../stores/editorStore';

const statusColors: Record<string, string> = {
  TRUE: '#10b981',
  FALSE: '#ef4444',
  UNBOUND: '#f59e0b',
  STALE: '#6366f1',
};

const badgeStyle = (status: string) => ({
  padding: '2px 8px',
  borderRadius: '12px',
  background: statusColors[status] ?? '#94a3b8',
  color: 'white',
  fontSize: '0.75rem',
  fontWeight: 600,
});

export const ReviewPanel: React.FC<ReviewPanelProps> = ({
  integrity,
  assertions,
  template,
  auditReady,
  onExport,
  offlineSafe,
  offlineBlockingReason,
  versionStamp,
  timeSnapshot,
  auditBundleHash,
  sourceHashes,
  overrideLedgerSnapshot,
  actionLedgerSnapshot,
}) => {
  const [selectedLogic, setSelectedLogic] = useState<AssertionSummary['logic']>();
  const [open, setOpen] = useState(false);
  const lockRecord = useLockRecord();
  const activeDocumentId = useEditorStore((s) => s.activeDocumentId);
  const duplicateDocument = useEditorStore((s) => s.duplicateDocument);

  const blockingReasonCount = integrity.blockingReasons.length;
  const handleViewLogic = (logic: AssertionSummary['logic']) => {
    setSelectedLogic(logic);
    setOpen(true);
  };

  const lockStatusLabel = integrity.lockEligible ? 'Ready to lock' : 'Cannot lock';
  const exportDisabled = !integrity.lockEligible || !auditReady || !lockRecord;
  const exportBlockingReason = !integrity.lockEligible
    ? 'Lock eligibility required'
    : !auditReady
      ? 'Audit bundle unavailable'
      : !lockRecord
        ? 'Document not locked yet'
        : undefined;
  const lockButtonDisabled = !!lockRecord
    || !integrity.lockEligible
    || !auditReady
    || !offlineSafe;
  const handleLock = () => {
    if (lockButtonDisabled) {
      return;
    }
    const eligibility = evaluateLockEligibility({
      reviewLockEligible: integrity.lockEligible,
      reviewBlockingReasons: integrity.blockingReasons,
      auditReady,
      offlineSafe,
      offlineBlockingReason,
    });
    if (!eligibility.canLock) {
      return;
    }
    const record = buildLockRecord({
      versionStamp: versionStamp ?? 'v1',
      timeSnapshot: timeSnapshot ?? { timestamp: new Date().toISOString() },
      auditBundleHash: auditBundleHash ?? 'bundle-hash',
      reviewSnapshot: {
        integrity,
        template,
      },
      sourceHashes: sourceHashes ?? [],
      overrideLedgerSnapshot: overrideLedgerSnapshot ?? {},
      actionLedgerSnapshot: actionLedgerSnapshot ?? [],
    });
    setLockRecord(record, activeDocumentId);
  };

  const createAuditBundle = (activeDocument: ReturnType<typeof useEditorStore.getState>['getActiveDocument'], lockRecord: LockRecord) => ({
    metadata: {
      generatedAt: new Date().toISOString(),
      documentId: activeDocument?.id ?? '',
      version: '1.0',
    },
    sourceHashes: lockRecord.sourceHashes ?? [],
    assertions: { entries: [] },
    aggregations: { entries: [] },
    overrides: { entries: [] },
    reviewSummary: {
      assertions: {
        total: integrity.blockingReasons.length,
        contradicted: integrity.blockingReasons.includes('CONTRADICTED_ASSERTIONS') ? 1 : 0,
        unbound: 0,
        stale: 0,
      },
      templates: {
        complete: template.complete,
        missingSections: template.missingSections,
        missingBlocks: template.missingBlocks,
        missingBindings: template.missingBindings,
      },
      lock: {
        eligible: integrity.lockEligible,
        blockingReasons: integrity.blockingReasons,
      },
      truth: undefined as any,
      templateReport: undefined as any,
    },
  });

  const handleExportClick = () => {
    if (!lockRecord) {
      console.error('Document must be locked before export');
      return;
    }
    const activeDocument = useEditorStore.getState().getActiveDocument();
    try {
      const payload = buildExportPayload({
        isLocked: true,
        documentSnapshot: {
          id: activeDocument?.id ?? null,
          title: activeDocument?.title ?? '',
          content: activeDocument?.content ?? '',
        },
        lockRecord,
        auditBundle: createAuditBundle(activeDocument, lockRecord),
        versionStamp: versionStamp ?? lockRecord.versionStamp ?? 'v1',
        sourceHashes: sourceHashes ?? lockRecord.sourceHashes ?? [],
      });
      console.log('Export payload (Audit appendix included):', payload);
      onExport?.();
    } catch (error) {
      console.error('Export blocked:', (error as Error).message);
    }
  };

  const handleDuplicate = () => {
    if (!lockRecord || !duplicateDocument) return;
    duplicateDocument();
  };

  const integritySummary = useMemo(() => (
    <section>
      <h4>Integrity Summary</h4>
      <p>
        Lock eligible: <strong>{integrity.lockEligible ? 'YES' : 'NO'}</strong>
      </p>
      <p>
        Lock status: <strong>{lockStatusLabel}</strong>
      </p>
      <p>Blocking reasons: {blockingReasonCount}</p>
      <ul>
        {integrity.blockingReasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div style={{ marginTop: '12px' }}>
        <button
          type="button"
          disabled={lockButtonDisabled}
          onClick={handleLock}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: 'none',
            background: lockButtonDisabled ? '#94a3b8' : '#047857',
            color: 'white',
            cursor: lockButtonDisabled ? 'not-allowed' : 'pointer',
            marginBottom: '8px',
          }}
        >
          {lockRecord ? 'LOCKED' : 'Lock document'}
        </button>
        {lockRecord && (
          <p style={{ fontSize: '0.75rem', margin: '0 0 8px' }}>
            Locked at: {lockRecord.lockedAt}
          </p>
        )}
        {lockRecord && (
          <button
            type="button"
            onClick={handleDuplicate}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: '1px solid #2563eb',
              background: 'transparent',
              color: '#2563eb',
              cursor: 'pointer',
              marginBottom: '8px',
            }}
          >
            Duplicate → New Draft
          </button>
        )}
        <button
          type="button"
          disabled={exportDisabled}
          onClick={handleExportClick}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: 'none',
            background: exportDisabled ? '#94a3b8' : '#2563eb',
            color: 'white',
            cursor: exportDisabled ? 'not-allowed' : 'pointer',
          }}
        >
          Export
        </button>
        {!exportDisabled && (
          <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>
            Audit bundle {auditReady ? 'available' : 'unavailable'}
          </p>
        )}
        {exportDisabled && exportBlockingReason && (
          <p style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '4px' }}>
            Export disabled: {exportBlockingReason}
          </p>
        )}
      </div>
    </section>
  ), [
    integrity,
    blockingReasonCount,
    lockStatusLabel,
    exportDisabled,
    exportBlockingReason,
    auditReady,
    onExport,
    lockButtonDisabled,
    lockRecord,
  ]);

  return (
    <div className="review-panel">
      {integritySummary}
      <section>
        <h4>Assertion Review</h4>
        {assertions.map((assertion) => (
          <article key={assertion.id} className="review-assertion">
            <div>
              <p>{assertion.text}</p>
              <span style={badgeStyle(assertion.status)}>{assertion.status}</span>
              {assertion.classification === 'CONTRADICTED' && (
                <span style={{ ...badgeStyle('FALSE'), marginLeft: '8px' }}>
                  CONTRADICTED
                </span>
              )}
            </div>
            <button type="button" onClick={() => handleViewLogic(assertion.logic)}>
              View logic
            </button>
          </article>
        ))}
      </section>
      <section>
        <h4>Template Status</h4>
        <p>
          Complete: <strong>{template.complete ? 'YES' : 'NO'}</strong>
        </p>
        <div>
          <strong>Missing sections</strong>
          <ul>
            {template.missingSections.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <strong>Missing blocks</strong>
          <ul>
            {template.missingBlocks.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <strong>Missing bindings</strong>
          <ul>
            {template.missingBindings.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
      <LogicViewModal open={open} logic={selectedLogic} onClose={() => setOpen(false)} />
    </div>
  );
};
