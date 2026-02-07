import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AssertionLogicBlock,
  AssertionType,
  DirectionalPolarity,
  ThresholdPolarity,
  RankPolarity,
  DirectionalInterpretation,
  DirectionalInterpretationId,
  DirectionalProjection,
  Assertion,
} from '../../truth/assertions';
import type {
  MetricOption,
  MeasureOption,
  SegmentOption,
  TimeRangeOption,
} from '../../truth/assertionSources';
import type { AssertionDraft } from '../../canvas/textContext';
import type { AssertionEvaluationResult } from '../../Services/assertionEvaluationRegistry';
import { getCrossBlockContradictionsForAssertion } from '../../Services/integrityResultsRegistry';
import { getDerivedTableBlock } from '../../canvas/derivedTableRegistry';
import { useAssertionStore } from '../../stores/assertionStore';
import { formatBlockReferenceLabel } from '../../utils/blockDisplay';
import { splitSentences, normalizeSentenceSlice } from '../../utils/sentenceUtils';
import { useLogicViewSurfaceController } from '../Traceability/TraceabilitySurfaceController';
import './AssertionBindingPanel.css';

const resolveBlockTitleFromDom = (blockId?: string | null) => {
  if (!blockId || typeof document === 'undefined') return null;
  const node = document.querySelector<HTMLElement>(
    `.qs-block-shell[data-block-id="${blockId}"]`,
  );
  const input = node?.querySelector<HTMLInputElement>('.canvas-block-title-input');
  const title = input?.value?.trim() ?? '';
  return title || null;
};

export type AssertionBindingPayload = {
  type: AssertionType;
  metric?: MetricOption | null;
  measure?: MeasureOption | null;
  timeRange?: TimeRangeOption | null;
  segment?: SegmentOption | null;
  splitSegments?: SegmentOption[];
  polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
  thresholdValue?: number;
  rankValue?: number;
  interpretation?: DirectionalInterpretation;
  projection?: DirectionalProjection;
  logicBlocks: AssertionLogicBlock[];
  narrativeUpdate?: {
    mode: 'accept' | 'edit' | 'dismiss';
    proposedText: string;
    text?: string;
  };
};

interface AssertionBindingPanelProps {
  open: boolean;
  metrics: MetricOption[];
  measures: MeasureOption[];
  timeRanges: TimeRangeOption[];
  segments: SegmentOption[];
  assertionDraft: AssertionDraft | null;
  boundAssertion?: Assertion | null;
  evaluation?: AssertionEvaluationResult | null;
  onPreviewDirectional?: (payload: {
    type: AssertionType;
    measure: MeasureOption;
    timeRange?: TimeRangeOption | null;
    segment?: SegmentOption | null;
    polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
    interpretation?: DirectionalInterpretation;
    statement: string;
  }) => {
    status: 'ready' | 'insufficient_data';
    summary: string;
    detail?: string;
  } | null;
  onPreviewEvaluation?: (payload: {
    type: AssertionType;
    metric?: MetricOption | null;
    measure?: MeasureOption | null;
    timeRange?: TimeRangeOption | null;
    segment?: SegmentOption | null;
    polarity?: DirectionalPolarity | ThresholdPolarity | RankPolarity;
    thresholdValue?: number;
    rankValue?: number;
    interpretation?: DirectionalInterpretation;
    projection?: DirectionalProjection;
    statement: string;
    assertionId?: string | null;
  }) => AssertionEvaluationResult | null;
  readOnly?: boolean;
  onRequestEdit?: () => void;
  onUpdateDraft?: (update: Partial<AssertionDraft>) => void;
  onCancel: () => void;
  onConfirm: (payload: AssertionBindingPayload) => void;
  sentenceRebindWarning?: {
    message: string;
    onLocate?: () => void;
  };
}

const ASSERTION_TYPES: Array<{ id: AssertionType; label: string }> = [
  { id: 'directional', label: 'Directional' },
  { id: 'threshold', label: 'Threshold' },
  { id: 'rank', label: 'Rank' },
];

const UNSUPPORTED_TYPES = ['causal', 'forecast', 'stability'];

const INTERPRETATION_OPTIONS: DirectionalInterpretation[] = [
  { id: 'start_end', label: 'Start to end' },
  { id: 'average_trend', label: 'Average trend' },
  { id: 'peak_end', label: 'Peak to end' },
];

type IntentSuggestionState = 'use' | 'applied' | 'hidden';

type ResolutionProposal = {
  id: string;
  title: string;
  summary: string;
  changes: string[];
  apply: () => void;
};

const buildLogicBlocks = (input: {
  type: AssertionType;
  metricLabel?: string;
  measureLabel?: string;
  sourceLabel?: string;
  timeRange?: TimeRangeOption | null;
  segment?: SegmentOption | null;
  hasSegmentOptions?: boolean;
  polarity?: string;
  thresholdValue?: number;
  rankValue?: number;
  interpretation?: DirectionalInterpretation;
  projection?: DirectionalProjection;
}): AssertionLogicBlock[] => {
  const label = input.type === 'directional' ? 'Measure' : 'Metric';
  const value =
    input.type === 'directional'
      ? input.measureLabel ?? input.metricLabel ?? 'Measure'
      : input.metricLabel ?? input.measureLabel ?? 'Metric';
  const blocks: AssertionLogicBlock[] = [
    { id: 'assertion-type', label: 'Assertion type', value: input.type },
    { id: 'metric', label, value },
  ];
  if (input.sourceLabel) {
    blocks.push({ id: 'metric-source', label: 'Source', value: input.sourceLabel });
  }
  if (input.segment) {
    blocks.push({ id: 'scope-segment', label: 'Scope', value: input.segment.label });
  } else if (input.hasSegmentOptions) {
    blocks.push({ id: 'scope-segment', label: 'Scope', value: 'All entities' });
  }
  if (input.timeRange) {
    blocks.push({ id: 'scope-time', label: 'Time range', value: input.timeRange.label });
  }
  if (input.type === 'directional') {
    if (input.polarity) {
      blocks.push({ id: 'polarity', label: 'Direction', value: input.polarity });
    }
    if (input.interpretation) {
      blocks.push({
        id: 'interpretation',
        label: 'Interpretation',
        value: input.interpretation.label,
      });
    }
    if (input.projection?.kind === 'wide') {
      const labels =
        input.projection.timeSlices?.map((slice) => slice.label).join(', ') ?? '';
      if (labels) {
        blocks.push({
          id: 'projection',
          label: 'Projection',
          value: `Time series (${labels})`,
        });
      }
    }
    if (input.projection?.kind === 'time_column') {
      blocks.push({
        id: 'projection',
        label: 'Projection',
        value: 'Time series (time column)',
      });
    }
  }
  if (input.type === 'threshold') {
    if (input.polarity) {
      blocks.push({ id: 'threshold-polarity', label: 'Threshold', value: input.polarity });
    }
    if (Number.isFinite(input.thresholdValue)) {
      blocks.push({
        id: 'threshold-value',
        label: 'Value',
        value: String(input.thresholdValue),
      });
    }
  }
  if (input.type === 'rank') {
    if (input.polarity) {
      blocks.push({ id: 'rank-polarity', label: 'Rank', value: input.polarity });
    }
    if (Number.isFinite(input.rankValue)) {
      blocks.push({
        id: 'rank-value',
        label: 'Position',
        value: String(input.rankValue),
      });
    }
  }
  return blocks;
};

const normalizeForMatch = (value?: string) => value?.toLowerCase().trim() ?? '';

const resolveSuggestionState = (
  currentValue?: string,
  suggestedValue?: string | null,
): IntentSuggestionState => {
  if (!suggestedValue) return 'hidden';
  if (!currentValue) return 'use';
  return currentValue === suggestedValue ? 'applied' : 'hidden';
};

const inferAssertionType = (text?: string): AssertionType | '' => {
  const normalized = normalizeForMatch(text);
  if (!normalized) return '';
  if (/\b(increased|increase|grew|rose|rise|up|higher|improved|gain)\b/.test(normalized)) {
    return 'directional';
  }
  if (/\b(declined|decline|declines|decreased|fell|down|lower|drop)\b/.test(normalized)) {
    return 'directional';
  }
  if (/\b(stable|stability|flat|unchanged|steady)\b/.test(normalized)) {
    return 'directional';
  }
  if (/\b(exceeded|above|over)\b/.test(normalized)) {
    return 'threshold';
  }
  if (/\b(below|under|less)\b/.test(normalized)) {
    return 'threshold';
  }
  if (/\b(top|bottom|highest|lowest)\b/.test(normalized)) {
    return 'rank';
  }
  return '';
};

const inferPolarity = (text: string | undefined, type: AssertionType | '') => {
  const normalized = normalizeForMatch(text);
  if (!type || !normalized) return '';
  if (type === 'directional') {
    if (/\b(declined|decline|declines|decreased|fell|down|lower|drop)\b/.test(normalized)) return 'decrease';
    if (/\b(increased|increase|grew|rose|rise|up|higher|improved|gain)\b/.test(normalized)) return 'increase';
    if (/\b(stable|stability|flat|unchanged|steady)\b/.test(normalized)) return 'stable';
  }
  if (type === 'threshold') {
    if (/\b(below|under|less)\b/.test(normalized)) return 'below';
    if (/\b(exceeded|above|over)\b/.test(normalized)) return 'above';
  }
  if (type === 'rank') {
    if (/\b(bottom|lowest)\b/.test(normalized)) return 'bottom';
    if (/\b(top|highest)\b/.test(normalized)) return 'top';
  }
  return '';
};

const inferMetricFromText = (
  text: string | undefined,
  metrics: MetricOption[],
): MetricOption | null => {
  if (!text || !metrics.length) return null;
  const normalized = normalizeForMatch(text);

  return (
    metrics.find((metric) => {
      const label = normalizeForMatch(metric.label);
      const column = normalizeForMatch(metric.columnName);
      return (
        (label && normalized.includes(label)) ||
        (column && normalized.includes(column))
      );
    }) ?? null
  );
};

const inferMeasureFromText = (
  text: string | undefined,
  measures: MeasureOption[],
): MeasureOption | null => {
  if (!text || !measures.length) return null;
  const normalized = normalizeForMatch(text);
  return (
    measures.find((measure) => {
      const label = normalizeForMatch(measure.label);
      return label && normalized.includes(label);
    }) ?? null
  );
};

const inferSegmentFromText = (
  text: string | undefined,
  options: SegmentOption[],
): SegmentOption | null => {
  if (!text || !options.length) return null;
  const normalized = normalizeForMatch(text);
  return (
    options.find((option) => {
      const value = normalizeForMatch(option.value);
      const label = normalizeForMatch(option.label);
      const columnName = normalizeForMatch(option.columnName);
      return (
        (value && normalized.includes(value)) ||
        (label && normalized.includes(label)) ||
        (columnName && normalized.includes(columnName))
      );
    }) ?? null
  );
};

const inferTimeRangeFromText = (
  text: string | undefined,
  options: TimeRangeOption[],
): TimeRangeOption | null => {
  if (!text || !options.length) return null;
  const normalized = normalizeForMatch(text);
  const quarterMatch = normalized.match(/\bq([1-4])\b/);
  if (quarterMatch) {
    const quarterText = `q${quarterMatch[1]}`;
    const match = options.find(
      (option) =>
        normalizeForMatch(option.label).includes(quarterText) ||
        normalizeForMatch(option.columnName).includes(quarterText),
    );
    if (match) return match;
  }
  const columnMatch = options.find((option) =>
    normalizeForMatch(option.columnName)
      ? normalized.includes(normalizeForMatch(option.columnName))
      : false,
  );
  if (columnMatch) return columnMatch;
  const yearMatches = normalized.match(/\b20\d{2}\b/g);
  if (yearMatches) {
    const match = options.find((option) =>
      yearMatches.some((year) => normalizeForMatch(option.label).includes(year)),
    );
    if (match) return match;
  }
  return null;
};

const inferInterpretationFromText = (
  text: string | undefined,
): DirectionalInterpretationId | null => {
  const normalized = normalizeForMatch(text);
  if (!normalized) return null;
  if (/\b(peak|max|highest|record)\b/.test(normalized)) return 'peak_end';
  if (/\b(average|avg|trend|trended)\b/.test(normalized)) return 'average_trend';
  if (/\b(start|end|from|to|over|through)\b/.test(normalized)) return 'start_end';
  return null;
};

