import type {
  PresentationMap,
  PresentationSlide,
} from './presentationMappingService';
import {
  resolveChartBlock,
  resolveDerivedTableSourceRange,
  resolveDerivedTableSummaryText,
  resolveInsightBlock,
  resolveInsightContent,
  resolveSpreadsheetPlainText,
  resolveSpreadsheetTableModel,
  formatTableModelAsPlainText,
  resolveTextBlockHtml,
  resolveTextBlockPlainText,
} from './presentationContentRegistry';
import { aiProvider } from './aiProvider';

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
  isDense: boolean;
  densityReasons: Array<'charCount' | 'paragraphCount' | 'height'>;
  qualityFlags?: SlideQualityFlag[];
  qualitySeverity?: SlideQualitySeverity;
  qualityHints?: string[];
  hasFlowIssue?: boolean;
  flowType?: SlideFlowType;
  flowReason?: string;
  flowHint?: SlideFlowHint;
};

export type SlideQualityFlag =
  | 'generic-title'
  | 'data-without-takeaway'
  | 'overloaded-slide'
  | 'chart-without-narrative';

export type SlideQualitySeverity = 'low' | 'medium' | 'high';

export type SlideFlowType = 'abrupt' | 'redundant' | 'missing-bridge';

export type SlideFlowHint = {
  kind: SlideFlowType;
  label: string;
  suggestion: string;
};

export type CondensedSlidePreview = {
  slideId: string;
  title: string;
  bullets: string[];
  condensedText: string;
  origin: 'ai' | 'sample';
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

const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');
const hasVisibleText = (text: string) => text.replace(/\s/g, '').length > 0;

const SLIDE_WIDTH = 13.33;
const SLIDE_HEIGHT = 7.5;
const TOP_MARGIN = 0.6;
const BOTTOM_MARGIN = 0.8;
const CONTENT_MARGIN_X = 0.85;
const TITLE_HEIGHT = 0.85;
const TITLE_BODY_PADDING = 0.35;
const BODY_START_Y = TOP_MARGIN + TITLE_HEIGHT + TITLE_BODY_PADDING;
const BODY_MAX_HEIGHT = SLIDE_HEIGHT - BOTTOM_MARGIN - BODY_START_Y;
const BODY_WIDTH = SLIDE_WIDTH - CONTENT_MARGIN_X * 2;
const POINTS_PER_INCH = 72;
const CHAR_WIDTH_FACTOR = 0.52;
const BODY_FONT_SIZE = 18;
const APPENDIX_BODY_FONT_SIZE = 17;
const INSIGHT_FONT_SIZE = 24;
const BODY_LINE_SPACING = 1.22;
const INSIGHT_LINE_SPACING = 1.18;
const MAX_BULLETS_PER_SLIDE = 5;
const BULLET_MAX_LINES = 2;

const AI_TEXT_CHAR_LIMIT = 3800;
const AI_MAX_TOKENS = 500;
const AI_TEMPERATURE = 0.45;
export const TABLE_SAMPLE_ROW_LIMIT = 5;

const isTableCellPopulated = (value: string | number | boolean | null) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
};

export const hasVisibleTableRow = (row: Array<string | number | boolean | null>) =>
  row.some((value) => isTableCellPopulated(value));

const TONE_INSTRUCTIONS: Record<PresentationTone, string> = {
  executive: 'a concise, action-oriented executive summary tone',
  academic: 'a formal, precise academic tone with clarity and nuance',
  sales: 'a persuasive, benefit-driven sales tone focused on outcomes',
};

const estimateCharsPerLine = (fontSize: number) => {
  const widthPoints = BODY_WIDTH * POINTS_PER_INCH;
  const avgCharWidth = fontSize * CHAR_WIDTH_FACTOR;
  return Math.max(1, Math.floor(widthPoints / avgCharWidth));
};

const estimateParagraphLines = (paragraph: string, charsPerLine: number) => {
  return paragraph.split('\n').reduce((total, line) => {
    const length = line.length;
    return total + Math.max(1, Math.ceil(length / charsPerLine));
  }, 0);
};

