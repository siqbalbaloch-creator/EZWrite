import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasSection, DerivedTableBlock, InsightBlock, SpreadsheetViewBlock } from '../../canvas/blockTypes';
import type { TableData } from '../../models/dataStore';
import type { Assertion } from '../../truth/assertions';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { useAssertionStore } from '../../stores/assertionStore';
import { setLockRecord, useLockRecord } from '../../lockState';
import { useEditorStore } from '../../stores/editorStore';
import {
  buildAssertionEvaluationKey,
  buildAssertionScopeKey,
} from '../../Services/assertionEvaluationRegistry';
import { buildLockRecord } from '../../../lock';
import './ReviewerSummaryPanel.css';

type DeltaSeverity = 'blocking' | 'warning' | 'info';

type DeltaItem = {
  id: string;
  kind: string;
  label: string;
  detail?: string;
  severity: DeltaSeverity;
  blockId?: string;
  nodeId?: string;
};

type TableSnapshot = {
  id: string;
  name: string;
  rowCount: number;
  columnCount: number;
  columns: string[];
  updatedAt?: string;
  version?: number;
  blockId?: string;
};

type DerivedSnapshot = {
  id: string;
  title: string;
  generatedAt?: string;
  isStale: boolean;
  predicateSignature: string;
  aggregationSignature: string;
};

type AssertionHealth = 'ok' | 'contradicted' | 'unbound';

type AssertionSnapshot = {
  id: string;
  label: string;
  health: AssertionHealth;
  overrideMissing: boolean;
  blockId?: string;
  nodeId?: string;
};

type InsightSnapshot = {
  id: string;
  label: string;
  signature: string;
  blockId?: string;
};

type ReviewerSummarySnapshot = {
  capturedAt: string;
  tables: TableSnapshot[];
  derivedTables: DerivedSnapshot[];
  assertions: AssertionSnapshot[];
  insights: InsightSnapshot[];
  insightEligible: boolean;
};

const SEVERITY_ORDER: DeltaSeverity[] = ['blocking', 'warning', 'info'];

const formatTimestamp = (value?: string | null) => {
  if (!value) return 'Unknown';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
};

const normalizeLabel = (value?: string | null) => (value ?? '').trim() || 'Untitled';

const arrayEqual = (left: string[], right: string[]) => {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
};

