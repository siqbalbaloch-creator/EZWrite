import type { ConsistencyContradiction } from './CrossBlockConsistencyEngine';
import type { AlignmentIssue } from './InsightChartAlignmentEngine';
import type { AssertionBindingMetadata } from './traceabilityRegistry';

export type IntegrityStatus = 'Consistent' | 'Contradicted' | 'Misaligned';

export type TraceabilityIssueKind = 'contradiction' | 'misalignment';

export interface TraceabilityIssue {
  id: string;
  kind: TraceabilityIssueKind;
  category: string;
  blockIds: string[];
  explanation: string;
}

export interface TraceabilityViewModel {
  assertion: {
    statement: string;
    id: string;
    category: string;
  };
  metric: {
    id: string;
    name: string;
  };
  entity: {
    scopeId: string;
    scopeLabel?: string;
    entityId?: string | null;
    entityLabel?: string | null;
  };
  aggregation: {
    id: string;
    label?: string;
  };
  timeGranularity: {
    id: string;
    label?: string;
  };
  dataLineage: {
    sourceBlockIds: string[];
    derivedBlockIds: string[];
    chartBlockIds: string[];
  };
  logic: {
    predicate: string;
    thresholdDetail?: string;
    ruleDetail?: string;
  };
  integrityStatus: IntegrityStatus;
  issues: TraceabilityIssue[];
}

const normalizeId = (value: string) => value.trim();

const normalizeBlockIds = (ids: string[] | undefined) => {
  const set = new Set<string>();
  (ids ?? []).forEach((id) => {
    const normalized = normalizeId(id);
    if (normalized) {
      set.add(normalized);
    }
  });
  return Array.from(set).sort();
};

const buildContradictionIssue = (
  contradiction: ConsistencyContradiction,
): TraceabilityIssue => ({
  id: contradiction.id,
  kind: 'contradiction',
  category: contradiction.category,
  blockIds: [...contradiction.blockIds].sort(),
  explanation: contradiction.explanation,
});

const buildMisalignmentIssue = (issue: AlignmentIssue): TraceabilityIssue => {
  const blockIds = [issue.insightBlockId, issue.chartBlockId]
    .map((id) => normalizeId(id))
    .filter(Boolean)
    .sort();
  return {
    id: issue.id,
    kind: 'misalignment',
    category: issue.category,
    blockIds,
    explanation: issue.explanation,
  };
};

const resolveIntegrityStatus = (
  contradictions: ConsistencyContradiction[],
  misalignments: AlignmentIssue[],
): IntegrityStatus => {
  if (contradictions.length > 0) return 'Contradicted';
  if (misalignments.length > 0) return 'Misaligned';
  return 'Consistent';
};

export const buildTraceabilityViewModel = (
  binding: AssertionBindingMetadata,
  contradictions: ConsistencyContradiction[],
  misalignments: AlignmentIssue[],
): TraceabilityViewModel => {
  const sortedContradictions = [...contradictions].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const sortedMisalignments = [...misalignments].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const issues = [
    ...sortedContradictions.map(buildContradictionIssue),
    ...sortedMisalignments.map(buildMisalignmentIssue),
  ].sort((a, b) => a.id.localeCompare(b.id));
  const integrityStatus = resolveIntegrityStatus(
    sortedContradictions,
    sortedMisalignments,
  );

  return {
    assertion: {
      statement: binding.statement.trim(),
      id: normalizeId(binding.assertionId),
      category: binding.category,
    },
    metric: {
      id: normalizeId(binding.metricId),
      name: binding.metricName.trim(),
    },
    entity: {
      scopeId: normalizeId(binding.entityScopeId),
      scopeLabel: binding.entityScopeLabel?.trim(),
      entityId: binding.entityId ?? null,
      entityLabel: binding.entityLabel?.trim(),
    },
    aggregation: {
      id: normalizeId(binding.aggregationId),
      label: binding.aggregationLabel?.trim(),
    },
    timeGranularity: {
      id: normalizeId(binding.timeGranularityId),
      label: binding.timeGranularityLabel?.trim(),
    },
    dataLineage: {
      sourceBlockIds: normalizeBlockIds(binding.sourceBlockIds),
      derivedBlockIds: normalizeBlockIds(binding.derivedBlockIds),
      chartBlockIds: normalizeBlockIds(binding.chartBlockIds),
    },
    logic: {
      predicate: binding.predicate?.trim() ?? '',
      thresholdDetail: binding.thresholdDetail?.trim(),
      ruleDetail: binding.ruleDetail?.trim(),
    },
    integrityStatus,
    issues,
  };
};
