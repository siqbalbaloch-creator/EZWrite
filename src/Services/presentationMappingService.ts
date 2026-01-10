import type {
  BaseBlock,
  BlockType,
  CanvasState,
  TextBlock,
} from '../canvas/blockTypes';
import { registerCanvasStateSnapshot } from './presentationContentRegistry';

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
  spreadsheet: null,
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
    const sectionBlockIds = section.blocks
      .filter(
        (block) =>
          Boolean(SLIDE_TYPE_BY_BLOCK[block.type]) || block.type === 'spreadsheet',
      )
      .map((block) => block.id);

    section.blocks.forEach((block) => {
      const slideType = SLIDE_TYPE_BY_BLOCK[block.type];
      if (!slideType) return;

      const importance: PresentationSlideImportance =
        block.type === 'derived_table'
          ? 'appendix'
          : block.id === primaryCandidateId && hasSectionTitle
            ? 'primary'
            : 'secondary';

      const slide: PresentationSlide = {
        slideId: buildSlideId(section.id, block.id),
        sourceSectionId: section.id,
        sourceBlockIds: [...sectionBlockIds],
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