const truncate = (value: string, limit = 72) => {
  const trimmed = value.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, Math.max(0, limit - 3))}...`;
};

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b));
    const body = entries.map(([key, val]) => `"${key}":${stableStringify(val)}`).join(',');
    return `{${body}}`;
  }
  return JSON.stringify(value);
};

const hashString = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash +=
      (hash << 1) +
      (hash << 4) +
      (hash << 7) +
      (hash << 8) +
      (hash << 24);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const buildPredicateSignature = (block: DerivedTableBlock) =>
  JSON.stringify(
    (block.logic?.filters ?? []).map((filter) => ({
      column: String(filter.column ?? '').trim(),
      operator: filter.operator,
      value: String(filter.value ?? '').trim(),
    })),
  );

const buildAggregationSignature = (block: DerivedTableBlock) =>
  JSON.stringify({
    groupBy: (block.logic?.groupBy ?? []).map((entry) => String(entry ?? '').trim()),
    aggregations: (block.logic?.aggregations ?? []).map((aggregation) => ({
      column: String(aggregation.column ?? '').trim(),
      op: aggregation.op,
      alias: String(aggregation.alias ?? '').trim(),
    })),
  });

const buildInsightSignature = (block: InsightBlock) =>
  JSON.stringify({
    sourceBlockId: String(block.sourceBlockId ?? '').trim(),
    sourceType: block.sourceType ?? '',
    manualTitle: String(block.manualTitle ?? '').trim(),
    manualParagraphs: (block.manualParagraphs ?? []).map((paragraph) => paragraph.trim()),
    traceability: block.traceabilityHandle ?? null,
  });

const resolveTableSnapshot = (
  table: TableData | null,
  block: SpreadsheetViewBlock,
): TableSnapshot | null => {
  if (!table) return null;
  const columns = table.columns?.map((column) => normalizeLabel(column.name || column.id)) ?? [];
  const columnCount = columns.length || table.cols || 0;
  const rowCount =
    table.rowData?.length ??
    table.rows ??
    0;
  return {
    id: table.id,
    name: normalizeLabel(block.title || table.name || table.id),
    rowCount,
    columnCount,
    columns,
    updatedAt: table.updatedAt ? table.updatedAt.toISOString() : undefined,
    version: table.version,
    blockId: block.id,
  };
};

const resolveAssertionHealth = (
  assertion: Assertion,
  evaluationResults: Map<string, { status: string }>,
): AssertionHealth => {
  if (assertion.status === 'UNBOUND') return 'unbound';
  const evaluation = evaluationResults.get(
    buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
  );
  if (evaluation?.status === 'contradicted') return 'contradicted';
  if (!evaluation && assertion.status === 'CONTRADICTED') return 'contradicted';
  return 'ok';
};

const resolveInsightBlockLabel = (block: InsightBlock) =>
  normalizeLabel(block.manualTitle || block.title || 'Insight');

const extractReviewerSummarySnapshot = (payload: unknown): ReviewerSummarySnapshot | null => {
  if (!payload || typeof payload !== 'object') return null;
  const candidate = payload as ReviewerSummarySnapshot & { reviewerSummary?: ReviewerSummarySnapshot };
  if (candidate.reviewerSummary) {
    return candidate.reviewerSummary;
  }
  if (
    Array.isArray((candidate as ReviewerSummarySnapshot).tables)
    && Array.isArray((candidate as ReviewerSummarySnapshot).derivedTables)
    && Array.isArray((candidate as ReviewerSummarySnapshot).assertions)
  ) {
    return candidate as ReviewerSummarySnapshot;
  }
  return null;
};

const renderSectionItems = (
  title: string,
  items: DeltaItem[],
  onNavigate: (item: DeltaItem) => void,
) => {
  if (!items.length) return null;
  return (
    <section className="reviewer-summary-section">
      <h3>{title}</h3>
      {SEVERITY_ORDER.map((severity) => {
        const bucket = items.filter((item) => item.severity === severity);
        if (!bucket.length) return null;
        const label =
          severity === 'blocking'
            ? 'Blocking risks'
            : severity === 'warning'
              ? 'Warnings'
              : 'Informational deltas';
        return (
          <div key={`${title}-${severity}`} className="reviewer-summary-group">
            <div className="reviewer-summary-group-label">{label}</div>
            <div className="reviewer-summary-list">
              {bucket.map((item) => (
                <div key={item.id} className="reviewer-summary-item">
                  <div className="reviewer-summary-item-text">
                    <div className="reviewer-summary-item-kind">{item.kind}</div>
                    <div className="reviewer-summary-item-label">{item.label}</div>
                    {item.detail ? (
                      <div className="reviewer-summary-item-detail">{item.detail}</div>
                    ) : null}
                  </div>
                  {item.blockId ? (
                    <button
                      type="button"
                      className="reviewer-summary-item-action"
                      onClick={() => onNavigate(item)}
                    >
                      Locate
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
};

interface ReviewerSummaryPanelProps {
  open: boolean;
  onClose: () => void;
  sections: CanvasSection[];
  lockRequestToken?: number;
}

export const ReviewerSummaryPanel: React.FC<ReviewerSummaryPanelProps> = ({
  open,
  onClose,
  sections,
  lockRequestToken = 0,
}) => {
  const getTable = useDataStoreStore((state) => state.getTable);
  const assertions = useAssertionStore((state) => state.assertions);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const lockRecord = useLockRecord();
  const activeDocumentId = useEditorStore((state) => state.activeDocumentId);
  const duplicateDocument = useEditorStore((state) => state.duplicateDocument);
  const [showLockConfirm, setShowLockConfirm] = useState(false);
  const lastLockRequestRef = useRef(0);

  const { snapshot, baseline, baselineAvailable, lockLabel, integrity } = useMemo(() => {
    const spreadsheetBlocks = sections.flatMap((section) =>
      section.blocks.filter(
        (block) => block.type === 'spreadsheet',
      ) as SpreadsheetViewBlock[],
    );
    const derivedBlocks = sections.flatMap((section) =>
      section.blocks.filter(
        (block) => block.type === 'derived_table',
      ) as DerivedTableBlock[],
    );
    const insightBlocks = sections.flatMap((section) =>
      section.blocks.filter((block) => block.type === 'insight') as InsightBlock[],
    );

    const tableSnapshotMap = new Map<string, TableSnapshot>();
    spreadsheetBlocks.forEach((block) => {
      const snapshot = resolveTableSnapshot(getTable(block.tableId), block);
      if (!snapshot) return;
      const existing = tableSnapshotMap.get(snapshot.id);
      if (!existing) {
        tableSnapshotMap.set(snapshot.id, snapshot);
        return;
      }
      if (existing.name === 'Untitled' && snapshot.name !== existing.name) {
        tableSnapshotMap.set(snapshot.id, snapshot);
      }
    });
    const tableSnapshots = Array.from(tableSnapshotMap.values());

    const derivedSnapshots = derivedBlocks.map((block) => ({
      id: block.id,
      title: normalizeLabel(block.title || block.id),
      generatedAt: block.generatedAt,
      isStale: Boolean(block.isStale),
      predicateSignature: buildPredicateSignature(block),
      aggregationSignature: buildAggregationSignature(block),
    }));

    const assertionSnapshots = assertions.map((assertion) => ({
      id: assertion.id,
      label: truncate(assertion.statement || assertion.metricLabel || assertion.id),
      health: resolveAssertionHealth(assertion, evaluationResults),
      overrideMissing: Boolean(assertion.override && !assertion.override.justification?.trim()),
      blockId: assertion.textBlockId,
      nodeId: assertion.anchor?.nodeId,
    }));

    const hasPendingRegeneration = derivedSnapshots.some((entry) => entry.isStale);
    const hasIntegrityBlockers = assertions.some((assertion) => {
      if (assertion.status === 'UNBOUND') return true;
      if (assertion.sentenceStatus === 'needs_review') return true;
      const evaluation = evaluationResults.get(
        buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
      );
      if (evaluation?.status === 'contradicted') return true;
      if (evaluation?.status === 'insufficient_data') return true;
      if (!evaluation && assertion.status === 'CONTRADICTED') return true;
      return false;
    });
    const insightEligible = !hasPendingRegeneration && !hasIntegrityBlockers;

    const insightSnapshots = insightBlocks.map((block) => ({
      id: block.id,
      label: truncate(resolveInsightBlockLabel(block)),
      signature: buildInsightSignature(block),
      blockId: block.id,
    }));

    const currentSnapshot: ReviewerSummarySnapshot = {
      capturedAt: new Date().toISOString(),
      tables: tableSnapshots,
      derivedTables: derivedSnapshots,
      assertions: assertionSnapshots,
      insights: insightSnapshots,
      insightEligible,
    };

    const hasLock = Boolean(lockRecord?.lockedAt);
    const baselineSnapshot = extractReviewerSummarySnapshot(lockRecord?.reviewSnapshot);
    const baselineAvailable = Boolean(baselineSnapshot) || !hasLock;
    const emptyBaseline: ReviewerSummarySnapshot = {
      capturedAt: '',
      tables: [],
      derivedTables: [],
      assertions: [],
      insights: [],
      insightEligible,
    };
    const baselineSnapshotResolved = baselineSnapshot ?? (hasLock ? null : emptyBaseline);
    const lockLabel = lockRecord?.lockedAt
      ? formatTimestamp(lockRecord.lockedAt)
      : 'Not locked';

    const contradictedCount = assertionSnapshots.filter((entry) => entry.health === 'contradicted')
      .length;
    const unboundCount = assertionSnapshots.filter((entry) => entry.health === 'unbound').length;
    const staleDerivedCount = derivedSnapshots.filter((entry) => entry.isStale).length;
    const overridesMissingCount = assertionSnapshots.filter((entry) => entry.overrideMissing).length;

    const blockingReasons: string[] = [];
    if (contradictedCount > 0) blockingReasons.push('Contradicted assertions');
    if (unboundCount > 0) blockingReasons.push('Unbound assertions');
    if (staleDerivedCount > 0) blockingReasons.push('Stale derived tables');
    if (overridesMissingCount > 0) blockingReasons.push('Overrides missing justification');

    return {
      snapshot: currentSnapshot,
      baseline: baselineSnapshotResolved,
      baselineAvailable,
      lockLabel,
      integrity: {
        eligible: blockingReasons.length === 0,
        blockingReasons,
        contradictedCount,
        unboundCount,
        staleDerivedCount,
        overridesMissingCount,
      },
    };
  }, [assertions, evaluationResults, getTable, lockRecord?.lockedAt, lockRecord?.reviewSnapshot, sections]);

  const lockMetadata = useMemo(() => {
    if (!lockRecord) return null;
    const reviewSnapshot = lockRecord.reviewSnapshot;
    const integritySnapshotRef =
      reviewSnapshot && typeof reviewSnapshot === 'object'
        ? (reviewSnapshot as { integritySnapshotRef?: string }).integritySnapshotRef ?? null
        : null;
    return {
      reviewerId: lockRecord.reviewerId,
      lockedAt: lockRecord.lockedAt,
      versionStamp: lockRecord.versionStamp,
      integritySnapshotRef,
    };
  }, [lockRecord]);

  const lockEligibility = integrity.eligible;
  const lockBlockingReason = !lockEligibility
    ? integrity.blockingReasons.join('; ')
    : null;
  const lockDisabledReason = lockRecord
    ? 'Document locked'
    : lockBlockingReason;

  const lockButtonStyle = useMemo(
    () => ({
      backgroundColor: lockDisabledReason ? '#e2e8f0' : '#0f172a',
      color: lockDisabledReason ? '#475569' : '#ffffff',
      border: '1px solid rgba(15, 23, 42, 0.2)',
    }),
    [lockDisabledReason],
  );

  const confirmLockButtonStyle = useMemo(
    () => ({
      backgroundColor: '#0f172a',
      color: '#ffffff',
    }),
    [],
  );

  const lockStamp = useMemo(() => {
    const snapshotPayload = stableStringify(snapshot);
    const versionStamp = `v-${hashString(snapshotPayload)}`;
    const integritySnapshot = stableStringify({
      eligible: integrity.eligible,
      blockingReasons: integrity.blockingReasons,
    });
    const integritySnapshotRef = `i-${hashString(integritySnapshot)}`;
    return { versionStamp, integritySnapshotRef };
  }, [integrity.blockingReasons, integrity.eligible, snapshot]);

  const handleRequestLock = useCallback(() => {
    if (lockRecord || !lockEligibility) return;
    setShowLockConfirm(true);
  }, [lockEligibility, lockRecord]);

  const handleConfirmLock = useCallback(() => {
    if (lockRecord || !lockEligibility) {
      setShowLockConfirm(false);
      return;
    }
    const lockedAt = new Date().toISOString();
    const record = buildLockRecord({
      reviewerId: 'local-user',
      versionStamp: lockStamp.versionStamp,
      timeSnapshot: { lockedAtUtc: lockedAt },
      auditBundleHash: lockStamp.versionStamp,
      reviewSnapshot: {
        reviewerSummary: snapshot,
        integritySnapshotRef: lockStamp.integritySnapshotRef,
        integrity: {
          eligible: integrity.eligible,
          blockingReasons: integrity.blockingReasons,
        },
      },
      sourceHashes: [],
      overrideLedgerSnapshot: {},
      actionLedgerSnapshot: [],
    });
    setShowLockConfirm(false);
    setLockRecord(record, activeDocumentId);
  }, [
    activeDocumentId,
    integrity.blockingReasons,
    integrity.eligible,
    lockEligibility,
    lockRecord,
    lockStamp.integritySnapshotRef,
    lockStamp.versionStamp,
    snapshot,
  ]);

  const handleCancelLock = useCallback(() => {
    setShowLockConfirm(false);
  }, []);

  const handleDuplicateDraft = useCallback(() => {
    if (!duplicateDocument) return;
    duplicateDocument();
  }, [duplicateDocument]);

  useEffect(() => {
    if (lockRequestToken <= lastLockRequestRef.current) return;
    if (!open) return;
    lastLockRequestRef.current = lockRequestToken;
    if (lockRecord || !lockEligibility) return;
    setShowLockConfirm(true);
  }, [lockEligibility, lockRecord, lockRequestToken, open]);

  const deltas = useMemo(() => {
    const dataChanges: DeltaItem[] = [];
    const derivedChanges: DeltaItem[] = [];
    const assertionChanges: DeltaItem[] = [];
    const insightChanges: DeltaItem[] = [];

    if (!baselineAvailable || !baseline) {
      return {
        dataChanges,
        derivedChanges,
        assertionChanges,
        insightChanges,
      };
    }

    const baselineTables = new Map(baseline?.tables.map((entry) => [entry.id, entry]) ?? []);
    const currentTables = new Map(snapshot.tables.map((entry) => [entry.id, entry]));

    snapshot.tables.forEach((table) => {
      const baselineTable = baselineTables.get(table.id);
      if (!baselineTable) {
        dataChanges.push({
          id: `table-new-${table.id}`,
          kind: 'Modified source table',
          label: table.name,
          detail: 'Added since last lock',
          severity: 'warning',
          blockId: table.blockId,
        });
        return;
      }

      const columnsChanged = !arrayEqual(baselineTable.columns, table.columns);
      const rowCountChanged = baselineTable.rowCount !== table.rowCount;
      const columnCountChanged = baselineTable.columnCount !== table.columnCount;
      const versionChanged = (baselineTable.version ?? 0) !== (table.version ?? 0);
      const updatedAtChanged = baselineTable.updatedAt !== table.updatedAt;

      if (columnsChanged || rowCountChanged || columnCountChanged || versionChanged || updatedAtChanged) {
        const detailParts: string[] = [];
        if (rowCountChanged) {
          detailParts.push(`Rows ${baselineTable.rowCount} -> ${table.rowCount}`);
        }
        if (columnCountChanged) {
          detailParts.push(`Columns ${baselineTable.columnCount} -> ${table.columnCount}`);
        }
        if (!detailParts.length && versionChanged) {
          detailParts.push(`Version ${baselineTable.version ?? 0} -> ${table.version ?? 0}`);
        }
        dataChanges.push({
          id: `table-mod-${table.id}`,
          kind: 'Modified source table',
          label: table.name,
          detail: detailParts.length ? detailParts.join(' | ') : 'Content updated',
          severity: 'warning',
          blockId: table.blockId,
        });
      }

      if (columnsChanged || rowCountChanged || columnCountChanged || versionChanged) {
        const detailParts: string[] = [];
        if (rowCountChanged) {
          detailParts.push(`Rows ${baselineTable.rowCount} -> ${table.rowCount}`);
        }
        if (columnCountChanged) {
          detailParts.push(`Columns ${baselineTable.columnCount} -> ${table.columnCount}`);
        }
        if (!detailParts.length && columnsChanged) {
          detailParts.push('Column schema changed');
        }
        if (!detailParts.length && versionChanged) {
          detailParts.push(`Version ${baselineTable.version ?? 0} -> ${table.version ?? 0}`);
        }
        dataChanges.push({
          id: `table-rc-${table.id}`,
          kind: 'Row / column edit',
          label: table.name,
          detail: detailParts.join(' | '),
          severity: 'warning',
          blockId: table.blockId,
        });
      }

      if (updatedAtChanged) {
        dataChanges.push({
          id: `table-ts-${table.id}`,
          kind: 'Snapshot timestamp change',
          label: table.name,
          detail: `Last updated ${formatTimestamp(table.updatedAt)}`,
          severity: 'info',
          blockId: table.blockId,
        });
      }
    });

    baselineTables.forEach((table) => {
      if (!currentTables.has(table.id)) {
        dataChanges.push({
          id: `table-removed-${table.id}`,
          kind: 'Modified source table',
          label: table.name,
          detail: 'Removed since last lock',
          severity: 'warning',
        });
      }
    });

    const baselineDerived = new Map(baseline?.derivedTables.map((entry) => [entry.id, entry]) ?? []);
    snapshot.derivedTables.forEach((derived) => {
      if (derived.isStale) {
        derivedChanges.push({
          id: `derived-stale-${derived.id}`,
          kind: 'Stale derived table',
          label: derived.title,
          detail: 'Stale since last lock',
          severity: 'blocking',
          blockId: derived.id,
        });
      }

      const baselineDerivedEntry = baselineDerived.get(derived.id);
      if (!baselineDerivedEntry) {
        derivedChanges.push({
          id: `derived-new-${derived.id}`,
          kind: 'Regenerated derived table',
          label: derived.title,
          detail: 'Created since last lock',
          severity: 'warning',
          blockId: derived.id,
        });
        return;
      }

      if (baselineDerivedEntry.isStale && !derived.isStale) {
        derivedChanges.push({
          id: `derived-stale-clear-${derived.id}`,
          kind: 'Stale -> regenerated',
          label: derived.title,
          detail: `Generated ${formatTimestamp(derived.generatedAt)}`,
          severity: 'info',
          blockId: derived.id,
        });
      }

      if (baselineDerivedEntry.generatedAt !== derived.generatedAt) {
        derivedChanges.push({
          id: `derived-regenerated-${derived.id}`,
          kind: 'Regenerated derived table',
          label: derived.title,
          detail: `Generated ${formatTimestamp(derived.generatedAt)}`,
          severity: 'warning',
          blockId: derived.id,
        });
      }

      if (
        baselineDerivedEntry.predicateSignature !== derived.predicateSignature ||
        baselineDerivedEntry.aggregationSignature !== derived.aggregationSignature
      ) {
        derivedChanges.push({
          id: `derived-logic-${derived.id}`,
          kind: 'Predicate / aggregation change',
          label: derived.title,
          detail: 'Logic updated since last lock',
          severity: 'warning',
          blockId: derived.id,
        });
      }
    });

    const baselineAssertions = new Map(baseline?.assertions.map((entry) => [entry.id, entry]) ?? []);
    const currentAssertions = new Map(snapshot.assertions.map((entry) => [entry.id, entry]));

    snapshot.assertions.forEach((assertion) => {
      const baselineAssertion = baselineAssertions.get(assertion.id);
      if (!baselineAssertion) {
        if (assertion.health === 'contradicted') {
          assertionChanges.push({
            id: `assertion-new-contradicted-${assertion.id}`,
            kind: 'Contradicted assertion',
            label: assertion.label,
            detail: 'New since last lock',
            severity: 'blocking',
            blockId: assertion.blockId,
            nodeId: assertion.nodeId,
          });
          return;
        }
        if (assertion.health === 'unbound') {
          assertionChanges.push({
            id: `assertion-new-unbound-${assertion.id}`,
            kind: 'Unbound assertion',
            label: assertion.label,
            detail: 'New since last lock',
            severity: 'blocking',
            blockId: assertion.blockId,
            nodeId: assertion.nodeId,
          });
          return;
        }
        assertionChanges.push({
          id: `assertion-new-${assertion.id}`,
          kind: 'Newly added assertion',
          label: assertion.label,
          detail: 'Created since last lock',
          severity: 'info',
          blockId: assertion.blockId,
          nodeId: assertion.nodeId,
        });
        return;
      }

      if (assertion.health === 'contradicted' && baselineAssertion.health !== 'contradicted') {
        assertionChanges.push({
          id: `assertion-contradicted-${assertion.id}`,
          kind: 'Contradicted assertion',
          label: assertion.label,
          detail: 'Status changed',
          severity: 'blocking',
          blockId: assertion.blockId,
          nodeId: assertion.nodeId,
        });
        return;
      }
      if (assertion.health === 'unbound' && baselineAssertion.health !== 'unbound') {
        assertionChanges.push({
          id: `assertion-unbound-${assertion.id}`,
          kind: 'Unbound assertion',
          label: assertion.label,
          detail: 'Binding missing',
          severity: 'blocking',
          blockId: assertion.blockId,
          nodeId: assertion.nodeId,
        });
        return;
      }
      if (baselineAssertion.health !== 'ok' && assertion.health === 'ok') {
        assertionChanges.push({
          id: `assertion-resolved-${assertion.id}`,
          kind: 'Resolved assertion',
          label: assertion.label,
          detail: 'Status cleared',
          severity: 'info',
          blockId: assertion.blockId,
          nodeId: assertion.nodeId,
        });
      }
    });

    baselineAssertions.forEach((assertion) => {
      if (!currentAssertions.has(assertion.id)) {
        assertionChanges.push({
          id: `assertion-removed-${assertion.id}`,
          kind: 'Removed assertion',
          label: assertion.label,
          detail: 'Removed since last lock',
          severity: 'warning',
        });
      }
    });

    snapshot.assertions.forEach((assertion) => {
      const baselineAssertion = baselineAssertions.get(assertion.id);
      if (!assertion.overrideMissing) return;
      if (baselineAssertion?.overrideMissing) return;
      assertionChanges.push({
        id: `assertion-override-${assertion.id}`,
        kind: 'Override missing justification',
        label: assertion.label,
        detail: 'Justification missing',
        severity: 'blocking',
        blockId: assertion.blockId,
        nodeId: assertion.nodeId,
      });
    });

    const baselineInsights = new Map(baseline?.insights.map((entry) => [entry.id, entry]) ?? []);
    const currentInsights = snapshot.insights;
    const hasContradictions = snapshot.assertions.some((entry) => entry.health === 'contradicted');
    const hasPendingRegeneration = snapshot.derivedTables.some((entry) => entry.isStale);
    const insightEligible = snapshot.insightEligible;
    const baselineInsightEligible = baseline?.insightEligible ?? true;
    const insightEligibilityDropped = baselineInsightEligible && !insightEligible;
    const insightBlockReason = hasPendingRegeneration
      ? 'Derived tables stale'
      : hasContradictions
        ? 'Contradicted assertions'
        : 'Integrity blockers';

    if (insightEligibilityDropped && hasContradictions) {
      currentInsights.forEach((insight) => {
        insightChanges.push({
          id: `insight-removed-${insight.id}`,
          kind: 'Insight removed due to contradictions',
          label: insight.label,
          detail: 'Suppressed in review',
          severity: 'warning',
          blockId: insight.blockId,
        });
      });
    }

    currentInsights.forEach((insight) => {
      const baselineInsight = baselineInsights.get(insight.id);
      if (baselineInsight && baselineInsight.signature !== insight.signature) {
        insightChanges.push({
          id: `insight-regenerated-${insight.id}`,
          kind: 'Insight regenerated',
          label: insight.label,
          detail: 'Source updated',
          severity: 'info',
          blockId: insight.blockId,
        });
      }
    });

    if (insightEligibilityDropped && !hasContradictions && currentInsights.length > 0) {
      currentInsights.forEach((insight) => {
        insightChanges.push({
          id: `insight-blocked-${insight.id}`,
          kind: 'Insight blocked',
          label: insight.label,
          detail: insightBlockReason,
          severity: 'warning',
          blockId: insight.blockId,
        });
      });
    }

    return {
      dataChanges,
      derivedChanges,
      assertionChanges,
      insightChanges,
    };
  }, [baseline, baselineAvailable, snapshot]);

  const navigateToItem = (item: DeltaItem) => {
    if (!item.blockId || typeof document === 'undefined') return;
    const blockTarget =
      document.querySelector<HTMLElement>(`.qs-block-shell[data-block-id="${item.blockId}"]`) ??
      document.querySelector<HTMLElement>(`.canvas-block[data-block-id="${item.blockId}"]`);
    if (!blockTarget) return;
    if (item.nodeId) {
      const sentenceTarget =
        blockTarget.querySelector<HTMLElement>(`[data-node-id="${item.nodeId}"]`) ??
        blockTarget.querySelector<HTMLElement>('.paragraph-has-assertion') ??
        blockTarget.querySelector<HTMLElement>('p[data-node-id]') ??
        null;
      if (sentenceTarget) {
        sentenceTarget.classList.add('assertion-sentence-highlight');
        sentenceTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => {
          sentenceTarget.classList.remove('assertion-sentence-highlight');
        }, 900);
        return;
      }
    }
    blockTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    blockTarget.focus({ preventScroll: true });
  };

  if (!open) return null;

  return (
    <aside className="reviewer-summary-panel" aria-label="Reviewer summary">
      <header className="reviewer-summary-header">
        <div>
          <h2>Reviewer Summary</h2>
          <p>Last lock: {lockLabel}</p>
        </div>
        <button type="button" className="reviewer-summary-close" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="reviewer-summary-body">
        {lockMetadata ? (
          <section className="reviewer-summary-lock">
            <div className="reviewer-summary-lock-status">Locked</div>
            <div className="reviewer-summary-lock-meta">
              <div>
                <span>Locked at (UTC)</span>
                <strong>{lockMetadata.lockedAt}</strong>
              </div>
              <div>
                <span>Locked by</span>
                <strong>{lockMetadata.reviewerId}</strong>
              </div>
              <div>
                <span>Version hash</span>
                <strong>{lockMetadata.versionStamp}</strong>
              </div>
              <div>
                <span>Integrity snapshot</span>
                <strong>{lockMetadata.integritySnapshotRef ?? 'Unavailable'}</strong>
              </div>
            </div>
          </section>
        ) : null}
        <section className="reviewer-summary-integrity">
          <div
            className={`reviewer-summary-indicator ${
              integrity.eligible ? 'is-clear' : 'is-blocked'
            }`}
          >
            {integrity.eligible
              ? 'Integrity Clear - Lock allowed'
              : 'Integrity Blocked - Lock disabled'}
          </div>
          {!integrity.eligible && integrity.blockingReasons.length > 0 ? (
            <ul className="reviewer-summary-blocking-list">
              {integrity.blockingReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </section>
        <section className="reviewer-summary-actions">
          <button
            type="button"
            className="reviewer-summary-lock-button"
            disabled={Boolean(lockDisabledReason)}
            onClick={handleRequestLock}
            title={lockDisabledReason ?? undefined}
            style={lockButtonStyle}
          >
            {lockRecord ? 'Document locked' : 'Lock document'}
          </button>
          {lockRecord ? (
            <button
              type="button"
              className="reviewer-summary-duplicate-button"
              onClick={handleDuplicateDraft}
            >
              {'Duplicate -> New Draft'}
            </button>
          ) : null}
        </section>

        {renderSectionItems('A. Data Changes', deltas.dataChanges, navigateToItem)}
        {renderSectionItems('B. Derived Logic Changes', deltas.derivedChanges, navigateToItem)}
        {renderSectionItems('C. Assertion State Changes', deltas.assertionChanges, navigateToItem)}
        {renderSectionItems('D. Insight Impact', deltas.insightChanges, navigateToItem)}
      </div>
      {showLockConfirm ? (
        <div className="reviewer-summary-lock-dialog" role="dialog" aria-modal="true">
          <div className="reviewer-summary-lock-card">
            <h3>Lock document</h3>
            <p>This document will be locked and cannot be edited.</p>
            <ul>
              <li>Data frozen</li>
              <li>Assertions frozen</li>
              <li>Logic frozen</li>
            </ul>
            <div className="reviewer-summary-lock-actions">
              <button
                type="button"
                className="reviewer-summary-lock-cancel"
                onClick={handleCancelLock}
              >
                Cancel
              </button>
              <button
                type="button"
                className="reviewer-summary-lock-confirm"
                onClick={handleConfirmLock}
                style={confirmLockButtonStyle}
              >
                Confirm lock
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </aside>
  );
};
