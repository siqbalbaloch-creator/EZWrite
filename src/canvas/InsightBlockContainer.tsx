import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InsightBlock, TraceabilityHandle } from './blockTypes';
import { InsightBlockView, type InsightDisplay } from './InsightBlock';
import { generateInsight } from '../services/insightService';
import {
  buildChartPayload,
  buildDerivedSummaryPayload,
  formatChartLabel,
  formatDerivedTableLabel,
} from '../services/insightAdapters';
import {
  getDerivedTableBlock,
  getDerivedTableBlocks,
  subscribeDerivedTableBlocks,
} from './derivedTableRegistry';
import {
  getChartBlock,
  getChartBlocks,
  subscribeChartBlocks,
} from './chartRegistry';
import {
  clearInsightContent,
  registerInsightContent,
} from '../Services/presentationContentRegistry';

const INSIGHT_FAILURE_MESSAGE = 'Insight could not be generated. Try again.';
const INVALID_SOURCE_MESSAGE = 'Insights can only be generated from summaries or charts.';
const UNASSIGNED_MESSAGE = 'Insight placeholder (source: unassigned)';
const SOURCE_UNAVAILABLE_MESSAGE = 'Source unavailable';
const GENERATING_MESSAGE = 'Generating insight...';

type ResolvedSource =
  | { state: 'unassigned'; message: string }
  | { state: 'invalid'; message: string }
  | { state: 'missing'; message: string }
  | { state: 'blocked'; message: string }
  | {
      state: 'ready';
      signature: string;
      payload: NonNullable<ReturnType<typeof buildDerivedSummaryPayload>>;
  };

const normalizeHandleValue = (value: unknown) => String(value ?? '').trim();
const resolvePrimaryMetricKey = (table?: { chartSpec?: { metricKeys?: string[]; metricKey?: string } } | null) => {
  if (!table?.chartSpec) return '';
  const keys =
    table.chartSpec.metricKeys && table.chartSpec.metricKeys.length > 0
      ? table.chartSpec.metricKeys
      : table.chartSpec.metricKey
        ? [table.chartSpec.metricKey]
        : [];
  return normalizeHandleValue(keys[0] ?? '');
};

const normalizeHandle = (handle: TraceabilityHandle | null | undefined) => {
  if (!handle) return null;
  const sourceBlockIds = (handle.sourceBlockIds ?? [])
    .map(normalizeHandleValue)
    .filter(Boolean);
  return {
    sourceBlockIds,
    metricName: normalizeHandleValue(handle.metricName),
    aggregation: normalizeHandleValue(handle.aggregation),
    timeWindow: normalizeHandleValue(handle.timeWindow),
  };
};

const areHandlesEqual = (
  left: ReturnType<typeof normalizeHandle>,
  right: ReturnType<typeof normalizeHandle>,
) => {
  if (!left && !right) return true;
  if (!left || !right) return false;
  if (left.metricName !== right.metricName) return false;
  if (left.aggregation !== right.aggregation) return false;
  if (left.timeWindow !== right.timeWindow) return false;
  if (left.sourceBlockIds.length !== right.sourceBlockIds.length) return false;
  for (let i = 0; i < left.sourceBlockIds.length; i += 1) {
    if (left.sourceBlockIds[i] !== right.sourceBlockIds[i]) return false;
  }
  return true;
};

const useDerivedTables = () => {
  const [, setVersion] = useState(0);
  useEffect(
    () =>
      subscribeDerivedTableBlocks(() => {
        setVersion((prev) => prev + 1);
      }),
    [],
  );
  return {
    tables: getDerivedTableBlocks(),
    getById: getDerivedTableBlock,
  };
};

const useCharts = () => {
  const [, setVersion] = useState(0);
  useEffect(
    () =>
      subscribeChartBlocks(() => {
        setVersion((prev) => prev + 1);
      }),
    [],
  );
  return {
    charts: getChartBlocks(),
    getById: getChartBlock,
  };
};

interface InsightBlockContainerProps {
  block: InsightBlock;
  onRequestDelete?: () => void;
  onRequestUpdate?: (
    updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
  ) => void;
}