const estimateLineCount = (text: string, fontSize: number) => {
  if (!hasVisibleText(text)) return 0;
  const charsPerLine = estimateCharsPerLine(fontSize);
  const paragraphs = text.split(/\n\n/);
  return paragraphs.reduce(
    (total, paragraph) => total + estimateParagraphLines(paragraph, charsPerLine),
    0,
  );
};

const estimateMaxLines = (fontSize: number, lineSpacing: number) => {
  const lineHeightInches = (fontSize * lineSpacing) / POINTS_PER_INCH;
  return Math.max(1, Math.floor(BODY_MAX_HEIGHT / lineHeightInches));
};

const splitIntoSentences = (text: string) => {
  const sentences: string[] = [];
  let buffer = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1] ?? '';
    buffer += char;
    if (char === '.' || char === '!' || char === '?') {
      if (!next || next === ' ' || next === '\n') {
        const trimmed = buffer.trim();
        if (trimmed) sentences.push(trimmed);
        buffer = '';
      }
    }
  }
  const remainder = buffer.trim();
  if (remainder) sentences.push(remainder);
  return sentences;
};

const clampBulletLength = (text: string, maxChars: number) => {
  if (text.length <= maxChars) return text;
  const trimmed = text.slice(0, maxChars).trimEnd();
  const lastSpace = trimmed.lastIndexOf(' ');
  const safe =
    lastSpace > Math.floor(maxChars * 0.6) ? trimmed.slice(0, lastSpace) : trimmed;
  return `${safe}...`;
};

const hashString = (value: string) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
};

const createSeededRng = (seed: number) => {
  let state = seed || 1;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
};

const shuffleWithSeed = <T,>(values: T[], seed: number) => {
  if (values.length <= 1) return values;
  const rng = createSeededRng(seed);
  const next = [...values];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
  }
  return next;
};

const buildBulletPreviewText = (
  text: string,
  fontSize: number,
  regenerationKey = 0,
) => {
  if (!hasVisibleText(text)) return [];
  const normalized = normalizeLineBreaks(text);
  const paragraphs = normalized
    .split(/\n\n+/)
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const baseChars = estimateCharsPerLine(fontSize) * BULLET_MAX_LINES;
  const maxChars = Math.max(
    20,
    Math.floor(baseChars * (regenerationKey % 2 === 0 ? 1 : 0.85)),
  );
  const bullets: string[] = [];

  for (const [paragraphIndex, paragraph] of paragraphs.entries()) {
    let sentences = splitIntoSentences(paragraph);
    if (regenerationKey > 0 && sentences.length > 1) {
      const seed = hashString(`${paragraphIndex}:${regenerationKey}:${paragraph}`);
      sentences = shuffleWithSeed(sentences, seed);
    }
    if (!sentences.length) continue;
    let buffer = '';
    for (const sentence of sentences) {
      const next = buffer ? `${buffer} ${sentence}` : sentence;
      if (!buffer || next.length <= maxChars) {
        buffer = next;
      } else {
        bullets.push(clampBulletLength(buffer, maxChars));
        buffer = sentence;
      }
      if (bullets.length >= MAX_BULLETS_PER_SLIDE) break;
    }
    if (bullets.length >= MAX_BULLETS_PER_SLIDE) break;
    if (buffer) bullets.push(clampBulletLength(buffer, maxChars));
    if (bullets.length >= MAX_BULLETS_PER_SLIDE) break;
  }

  if (!bullets.length) {
    const fallback = normalized.replace(/\s+/g, ' ').trim();
    if (fallback) bullets.push(clampBulletLength(fallback, maxChars));
  }

  const trimmed = bullets.slice(0, MAX_BULLETS_PER_SLIDE);
  if (regenerationKey > 0 && trimmed.length > 1) {
    const shift = regenerationKey % trimmed.length;
    return trimmed.slice(shift).concat(trimmed.slice(0, shift));
  }
  return trimmed;
};

