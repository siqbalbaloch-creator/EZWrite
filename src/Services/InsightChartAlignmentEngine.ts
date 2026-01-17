export enum AlignmentCategory {
  Direction = 'direction',
  Rank = 'rank',
  Threshold = 'threshold',
  Stability = 'stability',
}

export type DirectionalPolarity = 'increase' | 'decrease';
export type RankPolarity = 'top' | 'bottom' | 'highest' | 'lowest';
export type ThresholdPolarity = 'above' | 'below';
export type StabilityPolarity = 'stable' | 'volatile';

export interface InsightAssertionRecord {
  assertionId: string;
  insightBlockId: string;
  chartBlockId: string;
  metricId: string;
  entityScopeId: string;
  entityId?: string | null;
  aggregationId: string;
  timeGranularityId: string;
  directionalPolarity?: DirectionalPolarity;
  rankPolarity?: RankPolarity;
  rankValue?: number;
  thresholdPolarity?: ThresholdPolarity;
  stabilityPolarity?: StabilityPolarity;
}

export interface ChartAlignmentMetadata {
  chartBlockId: string;
  metricId: string;
  entityScopeId: string;
  entityId?: string | null;
  aggregationId: string;
  timeGranularityId: string;
  directionalPolarity?: DirectionalPolarity;
  rankPolarity?: RankPolarity;
  rankValue?: number;
  thresholdPolarity?: ThresholdPolarity;
  stabilityPolarity?: StabilityPolarity;
}

export interface AlignmentIssue {
  id: string;
  category: AlignmentCategory;
  insightBlockId: string;
  chartBlockId: string;
  assertionId: string;
  metricId: string;
  entityScopeId: string;
  entityId?: string | null;
  aggregationId: string;
  timeGranularityId: string;
  explanation: string;
}

const isNonEmpty = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const normalizeId = (value: string) => value.trim();

const isComparableInsight = (record: InsightAssertionRecord) => {
  if (!isNonEmpty(record.assertionId)) return false;
  if (!isNonEmpty(record.insightBlockId)) return false;
  if (!isNonEmpty(record.chartBlockId)) return false;
  if (!isNonEmpty(record.metricId)) return false;
  if (!isNonEmpty(record.entityScopeId)) return false;
  if (!isNonEmpty(record.aggregationId)) return false;
  if (!isNonEmpty(record.timeGranularityId)) return false;
  return true;
};

const isComparableChart = (record: ChartAlignmentMetadata) => {
  if (!isNonEmpty(record.chartBlockId)) return false;
  if (!isNonEmpty(record.metricId)) return false;
  if (!isNonEmpty(record.entityScopeId)) return false;
  if (!isNonEmpty(record.aggregationId)) return false;
  if (!isNonEmpty(record.timeGranularityId)) return false;
  return true;
};

const buildIdentityKey = (
  record:
    | InsightAssertionRecord
    | ChartAlignmentMetadata,
) => {
  const metricId = normalizeId(record.metricId);
  const entityScopeId = normalizeId(record.entityScopeId);
  const entityId = record.entityId ?? null;
  const aggregationId = normalizeId(record.aggregationId);
  const timeGranularityId = normalizeId(record.timeGranularityId);
  const chartBlockId = normalizeId(record.chartBlockId);
  return [
    chartBlockId,
    metricId,
    entityScopeId,
    entityId ?? 'none',
    aggregationId,
    timeGranularityId,
  ].join('|');
};

