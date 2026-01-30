import type { PresentationSlide } from './presentationMappingService';
import {
  TABLE_SAMPLE_ROW_LIMIT,
  hasVisibleTableRow,
  type PresentationPreviewSource,
  type PresentationTone,
} from './presentationPreviewState';
import {
  resolveChartBlock,
  resolveChartSeries,
  resolveDerivedTableSourceRange,
  resolveDerivedTableSummaryText,
  resolveInsightBlock,
  resolveInsightContent,
  resolveSpreadsheetBlock,
  resolveSpreadsheetPlainText,
  resolveSpreadsheetTableModel,
  resolveTextBlockHtml,
  resolveTextBlockPlainText,
} from './presentationContentRegistry';

export type PresentationExportSlideType =
  | 'title'
  | 'body'
  | 'insight'
  | 'chart'
  | 'appendix';

export type PresentationExportContentBlock =
  | { kind: 'text'; text: string }
  | { kind: 'insight'; text: string }
  | {
      kind: 'chart';
      sourceBlockId: string;
      caption: string;
      chartType?: 'bar' | 'line' | 'pie';
      labels?: string[];
      values?: number[];
      categoryKey?: string;
      metricKey?: string;
    }
  | { kind: 'derived_table'; sourceBlockId: string; summary: string }
  | {
      kind: 'table';
      sourceBlockId: string;
      columns: string[];
      rows: Array<Array<string | number | boolean | null>>;
      sourceRange?: string;
      origin: 'inserted-source' | 'derived';
    };

export type PresentationExportSlide = {
  slideId: string;
  slideType: PresentationExportSlideType;
  title: string;
  contentBlocks: PresentationExportContentBlock[];
  notes?: string;
  sourceBlockIds: string[];
  isAppendix: boolean;
};

export type PresentationExportModel = {
  presentationId: string;
  tone: PresentationTone;
  slides: PresentationExportSlide[];
  documentTitle?: string;
};

export type PresentationExportContentResolver = {
  resolveText: (blockId: string) => string | null;
  resolveInsight: (blockId: string) => string | null;
  resolveChartCaption?: (blockId: string) => string | null;
  resolveDerivedTableSummary?: (blockId: string) => string | null;
};

export type BuildPresentationExportModelInput = {
  presentationId: string;
  tone: PresentationTone;
  source: PresentationPreviewSource;
  removedSlideIds?: Set<string>;
  contentResolver?: PresentationExportContentResolver;
  documentTitle?: string;
};

const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');
const DEV_EMPTY_TEXT_WARNINGS = false;

const resolveInsightText = (
  blockId: string,
  resolver?: PresentationExportContentResolver,
) => {
  const direct = resolver?.resolveInsight?.(blockId);
  if (direct !== null && direct !== undefined) {
    return normalizeLineBreaks(direct);
  }
  const insight = resolveInsightContent(blockId);
  if (!insight || insight.paragraphs.length === 0) return null;
  return normalizeLineBreaks(insight.paragraphs.join('\n\n'));
};

const resolveDerivedTableLabel = (
  blockId: string,
  resolver?: PresentationExportContentResolver,
) => {
  const direct = resolver?.resolveDerivedTableSummary?.(blockId);
  if (direct !== null && direct !== undefined) {
    return direct;
  }
  const summary = resolveDerivedTableSummaryText(blockId);
  if (summary && summary.trim()) return summary;
  const range = resolveDerivedTableSourceRange(blockId);
  if (range === null || range === undefined) return null;
  if (range.trim()) {
    return `Appendix data derived from: ${range}`;
  }
  return 'Appendix data derived from:';
};

const resolveChartCaption = (
  blockId: string,
  resolver?: PresentationExportContentResolver,
) => {
  const direct = resolver?.resolveChartCaption?.(blockId);
  if (direct !== null && direct !== undefined) {
    return direct;
  }
  return null;
};

const sampleTableRows = (
  rows: Array<Array<string | number | boolean | null>>,
) => {
  if (!rows.length) return [];
  const visibleRows = rows.filter(hasVisibleTableRow);
  const candidateRows = visibleRows.length ? visibleRows : rows;
  return candidateRows.slice(0, TABLE_SAMPLE_ROW_LIMIT);
};

