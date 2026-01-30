import type {
  BaseBlock,
  BlockType,
  CanvasState,
  DerivedTableBlock,
  InsightBlock,
  TextBlock,
} from '../canvas/blockTypes';
import {
  registerCanvasStateSnapshot,
  resolveChartSeries,
  resolveInsightContent,
  resolveSpreadsheetTableModel,
  resolveTextBlockPlainText,
} from './presentationContentRegistry';

export type PresentationSlideType = 'text' | 'chart' | 'insight' | 'data';

export type PresentationSlideImportance = 'primary' | 'secondary' | 'appendix';

export type PresentationSlide = {
  slideId: string;
  sourceSectionId?: string;
  sourceBlockIds: string[];
  slideType: PresentationSlideType;
  title: string;
  importance: PresentationSlideImportance;
  notes?: string;
};

export type PresentationMap = {
  slides: PresentationSlide[];
};

const LONG_TEXT_CHAR_THRESHOLD = 800;

const SLIDE_TYPE_BY_BLOCK: Record<BlockType, PresentationSlideType | null> = {
  text: 'text',
  chart: 'chart',
  insight: 'insight',
  derived_table: 'data',
  spreadsheet: 'data',
  compound: null,
};

const PRIMARY_ELIGIBLE_TYPES: BlockType[] = ['text', 'chart', 'insight'];

const buildSlideId = (sectionId: string, blockId: string) =>
  `slide_${sectionId}_${blockId}`;

const isTextBlock = (block: BaseBlock): block is TextBlock =>
  block.type === 'text';

const deriveTitle = (sectionTitle: string, block: BaseBlock) => {
  const trimmedSectionTitle = sectionTitle.trim();
  if (trimmedSectionTitle) return trimmedSectionTitle;
  // Fall back to block metadata to avoid inventing titles.
  return block.type;
};

const findPrimaryCandidateId = (blocks: BaseBlock[]) =>
  blocks.find((block) => PRIMARY_ELIGIBLE_TYPES.includes(block.type))?.id ?? null;

const buildNotes = (block: BaseBlock) => {
  if (!isTextBlock(block)) return undefined;
  const textLength = block.content.trim().length;
  if (textLength >= LONG_TEXT_CHAR_THRESHOLD) {
    // Flag long text without splitting to keep mapping deterministic.
    return 'Long text candidate for multi-slide split.';
  }
  return undefined;
};

const hasVisibleText = (value: string | null | undefined) =>
  Boolean(value && value.replace(/\s/g, '').length > 0);

const formatCellValue = (value: string | number | boolean | null) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const hasRowContent = (row: Array<string | number | boolean | null>) =>
  row.some((value) => formatCellValue(value).trim().length > 0);

const hasRenderableContent = (block: BaseBlock) => {
  switch (block.type) {
    case 'text': {
      const text = resolveTextBlockPlainText(
        block.id,
        (block as TextBlock).content ?? '',
      );
      return hasVisibleText(text);
    }
    case 'insight': {
      const insight = resolveInsightContent(block.id);
      if (insight?.paragraphs?.some((paragraph) => hasVisibleText(paragraph))) {
        return true;
      }
      const manualParagraphs = (block as InsightBlock).manualParagraphs ?? [];
      return manualParagraphs.some((paragraph) => hasVisibleText(paragraph));
    }
    case 'derived_table': {
      const derived = block as DerivedTableBlock;
      if (derived.hasData) return true;
      return (derived.rows ?? []).some(hasRowContent);
    }
    case 'spreadsheet': {
      const model = resolveSpreadsheetTableModel(block.id);
      if (!model || !model.columns.length) return false;
      const visibleRows = model.rows.filter(hasRowContent);
      return visibleRows.length > 0;
    }
    case 'chart': {
      const series = resolveChartSeries(block.id);
      return Boolean(series && series.labels.length && series.values.length);
    }
    default:
      return true;
  }
};

export const buildPresentationMap = (canvasState: CanvasState): PresentationMap => {
  registerCanvasStateSnapshot(canvasState);
  const slides: PresentationSlide[] = [];
  const orderedSections = [...canvasState.sections].sort(
    (a, b) => a.order - b.order,
  );

  orderedSections.forEach((section) => {
    const sectionTitle = section.title ?? '';
    const hasSectionTitle = sectionTitle.trim().length > 0;
    // The first eligible block per section anchors the primary slide.
    const primaryCandidateId = findPrimaryCandidateId(section.blocks);
    section.blocks.forEach((block) => {
      const slideType = SLIDE_TYPE_BY_BLOCK[block.type];
      if (!slideType) return;
      if (!hasRenderableContent(block)) return;

      const importance: PresentationSlideImportance =
        block.type === 'derived_table'
          ? 'appendix'
          : block.id === primaryCandidateId && hasSectionTitle
            ? 'primary'
            : 'secondary';

      const slide: PresentationSlide = {
        slideId: buildSlideId(section.id, block.id),
        sourceSectionId: section.id,
        sourceBlockIds: [block.id],
        slideType,
        title: deriveTitle(sectionTitle, block),
        importance,
      };

      const notes = buildNotes(block);
      if (notes) {
        slide.notes = notes;
      }

      slides.push(slide);
    });
  });

  return { slides };
};