const getEntityDescriptor = (record: InsightAssertionRecord) => {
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

const buildAlignmentIssueId = (
  category: AlignmentCategory,
  assertionId: string,
  chartBlockId: string,
  metricId: string,
  entityScopeId: string,
  entityId: string | null,
  aggregationId: string,
  timeGranularityId: string,
) => {
  const base = [
    category,
    assertionId,
    chartBlockId,
    metricId,
    entityScopeId,
    entityId ?? 'none',
    aggregationId,
    timeGranularityId,
  ].join('|');
  return `ica_${hashString(base)}`;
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

const detectDirectionalMisalignment = (
  insight: InsightAssertionRecord,
  chart: ChartAlignmentMetadata,
) => {
  const insightPolarity = insight.directionalPolarity;
  const chartPolarity = chart.directionalPolarity;
  if (!insightPolarity || !chartPolarity) return null;
  if (insightPolarity === chartPolarity) return null;
  return {
    leftValue: insightPolarity,
    rightValue: chartPolarity,
  };
};

const detectRankMisalignment = (
  insight: InsightAssertionRecord,
  chart: ChartAlignmentMetadata,
) => {
  if (Number.isFinite(insight.rankValue) && Number.isFinite(chart.rankValue)) {
    if (insight.rankValue !== chart.rankValue) {
      return {
        leftValue: `rank ${insight.rankValue}`,
        rightValue: `rank ${chart.rankValue}`,
      };
    }
    return null;
  }
  if (!insight.rankPolarity || !chart.rankPolarity) return null;
  const insightPolarity = normalizeRankPolarity(insight.rankPolarity);
  const chartPolarity = normalizeRankPolarity(chart.rankPolarity);
  if (!insightPolarity || !chartPolarity || insightPolarity === chartPolarity) return null;
  return {
    leftValue: insight.rankPolarity,
    rightValue: chart.rankPolarity,
  };
};

const detectThresholdMisalignment = (
  insight: InsightAssertionRecord,
  chart: ChartAlignmentMetadata,
) => {
  const insightPolarity = insight.thresholdPolarity;
  const chartPolarity = chart.thresholdPolarity;
  if (!insightPolarity || !chartPolarity) return null;
  if (insightPolarity === chartPolarity) return null;
  return {
    leftValue: insightPolarity,
    rightValue: chartPolarity,
  };
};

const detectStabilityMisalignment = (
  insight: InsightAssertionRecord,
  chart: ChartAlignmentMetadata,
) => {
  const insightPolarity = insight.stabilityPolarity;
  const chartPolarity = chart.stabilityPolarity;
  if (!insightPolarity || !chartPolarity) return null;
  if (insightPolarity === chartPolarity) return null;
  return {
    leftValue: insightPolarity,
    rightValue: chartPolarity,
  };
};

const buildDirectionalExplanation = (
  metricId: string,
  entity: string,
  left: DirectionalPolarity,
  right: DirectionalPolarity,
) =>
  `Direction misalignment for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildRankExplanation = (
  metricId: string,
  entity: string,
  left: string,
  right: string,
) => `Rank misalignment for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildThresholdExplanation = (
  metricId: string,
  entity: string,
  left: ThresholdPolarity,
  right: ThresholdPolarity,
) =>
  `Threshold misalignment for metric ${metricId} (${entity}): ${left} vs ${right}.`;

const buildStabilityExplanation = (
  metricId: string,
  entity: string,
  left: StabilityPolarity,
  right: StabilityPolarity,
) =>
  `Stability misalignment for metric ${metricId} (${entity}): ${left} vs ${right}.`;

export const detectInsightChartMisalignments = (
  insightAssertions: InsightAssertionRecord[],
  chartMetadata: ChartAlignmentMetadata[],
): AlignmentIssue[] => {
  if (!insightAssertions.length || !chartMetadata.length) return [];

  const comparableInsights = insightAssertions.filter(isComparableInsight);
  const comparableCharts = chartMetadata.filter(isComparableChart);
  if (!comparableInsights.length || !comparableCharts.length) return [];

  const chartMap = new Map<string, ChartAlignmentMetadata[]>();
  for (const chart of comparableCharts) {
    const key = buildIdentityKey(chart);
    const existing = chartMap.get(key);
    if (existing) {
      existing.push(chart);
    } else {
      chartMap.set(key, [chart]);
    }
  }

  const issues: AlignmentIssue[] = [];
  for (const insight of comparableInsights) {
    const key = buildIdentityKey(insight);
    const matches = chartMap.get(key);
    if (!matches) continue;

    const entityDescriptor = getEntityDescriptor(insight);
    const metricId = normalizeId(insight.metricId);
    const entityScopeId = normalizeId(insight.entityScopeId);
    const entityId = insight.entityId ?? null;
    const aggregationId = normalizeId(insight.aggregationId);
    const timeGranularityId = normalizeId(insight.timeGranularityId);

    for (const chart of matches) {
      const chartBlockId = normalizeId(chart.chartBlockId);
      if (chartBlockId !== normalizeId(insight.chartBlockId)) continue;

      const directional = detectDirectionalMisalignment(insight, chart);
      if (directional) {
        issues.push({
          id: buildAlignmentIssueId(
            AlignmentCategory.Direction,
            insight.assertionId,
            chartBlockId,
            metricId,
            entityScopeId,
            entityId,
            aggregationId,
            timeGranularityId,
          ),
          category: AlignmentCategory.Direction,
          insightBlockId: insight.insightBlockId,
          chartBlockId,
          assertionId: insight.assertionId,
          metricId,
          entityScopeId,
          entityId,
          aggregationId,
          timeGranularityId,
          explanation: buildDirectionalExplanation(
            metricId,
            entityDescriptor,
            directional.leftValue as DirectionalPolarity,
            directional.rightValue as DirectionalPolarity,
          ),
        });
        continue;
      }

      const rank = detectRankMisalignment(insight, chart);
      if (rank) {
        issues.push({
          id: buildAlignmentIssueId(
            AlignmentCategory.Rank,
            insight.assertionId,
            chartBlockId,
            metricId,
            entityScopeId,
            entityId,
            aggregationId,
            timeGranularityId,
          ),
          category: AlignmentCategory.Rank,
          insightBlockId: insight.insightBlockId,
          chartBlockId,
          assertionId: insight.assertionId,
          metricId,
          entityScopeId,
          entityId,
          aggregationId,
          timeGranularityId,
          explanation: buildRankExplanation(
            metricId,
            entityDescriptor,
            rank.leftValue,
            rank.rightValue,
          ),
        });
        continue;
      }

      const threshold = detectThresholdMisalignment(insight, chart);
      if (threshold) {
        issues.push({
          id: buildAlignmentIssueId(
            AlignmentCategory.Threshold,
            insight.assertionId,
            chartBlockId,
            metricId,
            entityScopeId,
            entityId,
            aggregationId,
            timeGranularityId,
          ),
          category: AlignmentCategory.Threshold,
          insightBlockId: insight.insightBlockId,
          chartBlockId,
          assertionId: insight.assertionId,
          metricId,
          entityScopeId,
          entityId,
          aggregationId,
          timeGranularityId,
          explanation: buildThresholdExplanation(
            metricId,
            entityDescriptor,
            threshold.leftValue as ThresholdPolarity,
            threshold.rightValue as ThresholdPolarity,
          ),
        });
        continue;
      }

      const stability = detectStabilityMisalignment(insight, chart);
      if (stability) {
        issues.push({
          id: buildAlignmentIssueId(
            AlignmentCategory.Stability,
            insight.assertionId,
            chartBlockId,
            metricId,
            entityScopeId,
            entityId,
            aggregationId,
            timeGranularityId,
          ),
          category: AlignmentCategory.Stability,
          insightBlockId: insight.insightBlockId,
          chartBlockId,
          assertionId: insight.assertionId,
          metricId,
          entityScopeId,
          entityId,
          aggregationId,
          timeGranularityId,
          explanation: buildStabilityExplanation(
            metricId,
            entityDescriptor,
            stability.leftValue as StabilityPolarity,
            stability.rightValue as StabilityPolarity,
          ),
        });
      }
    }
  }

  return issues;
};
