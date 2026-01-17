import type { ConsistencyContradiction } from './CrossBlockConsistencyEngine';
import type { AlignmentIssue } from './InsightChartAlignmentEngine';

let crossBlockContradictions: ConsistencyContradiction[] = [];
let insightChartAlignmentIssues: AlignmentIssue[] = [];

export const setCrossBlockContradictions = (items: ConsistencyContradiction[]) => {
  crossBlockContradictions = [...items];
};

export const setInsightChartAlignmentIssues = (items: AlignmentIssue[]) => {
  insightChartAlignmentIssues = [...items];
};

export const getCrossBlockContradictionsForAssertion = (assertionId: string) => {
  const trimmed = assertionId.trim();
  if (!trimmed) return [];
  return crossBlockContradictions.filter((item) => item.assertionIds.includes(trimmed));
};

export const getInsightChartAlignmentIssuesForAssertion = (assertionId: string) => {
  const trimmed = assertionId.trim();
  if (!trimmed) return [];
  return insightChartAlignmentIssues.filter((item) => item.assertionId === trimmed);
};
