export enum ContradictionCategory {
  Directional = 'directional',
  Rank = 'rank',
  Threshold = 'threshold',
  Stability = 'stability',
}

export type DirectionalPolarity = 'increase' | 'decrease';
export type RankPolarity = 'top' | 'bottom' | 'highest' | 'lowest';
export type ThresholdPolarity = 'above' | 'below';
export type StabilityPolarity = 'stable' | 'volatile';

export interface AssertionBindingRecord {
  assertionId: string;
  blockId: string;
  metricId: string;
  entityScopeId: string;
  entityId?: string | null;
  bindingGranularity: string;
  bindingConfidence: number;
  category: ContradictionCategory;
  directionalPolarity?: DirectionalPolarity;
  rankPolarity?: RankPolarity;
  rankValue?: number;
  thresholdPolarity?: ThresholdPolarity;
  stabilityPolarity?: StabilityPolarity;
}

export interface ConsistencyContradiction {
  id: string;
  category: ContradictionCategory;
  blockIds: [string, string];
  assertionIds: [string, string];
  metricId: string;
  entityScopeId: string;
  entityId?: string | null;
  bindingGranularity: string;
  explanation: string;
}

const isNonEmpty = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const hasExplicitConfidence = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const normalizeId = (value: string) => value.trim();

const buildIdentityKey = (record: AssertionBindingRecord) => {
  const metricId = normalizeId(record.metricId);
  const entityScopeId = normalizeId(record.entityScopeId);
  const entityId = record.entityId ?? null;
  const bindingGranularity = normalizeId(record.bindingGranularity);
  return [metricId, entityScopeId, entityId ?? 'none', bindingGranularity].join('|');
};

const isComparableRecord = (record: AssertionBindingRecord) => {
  if (!isNonEmpty(record.assertionId)) return false;
  if (!isNonEmpty(record.blockId)) return false;
  if (!isNonEmpty(record.metricId)) return false;
  if (!isNonEmpty(record.entityScopeId)) return false;
  if (!isNonEmpty(record.bindingGranularity)) return false;
  if (!hasExplicitConfidence(record.bindingConfidence)) return false;
  return true;
};

const normalizeRankPolarity = (value: RankPolarity): 'high' | 'low' | null => {
  switch (value) {
    case 'top':
    case 'highest':
      return 'high';
    case 'bottom':
    case 'lowest':
      return 'low';
    default:
      return null;
  }
};

const getEntityDescriptor = (record: AssertionBindingRecord) => {
  const entityId = record.entityId ?? null;
  if (entityId) {
    return `${record.entityScopeId} ${entityId}`;
  }
  return record.entityScopeId;
};

