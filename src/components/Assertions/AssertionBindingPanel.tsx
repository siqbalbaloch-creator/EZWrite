import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import './AssertionBindingPanel.css';

export type AssertionBindingPayload = {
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
  logicBlocks: AssertionLogicBlock[];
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
  }) => AssertionEvaluationResult | null;
  readOnly?: boolean;
  onRequestEdit?: () => void;
  onCancel: () => void;
  onConfirm: (payload: AssertionBindingPayload) => void;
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

type IntentFieldKey =
  | 'type'
  | 'polarity'
  | 'measure'
  | 'metric'
  | 'segment'
  | 'timeRange';

type IntentFieldStatus = 'idle' | 'applied' | 'dismissed';

const buildLogicBlocks = (input: {
  type: AssertionType;
  metricLabel?: string;
  measureLabel?: string;
  sourceLabel?: string;
  timeRange?: TimeRangeOption | null;
  segment?: SegmentOption | null;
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

const formatMeasureOptionLabel = (measure: MeasureOption) =>
  `${measure.label} | ${measure.sourceLabel}`;

const resolveIntentAction = (
  status: IntentFieldStatus,
  onUse: () => void,
) => {
  if (status === 'applied') {
    return <span className="assertion-binding-panel__intent-applied">Applied</span>;
  }
  if (status === 'dismissed') return null;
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
  onCancel,
  onConfirm,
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
  const [intentStatus, setIntentStatus] = useState<Record<IntentFieldKey, IntentFieldStatus>>({
    type: 'idle',
    polarity: 'idle',
    measure: 'idle',
    metric: 'idle',
    segment: 'idle',
    timeRange: 'idle',
  });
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

  const markIntentApplied = (field: IntentFieldKey) => {
    setIntentStatus((prev) => ({ ...prev, [field]: 'applied' }));
  };

  const markIntentDismissed = (field: IntentFieldKey) => {
    setIntentStatus((prev) =>
      prev[field] === 'dismissed' ? prev : { ...prev, [field]: 'dismissed' },
    );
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
    setIntentStatus({
      type: 'idle',
      polarity: 'idle',
      measure: 'idle',
      metric: 'idle',
      segment: 'idle',
      timeRange: 'idle',
    });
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
  }, [boundAssertion, hasBoundAssertion, open]);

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

  const intentSuggestions = useMemo(() => {
    if (!hasDraft || !draftText) return null;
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
    measureOptions,
    metricOptions,
    scopedSegments,
    scopedTimeRanges,
  ]);

  const directionalPreview = useMemo(() => {
    if (
      !onPreviewDirectional ||
      !isDirectional ||
      !selectedMeasure ||
      !selectedInterpretation ||
      !polarity ||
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

  const hasScopeSources = scopedSegments.length > 0 || scopedTimeRanges.length > 0;
  const hasScopeSelection =
    !hasScopeSources ||
    Boolean(
      selectedSegment ||
        selectedTimeRange ||
        (!selectedSegment && scopedSegments.length > 0 && scopedTimeRanges.length === 0),
    );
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

  const parsedThreshold = Number.isFinite(Number(thresholdValue))
    ? Number(thresholdValue)
    : NaN;
  const parsedRank = Number.isFinite(Number(rankValue)) ? Number(rankValue) : NaN;

  const requiresThresholdValue = assertionType === 'threshold';
  const requiresRankValue = assertionType === 'rank';

  const hasDirectionalDetails =
    isDirectional && Boolean(polarity) && Boolean(selectedInterpretation);

  const hasTypeSpecificValues =
    hasDirectionalDetails ||
    (requiresThresholdValue && polarity && Number.isFinite(parsedThreshold)) ||
    (requiresRankValue && polarity && Number.isFinite(parsedRank));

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
  ]);

  const displayLogicBlocks =
    boundAssertion &&
    ((isDirectional && !selectedMeasure) || (!isDirectional && !selectedMetric) || isReadOnly)
      ? boundAssertion.logicBlocks ?? []
      : logicBlocks;

  const liveEvaluation = useMemo(() => {
    if (isReadOnly || !onPreviewEvaluation || !assertionType || !statementText?.trim()) {
      return null;
    }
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
    });
  }, [
    assertionType,
    displayLogicBlocks,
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

  const canConfirm =
    Boolean(assertionType) &&
    hasMetricSelection &&
    hasSelectedSentence &&
    hasMetricOptions &&
    hasScopeSelection &&
    hasTypeSpecificValues &&
    logicBlocks.length > 0 &&
    hasTimeContext;

  const showConfirmTooltip = !canConfirm;
  const confirmTooltipText = !hasTimeContext
    ? 'Directional assertions need a time context. Select a measure with time data or choose another assertion type.'
    : 'Please complete all mandatory (*) fields before confirming.';

  if (!open) return null;

  const sourceDetails = useMemo(
    () => [
      {
        label: 'Source block',
        value:
          selectedMeasure?.sourceBlockId ??
          selectedMetric?.sourceBlockId ??
          boundAssertion?.textBlockId ??
          'Not available',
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
      selectedMeasure?.sourceBlockId ??
      selectedMetric?.sourceBlockId ??
      boundAssertion?.textBlockId ??
      'Unknown block';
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
  ]);

  const isEditingBoundAssertion = hasBoundAssertion && !isReadOnly;
  const effectiveEvaluation = isEditingBoundAssertion ? liveEvaluation : evaluation;
  const showContradictionDetails = isEditingBoundAssertion
    ? effectiveEvaluation?.status === 'contradicted'
    : boundAssertion?.status === 'CONTRADICTED' && effectiveEvaluation;
  const contradictionExpected =
    effectiveEvaluation?.expected ?? 'Expected condition unavailable.';
  const contradictionActual =
    effectiveEvaluation?.actual ?? 'Observed values unavailable.';
  const contradictionExplanation =
    effectiveEvaluation?.status === 'contradicted'
      ? effectiveEvaluation.explanation
      : 'This statement conflicts with another bound assertion.';
  const showInsufficientDetails =
    effectiveEvaluation?.status === 'insufficient_data';
  const contradictionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || (!showContradictionDetails && !showInsufficientDetails)) return;
    if (contradictionRef.current) {
      contradictionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [open, showContradictionDetails, showInsufficientDetails]);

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
        {hasDraft && intentSuggestions && !isReadOnly ? (
          <section className="assertion-binding-panel__section">
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Intent assist</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Suggestions are optional and require confirmation.
              </span>
            </div>
            <div className="assertion-binding-panel__detail-group">
                <div className="assertion-binding-panel__detail-row">
                  <span>Assertion type</span>
                  <strong>
                    {intentSuggestions.suggestedType || 'Not detected'}
                  </strong>
                  {intentSuggestions.suggestedType
                    ? resolveIntentAction(intentStatus.type, () => {
                        handleAssertionTypeChange(
                          intentSuggestions.suggestedType as AssertionType,
                        );
                        markIntentApplied('type');
                      })
                    : null}
                </div>
                <div className="assertion-binding-panel__detail-row">
                  <span>Direction</span>
                  <strong>
                    {intentSuggestions.suggestedPolarity || 'Not detected'}
                  </strong>
                  {intentSuggestions.suggestedPolarity
                    ? resolveIntentAction(intentStatus.polarity, () => {
                        setPolarity(intentSuggestions.suggestedPolarity);
                        markIntentApplied('polarity');
                      })
                    : null}
                </div>
                <div className="assertion-binding-panel__detail-row">
                  <span>Measure</span>
                  <strong>
                    {intentSuggestions.suggestedMeasure
                      ? formatMeasureOptionLabel(intentSuggestions.suggestedMeasure)
                      : 'Not detected'}
                  </strong>
                  {intentSuggestions.suggestedMeasure
                    ? resolveIntentAction(intentStatus.measure, () => {
                        setMeasureId(intentSuggestions.suggestedMeasure?.id ?? '');
                        markIntentApplied('measure');
                      })
                    : null}
                </div>
                {!isDirectional ? (
                  <div className="assertion-binding-panel__detail-row">
                    <span>Metric</span>
                    <strong>
                      {intentSuggestions.suggestedMetric
                        ? intentSuggestions.suggestedMetric.label
                        : 'Not detected'}
                    </strong>
                    {intentSuggestions.suggestedMetric
                      ? resolveIntentAction(intentStatus.metric, () => {
                          setMetricId(intentSuggestions.suggestedMetric?.id ?? '');
                          markIntentApplied('metric');
                        })
                      : null}
                  </div>
                ) : null}
                {intentSuggestions.suggestedSegment ? (
                  <div className="assertion-binding-panel__detail-row">
                    <span>Segment</span>
                    <strong>{intentSuggestions.suggestedSegment.label}</strong>
                    {resolveIntentAction(intentStatus.segment, () => {
                      setSegmentId(intentSuggestions.suggestedSegment?.id ?? '');
                      markIntentApplied('segment');
                    })}
                  </div>
                ) : null}
                {intentSuggestions.suggestedTimeRange ? (
                  <div className="assertion-binding-panel__detail-row">
                    <span>Time range</span>
                    <strong>{intentSuggestions.suggestedTimeRange.label}</strong>
                    {resolveIntentAction(intentStatus.timeRange, () => {
                      setTimeRangeId(intentSuggestions.suggestedTimeRange?.id ?? '');
                      markIntentApplied('timeRange');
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
              markIntentDismissed('type');
            }}
            disabled={isReadOnly}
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
                markIntentDismissed('measure');
              }}
              disabled={!hasMetricOptions || isReadOnly}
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
                markIntentDismissed('metric');
              }}
              disabled={!hasMetricOptions || isReadOnly}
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
          {!hasMetricOptions ? (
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
              markIntentDismissed('timeRange');
            }}
            disabled={
              !hasMetricSelection ||
              isReadOnly ||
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
          {isDirectional && selectedMeasure?.projectionKind === 'wide' ? (
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
              Time context is derived from the selected measure.
            </p>
          ) : null}
          {hasMetricSelection && scopedTimeRanges.length === 0 ? (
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
              markIntentDismissed('segment');
            }}
            disabled={!hasMetricSelection || isReadOnly}
          >
            <option value="">All segments</option>
            {segmentOptions.map((segment) => (
              <option key={segment.id} value={segment.id}>
                {segment.label}
              </option>
            ))}
          </select>
          {hasMetricSelection && !hasScopeSources ? (
            <p className="assertion-binding-panel__hint">No scope options available.</p>
          ) : null}
          {hasMetricSelection && scopedSegments.length === 0 ? (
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
              markIntentDismissed('polarity');
            }}
            disabled={isReadOnly}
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

        {assertionType === 'directional' && !hasTimeContext ? (
          <section className="assertion-binding-panel__section">
            <p className="assertion-binding-panel__warning">
              Directional assertions need a time context.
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
              disabled={!hasTimeContext || isReadOnly}
            >
              <option value="" disabled>
                Select interpretation
              </option>
              {interpretationOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            {!hasTimeContext ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                No time context is available for this measure.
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
                  markIntentDismissed('polarity');
                }}
                disabled={isReadOnly}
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
                disabled={isReadOnly}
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
                  markIntentDismissed('polarity');
                }}
                disabled={isReadOnly}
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
                disabled={isReadOnly}
              />
            </div>
          </section>
        ) : null}

        <section className="assertion-binding-panel__section">
          <label className="assertion-binding-panel__label">Logic preview</label>
          <div className="assertion-binding-panel__preview">
            <p className="assertion-binding-panel__logic-headline">
              {logicPreviewText}
            </p>
            {displayLogicBlocks.length === 0 ? (
              <p className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Fine-tune the measure, segment, and time range above to build a logic statement.
              </p>
            ) : (
              displayLogicBlocks.map((block) => (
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
        {showInsufficientDetails ? (
          <section
            ref={!showContradictionDetails ? contradictionRef : undefined}
            className="assertion-binding-panel__section assertion-binding-panel__insufficient"
          >
            <div className="assertion-binding-panel__section-heading">
              <span className="assertion-binding-panel__label">Insufficient data</span>
              <span className="assertion-binding-panel__hint assertion-binding-panel__hint--minor">
                Directional assertions need a time context.
              </span>
            </div>
            <p className="assertion-binding-panel__hint assertion-binding-panel__hint--notice">
              {evaluation?.explanation ??
                'Insufficient data to evaluate directional change (requires at least two time-ordered values).'}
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
        {isReadOnly ? (
          <button
            type="button"
            className="assertion-binding-panel__confirm"
            onClick={() => onRequestEdit?.()}
          >
            Edit Assertion
          </button>
        ) : (
          <div className="assertion-binding-panel__confirm-wrap">
            <button
              type="button"
              className="assertion-binding-panel__confirm"
              onClick={() => {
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
                  logicBlocks: displayLogicBlocks,
                });
              }}
              disabled={!canConfirm}
              aria-describedby={showConfirmTooltip ? 'assertion-confirm-tooltip' : undefined}
            >
              {hasBoundAssertion ? 'Save Assertion' : 'Confirm Assertion'}
            </button>
            {showConfirmTooltip ? (
              <span
                id="assertion-confirm-tooltip"
                role="tooltip"
                className="assertion-binding-panel__tooltip"
              >
                {!hasTimeContext ? (
                  confirmTooltipText
                ) : (
                  <>
                    Please complete all mandatory{' '}
                    (
                    <span className="assertion-binding-panel__tooltip-asterisk">*</span>
                    )
                    {' '}fields before confirming.
                  </>
                )}
              </span>
            ) : null}
          </div>
        )}
      </div>
    </aside>
  );
};