const isAppendixSlide = (slide: PresentationSlide) =>
  slide.importance === 'appendix' || slide.slideType === 'data';

const resolveSlideType = (slide: PresentationSlide): PresentationExportSlideType => {
  if (isAppendixSlide(slide)) return 'appendix';
  if (slide.slideType === 'insight') return 'insight';
  if (slide.slideType === 'chart') return 'chart';
  if (slide.slideType === 'text' && slide.importance === 'primary') return 'title';
  return 'body';
};

const buildContentBlocks = (
  slide: PresentationSlide,
  resolver?: PresentationExportContentResolver,
): PresentationExportContentBlock[] => {
  const blockIds = slide.sourceBlockIds ?? [];
  if (blockIds.length === 0) return [];

  return blockIds.flatMap((blockId) => {
    const textHtml = resolveTextBlockHtml(blockId);
    if (textHtml !== null && textHtml !== undefined) {
      const text =
        resolver?.resolveText?.(blockId) ??
        resolveTextBlockPlainText(blockId, textHtml) ??
        '';
      if (DEV_EMPTY_TEXT_WARNINGS && !text.trim()) {
        console.warn(
          `[ExportModel] Empty text for block ${blockId} (section ${slide.sourceSectionId ?? 'unknown'}, slide ${slide.slideId})`,
        );
      }
      return [{ kind: 'text', text }];
    }

    const insightBlock = resolveInsightBlock(blockId);
    if (insightBlock) {
      const text = resolveInsightText(blockId, resolver) ?? '';
      return [{ kind: 'insight', text }];
    }

    const derivedRange = resolveDerivedTableSourceRange(blockId);
    if (derivedRange !== null && derivedRange !== undefined) {
      const summary = resolveDerivedTableLabel(blockId, resolver) ?? '';
      return [
        {
          kind: 'derived_table',
          sourceBlockId: blockId,
          summary,
        },
      ];
    }

    const chartBlock = resolveChartBlock(blockId);
    if (chartBlock) {
      const caption = resolveChartCaption(blockId, resolver) ?? '';
      const series = resolveChartSeries(blockId);
      return [
        {
          kind: 'chart',
          sourceBlockId: blockId,
          caption,
          chartType: series?.chartType,
          labels: series?.labels,
          values: series?.values,
          categoryKey: series?.categoryKey,
          metricKey: series?.metricKey,
        },
      ];
    }

    const spreadsheetBlock = resolveSpreadsheetBlock(blockId);
    if (spreadsheetBlock) {
      const tableModel = resolveSpreadsheetTableModel(blockId);
      if (
        tableModel &&
        (tableModel.columns.length > 0 || tableModel.rows.length > 0)
      ) {
        if (tableModel.kind === 'inserted-source') {
          console.info('TableSlideModel — inserted-source');
        }
        const sampleRows = sampleTableRows(tableModel.rows);
        return [
          {
            kind: 'table',
            sourceBlockId: blockId,
            columns: tableModel.columns,
            rows: sampleRows,
            sourceRange: tableModel.sourceRange,
            origin: tableModel.kind,
          },
        ];
      }
      const text = resolveSpreadsheetPlainText(blockId);
      if (text.trim()) {
        return [{ kind: 'text', text }];
      }
    }

    return [];
  });
};

export const buildPresentationExportModel = ({
  presentationId,
  tone,
  source,
  removedSlideIds,
  contentResolver,
  documentTitle,
}: BuildPresentationExportModelInput): PresentationExportModel => {
  const removed = removedSlideIds ?? new Set<string>();
  const slides = source.map.slides
    .filter((slide) => !removed.has(slide.slideId))
    .map((slide) => {
      const contentBlocks = buildContentBlocks(slide, contentResolver);
      const baseType = resolveSlideType(slide);
      const slideType =
        baseType === 'title' && contentBlocks.length > 0 ? 'body' : baseType;
      return {
        slideId: slide.slideId,
        slideType,
        title: slide.title ?? '',
        contentBlocks,
        notes: slide.notes,
        sourceBlockIds: [...slide.sourceBlockIds],
        isAppendix: isAppendixSlide(slide),
      };
    });

  return {
    presentationId,
    tone,
    documentTitle,
    slides,
  };
};