const hashString = (value: string) => {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(i);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const buildContradictionId = (
  category: ContradictionCategory,
  metricId: string,
  entityScopeId: string,
  entityId: string | null,
  bindingGranularity: string,
  assertionIds: [string, string],
) => {
  const base = [
    category,
    metricId,
    entityScopeId,
    entityId ?? 'none',
    bindingGranularity,
    ...assertionIds,
  ].join('|');
  return `cbc_${hashString(base)}`;
};

const buildPair = <T extends { blockId: string; assertionId: string }>(
  left: T,
  right: T,
) => {
  const blockIds = [left.blockId, right.blockId].sort();
  const assertionIds = [left.assertionId, right.assertionId].sort();
  return {
    blockIds: [blockIds[0], blockIds[1]] as [string, string],
    assertionIds: [assertionIds[0], assertionIds[1]] as [string, string],
  };
};

const buildDirectionalExplanation = (
  metricId: string,
  entity: string,
  left: DirectionalPolarity,
  right: DirectionalPolarity,
) =>
  `Directional contradiction for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildRankExplanation = (
  metricId: string,
  entity: string,
  left: string,
  right: string,
) => `Rank contradiction for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildThresholdExplanation = (
  metricId: string,
  entity: string,
  left: ThresholdPolarity,
  right: ThresholdPolarity,
) =>
  `Threshold contradiction for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildStabilityExplanation = (
  metricId: string,
  entity: string,
  left: StabilityPolarity,
  right: StabilityPolarity,
) =>
  `Stability contradiction for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const detectDirectionalContradiction = (
  left: AssertionBindingRecord,
  right: AssertionBindingRecord,
) => {
  const leftPolarity = left.directionalPolarity;
  const rightPolarity = right.directionalPolarity;
  if (!leftPolarity || !rightPolarity) return null;
  if (leftPolarity === rightPolarity) return null;
  return {
    leftValue: leftPolarity,
    rightValue: rightPolarity,
  };
};

const detectRankContradiction = (left: AssertionBindingRecord, right: AssertionBindingRecord) => {
  const leftRankValue = left.rankValue;
  const rightRankValue = right.rankValue;
  if (Number.isFinite(leftRankValue) && Number.isFinite(rightRankValue)) {
    if (leftRankValue !== rightRankValue) {
      return {
        leftValue: `rank ${leftRankValue}`,
        rightValue: `rank ${rightRankValue}`,
      };
    }
    return null;
  }
  if (!left.rankPolarity || !right.rankPolarity) return null;
  const leftPolarity = normalizeRankPolarity(left.rankPolarity);
  const rightPolarity = normalizeRankPolarity(right.rankPolarity);
  if (!leftPolarity || !rightPolarity || leftPolarity === rightPolarity) return null;
  return {
    leftValue: left.rankPolarity,
    rightValue: right.rankPolarity,
  };
};

const detectThresholdContradiction = (
  left: AssertionBindingRecord,
  right: AssertionBindingRecord,
) => {
  const leftPolarity = left.thresholdPolarity;
  const rightPolarity = right.thresholdPolarity;
  if (!leftPolarity || !rightPolarity) return null;
  if (leftPolarity === rightPolarity) return null;
  return {
    leftValue: leftPolarity,
    rightValue: rightPolarity,
  };
};

const detectStabilityContradiction = (
  left: AssertionBindingRecord,
  right: AssertionBindingRecord,
) => {
  const leftPolarity = left.stabilityPolarity;
  const rightPolarity = right.stabilityPolarity;
  if (!leftPolarity || !rightPolarity) return null;
  if (leftPolarity === rightPolarity) return null;
  return {
    leftValue: leftPolarity,
    rightValue: rightPolarity,
  };
};

export const detectCrossBlockContradictions = (
  records: AssertionBindingRecord[],
): ConsistencyContradiction[] => {
  if (!records.length) return [];
  const comparableRecords = records.filter(isComparableRecord);
  if (comparableRecords.length < 2) return [];

  const grouped = new Map<string, AssertionBindingRecord[]>();
  for (const record of comparableRecords) {
    const identityKey = buildIdentityKey(record);
    const existing = grouped.get(identityKey);
    if (existing) {
      existing.push(record);
    } else {
      grouped.set(identityKey, [record]);
    }
  }

  const contradictions: ConsistencyContradiction[] = [];
  for (const group of grouped.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      const left = group[i];
      for (let j = i + 1; j < group.length; j += 1) {
        const right = group[j];
        if (left.blockId === right.blockId) continue;
        if (left.category !== right.category) continue;

        const entityDescriptor = getEntityDescriptor(left);
        const { blockIds, assertionIds } = buildPair(left, right);
        const metricId = normalizeId(left.metricId);
        const entityScopeId = normalizeId(left.entityScopeId);
        const entityId = left.entityId ?? null;
        const bindingGranularity = normalizeId(left.bindingGranularity);

        if (left.category === ContradictionCategory.Directional) {
          const contradiction = detectDirectionalContradiction(left, right);
          if (!contradiction) continue;
          contradictions.push({
            id: buildContradictionId(
              ContradictionCategory.Directional,
              metricId,
              entityScopeId,
              entityId,
              bindingGranularity,
              assertionIds,
            ),
            category: ContradictionCategory.Directional,
            blockIds,
            assertionIds,
            metricId,
            entityScopeId,
            entityId,
            bindingGranularity,
            explanation: buildDirectionalExplanation(
              metricId,
              entityDescriptor,
              contradiction.leftValue as DirectionalPolarity,
              contradiction.rightValue as DirectionalPolarity,
            ),
          });
          continue;
        }

        if (left.category === ContradictionCategory.Rank) {
          const contradiction = detectRankContradiction(left, right);
          if (!contradiction) continue;
          contradictions.push({
            id: buildContradictionId(
              ContradictionCategory.Rank,
              metricId,
              entityScopeId,
              entityId,
              bindingGranularity,
              assertionIds,
            ),
            category: ContradictionCategory.Rank,
            blockIds,
            assertionIds,
            metricId,
            entityScopeId,
            entityId,
            bindingGranularity,
            explanation: buildRankExplanation(
              metricId,
              entityDescriptor,
              contradiction.leftValue,
              contradiction.rightValue,
            ),
          });
          continue;
        }

        if (left.category === ContradictionCategory.Threshold) {
          const contradiction = detectThresholdContradiction(left, right);
          if (!contradiction) continue;
          contradictions.push({
            id: buildContradictionId(
              ContradictionCategory.Threshold,
              metricId,
              entityScopeId,
              entityId,
              bindingGranularity,
              assertionIds,
            ),
            category: ContradictionCategory.Threshold,
            blockIds,
            assertionIds,
            metricId,
            entityScopeId,
            entityId,
            bindingGranularity,
            explanation: buildThresholdExplanation(
              metricId,
              entityDescriptor,
              contradiction.leftValue as ThresholdPolarity,
              contradiction.rightValue as ThresholdPolarity,
            ),
          });
          continue;
        }

        if (left.category === ContradictionCategory.Stability) {
          const contradiction = detectStabilityContradiction(left, right);
          if (!contradiction) continue;
          contradictions.push({
            id: buildContradictionId(
              ContradictionCategory.Stability,
              metricId,
              entityScopeId,
              entityId,
              bindingGranularity,
              assertionIds,
            ),
            category: ContradictionCategory.Stability,
            blockIds,
            assertionIds,
            metricId,
            entityScopeId,
            entityId,
            bindingGranularity,
            explanation: buildStabilityExplanation(
              metricId,
              entityDescriptor,
              contradiction.leftValue as StabilityPolarity,
              contradiction.rightValue as StabilityPolarity,
            ),
          });
        }
      }
    }
  }

  return contradictions;
};