const parseAIBullets = (text: string) =>
  text
    .split(/\n+/)
    .map((line) => line.replace(/^\s*[-*_•]+\s*/, '').trim())
    .filter(Boolean)
    .slice(0, MAX_BULLETS_PER_SLIDE);

const buildAiCondensePrompt = (
  title: string,
  text: string,
  tone: PresentationTone,
  regenerationKey: number,
) => {
  const toneInstruction = TONE_INSTRUCTIONS[tone];
  const regenHint =
    regenerationKey > 0
      ? `This is regeneration attempt #${regenerationKey}. Please provide fresh wording while keeping the meaning.`
      : 'Provide a concise, high-impact summary.';
  return `
Slide title: ${title}
Tone: ${toneInstruction}

${regenHint}

Summarize the slide content below into 3-5 concise bullet points. Each bullet must start with "- " and stay under 140 characters. Provide only the bullet list, no explanations.

Slide content:
${text}
`;
};

const buildAiCondensedBullets = async (
  text: string,
  title: string,
  tone: PresentationTone,
  regenerationKey: number,
  fontSize: number,
) => {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const snippet =
    trimmed.length > AI_TEXT_CHAR_LIMIT
      ? `${trimmed.slice(0, AI_TEXT_CHAR_LIMIT).trim()}`
      : trimmed;
  const prompt = buildAiCondensePrompt(title, snippet, tone, regenerationKey);

  try {
    const response = await aiProvider.runPrompt(prompt, {
      temperature: AI_TEMPERATURE,
      maxTokens: AI_MAX_TOKENS,
    });
    const bullets = parseAIBullets(response);
    if (bullets.length) return bullets;
  } catch (error) {
    console.warn('[Condense] AI prompt failed:', error);
  }

  return buildBulletPreviewText(text, fontSize, regenerationKey);
};

const formatTableValue = (value: string | number | boolean | null) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const buildTableSampleBullets = (slide: PresentationSlide) => {
  const blockIds = slide.sourceBlockIds ?? [];
  for (const blockId of blockIds) {
    const tableModel = resolveSpreadsheetTableModel(blockId);
    if (!tableModel || !tableModel.columns.length) continue;
    const visibleRows = tableModel.rows.filter(hasVisibleTableRow);
    if (!visibleRows.length) continue;
    const sampleRows = visibleRows.slice(0, TABLE_SAMPLE_ROW_LIMIT);
    const columnNames = tableModel.columns.join(', ');
    const columnBullet = `Columns: ${columnNames}`;
    const rowBullets = sampleRows.map((row, rowIndex) => {
      const cellDetails = row
        .map((value, colIndex) => {
          const columnName =
            tableModel.columns[colIndex] ?? `Column ${colIndex + 1}`;
          const cellText = formatTableValue(value).trim() || '—';
          return `${columnName}: ${cellText}`;
        })
        .join(', ');
      return `Row ${rowIndex + 1}: ${cellDetails}`;
    });
    const summaryBullet = `Showing sample rows (${sampleRows.length} of ${visibleRows.length} total).`;
    return [columnBullet, ...rowBullets, summaryBullet];
  }
  return [];
};

const joinBulletsAsPlainText = (bullets: string[]) =>
  bullets.map((bullet) => `- ${bullet}`).join('\n');

const resolveDerivedTableLabel = (blockId: string) => {
  const summary = resolveDerivedTableSummaryText(blockId);
  if (summary && summary.trim()) return summary;
  const range = resolveDerivedTableSourceRange(blockId);
  if (range === null || range === undefined) return null;
  if (range.trim()) {
    return `Appendix data derived from: ${range}`;
  }
  return 'Appendix data derived from:';
};

