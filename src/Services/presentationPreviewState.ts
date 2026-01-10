import type {
  PresentationMap,
  PresentationSlide,
} from './presentationMappingService';

export type PresentationTone = 'executive' | 'academic' | 'sales';

export type PresentationPreviewSource = {
  map: PresentationMap;
  sectionCount: number;
  blockCount: number;
};

export type PresentationPreviewEligibility = {
  isEligible: boolean;
  primaryCount: number;
};

export type PresentationOutlineItem = {
  slideId: string;
  title: string;
  typeLabel: string;
  sourceLabel: string;
  isRemoved: boolean;
};

const BLOCK_TITLE_TOKENS = new Set([
  'text',
  'chart',
  'insight',
  'derived_table',
  'derived table',
  'spreadsheet',
]);

const getSlideTypeLabel = (slide: PresentationSlide) => {
  if (slide.importance === 'appendix') return 'Appendix';
  switch (slide.slideType) {
    case 'chart':
      return 'Chart';
    case 'insight':
      return 'Insight';
    case 'text':
    default:
      return 'Text';
  }
};

const getSourceLabel = (slide: PresentationSlide, typeLabel: string) => {
  const title = slide.title?.trim() ?? '';
  if (!title) {
    return `Block: ${typeLabel}`;
  }
  const normalizedTitle = title.toLowerCase().replace(/\s+/g, ' ');
  const normalizedToken = normalizedTitle.replace(/\s+/g, '_');
  if (BLOCK_TITLE_TOKENS.has(normalizedTitle) || BLOCK_TITLE_TOKENS.has(normalizedToken)) {
    return `Block: ${typeLabel}`;
  }
  return `Section: ${title}`;
};

export const buildPresentationMapKey = (map: PresentationMap) =>
  map.slides
    .map((slide) => `${slide.slideId}:${slide.title}:${slide.slideType}:${slide.importance}`)
    .join('|');

export const getPresentationPreviewEligibility = (
  source: PresentationPreviewSource | null,
): PresentationPreviewEligibility => {
  if (!source) {
    return { isEligible: false, primaryCount: 0 };
  }
  if (source.sectionCount < 1 || source.blockCount < 1) {
    return { isEligible: false, primaryCount: 0 };
  }
  const primaryCount = source.map.slides.filter(
    (slide) => slide.importance === 'primary',
  ).length;
  return { isEligible: primaryCount >= 3, primaryCount };
};

export const buildPresentationOutlineItems = (
  source: PresentationPreviewSource,
  removedSlideIds: Set<string>,
): PresentationOutlineItem[] =>
  source.map.slides.map((slide) => {
    const typeLabel = getSlideTypeLabel(slide);
    return {
      slideId: slide.slideId,
      title: slide.title?.trim() || typeLabel,
      typeLabel,
      sourceLabel: getSourceLabel(slide, typeLabel),
      isRemoved: removedSlideIds.has(slide.slideId),
    };
  });