export const InsightBlockContainer: React.FC<InsightBlockContainerProps> = ({
  block,
  onRequestDelete,
  onRequestUpdate,
}) => {
  const requestIdRef = useRef(0);
  const lastGeneratedSignatureRef = useRef<string | null>(null);
  const latestStateRef = useRef<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    title: string;
    paragraphs: string[];
    errorMessage?: string;
  }>({
    status: 'idle',
    title: '',
    paragraphs: [],
    errorMessage: undefined,
  });
  const { tables, getById } = useDerivedTables();
  const { charts, getById: getChartById } = useCharts();

  const [insightState, setInsightState] = useState(latestStateRef.current);
  const manualTitle = (block.manualTitle ?? '').trim();
  const manualParagraphs = (block.manualParagraphs ?? [])
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const hasManualOverride = Boolean(manualTitle && manualParagraphs.length > 0);
  const hasInsightContent =
    hasManualOverride ||
    Boolean(insightState.title && insightState.paragraphs.length > 0);

  useEffect(() => {
    latestStateRef.current = insightState;
  }, [insightState]);

  useEffect(() => {
    if (hasManualOverride) {
      registerInsightContent(block.id, {
        title: manualTitle,
        paragraphs: manualParagraphs,
      });
      return;
    }
    const hasContent = Boolean(
      insightState.title && insightState.paragraphs.length > 0,
    );
    if (hasContent) {
      registerInsightContent(block.id, {
        title: insightState.title,
        paragraphs: insightState.paragraphs,
      });
      return;
    }
    clearInsightContent(block.id);
  }, [
    block.id,
    hasManualOverride,
    insightState.paragraphs,
    insightState.title,
    manualParagraphs,
    manualTitle,
  ]);

  useEffect(
    () => () => {
      clearInsightContent(block.id);
    },
    [block.id],
  );

  const updateInsight = useCallback(
    (updates: Partial<InsightBlock> | ((current: InsightBlock) => InsightBlock)) => {
      onRequestUpdate?.(updates);
    },
    [onRequestUpdate],
  );

  const resolveSourceType = useCallback(() => {
    if (block.sourceType === 'derived_table' || block.sourceType === 'chart') {
      return block.sourceType;
    }
    if (!block.sourceBlockId) return null;
    if (getById(block.sourceBlockId)) return 'derived_table';
    if (getChartById(block.sourceBlockId)) return 'chart';
    return null;
  }, [block.sourceBlockId, block.sourceType, getById, getChartById]);

  const resolveSource = useCallback((): ResolvedSource => {
    if (!block.sourceBlockId) {
      return { state: 'unassigned', message: UNASSIGNED_MESSAGE };
    }
    const sourceType = resolveSourceType();
    if (!sourceType) {
      return { state: 'invalid', message: INVALID_SOURCE_MESSAGE };
    }
    if (sourceType === 'derived_table') {
      const table = getById(block.sourceBlockId);
      if (!table) {
        return { state: 'missing', message: SOURCE_UNAVAILABLE_MESSAGE };
      }
      const payload = buildDerivedSummaryPayload(table);
      if (!payload) {
        return { state: 'blocked', message: INSIGHT_FAILURE_MESSAGE };
      }
      const signature = `derived:${block.sourceBlockId}:${table.generatedAt ?? 'missing'}`;
      return { state: 'ready', signature, payload };
    }

    const chart = getChartById(block.sourceBlockId);
    if (!chart) {
      return { state: 'missing', message: SOURCE_UNAVAILABLE_MESSAGE };
    }
    if (!chart.derivedTableId) {
      return { state: 'blocked', message: INSIGHT_FAILURE_MESSAGE };
    }
    const table = getById(chart.derivedTableId);
    if (!table) {
      return { state: 'missing', message: SOURCE_UNAVAILABLE_MESSAGE };
    }
    const payload = buildChartPayload(chart, table);
    if (!payload) {
      return { state: 'blocked', message: INSIGHT_FAILURE_MESSAGE };
    }
    const signature = `chart:${chart.id}:${chart.chartType}:${chart.derivedTableId}:${
      table.generatedAt ?? 'missing'
    }`;
    return { state: 'ready', signature, payload };
  }, [block.sourceBlockId, getById, getChartById, resolveSourceType]);

  const buildTraceabilityHandle = useCallback((): TraceabilityHandle | null => {
    if (!hasInsightContent) return null;
    const sourceType = resolveSourceType();
    if (!sourceType || !block.sourceBlockId) return null;
    if (sourceType === 'derived_table') {
      const table = getById(block.sourceBlockId);
      if (!table) return null;
      const metricName =
        resolvePrimaryMetricKey(table) ||
        normalizeHandleValue(table.resolvedData?.columns?.[1]) ||
        normalizeHandleValue(table.resolvedData?.columns?.[0]);
      const timeWindow = normalizeHandleValue(table.chartSpec?.categoryKey);
      return {
        sourceBlockIds: [block.sourceBlockId],
        metricName,
        aggregation: '',
        timeWindow,
      };
    }
    if (sourceType === 'chart') {
      const chart = getChartById(block.sourceBlockId);
      if (!chart) return null;
      const derivedId = normalizeHandleValue(chart.derivedTableId);
      const table = derivedId ? getById(derivedId) : null;
      const metricName =
        resolvePrimaryMetricKey(table) ||
        normalizeHandleValue(table?.resolvedData?.columns?.[1]) ||
        normalizeHandleValue(table?.resolvedData?.columns?.[0]);
      const timeWindow = normalizeHandleValue(table?.chartSpec?.categoryKey);
      const sourceBlockIds = [block.sourceBlockId, derivedId].filter(Boolean);
      return {
        sourceBlockIds,
        metricName,
        aggregation: '',
        timeWindow,
      };
    }
    return null;
  }, [
    block.sourceBlockId,
    getById,
    getChartById,
    hasInsightContent,
    resolveSourceType,
  ]);

  const triggerGeneration = useCallback(
    async (payload: NonNullable<ResolvedSource['payload']>) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      const current = latestStateRef.current;
      const shouldSetLoading = current.status !== 'loading';
      const shouldClearError = Boolean(current.errorMessage);
      if (shouldSetLoading || shouldClearError) {
        setInsightState((prev) => {
          const next = {
            ...prev,
            status: 'loading',
            errorMessage: undefined,
          };
          if (
            prev.status === next.status &&
            prev.errorMessage === next.errorMessage
          ) {
            return prev;
          }
          return next;
        });
      }
      const result = await generateInsight(payload);
      if (requestIdRef.current !== requestId) return;
      if (!result.success) {
        setInsightState((prev) => {
          const hasContent = Boolean(prev.title && prev.paragraphs.length);
          const next = {
            status: 'error',
            title: hasContent ? prev.title : '',
            paragraphs: hasContent ? prev.paragraphs : [],
            errorMessage: INSIGHT_FAILURE_MESSAGE,
          };
          if (
            prev.status === next.status &&
            prev.title === next.title &&
            prev.errorMessage === next.errorMessage &&
            prev.paragraphs.length === 0
          ) {
            return prev;
          }
          return next;
        });
        return;
      }
      setInsightState((prev) => {
        const nextTitle = result.title ?? '';
        const nextParagraphs = result.paragraphs ?? [];
        const sameTitle = prev.title === nextTitle;
        const sameParagraphs =
          JSON.stringify(prev.paragraphs ?? []) === JSON.stringify(nextParagraphs);
        if (sameTitle && sameParagraphs && prev.status === 'ready') {
          return prev;
        }
        return {
          status: 'ready',
          title: nextTitle,
          paragraphs: nextParagraphs,
          errorMessage: undefined,
        };
      });
    },
    [],
  );

  const resolved = resolveSource();

  useEffect(() => {
    if (
      resolved.state !== 'unassigned' &&
      resolved.state !== 'invalid' &&
      resolved.state !== 'missing'
    ) {
      return;
    }
    setInsightState((prev) => {
      if (
        prev.status === 'idle' &&
        prev.title === '' &&
        prev.paragraphs.length === 0 &&
        !prev.errorMessage
      ) {
        return prev;
      }
      return {
        status: 'idle',
        title: '',
        paragraphs: [],
        errorMessage: undefined,
      };
    });
  }, [resolved.state]);

  const handleRegenerate = useCallback(() => {
    if (resolved.state !== 'ready' || !resolved.payload) return;
    if (hasManualOverride) {
      updateInsight({ manualTitle: undefined, manualParagraphs: undefined });
    }
    lastGeneratedSignatureRef.current = resolved.signature;
    void triggerGeneration(resolved.payload);
  }, [hasManualOverride, resolved, triggerGeneration, updateInsight]);

  useEffect(() => {
    if (resolved.state === 'ready') return;
    if (lastGeneratedSignatureRef.current) {
      lastGeneratedSignatureRef.current = null;
    }
  }, [resolved.state]);

  useEffect(() => {
    const nextHandle = normalizeHandle(buildTraceabilityHandle());
    const currentHandle = normalizeHandle(block.traceabilityHandle ?? null);
    if (areHandlesEqual(currentHandle, nextHandle)) return;
    updateInsight({ traceabilityHandle: nextHandle ?? undefined });
  }, [block.traceabilityHandle, buildTraceabilityHandle, updateInsight]);

  useEffect(() => {
    if (resolved.state !== 'ready' || !resolved.payload) return;
    if (hasManualOverride) return;
    if (insightState.status === 'loading') return;
    const hasGeneratedContent = Boolean(
      insightState.title && insightState.paragraphs.length > 0,
    );
    if (hasGeneratedContent) return;
    if (lastGeneratedSignatureRef.current === resolved.signature) return;
    lastGeneratedSignatureRef.current = resolved.signature;
    void triggerGeneration(resolved.payload);
  }, [
    hasManualOverride,
    insightState.paragraphs.length,
    insightState.status,
    insightState.title,
    resolved.payload,
    resolved.signature,
    resolved.state,
    triggerGeneration,
  ]);

  const derivedOptions = useMemo(
    () =>
      tables.map((table) => ({
        id: table.id,
        label: formatDerivedTableLabel(table),
      })),
    [tables],
  );

  const chartOptions = useMemo(
    () =>
      charts
        .map((chart) => {
          if (!chart.derivedTableId) return null;
          const table = getById(chart.derivedTableId);
          if (!table || !table.isChartable || !table.chartSpec) return null;
          return {
            id: chart.id,
            label: formatChartLabel(chart, table),
          };
        })
        .filter(
          (entry): entry is { id: string; label: string } => Boolean(entry),
        ),
    [charts, getById, tables],
  );

  const sourceType = resolveSourceType();
  const selectedValue =
    block.sourceBlockId && sourceType
      ? `${sourceType === 'derived_table' ? 'derived' : 'chart'}:${block.sourceBlockId}`
      : '';

  const handleSourceChange = useCallback(
    (value: string) => {
      const clearManual =
        hasManualOverride
          ? { manualTitle: undefined, manualParagraphs: undefined }
          : {};
      if (!value) {
        updateInsight({
          sourceBlockId: '',
          sourceType: null,
          ...clearManual,
        });
        return;
      }
      const [kind, id] = value.split(':');
      const nextSourceType =
        kind === 'derived' ? 'derived_table' : kind === 'chart' ? 'chart' : null;
      if (!id || !nextSourceType) {
        updateInsight({
          sourceBlockId: '',
          sourceType: null,
          ...clearManual,
        });
        return;
      }
      updateInsight({
        sourceBlockId: id,
        sourceType: nextSourceType,
        ...clearManual,
      });
    },
    [hasManualOverride, updateInsight],
  );

  const isRegenerating = insightState.status === 'loading';
  const canRegenerate = resolved.state === 'ready';

  const display: InsightDisplay = useMemo(() => {
    const hasContent = hasManualOverride
      ? true
      : Boolean(insightState.title && insightState.paragraphs.length > 0);
    if (resolved.state === 'invalid' || resolved.state === 'missing') {
      return { mode: 'placeholder', message: resolved.message };
    }
    if (resolved.state === 'unassigned') {
      return { mode: 'placeholder', message: UNASSIGNED_MESSAGE };
    }
    if (insightState.status === 'loading') {
      return {
        mode: 'loading',
        message: GENERATING_MESSAGE,
        title: insightState.title,
        paragraphs: insightState.paragraphs,
      };
    }
    if (hasManualOverride) {
      return {
        mode: 'content',
        title: manualTitle,
        paragraphs: manualParagraphs,
      };
    }
    if (hasContent) {
      return {
        mode: 'content',
        title: insightState.title,
        paragraphs: insightState.paragraphs,
      };
    }
    if (resolved.state === 'blocked') {
      return { mode: 'placeholder', message: resolved.message };
    }
    if (insightState.status === 'error') {
      return {
        mode: 'placeholder',
        message: insightState.errorMessage || INSIGHT_FAILURE_MESSAGE,
      };
    }
    return { mode: 'placeholder', message: INSIGHT_FAILURE_MESSAGE };
  }, [insightState, resolved]);

  return (
    <InsightBlockView
      traceabilityHandle={block.traceabilityHandle ?? null}
      selectedValue={selectedValue}
      derivedOptions={derivedOptions}
      chartOptions={chartOptions}
      display={display}
      canRegenerate={canRegenerate}
      isRegenerating={isRegenerating}
      onSourceChange={handleSourceChange}
      onRegenerate={handleRegenerate}
      onRequestDelete={onRequestDelete}
    />
  );
};