const resolveSlideBodyText = (slide: PresentationSlide) => {
  if (slide.slideType === 'chart') return '';
  const blockIds = slide.sourceBlockIds ?? [];
  if (!blockIds.length) return '';
  const parts: string[] = [];
  blockIds.forEach((blockId) => {
    const textHtml = resolveTextBlockHtml(blockId);
    if (textHtml !== null && textHtml !== undefined) {
      const text = resolveTextBlockPlainText(blockId, textHtml) ?? '';
      if (text) parts.push(normalizeLineBreaks(text));
      return;
    }

    const insightBlock = resolveInsightBlock(blockId);
    if (insightBlock) {
      const insight = resolveInsightContent(blockId);
      if (insight?.paragraphs?.length) {
        parts.push(normalizeLineBreaks(insight.paragraphs.join('\n\n')));
      }
      return;
    }

    const derivedRange = resolveDerivedTableSourceRange(blockId);
    if (derivedRange !== null && derivedRange !== undefined) {
      const summary = resolveDerivedTableLabel(blockId);
      if (summary) parts.push(normalizeLineBreaks(summary));
      return;
    }

    const chartBlock = resolveChartBlock(blockId);
    if (chartBlock) {
      return;
    }

    const tableModel = resolveSpreadsheetTableModel(blockId);
    if (tableModel) {
      if (tableModel.kind === 'inserted-source') {
        console.info('TableSlideModel — inserted-source');
      }
      const tableText = formatTableModelAsPlainText(tableModel);
      if (tableText) {
        parts.push(normalizeLineBreaks(tableText));
      }
      return;
    }

    const spreadsheetText = resolveSpreadsheetPlainText(blockId);
    if (spreadsheetText && spreadsheetText.trim()) {
      parts.push(normalizeLineBreaks(spreadsheetText));
    }
  });

  return parts.filter((text) => hasVisibleText(text)).join('\n\n');
};

const GENERIC_TITLE_SET = new Set([
  'executive summary',
  'overview',
  'key findings',
  'introduction',
]);
const CONCLUSION_TITLE_SET = new Set([
  'recommendation',
  'recommendations',
  'conclusion',
  'conclusions',
  'summary',
  'executive summary',
]);

const normalizeTitle = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();

const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

const countBulletLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[-*•–]\s+/.test(line)).length;

const getSlideContentSignals = (slide: PresentationSlide) => {
  const blockIds = slide.sourceBlockIds ?? [];
  if (!blockIds.length) {
    return {
      hasChart: slide.slideType === 'chart',
      hasDerivedTable: false,
      hasInsight: false,
      hasText: false,
      resolvedText: '',
    };
  }

  let hasChart = slide.slideType === 'chart';
  let hasDerivedTable = false;
  let hasInsight = false;
  let hasText = false;
  const resolvedParts: string[] = [];

  blockIds.forEach((blockId) => {
    const textHtml = resolveTextBlockHtml(blockId);
    if (textHtml !== null && textHtml !== undefined) {
      const text = resolveTextBlockPlainText(blockId, textHtml) ?? '';
      if (hasVisibleText(text)) {
        hasText = true;
        resolvedParts.push(normalizeLineBreaks(text));
      }
      return;
    }

    const insightBlock = resolveInsightBlock(blockId);
    if (insightBlock) {
      const insight = resolveInsightContent(blockId);
      if (insight?.paragraphs?.length) {
        hasInsight = true;
        resolvedParts.push(normalizeLineBreaks(insight.paragraphs.join('\n\n')));
      }
      return;
    }

    const derivedRange = resolveDerivedTableSourceRange(blockId);
    if (derivedRange !== null && derivedRange !== undefined) {
      hasDerivedTable = true;
      const summary = resolveDerivedTableLabel(blockId);
      if (summary) resolvedParts.push(normalizeLineBreaks(summary));
      return;
    }

    const chartBlock = resolveChartBlock(blockId);
    if (chartBlock) {
      hasChart = true;
      return;
    }

    const spreadsheetText = resolveSpreadsheetPlainText(blockId);
    if (spreadsheetText && spreadsheetText.trim()) {
      hasText = true;
      resolvedParts.push(normalizeLineBreaks(spreadsheetText));
    }
  });

  return {
    hasChart,
    hasDerivedTable,
    hasInsight,
    hasText,
    resolvedText: resolvedParts.filter((text) => hasVisibleText(text)).join('\n\n'),
  };
};

