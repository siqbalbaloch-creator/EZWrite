import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InsightBlock } from './blockTypes';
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

  useEffect(() => {
    latestStateRef.current = insightState;
  }, [insightState]);

  useEffect(() => {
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
  }, [block.id, insightState.paragraphs, insightState.title]);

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
    void triggerGeneration(resolved.payload);
  }, [resolved, triggerGeneration]);

  useEffect(() => {
    const next = resolveSource();
    if (next.state !== 'ready') return;
    void triggerGeneration(next.payload);
  }, [resolved.signature]);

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
      if (!value) {
        updateInsight({
          sourceBlockId: '',
          sourceType: null,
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
        });
        return;
      }
      updateInsight({
        sourceBlockId: id,
        sourceType: nextSourceType,
      });
    },
    [updateInsight],
  );

  const isRegenerating = insightState.status === 'loading';
  const canRegenerate = resolved.state === 'ready';

  const display: InsightDisplay = useMemo(() => {
    const hasContent = Boolean(
      insightState.title && insightState.paragraphs.length > 0,
    );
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