const parseNumericCandidate = (raw: string): number | null => {
  if (!raw) return null;
  let normalized = raw.trim();
  if (!normalized) return null;
  const isPercent = normalized.endsWith('%');
  if (isPercent) normalized = normalized.slice(0, -1);
  normalized = normalized.replace(/,/g, '');
  normalized = normalized.replace(/^\$/, '');
  if (normalized.startsWith('(') && normalized.endsWith(')')) {
    normalized = `-${normalized.slice(1, -1)}`;
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return isPercent ? parsed / 100 : parsed;
};

const extractFirstNumeric = (text?: string | null) => {
  if (!text) return null;
  const match = text.match(/([-+]?[\d,.]+%?)/);
  if (!match) return null;
  return parseNumericCandidate(match[1]);
};

const inferThresholdValueFromText = (text: string | undefined) => {
  if (!text) return null;
  const match = text.match(/([-+]?[\d,.]+%?)/);
  if (!match) return null;
  return parseNumericCandidate(match[1]);
};

const inferRankValueFromText = (text: string | undefined) => {
  if (!text) return null;
  const normalized = text.toLowerCase();
  const match = normalized.match(/\b(top|bottom)\s+(\d+)(?:st|nd|rd|th)?\b/);
  if (match) {
    const parsed = Number(match[2]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  const numberMatch = normalized.match(/\b(\d+)(?:st|nd|rd|th)?\b/);
  if (numberMatch) {
    const parsed = Number(numberMatch[1]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const scoreTextMatch = (text: string, candidate?: string | null) => {
  if (!candidate) return 0;
  const normalizedText = normalizeForMatch(text);
  const normalizedCandidate = normalizeForMatch(candidate);
  if (!normalizedText || !normalizedCandidate) return 0;
  if (normalizedText.includes(normalizedCandidate)) {
    return normalizedCandidate.length + 10;
  }
  return 0;
};

const pickPreferredMeasure = (
  text: string,
  measures: MeasureOption[],
  timeRanges: TimeRangeOption[],
  segments: SegmentOption[],
) => {
  if (!measures.length) return null;
  const globalSegmentMatches = matchSegmentsFromText(text, segments);
  let best: { option: MeasureOption; score: number } | null = null;
  measures.forEach((option) => {
    const sourceSegments = segments.filter(
      (segment) => segment.sourceBlockId === option.sourceBlockId,
    );
    const hasEntityMatch = matchSegmentsFromText(text, sourceSegments).length > 0;
    const missingEntityPenalty =
      globalSegmentMatches.length > 0 && sourceSegments.length === 0 ? -6 : 0;
    const score =
      scoreTextMatch(text, option.label) +
      (option.sourceKind === 'derived_table' ? 4 : 0) +
      (option.projectionKind === 'wide' && (option.timeSlices?.length ?? 0) >= 2 ? 2 : 0) +
      (option.projectionKind === 'time_column' &&
      timeRanges.some((range) => range.sourceBlockId === option.sourceBlockId)
        ? 1
        : 0) +
      (hasEntityMatch ? 6 : 0) +
      missingEntityPenalty;
    if (score <= 0) return;
    if (!best || score > best.score) {
      best = { option, score };
    }
  });
  if (best) return best.option;
  const timeReady = measures.filter((option) => {
    if (option.projectionKind === 'wide') {
      return (option.timeSlices?.length ?? 0) >= 2;
    }
    return timeRanges.some((range) => range.sourceBlockId === option.sourceBlockId);
  });
  const derivedPreferred =
    timeReady.find((option) => option.sourceKind === 'derived_table') ??
    measures.find((option) => option.sourceKind === 'derived_table');
  return derivedPreferred ?? timeReady[0] ?? measures[0];
};

const pickPreferredMetric = (
  text: string,
  metrics: MetricOption[],
  segments: SegmentOption[],
) => {
  if (!metrics.length) return null;
  const globalSegmentMatches = matchSegmentsFromText(text, segments);
  let best: { option: MetricOption; score: number } | null = null;
  metrics.forEach((option) => {
    const sourceSegments = segments.filter(
      (segment) => segment.sourceBlockId === option.sourceBlockId,
    );
    const hasEntityMatch = matchSegmentsFromText(text, sourceSegments).length > 0;
    const missingEntityPenalty =
      globalSegmentMatches.length > 0 && sourceSegments.length === 0 ? -6 : 0;
    const score =
      scoreTextMatch(text, option.label) +
      scoreTextMatch(text, option.columnName) +
      (option.sourceKind === 'derived_table' ? 4 : 0) +
      (hasEntityMatch ? 6 : 0) +
      missingEntityPenalty;
    if (score <= 0) return;
    if (!best || score > best.score) {
      best = { option, score };
    }
  });
  if (best) return best.option;
  return (
    metrics.find((option) => option.sourceKind === 'derived_table') ?? metrics[0]
  );
};

const pickPreferredSegment = (text: string, segments: SegmentOption[]) => {
  if (!segments.length) return null;
  let best: { option: SegmentOption; score: number } | null = null;
  segments.forEach((option) => {
    const score =
      scoreTextMatch(text, option.value) +
      scoreTextMatch(text, option.label) +
      scoreTextMatch(text, option.columnName);
    if (score <= 0) return;
    if (!best || score > best.score) {
      best = { option, score };
    }
  });
  return best?.option ?? null;
};

const pickPreferredTimeRange = (text: string, ranges: TimeRangeOption[]) => {
  if (!ranges.length) return null;
  const inferred = inferTimeRangeFromText(text, ranges);
  if (inferred) return inferred;
  const sorted = [...ranges].sort((a, b) => {
    const aTime = Date.parse(a.end);
    const bTime = Date.parse(b.end);
    if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
      return bTime - aTime;
    }
    return a.label.localeCompare(b.label);
  });
  return sorted[0] ?? null;
};

const matchSegmentsFromText = (text: string, segments: SegmentOption[]) => {
  if (!text || !segments.length) return [];
  const normalizedText = normalizeForMatch(text);
  const matches = segments.filter((segment) => {
    const value = normalizeForMatch(segment.value);
    const label = normalizeForMatch(segment.label);
    const column = normalizeForMatch(segment.columnName);
    return (
      (value && normalizedText.includes(value)) ||
      (label && normalizedText.includes(label)) ||
      (column && normalizedText.includes(column))
    );
  });
  const unique = new Map(matches.map((segment) => [segment.id, segment]));
  return Array.from(unique.values());
};

const scoreSentenceForAssertion = (text: string) => {
  const normalized = normalizeForMatch(text);
  if (!normalized) return 0;
  const keywords = [
    'increase',
    'increased',
    'decrease',
    'decreased',
    'stable',
    'above',
    'below',
    'over',
    'under',
    'top',
    'bottom',
    'highest',
    'lowest',
  ];
  let score = 0;
  keywords.forEach((keyword) => {
    if (normalized.includes(keyword)) score += 2;
  });
  if (/\d/.test(normalized)) score += 1;
  return score;
};
const formatMeasureOptionLabel = (measure: MeasureOption) =>
  `${measure.label} | ${measure.sourceLabel}`;

const resolveIntentAction = (
  state: IntentSuggestionState,
  onUse: () => void,
) => {
  if (state === 'hidden') return null;
  if (state === 'applied') {
    return <span className="assertion-binding-panel__intent-applied">Applied</span>;
  }
  return (
    <button
      type="button"
      className="assertion-binding-panel__intent-action"
      onClick={onUse}
    >
      Use
    </button>
  );
};

const formatSentenceChoiceLabel = (index: number) => {
  if (index === 0) return 'Use first sentence';
  if (index === 1) return 'Use second sentence';
  if (index === 2) return 'Use third sentence';
  return `Use sentence ${index + 1}`;
};

const ensureSentence = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

const stripSchemaPrefix = (value?: string) => {
  if (!value) return '';
  return value.replace(/^\s*(product|entity|segment)\s*:\s*/i, '').trim();
};

const buildNarrativeUpdateText = (input: {
  type: AssertionType;
  polarity?: string;
  measureLabel?: string;
  metricLabel?: string;
  segmentLabel?: string;
  timeRangeLabel?: string;
  interpretation?: DirectionalInterpretation | null;
  thresholdValue?: number;
  rankValue?: number;
}) => {
  const subjectParts = [];
  const segmentLabel = stripSchemaPrefix(input.segmentLabel);
  const measureLabel = stripSchemaPrefix(input.measureLabel);
  const metricLabel = stripSchemaPrefix(input.metricLabel);
  if (segmentLabel) subjectParts.push(segmentLabel);
  if (measureLabel || metricLabel) {
    subjectParts.push(measureLabel || metricLabel || 'Metric');
  }
  const subject = subjectParts.join(' ').trim() || 'The metric';
  const timeRangeLabel = stripSchemaPrefix(input.timeRangeLabel);
  const timeLabel = timeRangeLabel ? `in ${timeRangeLabel}` : '';
  if (input.type === 'directional') {
    const polarity = input.polarity as DirectionalPolarity | undefined;
    if (!polarity) return '';
    const verb =
      polarity === 'increase'
        ? 'increased'
        : polarity === 'decrease'
          ? 'decreased'
          : 'remained broadly stable';
    let interpretation = '';
    if (input.interpretation?.id === 'peak_end') {
      interpretation = 'from peak to end';
    } else if (input.interpretation?.id === 'average_trend') {
      interpretation = 'on average over the period';
    } else if (input.interpretation?.id === 'start_end') {
      interpretation = 'from start to end';
    }
    const suffix = [interpretation, timeLabel].filter(Boolean).join(' ');
    const sentence = `${subject} ${verb}${suffix ? ` ${suffix}` : ' over the period'}`;
    return ensureSentence(sentence);
  }
  if (input.type === 'threshold') {
    const polarity = input.polarity as ThresholdPolarity | undefined;
    if (!polarity) return '';
    const value =
      Number.isFinite(input.thresholdValue) ? `${input.thresholdValue}` : 'the threshold';
    const sentence = `${subject} stayed ${polarity} ${value}${timeLabel ? ` ${timeLabel}` : ''}`;
    return ensureSentence(sentence);
  }
  if (input.type === 'rank') {
    const polarity = input.polarity as RankPolarity | undefined;
    if (!polarity) return '';
    const value = Number.isFinite(input.rankValue) ? `${input.rankValue}` : '';
    const rangeLabel = value ? `${polarity} ${value}` : `${polarity} group`;
    const sentence = `${subject} ranked in the ${rangeLabel}${timeLabel ? ` ${timeLabel}` : ''}`;
    return ensureSentence(sentence);
  }
  return '';
};

export const AssertionBindingPanel: React.FC<AssertionBindingPanelProps> = ({
  open,
  metrics,
  measures,
  timeRanges,
  segments,
  assertionDraft,
  boundAssertion = null,
  evaluation = null,
  onPreviewDirectional,
  onPreviewEvaluation,
  readOnly = false,
  onRequestEdit,
  onUpdateDraft,
  onCancel,
  onConfirm,
  sentenceRebindWarning,
}) => {
  const [assertionType, setAssertionType] = useState<AssertionType | ''>('');
  const [metricId, setMetricId] = useState('');
  const [measureId, setMeasureId] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [timeRangeId, setTimeRangeId] = useState('');
  const [polarity, setPolarity] = useState('');
  const [thresholdValue, setThresholdValue] = useState('');
  const [rankValue, setRankValue] = useState('');
  const [interpretationId, setInterpretationId] = useState<DirectionalInterpretationId | ''>('');
  const [draftEditMode, setDraftEditMode] = useState(false);
  const [activeResolutionId, setActiveResolutionId] = useState<string | null>(null);
  const [narrativeUpdateMode, setNarrativeUpdateMode] = useState<'accept' | 'edit' | 'dismiss'>('accept');
  const [narrativeProposalText, setNarrativeProposalText] = useState('');
  const [narrativeDraftText, setNarrativeDraftText] = useState('');
  const autoApplyKeyRef = useRef<string>('');
  const autoSentenceKeyRef = useRef<string>('');
  const autoResolutionAppliedRef = useRef<string>('');
  const autoMultiEntityNarrativeRef = useRef<string>('');
  const narrativeResolutionRef = useRef<{ polarity: string; type: AssertionType | '' } | null>(null);
  const narrativeRef = useRef<HTMLDivElement | null>(null);
  const upsertEvaluationResults = useAssertionStore((state) => state.upsertEvaluationResults);
  const { openLogicView, closeLogicView, activeModel } = useLogicViewSurfaceController();
  const draftText = assertionDraft?.selectedText ?? '';
  const boundText = boundAssertion?.statement ?? '';
  const hasBoundAssertion = Boolean(boundAssertion);
  const hasDraft = Boolean(assertionDraft) && !hasBoundAssertion;
  const hasSelectedSentence = Boolean((boundText || draftText)?.trim());
  const statementText = hasDraft ? draftText : boundText;
  const isReadOnly = hasBoundAssertion && readOnly;
  const sentencePreviewText = hasDraft
    ? draftText
    : hasBoundAssertion
      ? boundText
    : 'Selected sentence will appear here once captured.';
  const draftBlockId = assertionDraft?.textBlockId ?? '';
  const draftNodeId = assertionDraft?.anchorNodeId ?? '';
  const sentenceChoices = useMemo(() => {
    if (!hasDraft || !draftText) return [];
    return splitSentences(draftText).map((slice) => normalizeSentenceSlice(slice));
  }, [draftText, hasDraft]);
  const hasMultipleSentences = hasDraft && sentenceChoices.length > 1;

  const handleSentenceChoice = useCallback(
    (choice: { text: string; start: number; end: number }) => {
      if (!assertionDraft || !onUpdateDraft) return;
      onUpdateDraft({
        selectedText: choice.text,
        fromOffset: assertionDraft.fromOffset + choice.start,
        toOffset: assertionDraft.fromOffset + choice.end,
      });
    },
    [assertionDraft, onUpdateDraft],
  );

  useEffect(() => {
    if (!open || !hasDraft || !hasMultipleSentences || !onUpdateDraft) return;
    if (draftEditMode) return;
    const key = `${draftBlockId}:${draftNodeId}:${draftText}`;
    if (autoSentenceKeyRef.current === key) return;
    const scored = sentenceChoices
      .map((choice, index) => ({
        choice,
        index,
        score: scoreSentenceForAssertion(choice.text),
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index);
    const best = scored[0]?.choice;
    if (!best) return;
    autoSentenceKeyRef.current = key;
    handleSentenceChoice(best);
  }, [
    autoSentenceKeyRef,
    draftBlockId,
    draftEditMode,
    draftNodeId,
    draftText,
    handleSentenceChoice,
    hasDraft,
    hasMultipleSentences,
    onUpdateDraft,
    open,
    sentenceChoices,
  ]);

  const handleAssertionTypeChange = (nextType: AssertionType) => {
    setAssertionType(nextType);
    if (nextType === 'directional') {
      setMetricId('');
    } else {
      setMeasureId('');
    }
    setInterpretationId('');
    setPolarity('');
    setThresholdValue('');
    setRankValue('');
  };

  useEffect(() => {
    if (!open || !hasDraft || !draftBlockId) return;
    setAssertionType('');
    setMetricId('');
    setMeasureId('');
    setSegmentId('');
    setTimeRangeId('');
    setPolarity('');
    setThresholdValue('');
    setRankValue('');
    setInterpretationId('');
    setDraftEditMode(false);
    setActiveResolutionId(null);
    setNarrativeProposalText('');
    setNarrativeDraftText('');
    setNarrativeUpdateMode('accept');
    autoApplyKeyRef.current = '';
    autoResolutionAppliedRef.current = '';
    narrativeResolutionRef.current = null;
  }, [open, hasDraft, draftBlockId, draftNodeId]);

  useEffect(() => {
    if (!open || !hasBoundAssertion || !boundAssertion) return;
    setAssertionType(boundAssertion.type);
    if (boundAssertion.type === 'directional') {
      setMeasureId(boundAssertion.metricId ?? '');
      setMetricId('');
    } else {
      setMetricId(boundAssertion.metricId ?? '');
      setMeasureId('');
    }
    setSegmentId(boundAssertion.scope.segmentId ?? '');
    setTimeRangeId(boundAssertion.scope.timeRangeId ?? '');
    setPolarity(boundAssertion.polarity ?? '');
    setInterpretationId(boundAssertion.interpretation?.id ?? '');
    setThresholdValue(
      Number.isFinite(boundAssertion.thresholdValue)
        ? String(boundAssertion.thresholdValue)
        : '',
    );
    setRankValue(
      Number.isFinite(boundAssertion.rankValue)
        ? String(boundAssertion.rankValue)
        : '',
    );
    setNarrativeProposalText('');
    setNarrativeDraftText('');
    setNarrativeUpdateMode('accept');
    narrativeResolutionRef.current = null;
  }, [boundAssertion, hasBoundAssertion, open]);

  useEffect(() => {
    if (!open) return;
    setActiveResolutionId(null);
    autoResolutionAppliedRef.current = '';
  }, [boundAssertion?.id, open]);

  const metricOptions = useMemo(() => {
    if (!boundAssertion) return metrics;
    if (metrics.some((metric) => metric.id === boundAssertion.metricId)) {
      return metrics;
    }
    if (boundAssertion.type === 'directional') return metrics;
    const fallback: MetricOption = {
      id: boundAssertion.metricId ?? 'metric:unknown',
      label: boundAssertion.metricLabel || 'Unknown metric',
      sourceKind: 'derived_table',
      sourceBlockId: boundAssertion.textBlockId ?? 'unknown',
      sourceTableIds: [],
      columnName: boundAssertion.metricLabel || 'Metric',
    };
    return [...metrics, fallback];
  }, [boundAssertion, metrics]);

  const measureOptions = useMemo(() => {
    if (!boundAssertion) return measures;
    if (measures.some((measure) => measure.id === boundAssertion.metricId)) {
      return measures;
    }
    if (boundAssertion.type !== 'directional') return measures;
    const fallback: MeasureOption = {
      id: boundAssertion.metricId ?? 'measure:unknown',
      label: boundAssertion.metricLabel || 'Unknown measure',
      sourceKind: 'derived_table',
      sourceBlockId: boundAssertion.textBlockId ?? 'unknown',
      sourceTableIds: boundAssertion.sourceTableIds ?? [],
      sourceLabel: 'Unknown source',
      projectionKind: boundAssertion.projection?.kind ?? 'time_column',
      timeSlices: boundAssertion.projection?.timeSlices ?? [],
      timeColumnName: boundAssertion.projection?.timeColumnName,
      timeColumnId: boundAssertion.projection?.timeColumnId,
    };
    return [...measures, fallback];
  }, [boundAssertion, measures]);

  const selectedMetric = useMemo(
    () => metricOptions.find((item) => item.id === metricId) ?? null,
    [metricId, metricOptions],
  );

  const selectedMeasure = useMemo(
    () => measureOptions.find((item) => item.id === measureId) ?? null,
    [measureId, measureOptions],
  );

  const matchedSegments = useMemo(() => {
    if (!statementText) return [];
    const sourceId =
      selectedMeasure?.sourceBlockId ?? selectedMetric?.sourceBlockId ?? null;
    const pool = sourceId
      ? segments.filter((segment) => segment.sourceBlockId === sourceId)
      : segments;
    return matchSegmentsFromText(statementText, pool);
  }, [segments, selectedMeasure?.sourceBlockId, selectedMetric?.sourceBlockId, statementText]);
  const hasMultipleEntities = matchedSegments.length > 1;

  const activeSourceBlockId =
    (assertionType === 'directional'
      ? selectedMeasure?.sourceBlockId
      : selectedMetric?.sourceBlockId) ?? null;

  const scopedSegments = useMemo(() => {
    if (!activeSourceBlockId) return [];
    return segments.filter((segment) => segment.sourceBlockId === activeSourceBlockId);
  }, [activeSourceBlockId, segments]);

  const scopedTimeRanges = useMemo(() => {
    if (!activeSourceBlockId) return [];
    return timeRanges.filter((range) => range.sourceBlockId === activeSourceBlockId);
  }, [activeSourceBlockId, timeRanges]);

  const selectedSegment = useMemo(
    () => scopedSegments.find((item) => item.id === segmentId) ?? null,
    [segmentId, scopedSegments],
  );

  const selectedTimeRange = useMemo(
    () => scopedTimeRanges.find((item) => item.id === timeRangeId) ?? null,
    [scopedTimeRanges, timeRangeId],
  );

  const segmentOptions = useMemo(() => {
    if (!boundAssertion?.scope.segmentId) return scopedSegments;
    if (scopedSegments.some((segment) => segment.id === boundAssertion.scope.segmentId)) {
      return scopedSegments;
    }
    const fallback: SegmentOption = {
      id: boundAssertion.scope.segmentId,
      label: boundAssertion.scope.segmentLabel ?? 'Segment',
      sourceBlockId: boundAssertion.textBlockId ?? 'unknown',
      sourceTableIds: [],
      columnName: boundAssertion.scope.segmentLabel ?? 'Segment',
      value: boundAssertion.scope.segmentLabel ?? 'Segment',
    };
    return [...scopedSegments, fallback];
  }, [boundAssertion, scopedSegments]);

  const timeRangeOptions = useMemo(() => {
    if (!boundAssertion?.scope.timeRangeId) return scopedTimeRanges;
    if (scopedTimeRanges.some((range) => range.id === boundAssertion.scope.timeRangeId)) {
      return scopedTimeRanges;
    }
    const fallback: TimeRangeOption = {
      id: boundAssertion.scope.timeRangeId,
      label: boundAssertion.scope.timeRangeLabel ?? 'Time range',
      sourceBlockId: boundAssertion.textBlockId ?? 'unknown',
      sourceTableIds: [],
      columnName: boundAssertion.scope.timeRangeLabel ?? 'Time range',
      start: boundAssertion.scope.timeRangeLabel ?? 'unknown',
      end: boundAssertion.scope.timeRangeLabel ?? 'unknown',
    };
    return [...scopedTimeRanges, fallback];
  }, [boundAssertion, scopedTimeRanges]);

  const isDirectional = assertionType === 'directional';
  const hasMeasures = measureOptions.length > 0;

  const interpretationOptions = useMemo(() => {
    if (!isDirectional || !selectedMeasure) return [];
    if (
      selectedMeasure.projectionKind === 'wide' &&
      (selectedMeasure.timeSlices?.length ?? 0) >= 2
    ) {
      return INTERPRETATION_OPTIONS;
    }
    if (selectedMeasure.projectionKind === 'time_column' && scopedTimeRanges.length > 0) {
      return INTERPRETATION_OPTIONS;
    }
    return [];
  }, [isDirectional, scopedTimeRanges.length, selectedMeasure]);

  const selectedInterpretation = useMemo(
    () => interpretationOptions.find((item) => item.id === interpretationId) ?? null,
    [interpretationId, interpretationOptions],
  );

  const recommendedInterpretation = useMemo(() => {
    if (!isDirectional || !selectedMeasure) return null;
    if (
      selectedMeasure.projectionKind === 'wide' &&
      (selectedMeasure.timeSlices?.length ?? 0) === 2
    ) {
      return interpretationOptions.find((item) => item.id === 'start_end') ?? null;
    }
    return null;
  }, [interpretationOptions, isDirectional, selectedMeasure]);

  const projection = useMemo<DirectionalProjection | undefined>(() => {
    if (!isDirectional || !selectedMeasure) return undefined;
    if (selectedMeasure.projectionKind === 'wide') {
      return {
        kind: 'wide',
        timeSlices: selectedMeasure.timeSlices ?? [],
      };
    }
    return {
      kind: 'time_column',
      timeColumnName: selectedTimeRange?.columnName ?? selectedMeasure.timeColumnName,
      timeColumnId: selectedTimeRange?.columnId ?? selectedMeasure.timeColumnId,
    };
  }, [isDirectional, selectedMeasure, selectedTimeRange]);

  const applyResolutionUpdate = useCallback(
    (
      update: {
        type?: AssertionType;
        metricId?: string;
        measureId?: string;
        segmentId?: string;
        timeRangeId?: string;
        polarity?: string;
        thresholdValue?: number;
        rankValue?: number;
        interpretationId?: DirectionalInterpretationId;
      },
      options?: { source?: 'resolution' | 'manual' },
    ) => {
      if (options?.source === 'resolution') {
        narrativeResolutionRef.current = { polarity, type: assertionType };
      }
      if (update.type && update.type !== assertionType) {
        handleAssertionTypeChange(update.type);
      }
      if (typeof update.metricId === 'string') setMetricId(update.metricId);
      if (typeof update.measureId === 'string') setMeasureId(update.measureId);
      if (typeof update.segmentId === 'string') setSegmentId(update.segmentId);
      if (typeof update.timeRangeId === 'string') setTimeRangeId(update.timeRangeId);
      if (typeof update.polarity === 'string') setPolarity(update.polarity);
      if (Number.isFinite(update.thresholdValue ?? NaN)) {
        setThresholdValue(String(update.thresholdValue));
      }
      if (Number.isFinite(update.rankValue ?? NaN)) {
        setRankValue(String(update.rankValue));
      }
      if (typeof update.interpretationId === 'string') {
        setInterpretationId(update.interpretationId);
      }
    },
    [assertionType, handleAssertionTypeChange, polarity],
  );

  const parsedThreshold = Number.isFinite(Number(thresholdValue))
    ? Number(thresholdValue)
    : NaN;
  const parsedRank = Number.isFinite(Number(rankValue)) ? Number(rankValue) : NaN;

  useEffect(() => {
    const pending = narrativeResolutionRef.current;
    if (!pending) return;
    narrativeResolutionRef.current = null;
    if (!pending.polarity || !polarity || pending.polarity === polarity) return;
    const segmentLabel = selectedSegment?.label ?? matchedSegments[0]?.label;
    const proposal = buildNarrativeUpdateText({
      type: assertionType || 'directional',
      polarity,
      measureLabel: selectedMeasure?.label,
      metricLabel: selectedMetric?.label,
      segmentLabel,
      timeRangeLabel: selectedTimeRange?.label,
      interpretation: selectedInterpretation,
      thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
    });
    if (!proposal) return;
    setNarrativeProposalText(proposal);
    setNarrativeDraftText(proposal);
    setNarrativeUpdateMode('accept');
  }, [
    assertionType,
    matchedSegments,
    parsedRank,
    parsedThreshold,
    polarity,
    selectedInterpretation,
    selectedMeasure?.label,
    selectedMetric?.label,
    selectedSegment?.label,
    selectedTimeRange?.label,
  ]);

  const intentSuggestions = useMemo(() => {
    if (!hasDraft || !draftText || hasMultipleEntities || hasMultipleSentences) return null;
    const suggestedType = inferAssertionType(draftText);
    const suggestedPolarity = suggestedType
      ? inferPolarity(draftText, suggestedType)
      : '';
    const suggestedMeasure = inferMeasureFromText(draftText, measureOptions);
    const suggestedMetric = inferMetricFromText(draftText, metricOptions);
    const suggestedSegment = activeSourceBlockId
      ? inferSegmentFromText(draftText, scopedSegments)
      : null;
    const suggestedTimeRange = activeSourceBlockId
      ? inferTimeRangeFromText(draftText, scopedTimeRanges)
      : null;
    return {
      suggestedType,
      suggestedPolarity,
      suggestedMeasure,
      suggestedMetric,
      suggestedSegment,
      suggestedTimeRange,
    };
  }, [
    activeSourceBlockId,
    draftText,
    hasDraft,
    hasMultipleEntities,
    hasMultipleSentences,
    measureOptions,
    metricOptions,
    scopedSegments,
    scopedTimeRanges,
  ]);

  const allowFieldEdits = !isReadOnly && (!hasDraft || draftEditMode);
  const isReviewMode = !allowFieldEdits;

  const intentStates = useMemo(() => {
    if (!intentSuggestions) return null;
    const allowMeasureSuggestion =
      assertionType === 'directional' ||
      (assertionType === '' && intentSuggestions.suggestedType === 'directional');
    const allowMetricSuggestion =
      assertionType !== 'directional' &&
      !(assertionType === '' && intentSuggestions.suggestedType === 'directional');
    const allowPolaritySuggestion =
      !assertionType || assertionType === intentSuggestions.suggestedType;
    const allowTimeRangeSuggestion =
      !isDirectional || selectedMeasure?.projectionKind !== 'wide';

    return {
      suggestedType: resolveSuggestionState(assertionType, intentSuggestions.suggestedType),
      suggestedPolarity: allowPolaritySuggestion
        ? resolveSuggestionState(polarity, intentSuggestions.suggestedPolarity)
        : 'hidden',
      suggestedMeasure: allowMeasureSuggestion
        ? resolveSuggestionState(measureId, intentSuggestions.suggestedMeasure?.id)
        : 'hidden',
      suggestedMetric: allowMetricSuggestion
        ? resolveSuggestionState(metricId, intentSuggestions.suggestedMetric?.id)
        : 'hidden',
      suggestedSegment: resolveSuggestionState(segmentId, intentSuggestions.suggestedSegment?.id),
      suggestedTimeRange: allowTimeRangeSuggestion
        ? resolveSuggestionState(timeRangeId, intentSuggestions.suggestedTimeRange?.id)
        : 'hidden',
    };
  }, [
    assertionType,
    intentSuggestions,
    isDirectional,
    measureId,
    metricId,
    polarity,
    segmentId,
    selectedMeasure?.projectionKind,
    timeRangeId,
  ]);

  const hasVisibleIntentSuggestions = Boolean(
    allowFieldEdits &&
      intentStates &&
      Object.values(intentStates).some((state) => state !== 'hidden'),
  );

  const directionalPreview = useMemo(() => {
    if (
      !onPreviewDirectional ||
      !isDirectional ||
      !selectedMeasure ||
      !selectedInterpretation ||
      !polarity ||
      hasMultipleSentences ||
      !statementText?.trim()
    ) {
      return null;
    }
    return onPreviewDirectional({
      type: assertionType,
      measure: selectedMeasure,
      timeRange: selectedTimeRange,
      segment: selectedSegment,
      polarity: polarity || undefined,
      interpretation: selectedInterpretation,
      statement: statementText,
    });
  }, [
    assertionType,
    hasMultipleSentences,
    isDirectional,
    onPreviewDirectional,
    polarity,
    selectedInterpretation,
    selectedMeasure,
    selectedSegment,
    selectedTimeRange,
    statementText,
  ]);

  useEffect(() => {
    if (!activeSourceBlockId) return;
    if (segmentId && !scopedSegments.some((segment) => segment.id === segmentId)) {
      setSegmentId('');
    }
    if (timeRangeId && !scopedTimeRanges.some((range) => range.id === timeRangeId)) {
      setTimeRangeId('');
    }
  }, [
    activeSourceBlockId,
    scopedSegments,
    scopedTimeRanges,
    segmentId,
    timeRangeId,
  ]);

  const autoProposal = useMemo(() => {
    if (!hasDraft || !statementText?.trim()) return null;
    const text = statementText;
    const hasRankCue = /\b(top|bottom|highest|lowest)\b/i.test(text);
    const hasThresholdCue = /\b(above|below|over|under|at least|at most|>=|<=)\b/i.test(text);
    let proposedType: AssertionType | '' = inferAssertionType(text);
    if (!proposedType) {
      if (hasRankCue) proposedType = 'rank';
      else if (hasThresholdCue) proposedType = 'threshold';
    }
    if (!proposedType) {
      proposedType = measureOptions.length > 0 ? 'directional' : metricOptions.length > 0 ? 'threshold' : '';
    }
    if (!proposedType) return null;

    if (proposedType === 'directional') {
      const measure = pickPreferredMeasure(text, measureOptions, timeRanges, segments);
      if (!measure) return null;
      const sourceSegments = segments.filter(
        (segment) => segment.sourceBlockId === measure.sourceBlockId,
      );
      const sourceTimeRanges = timeRanges.filter(
        (range) => range.sourceBlockId === measure.sourceBlockId,
      );
      const segment = pickPreferredSegment(text, sourceSegments);
      const timeRange =
        measure.projectionKind === 'wide' ? null : pickPreferredTimeRange(text, sourceTimeRanges);
      const inferredInterpretation =
        inferInterpretationFromText(text) ??
        (measure.projectionKind === 'wide' && (measure.timeSlices?.length ?? 0) === 2
          ? 'start_end'
          : null) ??
        'start_end';
      const interpretation =
        INTERPRETATION_OPTIONS.find((option) => option.id === inferredInterpretation) ??
        INTERPRETATION_OPTIONS[0];
      let proposedPolarity =
        (inferPolarity(text, proposedType) as DirectionalPolarity | '') || '';
      if (!proposedPolarity && onPreviewEvaluation && interpretation) {
        const candidates: DirectionalPolarity[] = ['increase', 'decrease', 'stable'];
        for (const candidate of candidates) {
          const preview = onPreviewEvaluation({
            type: proposedType,
            measure,
            timeRange,
            segment,
            polarity: candidate,
            interpretation,
            projection:
              measure.projectionKind === 'wide'
                ? { kind: 'wide', timeSlices: measure.timeSlices ?? [] }
                : {
                    kind: 'time_column',
                    timeColumnName: timeRange?.columnName ?? measure.timeColumnName,
                    timeColumnId: timeRange?.columnId ?? measure.timeColumnId,
                  },
            statement: text,
          });
          if (preview?.status === 'valid') {
            proposedPolarity = candidate;
            break;
          }
        }
      }
      if (!proposedPolarity) proposedPolarity = 'increase';
      return {
        type: proposedType,
        measure,
        segment,
        timeRange,
        polarity: proposedPolarity,
        interpretation,
      };
    }

    const metric = pickPreferredMetric(text, metricOptions, segments);
    if (!metric) return null;
    const sourceSegments = segments.filter(
      (segment) => segment.sourceBlockId === metric.sourceBlockId,
    );
    const sourceTimeRanges = timeRanges.filter(
      (range) => range.sourceBlockId === metric.sourceBlockId,
    );
    const segment = pickPreferredSegment(text, sourceSegments);
    const timeRange = pickPreferredTimeRange(text, sourceTimeRanges);
    let proposedPolarity =
      (inferPolarity(text, proposedType) as ThresholdPolarity | RankPolarity | '') || '';
    if (!proposedPolarity) {
      proposedPolarity = proposedType === 'rank' ? 'top' : 'above';
    }
    let threshold = proposedType === 'threshold' ? inferThresholdValueFromText(text) : null;
    if (proposedType === 'threshold' && threshold === null && onPreviewEvaluation) {
      const preview = onPreviewEvaluation({
        type: proposedType,
        metric,
        timeRange,
        segment,
        polarity: proposedPolarity as ThresholdPolarity,
        thresholdValue: 0,
        statement: text,
      });
      threshold = extractFirstNumeric(preview?.actual ?? '') ?? null;
    }
    if (proposedType === 'threshold' && threshold === null) {
      threshold = 0;
    }
    let rank = proposedType === 'rank' ? inferRankValueFromText(text) : null;
    if (proposedType === 'rank' && rank === null) {
      rank = 1;
    }
    return {
      type: proposedType,
      metric,
      segment,
      timeRange,
      polarity: proposedPolarity,
      thresholdValue: threshold ?? undefined,
      rankValue: rank ?? undefined,
    };
  }, [
    hasDraft,
    measureOptions,
    metricOptions,
    onPreviewEvaluation,
    segments,
    statementText,
    timeRanges,
  ]);

  useEffect(() => {
    if (!open || !hasDraft || !autoProposal) return;
    if (draftEditMode) return;
    const proposalKey = [
      draftBlockId,
      draftNodeId,
      autoProposal.type,
      autoProposal.measure?.id ?? '',
      autoProposal.metric?.id ?? '',
      autoProposal.segment?.id ?? '',
      autoProposal.timeRange?.id ?? '',
      autoProposal.polarity ?? '',
      autoProposal.interpretation?.id ?? '',
      autoProposal.thresholdValue ?? '',
      autoProposal.rankValue ?? '',
    ].join('|');
    if (autoApplyKeyRef.current === proposalKey) return;
    autoApplyKeyRef.current = proposalKey;
    setAssertionType(autoProposal.type);
    if (autoProposal.type === 'directional') {
      setMeasureId(autoProposal.measure?.id ?? '');
      setMetricId('');
      setInterpretationId(autoProposal.interpretation?.id ?? '');
    } else {
      setMetricId(autoProposal.metric?.id ?? '');
      setMeasureId('');
      setInterpretationId('');
    }
    setSegmentId(autoProposal.segment?.id ?? '');
    setTimeRangeId(autoProposal.timeRange?.id ?? '');
    setPolarity(autoProposal.polarity ?? '');
    setThresholdValue(
      Number.isFinite(autoProposal.thresholdValue ?? NaN)
        ? String(autoProposal.thresholdValue)
        : '',
    );
    setRankValue(
      Number.isFinite(autoProposal.rankValue ?? NaN) ? String(autoProposal.rankValue) : '',
    );
  }, [
    autoProposal,
    draftBlockId,
    draftEditMode,
    draftNodeId,
    hasDraft,
    open,
  ]);

  const hasScopeSources = scopedSegments.length > 0 || scopedTimeRanges.length > 0;
  const hasScopeSelection = true;
  const hasMetricOptions = isDirectional ? hasMeasures : metricOptions.length > 0;
  const hasMetricSelection = isDirectional ? Boolean(selectedMeasure) : Boolean(selectedMetric);
  const hasTimeContext = !isDirectional
    ? true
    : Boolean(
        selectedMeasure &&
          ((selectedMeasure.projectionKind === 'wide' &&
            (selectedMeasure.timeSlices?.length ?? 0) >= 2) ||
            (selectedMeasure.projectionKind === 'time_column' &&
              scopedTimeRanges.length > 0)),
      );
  const needsInterpretation = isDirectional && hasTimeContext && !selectedInterpretation;
  const multiSentenceGuidance = 'Multiple sentences selected - choose one.';
  const multiEntityGuidance =
    "This sentence refers to multiple entities. We've prepared a single-entity binding and text update.";


  const requiresThresholdValue = assertionType === 'threshold';
  const requiresRankValue = assertionType === 'rank';

  const hasDirectionalDetails =
    isDirectional && Boolean(polarity) && Boolean(selectedInterpretation);

  const hasTypeSpecificValues =
    hasDirectionalDetails ||
    (requiresThresholdValue && polarity && Number.isFinite(parsedThreshold)) ||
    (requiresRankValue && polarity && Number.isFinite(parsedRank));

  const multiEntityResolutionEligible =
    hasMultipleEntities &&
    Boolean(selectedSegment) &&
    Boolean(assertionType) &&
    hasMetricSelection &&
    hasTimeContext &&
    hasTypeSpecificValues;

  useEffect(() => {
    if (!multiEntityResolutionEligible) {
      autoMultiEntityNarrativeRef.current = '';
      return;
    }
    if (narrativeProposalText) return;
    const key = [
      statementText,
      selectedSegment?.id,
      assertionType,
      measureId,
      metricId,
      polarity,
      interpretationId,
      timeRangeId,
    ].join('|');
    if (autoMultiEntityNarrativeRef.current === key) return;
    const proposal = buildNarrativeUpdateText({
      type: assertionType,
      polarity,
      measureLabel: selectedMeasure?.label,
      metricLabel: selectedMetric?.label,
      segmentLabel: selectedSegment?.label,
      timeRangeLabel: selectedTimeRange?.label,
      interpretation: selectedInterpretation,
      thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
    });
    if (!proposal) return;
    autoMultiEntityNarrativeRef.current = key;
    setNarrativeProposalText(proposal);
    setNarrativeDraftText(proposal);
    setNarrativeUpdateMode('accept');
  }, [
    assertionType,
    hasMetricSelection,
    hasMultipleEntities,
    hasTimeContext,
    hasTypeSpecificValues,
    interpretationId,
    measureId,
    metricId,
    narrativeProposalText,
    parsedRank,
    parsedThreshold,
    polarity,
    selectedInterpretation,
    selectedMeasure?.label,
    selectedMetric?.label,
    selectedSegment?.id,
    selectedSegment?.label,
    selectedTimeRange?.label,
    statementText,
    timeRangeId,
  ]);

  const logicBlocks = useMemo(() => {
    if (!assertionType || !hasScopeSelection || !hasTypeSpecificValues) {
      return [];
    }
    if (isDirectional) {
      if (!selectedMeasure) return [];
      return buildLogicBlocks({
        type: assertionType,
        measureLabel: selectedMeasure.label,
        sourceLabel: selectedMeasure.sourceLabel,
        timeRange: selectedTimeRange,
        segment: selectedSegment,
        hasSegmentOptions: scopedSegments.length > 0,
        polarity: polarity || undefined,
        interpretation: selectedInterpretation ?? undefined,
        projection,
      });
    }
    if (!selectedMetric) return [];
    return buildLogicBlocks({
      type: assertionType,
      metricLabel: selectedMetric.label,
      sourceLabel: selectedMetric.sourceKind === 'spreadsheet' ? 'Spreadsheet' : 'Derived table',
      timeRange: selectedTimeRange,
      segment: selectedSegment,
      hasSegmentOptions: scopedSegments.length > 0,
      polarity: polarity || undefined,
      thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
    });
  }, [
    assertionType,
    hasScopeSelection,
    hasTypeSpecificValues,
    isDirectional,
    parsedRank,
    parsedThreshold,
    polarity,
    projection,
    selectedInterpretation,
    selectedMeasure,
    selectedMetric,
    selectedSegment,
    selectedTimeRange,
    scopedSegments.length,
  ]);

  const displayLogicBlocks =
    boundAssertion &&
    ((isDirectional && !selectedMeasure) || (!isDirectional && !selectedMetric) || isReadOnly)
      ? boundAssertion.logicBlocks ?? []
      : logicBlocks;

  const narrativeUpdatePayload = useMemo(() => {
    if (!narrativeProposalText) return undefined;
    if (narrativeUpdateMode === 'dismiss') {
      return { mode: 'dismiss' as const, proposedText: narrativeProposalText };
    }
    const trimmedDraft = narrativeDraftText.trim();
    const text =
      narrativeUpdateMode === 'edit'
        ? trimmedDraft || narrativeProposalText
        : narrativeProposalText;
    return {
      mode: narrativeUpdateMode,
      proposedText: narrativeProposalText,
      text,
    };
  }, [narrativeDraftText, narrativeProposalText, narrativeUpdateMode]);

  const logicBlocksForSave = useMemo(() => {
    const base = displayLogicBlocks.filter((block) => block.id !== 'narrative-override');
    if (!narrativeProposalText || narrativeUpdateMode !== 'dismiss') return base;
    return [
      ...base,
      {
        id: 'narrative-override',
        label: 'Narrative override',
        value: 'Narrative text diverges from logic',
      },
    ];
  }, [displayLogicBlocks, narrativeProposalText, narrativeUpdateMode]);

  const liveEvaluation = useMemo(() => {
    if (isReadOnly || !onPreviewEvaluation || !assertionType || !statementText?.trim()) {
      return null;
    }
    if (hasMultipleSentences) return null;
    if (isDirectional) {
      if (!selectedMeasure || !polarity) return null;
    } else if (!selectedMetric) {
      return null;
    }
    if (requiresThresholdValue && !Number.isFinite(parsedThreshold)) return null;
    if (requiresRankValue && !Number.isFinite(parsedRank)) return null;
      return onPreviewEvaluation({
        type: assertionType,
        metric: isDirectional ? null : selectedMetric,
        measure: isDirectional ? selectedMeasure : null,
        timeRange: selectedTimeRange,
        segment: selectedSegment,
        polarity: polarity || undefined,
        thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
        rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
        interpretation: selectedInterpretation ?? undefined,
        projection,
        statement: statementText,
        logicBlocks: displayLogicBlocks,
        assertionId: boundAssertion?.id ?? null,
      });
    }, [
      assertionType,
      boundAssertion?.id,
      displayLogicBlocks,
    hasMultipleSentences,
    isDirectional,
    isReadOnly,
    onPreviewEvaluation,
    parsedRank,
    parsedThreshold,
    polarity,
    projection,
    requiresRankValue,
    requiresThresholdValue,
    selectedInterpretation,
    selectedMeasure,
    selectedMetric,
    selectedSegment,
    selectedTimeRange,
    statementText,
  ]);

  const multiEntityResolutionReady =
    hasMultipleEntities && Boolean(selectedSegment) && Boolean(narrativeProposalText);

  const canConfirm =
    Boolean(assertionType) &&
    hasMetricSelection &&
    hasSelectedSentence &&
    hasMetricOptions &&
    hasScopeSelection &&
    hasTypeSpecificValues &&
    logicBlocks.length > 0 &&
    hasTimeContext &&
    (!hasMultipleEntities || multiEntityResolutionReady) &&
    !hasMultipleSentences;

  const showConfirmTooltip = !canConfirm && allowFieldEdits;
  const confirmTooltipText = hasMultipleSentences
    ? multiSentenceGuidance
    : hasMultipleEntities && !multiEntityResolutionReady
      ? multiEntityGuidance
      : !hasTimeContext
        ? 'Choose a measure with time series data to interpret change over time.'
        : needsInterpretation
          ? 'Choose how to interpret change over time.'
          : 'Please complete all mandatory (*) fields before confirming.';
  const reviewHintText = hasMultipleSentences
    ? multiSentenceGuidance
    : hasMultipleEntities && !multiEntityResolutionReady
      ? multiEntityGuidance
      : !hasTimeContext
        ? 'Time context is not available for this binding.'
        : needsInterpretation
          ? 'Interpretation is required to evaluate this statement.'
          : !hasMetricOptions
            ? 'No eligible data sources available for binding.'
            : '';

  if (!open) return null;

  const sourceBlockLabel = useMemo(() => {
    const measureSource = selectedMeasure
      ? {
          blockId: selectedMeasure.sourceBlockId,
          type: selectedMeasure.sourceKind,
          title: selectedMeasure.sourceLabel,
        }
      : null;
    const metricSource = selectedMetric
      ? {
          blockId: selectedMetric.sourceBlockId,
          type: selectedMetric.sourceKind,
          title:
            selectedMetric.sourceKind === 'derived_table'
              ? getDerivedTableBlock(selectedMetric.sourceBlockId)?.title?.trim() ??
                null
              : null,
        }
      : null;
    const assertionSource = boundAssertion?.textBlockId
      ? {
          blockId: boundAssertion.textBlockId,
          type: 'text',
          title: null,
        }
      : null;
    const source = measureSource ?? metricSource ?? assertionSource;
    if (!source) return 'Not available';
    const derivedTitle =
      source.type === 'derived_table' && source.blockId
        ? getDerivedTableBlock(source.blockId)?.title?.trim()
        : null;
    const title =
      source.title?.trim() ||
      derivedTitle ||
      resolveBlockTitleFromDom(source.blockId);
    return formatBlockReferenceLabel({
      title,
      type: source.type,
      blockId: source.blockId,
    });
  }, [
    boundAssertion?.textBlockId,
    selectedMeasure?.sourceBlockId,
    selectedMeasure?.sourceKind,
    selectedMeasure?.sourceLabel,
    selectedMetric?.sourceBlockId,
    selectedMetric?.sourceKind,
  ]);

  const sourceDetails = useMemo(
    () => [
      {
        label: 'Source block',
        value: sourceBlockLabel,
      },
      {
        label: isDirectional ? 'Measure' : 'Metric',
        value: isDirectional
          ? selectedMeasure?.label ?? boundAssertion?.metricLabel ?? 'Not assigned'
          : selectedMetric?.columnName ?? boundAssertion?.metricLabel ?? 'Not assigned',
      },
      {
        label: 'Segment',
        value: selectedSegment?.label ?? boundAssertion?.scope.segmentLabel ?? 'All segments',
      },
      {
        label: 'Time range',
        value: selectedTimeRange?.label ?? boundAssertion?.scope.timeRangeLabel ?? 'Latest period',
      },
    ],
    [
      boundAssertion,
      isDirectional,
      selectedMeasure,
      selectedMetric,
      selectedSegment,
      selectedTimeRange,
      sourceBlockLabel,
    ],
  );

  const isEditingBoundAssertion = hasBoundAssertion && !isReadOnly;
  const effectiveEvaluation = isEditingBoundAssertion ? liveEvaluation : evaluation;

  useEffect(() => {
    if (!open || !isEditingBoundAssertion || !boundAssertion || !liveEvaluation) return;
    const resolved =
      liveEvaluation.assertionId && liveEvaluation.assertionId === boundAssertion.id
        ? liveEvaluation
        : { ...liveEvaluation, assertionId: boundAssertion.id };
    upsertEvaluationResults([resolved]);
  }, [boundAssertion, isEditingBoundAssertion, liveEvaluation, open, upsertEvaluationResults]);

  const evaluationStatusLabel = useMemo(() => {
    if (!effectiveEvaluation) return 'Not evaluated';
    if (effectiveEvaluation.status === 'valid') return 'Valid';
    if (effectiveEvaluation.status === 'contradicted') return 'Contradicted';
    if (effectiveEvaluation.status === 'insufficient_data') return 'Insufficient data';
    return 'Not evaluated';
  }, [effectiveEvaluation]);

  const preparedBindingDetails = useMemo(
    () => [
      {
        label: 'Assertion type',
        value: assertionType || 'Not resolved',
      },
      {
        label: isDirectional ? 'Measure' : 'Metric',
        value: isDirectional
          ? selectedMeasure?.label ?? 'Not resolved'
          : selectedMetric?.label ?? 'Not resolved',
      },
      {
        label: 'Scope',
        value: selectedSegment?.label ?? 'All segments',
      },
      {
        label: 'Time range',
        value: selectedTimeRange?.label ?? 'Latest period',
      },
      ...(isDirectional
        ? [
            {
              label: 'Direction',
              value: polarity || 'Not resolved',
            },
            {
              label: 'Interpretation',
              value: selectedInterpretation?.label ?? 'Not resolved',
            },
          ]
        : assertionType === 'threshold'
          ? [
              {
                label: 'Threshold',
                value: polarity || 'Not resolved',
              },
              {
                label: 'Value',
                value: Number.isFinite(parsedThreshold) ? String(parsedThreshold) : 'Not resolved',
              },
            ]
          : assertionType === 'rank'
            ? [
                {
                  label: 'Rank',
                  value: polarity || 'Not resolved',
                },
                {
                  label: 'Position',
                  value: Number.isFinite(parsedRank) ? String(parsedRank) : 'Not resolved',
                },
              ]
            : []),
      {
        label: 'Evaluation',
        value: evaluationStatusLabel,
      },
    ],
    [
      assertionType,
      evaluationStatusLabel,
      isDirectional,
      parsedRank,
      parsedThreshold,
      polarity,
      selectedInterpretation?.label,
      selectedMeasure?.label,
      selectedMetric?.label,
      selectedSegment?.label,
      selectedTimeRange?.label,
    ],
  );

  const logicPreviewText = useMemo(() => {
    if (!selectedMetric && !selectedMeasure && !boundAssertion) {
      return 'Define the logic above.';
    }
    const pieces = [];
    if (isDirectional) {
      if (selectedMeasure?.label || boundAssertion?.metricLabel) {
        pieces.push(selectedMeasure?.label ?? boundAssertion?.metricLabel ?? '');
      }
    } else if (selectedMetric?.label || boundAssertion?.metricLabel) {
      pieces.push(selectedMetric?.label ?? boundAssertion?.metricLabel ?? '');
    }
    if (selectedSegment?.label || boundAssertion?.scope.segmentLabel) {
      pieces.push(selectedSegment?.label ?? boundAssertion?.scope.segmentLabel ?? '');
    }
    if (selectedTimeRange?.label || boundAssertion?.scope.timeRangeLabel) {
      pieces.push(selectedTimeRange?.label ?? boundAssertion?.scope.timeRangeLabel ?? '');
    }
    return pieces.join('  ');
  }, [
    boundAssertion,
    isDirectional,
    selectedMeasure,
    selectedMetric,
    selectedSegment,
    selectedTimeRange,
  ]);

  const logicSourceText = useMemo(() => {
    const sourceBlock =
      sourceBlockLabel && sourceBlockLabel !== 'Not available'
        ? sourceBlockLabel
        : 'Unknown block';
    const metricLabel = isDirectional
      ? selectedMeasure?.label ?? boundAssertion?.metricLabel ?? 'Measure'
      : selectedMetric?.columnName ?? boundAssertion?.metricLabel ?? 'Metric column';
    const parts = [sourceBlock, metricLabel];
    if (selectedTimeRange?.label) parts.push(selectedTimeRange.label);
    if (!selectedTimeRange?.label && boundAssertion?.scope.timeRangeLabel) {
      parts.push(boundAssertion.scope.timeRangeLabel);
    }
    if (selectedSegment?.label) parts.push(selectedSegment.label);
    if (!selectedSegment?.label && boundAssertion?.scope.segmentLabel) {
      parts.push(boundAssertion.scope.segmentLabel);
    }
    return `Source: ${parts.join(' > ')}`;
  }, [
    boundAssertion,
    isDirectional,
    selectedMeasure,
    selectedMetric,
    selectedSegment,
    selectedTimeRange,
    sourceBlockLabel,
  ]);

  const crossBlockContradictions = useMemo(
    () => (boundAssertion ? getCrossBlockContradictionsForAssertion(boundAssertion.id) : []),
    [boundAssertion],
  );

  const hasCrossBlockContradiction = crossBlockContradictions.length > 0;
  const hasEvaluationContradiction = effectiveEvaluation?.status === 'contradicted';
  const showContradictionDetails =
    hasEvaluationContradiction ||
    (!isEditingBoundAssertion &&
      (hasCrossBlockContradiction || boundAssertion?.status === 'CONTRADICTED'));
  const crossBlockExplanation = crossBlockContradictions[0]?.explanation ?? '';
  const contradictionExpected =
    effectiveEvaluation?.expected ??
    (crossBlockExplanation ? 'Conflict detected across assertions.' : 'Expected condition unavailable.');
  const contradictionActual =
    effectiveEvaluation?.actual ?? (crossBlockExplanation || 'Observed values unavailable.');
  const contradictionExplanation =
    hasEvaluationContradiction
      ? effectiveEvaluation.explanation
      : crossBlockExplanation || 'This statement conflicts with another bound assertion.';
  const showInsufficientDetails =
    effectiveEvaluation?.status === 'insufficient_data';
  const insufficientDetail =
    effectiveEvaluation?.status === 'insufficient_data'
      ? isDirectional
        ? 'Choose a measure with time series data and an interpretation to evaluate this statement.'
        : effectiveEvaluation.explanation ?? 'Insufficient data to evaluate this assertion.'
      : '';
  const resolutionProposals = useMemo<ResolutionProposal[]>(() => {
    if (!showContradictionDetails) return [];
    if (!statementText?.trim() || !assertionType) return [];

    const proposals: ResolutionProposal[] = [];
    const basePayload = {
      type: assertionType,
      metric: isDirectional ? null : selectedMetric,
      measure: isDirectional ? selectedMeasure : null,
      timeRange: selectedTimeRange,
      segment: selectedSegment,
      polarity: polarity || undefined,
      thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
      interpretation: selectedInterpretation ?? undefined,
      projection,
      statement: statementText,
      logicBlocks: displayLogicBlocks,
      assertionId: boundAssertion?.id ?? null,
    };
    const evaluateWith = (override: Partial<typeof basePayload>) =>
      onPreviewEvaluation ? onPreviewEvaluation({ ...basePayload, ...override }) : null;

    const pushProposal = (proposal: ResolutionProposal) => {
      if (proposals.some((item) => item.id === proposal.id)) return;
      proposals.push(proposal);
    };

    if (assertionType === 'directional') {
      const currentPolarity = polarity as DirectionalPolarity | '';
      const polarityOptions: DirectionalPolarity[] = ['increase', 'decrease', 'stable'];
      polarityOptions
        .filter((option) => option !== currentPolarity)
        .forEach((option) => {
          const preview = evaluateWith({ polarity: option });
          if (preview?.status !== 'valid' && onPreviewEvaluation) return;
          pushProposal({
            id: `direction-${option}`,
            title: `Switch direction to ${option}`,
            summary: preview?.explanation ?? 'Aligns the statement with observed direction.',
            changes: [`Direction: ${currentPolarity || 'unset'} -> ${option}`],
            apply: () => applyResolutionUpdate({ polarity: option }, { source: 'resolution' }),
          });
        });
      const interpretationCandidates = interpretationOptions
        .map((option) => option.id)
        .filter((id) => id !== selectedInterpretation?.id);
      interpretationCandidates.forEach((candidate) => {
        const preview = evaluateWith({
          interpretation: interpretationOptions.find((option) => option.id === candidate),
        });
        if (preview?.status !== 'valid' && onPreviewEvaluation) return;
        const nextOption =
          interpretationOptions.find((option) => option.id === candidate) ??
          interpretationOptions[0];
        if (!nextOption) return;
          pushProposal({
            id: `interpretation-${candidate}`,
            title: `Use interpretation: ${nextOption.label}`,
            summary: preview?.explanation ?? 'Re-evaluates the trend with a different interpretation.',
            changes: [
              `Interpretation: ${selectedInterpretation?.label ?? 'unset'} -> ${nextOption.label}`,
            ],
            apply: () =>
              applyResolutionUpdate({ interpretationId: nextOption.id }, { source: 'resolution' }),
          });
        });
      }

    if (assertionType === 'threshold') {
      const currentPolarity = polarity as ThresholdPolarity | '';
      const flipped = currentPolarity === 'above' ? 'below' : 'above';
      const preview = evaluateWith({ polarity: flipped });
      if (!onPreviewEvaluation || preview?.status === 'valid') {
        pushProposal({
          id: `threshold-${flipped}`,
          title: `Flip threshold to ${flipped}`,
          summary: preview?.explanation ?? 'Aligns the threshold direction with observed value.',
          changes: [`Threshold: ${currentPolarity || 'unset'} -> ${flipped}`],
          apply: () => applyResolutionUpdate({ polarity: flipped }, { source: 'resolution' }),
        });
      }
      const observedValue = extractFirstNumeric(effectiveEvaluation?.actual ?? '');
      if (Number.isFinite(observedValue ?? NaN)) {
        const nextValue = observedValue as number;
        if (!Number.isFinite(parsedThreshold) || parsedThreshold !== nextValue) {
          pushProposal({
            id: `threshold-value-${nextValue}`,
            title: 'Use observed value as threshold',
            summary: 'Updates the threshold to match the latest observed value.',
            changes: [
              `Value: ${Number.isFinite(parsedThreshold) ? parsedThreshold : 'unset'} -> ${nextValue}`,
            ],
            apply: () =>
              applyResolutionUpdate({ thresholdValue: nextValue }, { source: 'resolution' }),
          });
        }
      }
    }

    if (assertionType === 'rank') {
      const currentPolarity = polarity as RankPolarity | '';
      const flipped = currentPolarity === 'top' ? 'bottom' : 'top';
      const preview = evaluateWith({ polarity: flipped });
      if (!onPreviewEvaluation || preview?.status === 'valid') {
        pushProposal({
          id: `rank-${flipped}`,
          title: `Switch to ${flipped} rank`,
          summary: preview?.explanation ?? 'Aligns the rank direction with observed order.',
          changes: [`Rank: ${currentPolarity || 'unset'} -> ${flipped}`],
          apply: () => applyResolutionUpdate({ polarity: flipped }, { source: 'resolution' }),
        });
      }
      const rankMatch = effectiveEvaluation?.actual?.match(/\b(\d+)\s+of\s+(\d+)\b/i);
      if (rankMatch) {
        const observedRank = Number(rankMatch[1]);
        if (Number.isFinite(observedRank) && observedRank !== parsedRank) {
          pushProposal({
            id: `rank-value-${observedRank}`,
            title: `Use observed rank (${observedRank})`,
            summary: 'Updates the rank value to match observed position.',
            changes: [
              `Position: ${Number.isFinite(parsedRank) ? parsedRank : 'unset'} -> ${observedRank}`,
            ],
            apply: () =>
              applyResolutionUpdate({ rankValue: observedRank }, { source: 'resolution' }),
          });
        }
      }
    }

    if (proposals.length === 0 && hasCrossBlockContradiction && polarity) {
      if (assertionType === 'directional') {
        const flipped =
          polarity === 'increase' ? 'decrease' : polarity === 'decrease' ? 'increase' : 'increase';
        pushProposal({
          id: `cross-block-${flipped}`,
          title: `Align direction (${flipped})`,
          summary: 'Updates direction to resolve the cross-assertion conflict.',
          changes: [`Direction: ${polarity} -> ${flipped}`],
          apply: () => applyResolutionUpdate({ polarity: flipped }, { source: 'resolution' }),
        });
      }
      if (assertionType === 'threshold') {
        const flipped = polarity === 'above' ? 'below' : 'above';
        pushProposal({
          id: `cross-block-threshold-${flipped}`,
          title: `Align threshold (${flipped})`,
          summary: 'Updates the threshold direction to resolve the conflict.',
          changes: [`Threshold: ${polarity} -> ${flipped}`],
          apply: () => applyResolutionUpdate({ polarity: flipped }, { source: 'resolution' }),
        });
      }
      if (assertionType === 'rank') {
        const flipped = polarity === 'top' ? 'bottom' : 'top';
        pushProposal({
          id: `cross-block-rank-${flipped}`,
          title: `Align rank (${flipped})`,
          summary: 'Updates the rank direction to resolve the conflict.',
          changes: [`Rank: ${polarity} -> ${flipped}`],
          apply: () => applyResolutionUpdate({ polarity: flipped }, { source: 'resolution' }),
        });
      }
    }

    return proposals.slice(0, 3);
  }, [
    applyResolutionUpdate,
    assertionType,
    displayLogicBlocks,
    effectiveEvaluation?.actual,
    hasCrossBlockContradiction,
    isDirectional,
    onPreviewEvaluation,
    parsedRank,
    parsedThreshold,
    polarity,
    projection,
    selectedInterpretation,
    selectedMetric,
    selectedMeasure,
    selectedSegment,
    selectedTimeRange,
    showContradictionDetails,
    statementText,
    interpretationOptions,
  ]);

  useEffect(() => {
    if (!open) return;
    if (!showContradictionDetails || resolutionProposals.length === 0) {
      autoResolutionAppliedRef.current = '';
      return;
    }
    const assertionKey =
      boundAssertion?.id ?? `${draftBlockId}:${draftNodeId}:${statementText}`;
    if (!assertionKey) return;
    if (autoResolutionAppliedRef.current === assertionKey) return;
    const defaultProposal = resolutionProposals[0];
    if (!defaultProposal) return;
    autoResolutionAppliedRef.current = assertionKey;
    setActiveResolutionId(defaultProposal.id);
    defaultProposal.apply();
  }, [
    boundAssertion?.id,
    draftBlockId,
    draftNodeId,
    open,
    resolutionProposals,
    showContradictionDetails,
    statementText,
  ]);
  const contradictionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (narrativeProposalText && narrativeRef.current) {
      narrativeRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!showContradictionDetails && !showInsufficientDetails) return;
    if (contradictionRef.current) {
      contradictionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [narrativeProposalText, open, showContradictionDetails, showInsufficientDetails]);

  return (
    <aside className="assertion-binding-panel" role="complementary" aria-label="Assertion binding">
      <div className="assertion-binding-panel__header">
        <div>
          <p className="assertion-binding-panel__eyebrow">Assertion binding</p>
          <h2 className="assertion-binding-panel__title">Bind assertion</h2>
        </div>
        <button
          type="button"
          className="assertion-binding-panel__close"
          onClick={onCancel}
          aria-label="Close assertion binding panel"
          title="Close"
        >
          X
        </button>
      </div>

      <div className="assertion-binding-panel__body">
        <section className="assertion-binding-panel__section">
          <label className="assertion-binding-panel__label">
            Selected sentence
            <span className="assertion-binding-panel__required" aria-hidden="true">
              *
            </span>
          </label>
          <div className="assertion-binding-panel__sentence-preview">
            {sentencePreviewText}
          </div>
          <p className="assertion-binding-panel__sentence-annotation">
            This sentence is now governed by logic.
          </p>
        </section>
        {hasMultipleSentences && hasDraft && allowFieldEdits ? (
          <section className="assertion-binding-panel__section">
            <p className="assertion-binding-panel__warning">{multiSentenceGuidance}</p>
            <div className="assertion-binding-panel__sentence-options">
              {sentenceChoices.map((choice, index) => (
                <div key={`${choice.start}-${choice.end}`} className="assertion-binding-panel__sentence-row">
                  <button
                    type="button"
                    className="assertion-binding-panel__sentence-option"
                    onClick={() => handleSentenceChoice(choice)}
                  >
                    {formatSentenceChoiceLabel(index)}
                  </button>
                  <span className="assertion-binding-panel__sentence-snippet">
                    {choice.text}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        {hasMultipleEntities && !multiEntityResolutionReady ? (
          <section className="assertion-binding-panel__section">
            <p className="assertion-binding-panel__warning">{multiEntityGuidance}</p>
          </section>
        ) : null}
        <section className="assertion-binding-panel__section assertion-binding-panel__review">
          <div className="assertion-binding-panel__section-heading">
            <span className="assertion-binding-panel__label">Prepared binding</span>
            <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              {isReviewMode ? 'Review the AI-prepared binding and save.' : 'Editing enabled.'}
            </span>
          </div>
          <div className="assertion-binding-panel__detail-group">
            {preparedBindingDetails.map((detail) => (
              <div key={detail.label} className="assertion-binding-panel__detail-row">
                <span>{detail.label}</span>
                <strong>{detail.value}</strong>
              </div>
            ))}
          </div>
          {!canConfirm && reviewHintText ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--notice">
              {reviewHintText}
            </p>
          ) : null}
        </section>
        {hasDraft && hasVisibleIntentSuggestions && intentSuggestions && intentStates && allowFieldEdits ? (
          <section className="assertion-binding-panel__section">
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Intent assist</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Suggestions are optional and require confirmation.
              </span>
            </div>
            <div className="assertion-binding-panel__detail-group">
              {intentSuggestions.suggestedType && intentStates.suggestedType !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Assertion type</span>
                  <strong>{intentSuggestions.suggestedType}</strong>
                  {resolveIntentAction(intentStates.suggestedType, () => {
                    handleAssertionTypeChange(
                      intentSuggestions.suggestedType as AssertionType,
                    );
                  })}
                </div>
              ) : null}
              {intentSuggestions.suggestedPolarity && intentStates.suggestedPolarity !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Direction</span>
                  <strong>{intentSuggestions.suggestedPolarity}</strong>
                  {resolveIntentAction(intentStates.suggestedPolarity, () => {
                    setPolarity(intentSuggestions.suggestedPolarity);
                  })}
                </div>
              ) : null}
              {intentSuggestions.suggestedMeasure && intentStates.suggestedMeasure !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Measure</span>
                  <strong>
                    {formatMeasureOptionLabel(intentSuggestions.suggestedMeasure)}
                  </strong>
                  {resolveIntentAction(intentStates.suggestedMeasure, () => {
                    setMeasureId(intentSuggestions.suggestedMeasure?.id ?? '');
                  })}
                </div>
              ) : null}
              {!isDirectional &&
              intentSuggestions.suggestedMetric &&
              intentStates.suggestedMetric !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Metric</span>
                  <strong>{intentSuggestions.suggestedMetric.label}</strong>
                  {resolveIntentAction(intentStates.suggestedMetric, () => {
                    setMetricId(intentSuggestions.suggestedMetric?.id ?? '');
                  })}
                </div>
              ) : null}
              {intentSuggestions.suggestedSegment && intentStates.suggestedSegment !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Segment</span>
                  <strong>{intentSuggestions.suggestedSegment.label}</strong>
                  {resolveIntentAction(intentStates.suggestedSegment, () => {
                    setSegmentId(intentSuggestions.suggestedSegment?.id ?? '');
                  })}
                </div>
              ) : null}
              {intentSuggestions.suggestedTimeRange && intentStates.suggestedTimeRange !== 'hidden' ? (
                <div className="assertion-binding-panel__detail-row">
                  <span>Time range</span>
                  <strong>{intentSuggestions.suggestedTimeRange.label}</strong>
                  {resolveIntentAction(intentStates.suggestedTimeRange, () => {
                    setTimeRangeId(intentSuggestions.suggestedTimeRange?.id ?? '');
                  })}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
        <section className="assertion-binding-panel__section assertion-binding-panel__source-section">
          <div className="assertion-binding-panel__section-heading">
            <span className="assertion-binding-panel__label">Source details</span>
            <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              Connect the assertion to the data that supports it.
            </span>
          </div>
          <div className="assertion-binding-panel__detail-group">
            {sourceDetails.map((detail) => (
              <div key={detail.label} className="assertion-binding-panel__detail-row">
                <span>{detail.label}</span>
                <strong>{detail.value}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="assertion-binding-panel__section assertion-binding-panel__type-section">
          <label className="assertion-binding-panel__label" htmlFor="assertion-type">
            Assertion type
            <span className="assertion-binding-panel__required" aria-hidden="true">
              *
            </span>
          </label>
          <select
            id="assertion-type"
            className="assertion-binding-panel__select"
            value={assertionType}
            onChange={(event) => {
              handleAssertionTypeChange(event.target.value as AssertionType);
            }}
            disabled={!allowFieldEdits}
          >
            <option value="" disabled>
              Select type
            </option>
            {ASSERTION_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
            {UNSUPPORTED_TYPES.map((type) => (
              <option key={type} value={type} disabled>
                {type}
              </option>
            ))}
          </select>
        </section>

        <section className="assertion-binding-panel__section">
          <label className="assertion-binding-panel__label" htmlFor="assertion-metric">
            {isDirectional ? 'Measure' : 'Metric'}
            <span className="assertion-binding-panel__required" aria-hidden="true">
              *
            </span>
          </label>
          {isDirectional ? (
            <select
              id="assertion-metric"
              className="assertion-binding-panel__select"
              value={measureId}
              onChange={(event) => {
                setMeasureId(event.target.value);
              }}
              disabled={!hasMetricOptions || !allowFieldEdits}
            >
              <option value="" disabled>
                Select measure
              </option>
              {measureOptions.map((measure) => (
                <option key={measure.id} value={measure.id}>
                  {formatMeasureOptionLabel(measure)}
                </option>
              ))}
            </select>
          ) : (
            <select
              id="assertion-metric"
              className="assertion-binding-panel__select"
              value={metricId}
              onChange={(event) => {
                setMetricId(event.target.value);
              }}
              disabled={!hasMetricOptions || !allowFieldEdits}
            >
              <option value="" disabled>
                Select metric
              </option>
              {metricOptions.map((metric) => (
                <option key={metric.id} value={metric.id}>
                  {metric.label}
                </option>
              ))}
            </select>
          )}
          {allowFieldEdits && !hasMetricOptions ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--notice">
              {isDirectional
                ? 'No eligible measures found in current workspace.'
                : 'No eligible metrics found in current workspace.'}
            </p>
          ) : null}
        </section>

        <section className="assertion-binding-panel__section">
          <label className="assertion-binding-panel__label" htmlFor="assertion-time">
            Time range
          </label>
          <select
            id="assertion-time"
            className="assertion-binding-panel__select"
            value={timeRangeId}
            onChange={(event) => {
              setTimeRangeId(event.target.value);
            }}
            disabled={
              !hasMetricSelection ||
              !allowFieldEdits ||
              (isDirectional && selectedMeasure?.projectionKind === 'wide')
            }
          >
            <option value="">Latest period</option>
            {timeRangeOptions.map((range) => (
              <option key={range.id} value={range.id}>
                {range.label}
              </option>
            ))}
          </select>
          {allowFieldEdits && isDirectional && selectedMeasure?.projectionKind === 'wide' ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              Time context is derived from the selected measure.
            </p>
          ) : null}
          {allowFieldEdits && hasMetricSelection && scopedTimeRanges.length === 0 ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              No time ranges available for this selection.
            </p>
          ) : null}
        </section>

        <section className="assertion-binding-panel__section">
          <label className="assertion-binding-panel__label" htmlFor="assertion-segment">
            Segment
          </label>
          <select
            id="assertion-segment"
            className="assertion-binding-panel__select"
            value={segmentId}
            onChange={(event) => {
              setSegmentId(event.target.value);
            }}
            disabled={!hasMetricSelection || !allowFieldEdits}
          >
            <option value="">All segments</option>
            {segmentOptions.map((segment) => (
              <option key={segment.id} value={segment.id}>
                {segment.label}
              </option>
            ))}
          </select>
          {allowFieldEdits && hasMetricSelection && !hasScopeSources ? (
            <p className="assertion-binding-panel__hint">No scope options available.</p>
          ) : null}
          {allowFieldEdits && hasMetricSelection && scopedSegments.length === 0 ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              No segment data detected for this selection.
            </p>
          ) : null}
        </section>

        {assertionType === 'directional' ? (
          <section className="assertion-binding-panel__section">
            <label className="assertion-binding-panel__label" htmlFor="assertion-direction">
              Direction
              <span className="assertion-binding-panel__required" aria-hidden="true">
                *
              </span>
            </label>
            <select
            id="assertion-direction"
            className="assertion-binding-panel__select"
            value={polarity}
            onChange={(event) => {
              setPolarity(event.target.value);
            }}
            disabled={!allowFieldEdits}
          >
              <option value="" disabled>
                Select direction
              </option>
              <option value="increase">Increase</option>
              <option value="decrease">Decrease</option>
              <option value="stable">Stable</option>
            </select>
          </section>
        ) : null}

        {allowFieldEdits && assertionType === 'directional' && !hasTimeContext ? (
          <section className="assertion-binding-panel__section">
            <p className="assertion-binding-panel__warning">
              Choose a measure with time series data to interpret change over time.
            </p>
          </section>
        ) : null}

        {assertionType === 'directional' ? (
          <section className="assertion-binding-panel__section">
            <label className="assertion-binding-panel__label" htmlFor="assertion-interpretation">
              Interpretation
              <span className="assertion-binding-panel__required" aria-hidden="true">
                *
              </span>
            </label>
            <select
              id="assertion-interpretation"
              className="assertion-binding-panel__select"
              value={interpretationId}
              onChange={(event) =>
                setInterpretationId(event.target.value as DirectionalInterpretationId)
              }
              disabled={!hasTimeContext || !allowFieldEdits}
            >
              <option value="" disabled>
                Select interpretation
              </option>
              {interpretationOptions.map((option) => {
                const isRecommended = recommendedInterpretation?.id === option.id;
                return (
                  <option key={option.id} value={option.id}>
                    {option.label}
                    {isRecommended ? ' (recommended)' : ''}
                  </option>
                );
              })}
            </select>
            {allowFieldEdits && !hasTimeContext ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Select a measure that includes time series data to enable interpretation.
              </p>
            ) : null}
            {allowFieldEdits && recommendedInterpretation && hasTimeContext && !selectedInterpretation ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Recommended: {recommendedInterpretation.label}
              </p>
            ) : null}
            {allowFieldEdits && needsInterpretation ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Choose how to interpret change over time.
              </p>
            ) : null}
          </section>
        ) : null}

        {assertionType === 'directional' ? (
          <section className="assertion-binding-panel__section">
            <label className="assertion-binding-panel__label">
              Proposed interpretation
            </label>
            <div className="assertion-binding-panel__preview">
              <p className="assertion-binding-panel__logic-headline">
                {directionalPreview?.summary ??
                  'Select a measure, direction, and interpretation to preview.'}
              </p>
              {directionalPreview?.detail ? (
                <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                  {directionalPreview.detail}
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        {assertionType === 'threshold' ? (
          <section className="assertion-binding-panel__section">
            <label className="assertion-binding-panel__label" htmlFor="assertion-threshold">
              Threshold
              <span className="assertion-binding-panel__required" aria-hidden="true">
                *
              </span>
            </label>
            <div className="assertion-binding-panel__row">
              <select
                id="assertion-threshold"
                className="assertion-binding-panel__select"
                value={polarity}
                onChange={(event) => {
                  setPolarity(event.target.value);
                }}
                disabled={!allowFieldEdits}
              >
                <option value="" disabled>
                  Select polarity
                </option>
                <option value="above">Above</option>
                <option value="below">Below</option>
              </select>
              <input
                className="assertion-binding-panel__input"
                type="number"
                placeholder="Value"
                value={thresholdValue}
                onChange={(event) => setThresholdValue(event.target.value)}
                disabled={!allowFieldEdits}
              />
            </div>
          </section>
        ) : null}

        {assertionType === 'rank' ? (
          <section className="assertion-binding-panel__section">
            <label className="assertion-binding-panel__label" htmlFor="assertion-rank">
              Rank
              <span className="assertion-binding-panel__required" aria-hidden="true">
                *
              </span>
            </label>
            <div className="assertion-binding-panel__row">
              <select
                id="assertion-rank"
                className="assertion-binding-panel__select"
                value={polarity}
                onChange={(event) => {
                  setPolarity(event.target.value);
                }}
                disabled={!allowFieldEdits}
              >
                <option value="" disabled>
                  Select rank
                </option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
              <input
                className="assertion-binding-panel__input"
                type="number"
                min={1}
                placeholder="Position"
                value={rankValue}
                onChange={(event) => setRankValue(event.target.value)}
                disabled={!allowFieldEdits}
              />
            </div>
          </section>
        ) : null}

        <section className="assertion-binding-panel__section">
          <div className="assertion-binding-panel__section-heading">
            <label className="assertion-binding-panel__label">Logic preview</label>
            {hasBoundAssertion ? (
              <button
                type="button"
                className="assertion-binding-panel__logic-inspect"
                onClick={() => {
                  if (!boundAssertion) return;
                  if (
                    activeModel?.kind === 'assertion' &&
                    activeModel.assertionId === boundAssertion.id
                  ) {
                    closeLogicView();
                    return;
                  }
                  openLogicView({ kind: 'assertion', assertionId: boundAssertion.id });
                }}
              >
                Inspect logic
              </button>
            ) : null}
          </div>
          <div className="assertion-binding-panel__preview">
            <p className="assertion-binding-panel__logic-headline">
              {logicPreviewText}
            </p>
            {logicBlocksForSave.length === 0 ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                {allowFieldEdits
                  ? 'Fine-tune the measure, segment, and time range above to build a logic statement.'
                  : 'Logic preview pending.'}
              </p>
            ) : (
              logicBlocksForSave.map((block) => (
                <div key={block.id} className="assertion-binding-panel__preview-row">
                  <span>{block.label}</span>
                  <strong>{block.value}</strong>
                </div>
              ))
            )}
            <p className="assertion-binding-panel__logic-source">
              {logicSourceText}
            </p>
          </div>
        </section>
        {showContradictionDetails ? (
          <section
            ref={contradictionRef}
            className="assertion-binding-panel__section assertion-binding-panel__contradiction"
          >
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Contradiction detected</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Resolve the mismatch before exporting.
              </span>
            </div>
            <div className="assertion-binding-panel__detail-group">
              <div className="assertion-binding-panel__detail-row">
                <span>Expected condition</span>
                <strong>{contradictionExpected}</strong>
              </div>
              <div className="assertion-binding-panel__detail-row">
                <span>Actual observed values</span>
                <strong>{contradictionActual}</strong>
              </div>
            </div>
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--notice">
              {contradictionExplanation}
            </p>
          </section>
        ) : null}
        {showContradictionDetails && resolutionProposals.length > 0 ? (
          <section className="assertion-binding-panel__section assertion-binding-panel__resolution">
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Resolution proposals</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                AI prepared fixes. Review and save.
              </span>
            </div>
            <div className="assertion-binding-panel__proposal-list">
              {resolutionProposals.map((proposal) => {
                const isActive = proposal.id === activeResolutionId;
                return (
                  <button
                    key={proposal.id}
                    type="button"
                    className="assertion-binding-panel__proposal-card"
                    data-active={isActive}
                    onClick={() => {
                      setActiveResolutionId(proposal.id);
                      proposal.apply();
                    }}
                  >
                    <div className="assertion-binding-panel__proposal-header">
                      <strong>{proposal.title}</strong>
                      {isActive ? (
                        <span className="assertion-binding-panel__intent-applied">Applied</span>
                      ) : null}
                    </div>
                    <p className="assertion-binding-panel__proposal-summary">
                      {proposal.summary}
                    </p>
                    {proposal.changes.map((change) => (
                      <span key={change} className="assertion-binding-panel__proposal-change">
                        {change}
                      </span>
                    ))}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}
        {narrativeProposalText ? (
          <section
            ref={narrativeRef}
            className="assertion-binding-panel__section assertion-binding-panel__narrative assertion-binding-panel__narrative--prominent"
          >
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Proposed sentence update</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                AI-prepared. Aligns the sentence with the binding.
              </span>
            </div>
            <div className="assertion-binding-panel__narrative-preview">
              {narrativeUpdateMode === 'edit' ? (
                <textarea
                  className="assertion-binding-panel__textarea"
                  value={narrativeDraftText}
                  onChange={(event) => setNarrativeDraftText(event.target.value)}
                />
              ) : (
                <p>{narrativeProposalText}</p>
              )}
            </div>
            <div className="assertion-binding-panel__narrative-actions">
              <label className="assertion-binding-panel__option">
                <input
                  type="radio"
                  name="narrative-update"
                  value="accept"
                  checked={narrativeUpdateMode === 'accept'}
                  onChange={() => setNarrativeUpdateMode('accept')}
                />
                Accept
              </label>
              <label className="assertion-binding-panel__option">
                <input
                  type="radio"
                  name="narrative-update"
                  value="edit"
                  checked={narrativeUpdateMode === 'edit'}
                  onChange={() => setNarrativeUpdateMode('edit')}
                />
                Edit
              </label>
              <label className="assertion-binding-panel__option">
                <input
                  type="radio"
                  name="narrative-update"
                  value="dismiss"
                  checked={narrativeUpdateMode === 'dismiss'}
                  onChange={() => setNarrativeUpdateMode('dismiss')}
                />
                Dismiss
              </label>
            </div>
            {narrativeUpdateMode === 'dismiss' ? (
              <p className="assertion-binding-panel__warning">
                Dismissing keeps the sentence unchanged and records a narrative override.
              </p>
            ) : null}
          </section>
        ) : null}
        {sentenceRebindWarning ? (
          <section className="assertion-binding-panel__section">
            <div className="assertion-binding-panel__warning-row">
              <p className="assertion-binding-panel__warning">
                {sentenceRebindWarning.message}
              </p>
              {sentenceRebindWarning.onLocate ? (
                <button
                  type="button"
                  className="assertion-binding-panel__warning-action"
                  onClick={() => sentenceRebindWarning.onLocate?.()}
                >
                  Locate sentence
                </button>
              ) : null}
            </div>
          </section>
        ) : null}
        {showInsufficientDetails ? (
          <section
            ref={!showContradictionDetails ? contradictionRef : undefined}
            className="assertion-binding-panel__section assertion-binding-panel__insufficient"
          >
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Insufficient data</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Add a time comparison to evaluate this directional statement.
              </span>
            </div>
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--notice">
              {insufficientDetail}
            </p>
          </section>
        ) : null}
      </div>
      <div className="assertion-binding-panel__footer">
        <button
          type="button"
          className="assertion-binding-panel__ghost"
          onClick={onCancel}
        >
          {isReadOnly ? 'Close' : 'Cancel'}
        </button>
        {hasBoundAssertion && isReadOnly ? (
          <button
            type="button"
            className="assertion-binding-panel__ghost"
            onClick={() => {
              onRequestEdit?.();
            }}
          >
            Edit
          </button>
        ) : null}
        <div className="assertion-binding-panel__confirm-wrap">
          <button
            type="button"
            className="assertion-binding-panel__confirm"
            onClick={() => {
              if (isReadOnly) {
                onCancel();
                return;
              }
              if (!canConfirm || !assertionType) return;
              onConfirm({
                type: assertionType,
                metric: isDirectional ? null : selectedMetric,
                measure: isDirectional ? selectedMeasure : null,
                timeRange: selectedTimeRange,
                segment: selectedSegment,
                polarity: polarity || undefined,
                thresholdValue: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
                rankValue: Number.isFinite(parsedRank) ? parsedRank : undefined,
                interpretation: selectedInterpretation ?? undefined,
                projection,
                logicBlocks: logicBlocksForSave,
                narrativeUpdate: narrativeUpdatePayload,
              });
            }}
            disabled={isReadOnly ? false : !canConfirm}
            aria-describedby={showConfirmTooltip ? 'assertion-confirm-tooltip' : undefined}
          >
            Save Assertion
          </button>
          {showConfirmTooltip ? (
            <span
              id="assertion-confirm-tooltip"
              role="tooltip"
              className="assertion-binding-panel__tooltip"
            >
              {confirmTooltipText}
            </span>
          ) : null}
        </div>
      </div>
    </aside>
  );
};