const buildQualitySignals = (slide: PresentationSlide) => {
  const flags: SlideQualityFlag[] = [];
  const hints: string[] = [];
  const title = slide.title?.trim() ?? '';
  const normalizedTitle = normalizeTitle(title);
  if (normalizedTitle && GENERIC_TITLE_SET.has(normalizedTitle)) {
    flags.push('generic-title');
    hints.push('Title may be too generic for a presentation slide.');
  }

  const signals = getSlideContentSignals(slide);
  const hasNarrative = signals.hasInsight || signals.hasText;
  if ((signals.hasChart || signals.hasDerivedTable) && !hasNarrative) {
    flags.push('data-without-takeaway');
    hints.push('Data appears without supporting takeaway text.');
  }
  if (signals.hasChart && !hasNarrative) {
    flags.push('chart-without-narrative');
    hints.push('Chart appears without explanatory narrative.');
  }

  const text = normalizeLineBreaks(signals.resolvedText);
  const paragraphs = text
    ? text.split(/\n\n+/).map((value) => value.trim()).filter(Boolean)
    : [];
  const paragraphCount = paragraphs.length;
  const bulletCount = countBulletLines(text);
  const sentences = splitSentences(text);
  const sentenceLengths = sentences.map((sentence) => sentence.length);
  const averageSentenceLength = sentenceLengths.length
    ? sentenceLengths.reduce((sum, length) => sum + length, 0) / sentenceLengths.length
    : 0;
  const maxSentenceLength = sentenceLengths.length ? Math.max(...sentenceLengths) : 0;

  const isOverloaded =
    bulletCount >= 7 ||
    paragraphCount >= 5 ||
    averageSentenceLength >= 180 ||
    maxSentenceLength >= 260;
  if (isOverloaded) {
    flags.push('overloaded-slide');
    hints.push('Text density suggests the slide may be overloaded.');
  }

  let severity: SlideQualitySeverity | undefined;
  if (flags.includes('overloaded-slide')) {
    severity = 'high';
  } else if (
    flags.includes('data-without-takeaway') ||
    flags.includes('chart-without-narrative')
  ) {
    severity = 'medium';
  } else if (flags.length > 0) {
    severity = 'low';
  }

  return {
    qualityFlags: flags,
    qualitySeverity: severity,
    qualityHints: hints,
  };
};

const isAppendixSlide = (slide: PresentationSlide) =>
  slide.importance === 'appendix' || slide.slideType === 'data';

const normalizeFlowText = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

const tokenizeFlowText = (text: string) =>
  normalizeFlowText(text).split(' ').filter(Boolean);

const computeTokenSimilarity = (aTokens: string[], bTokens: string[]) => {
  if (!aTokens.length || !bTokens.length) return 0;
  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  let shared = 0;
  aSet.forEach((token) => {
    if (bSet.has(token)) shared += 1;
  });
  const union = new Set([...aSet, ...bSet]).size;
  return union === 0 ? 0 : shared / union;
};

const buildFlowSignals = (slides: PresentationSlide[]) => {
  const issues = new Map<
    string,
    { hasFlowIssue: boolean; flowType?: SlideFlowType; flowReason?: string }
  >();
  const similarityThreshold = 0.82;
  const flowTexts = slides.map((slide) => {
    const body = resolveSlideBodyText(slide);
    return tokenizeFlowText(`${slide.title ?? ''} ${body}`);
  });

  slides.forEach((slide, index) => {
    if (isAppendixSlide(slide)) {
      issues.set(slide.slideId, { hasFlowIssue: false });
      return;
    }

    const prev = index > 0 ? slides[index - 1] : null;
    const next = index < slides.length - 1 ? slides[index + 1] : null;
    const normalizedTitle = normalizeTitle(slide.title ?? '');
    const prevTitle = prev ? normalizeTitle(prev.title ?? '') : '';

    const isGenericTitle =
      normalizedTitle.length > 0 && GENERIC_TITLE_SET.has(normalizedTitle);
    const prevIsAppendix = prev ? isAppendixSlide(prev) : false;

    let redundantMatchIndex: number | null = null;
    if (slide.slideType === 'text' || slide.slideType === 'insight') {
      for (let i = 0; i < index; i += 1) {
        const candidate = slides[i];
        if (isAppendixSlide(candidate)) continue;
        if (candidate.slideType !== 'text' && candidate.slideType !== 'insight') {
          continue;
        }
        const similarity = computeTokenSimilarity(flowTexts[index], flowTexts[i]);
        if (similarity >= similarityThreshold) {
          redundantMatchIndex = i;
          break;
        }
      }
    }

    if (redundantMatchIndex !== null) {
      issues.set(slide.slideId, {
        hasFlowIssue: true,
        flowType: 'redundant',
        flowReason: 'Possibly redundant',
      });
      return;
    }

    const isMissingBridge =
      (slide.slideType === 'chart' &&
        (!next || (next.slideType !== 'insight' && next.slideType !== 'text'))) ||
      (slide.slideType === 'data' &&
        next !== null &&
        (next.slideType === 'text' || next.slideType === 'insight') &&
        CONCLUSION_TITLE_SET.has(normalizeTitle(next.title ?? '')));
    if (isMissingBridge) {
      issues.set(slide.slideId, {
        hasFlowIssue: true,
        flowType: 'missing-bridge',
        flowReason: 'Transition may be missing',
      });
      return;
    }

    const isAbrupt =
      (prevIsAppendix && !isAppendixSlide(slide)) ||
      (prev?.slideType === 'chart' && isGenericTitle && index > 0);
    if (isAbrupt) {
      issues.set(slide.slideId, {
        hasFlowIssue: true,
        flowType: 'abrupt',
        flowReason: 'Abrupt topic change',
      });
      return;
    }

    issues.set(slide.slideId, { hasFlowIssue: false });
  });

  return issues;
};

const buildFlowHint = (flowType?: SlideFlowType): SlideFlowHint | undefined => {
  if (!flowType) return undefined;
  switch (flowType) {
    case 'redundant':
      return {
        kind: 'redundant',
        label: 'Possibly redundant',
        suggestion: 'Consider merging with the previous slide or removing one.',
      };
    case 'missing-bridge':
      return {
        kind: 'missing-bridge',
        label: 'Transition may be missing',
        suggestion: 'Add a 1-2 line transition slide or a bridging sentence.',
      };
    case 'abrupt':
      return {
        kind: 'abrupt',
        label: 'Abrupt topic change',
        suggestion: 'Add a short bridge explaining why the next slide follows.',
      };
    default:
      return undefined;
  }
};

const buildDensitySignals = (slide: PresentationSlide) => {
  const text = resolveSlideBodyText(slide);
  const normalized = normalizeLineBreaks(text);
  const paragraphs = normalized
    ? normalized.split(/\n\n+/).map((value) => value.trim()).filter(Boolean)
    : [];
  const paragraphCount = paragraphs.length;
  const charCount = normalized.length;
  const isInsight = slide.slideType === 'insight';
  const isAppendix = slide.slideType === 'data' || slide.importance === 'appendix';
  const fontSize = isInsight
    ? INSIGHT_FONT_SIZE
    : isAppendix
      ? APPENDIX_BODY_FONT_SIZE
      : BODY_FONT_SIZE;
  const lineSpacing = isInsight ? INSIGHT_LINE_SPACING : BODY_LINE_SPACING;
  // Deterministic height estimation mirrors export layout geometry.
  const estimatedLineCount = estimateLineCount(normalized, fontSize);
  const maxLines = estimateMaxLines(fontSize, lineSpacing);

  const densityReasons: Array<'charCount' | 'paragraphCount' | 'height'> = [];
  if (charCount > 700) densityReasons.push('charCount');
  if (paragraphCount > 4) densityReasons.push('paragraphCount');
  if (estimatedLineCount > maxLines) densityReasons.push('height');
  return {
    charCount,
    paragraphCount,
    estimatedLineCount,
    isDense: densityReasons.length > 0,
    densityReasons,
  };
};

// Preview-only signal for the AI panel; deterministic and non-mutating.
export const hasDenseSlides = (source: PresentationPreviewSource | null) => {
  if (!source) return false;
  return source.map.slides.some((slide) => buildDensitySignals(slide).isDense);
};

export const buildPresentationMapKey = (map: PresentationMap) =>
  map.slides
    .map((slide) => `${slide.slideId}:${slide.title}:${slide.slideType}:${slide.importance}`)
    .join('|');

// Preview recompute key (map structure + explicit preview key).
export const buildPresentationPreviewRevisionKey = (
  source: PresentationPreviewSource | null,
  previewKey = 0,
) => {
  if (!source) return '';
  return `${buildPresentationMapKey(source.map)}:${previewKey}`;
};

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
): PresentationOutlineItem[] => {
  const flowIssues = buildFlowSignals(source.map.slides);
  return source.map.slides.map((slide) => {
    const typeLabel = getSlideTypeLabel(slide);
    const density = buildDensitySignals(slide);
    const quality = buildQualitySignals(slide);
    const flow = flowIssues.get(slide.slideId);
    return {
      slideId: slide.slideId,
      title: slide.title?.trim() || typeLabel,
      typeLabel,
      sourceLabel: getSourceLabel(slide, typeLabel),
      isRemoved: removedSlideIds.has(slide.slideId),
      isDense: density.isDense,
      densityReasons: density.densityReasons,
      qualityFlags: quality.qualityFlags.length ? quality.qualityFlags : undefined,
      qualitySeverity: quality.qualitySeverity,
      qualityHints: quality.qualityHints.length ? quality.qualityHints : undefined,
      hasFlowIssue: flow?.hasFlowIssue,
      flowType: flow?.flowType,
      flowReason: flow?.flowReason,
      flowHint: flow?.hasFlowIssue ? buildFlowHint(flow?.flowType) : undefined,
    };
  });
};

export const buildCondensedSlidePreview = async (
  source: PresentationPreviewSource,
  slideId: string,
  tone: PresentationTone,
  regenerationKey = 0,
): Promise<CondensedSlidePreview | null> => {
  const slide = source.map.slides.find((entry) => entry.slideId === slideId);
  if (!slide) return null;
  const typeLabel = getSlideTypeLabel(slide);
  const title = slide.title?.trim() || typeLabel;

  if (slide.slideType === 'chart') {
    return null;
  }

  if (slide.slideType === 'text' || slide.slideType === 'insight') {
    const text = resolveSlideBodyText(slide);
    if (!hasVisibleText(text)) return null;
    const isInsight = slide.slideType === 'insight';
    const isAppendix = slide.slideType === 'data' || slide.importance === 'appendix';
    const fontSize = isInsight
      ? INSIGHT_FONT_SIZE
      : isAppendix
        ? APPENDIX_BODY_FONT_SIZE
        : BODY_FONT_SIZE;
    const bullets = await buildAiCondensedBullets(
      text,
      title,
      tone,
      regenerationKey,
      fontSize,
    );
    if (!bullets.length) return null;
    return {
      slideId: slide.slideId,
      title,
      bullets,
      condensedText: joinBulletsAsPlainText(bullets),
      origin: 'ai',
    };
  }

  if (slide.slideType === 'data') {
    const bullets = buildTableSampleBullets(slide);
    if (!bullets.length) return null;
    return {
      slideId: slide.slideId,
      title,
      bullets,
      condensedText: joinBulletsAsPlainText(bullets),
      origin: 'sample',
    };
  }

  return null;
};
