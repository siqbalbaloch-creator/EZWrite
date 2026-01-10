import PptxGenJS from 'pptxgenjs';
import type {
  PresentationExportContentBlock,
  PresentationExportModel,
  PresentationExportSlide,
  PresentationTone,
} from './presentationExportModel';

type ToneStyle = {
  scale: number;
  lineSpacing: number;
  bulletSpacing: number;
  bulletIndent: number;
};

const TONE_STYLES: Record<PresentationTone, ToneStyle> = {
  executive: { scale: 1.0, lineSpacing: 1.25, bulletSpacing: 6, bulletIndent: 20 },
  academic: { scale: 0.95, lineSpacing: 1.15, bulletSpacing: 4, bulletIndent: 18 },
  sales: { scale: 1.05, lineSpacing: 1.3, bulletSpacing: 8, bulletIndent: 22 },
};

const COLORS = {
  background: 'FFFFFF',
  text: '111827',
  muted: '6B7280',
  border: 'E5E7EB',
};
const CHART_COLORS = ['1F2937', '4B5563', '6B7280', '9CA3AF'];
const PPTX_CHART_TYPE =
  (PptxGenJS as unknown as { ChartType?: Record<string, string> }).ChartType ??
  (PptxGenJS as unknown as { default?: { ChartType?: Record<string, string> } })
    .default?.ChartType;
const CHART_TYPE_MAP = {
  bar: PPTX_CHART_TYPE?.bar ?? 'bar',
  line: PPTX_CHART_TYPE?.line ?? 'line',
  pie: PPTX_CHART_TYPE?.pie ?? 'pie',
};

const SLIDE_LAYOUT = 'LAYOUT_WIDE';
const SLIDE_WIDTH = 13.33;
const SLIDE_HEIGHT = 7.5;

const TOP_MARGIN = 0.5;
const BOTTOM_MARGIN = 1.0;
const TITLE_BOX = { x: 0.7, y: TOP_MARGIN, w: 11.9, h: 0.8 };
const TITLE_BODY_PADDING = 0.3;
const BODY_START_Y = TITLE_BOX.y + TITLE_BOX.h + TITLE_BODY_PADDING;
const BODY_MAX_HEIGHT = SLIDE_HEIGHT - BOTTOM_MARGIN - BODY_START_Y;
const BODY_BOX = {
  x: 0.9,
  y: BODY_START_Y,
  w: 11.6,
  h: BODY_MAX_HEIGHT,
};
const TITLE_SLIDE_BOX = { x: 1.0, y: 2.4, w: 11.3, h: 1.2 };
const CHART_BOX = { x: 0.9, y: 1.6, w: 11.6, h: 4.3 };
const SHAPE_RECT =
  (PptxGenJS as unknown as { ShapeType?: { rect?: string } }).ShapeType?.rect ??
  (PptxGenJS as unknown as { default?: { ShapeType?: { rect?: string } } })
    .default?.ShapeType?.rect ??
  'rect';

const scaled = (value: number, tone: ToneStyle) =>
  Math.round(value * tone.scale);

const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');

const hasVisibleText = (text: string) => text.replace(/\s/g, '').length > 0;
const DEV_PPTX_LAYOUT_DEBUG = false;
const POINTS_PER_INCH = 72;
const BODY_FONT_SIZE = 18;
const CHAR_WIDTH_FACTOR = 0.52;

const extractAppendixSource = (summary: string) => {
  const trimmed = summary.trim();
  if (!hasVisibleText(trimmed)) return '';
  const appendixPrefix = 'Appendix data derived from:';
  if (trimmed.toLowerCase().startsWith(appendixPrefix.toLowerCase())) {
    return trimmed.slice(appendixPrefix.length).trim();
  }
  const match = trimmed.match(/derived from\s*:?\s*(.+)$/i);
  if (match?.[1]) {
    return match[1].trim();
  }
  return trimmed;
};

const buildBodyText = (blocks: PresentationExportContentBlock[]) => {
  const parts: string[] = [];
  blocks.forEach((block) => {
    switch (block.kind) {
      case 'text':
        parts.push(normalizeLineBreaks(block.text));
        break;
      case 'insight':
        parts.push(normalizeLineBreaks(block.text));
        break;
      case 'derived_table': {
        const summary = normalizeLineBreaks(block.summary);
        if (hasVisibleText(summary)) {
          parts.push(summary);
        } else {
          const source = extractAppendixSource(block.summary);
          const placeholder = source
            ? `Appendix data derived from: ${source}`
            : 'Appendix data derived from:';
          parts.push(placeholder);
        }
        break;
      }
      case 'chart':
        parts.push('Chart placeholder');
        break;
      default:
        break;
    }
  });

  return parts
    .filter((text) => hasVisibleText(text))
    .join('\n\n');
};

const addSlideTitle = (
  slide: PptxGenJS.Slide,
  title: string,
  tone: ToneStyle,
  options?: { align?: PptxGenJS.AlignH; y?: number; h?: number; bold?: boolean },
) => {
  if (!title.trim()) return;
  slide.addText(title, {
    x: TITLE_BOX.x,
    y: options?.y ?? TITLE_BOX.y,
    w: TITLE_BOX.w,
    h: options?.h ?? TITLE_BOX.h,
    fontSize: scaled(30, tone),
    fontFace: 'Calibri',
    color: COLORS.text,
    bold: options?.bold ?? true,
    align: options?.align ?? 'left',
    valign: 'middle',
  });
};

const addAppendixLabel = (slide: PptxGenJS.Slide, tone: ToneStyle) => {
  slide.addText('Appendix', {
    x: SLIDE_WIDTH - 2.2,
    y: 0.3,
    w: 1.6,
    h: 0.3,
    fontSize: scaled(10, tone),
    fontFace: 'Calibri',
    color: COLORS.muted,
    align: 'right',
    valign: 'middle',
  });
};

const addBodyContent = (
  slide: PptxGenJS.Slide,
  text: string,
  tone: ToneStyle,
) => {
  if (!hasVisibleText(text)) return;
  slide.addText(text, {
    x: BODY_BOX.x,
    y: BODY_START_Y,
    w: BODY_BOX.w,
    h: BODY_MAX_HEIGHT,
    fontSize: scaled(BODY_FONT_SIZE, tone),
    fontFace: 'Calibri',
    color: COLORS.text,
    valign: 'top',
    lineSpacingMultiple: tone.lineSpacing,
    paraSpaceAfter: 0,
  });
};

const addInsightBody = (
  slide: PptxGenJS.Slide,
  text: string,
  tone: ToneStyle,
) => {
  if (!text.trim()) return;
  slide.addText(text, {
    x: BODY_BOX.x,
    y: BODY_BOX.y,
    w: BODY_BOX.w,
    h: BODY_BOX.h,
    fontSize: scaled(24, tone),
    fontFace: 'Calibri',
    color: COLORS.text,
    bold: true,
    align: 'center',
    valign: 'middle',
    lineSpacingMultiple: tone.lineSpacing,
  });
};

const addChartPlaceholder = (
  slide: PptxGenJS.Slide,
  tone: ToneStyle,
) => {
  slide.addShape(SHAPE_RECT, {
    x: CHART_BOX.x,
    y: CHART_BOX.y,
    w: CHART_BOX.w,
    h: CHART_BOX.h,
    fill: { color: COLORS.background },
    line: { color: COLORS.border, pt: 1 },
  });
  slide.addText('Chart placeholder', {
    x: CHART_BOX.x,
    y: CHART_BOX.y + CHART_BOX.h / 2 - 0.3,
    w: CHART_BOX.w,
    h: 0.6,
    fontSize: scaled(14, tone),
    fontFace: 'Calibri',
    color: COLORS.muted,
    align: 'center',
    valign: 'middle',
  });
};

const findChartBlockForSlide = (exportSlide: PresentationExportSlide) => {
  const chartBlocks = exportSlide.contentBlocks.filter(
    (block) => block.kind === 'chart',
  );
  if (chartBlocks.length === 0) return null;
  const matched = chartBlocks.find((block) =>
    exportSlide.slideId.endsWith(`_${block.sourceBlockId}`),
  );
  return matched ?? chartBlocks[0];
};

const addChartContent = (
  slide: PptxGenJS.Slide,
  exportSlide: PresentationExportSlide,
  tone: ToneStyle,
) => {
  const chartBlock = findChartBlockForSlide(exportSlide);
  const labels = chartBlock?.labels ?? [];
  const values = chartBlock?.values ?? [];
  const count = Math.min(labels.length, values.length);
  if (!chartBlock || count === 0) {
    addChartPlaceholder(slide, tone);
    return;
  }

  const chartType = chartBlock.chartType ?? 'bar';
  const data = [
    {
      name: chartBlock.caption || 'Series',
      labels: labels.slice(0, count),
      values: values.slice(0, count),
    },
  ];

  try {
    slide.addChart(CHART_TYPE_MAP[chartType] ?? CHART_TYPE_MAP.bar, data, {
      x: CHART_BOX.x,
      y: CHART_BOX.y,
      w: CHART_BOX.w,
      h: CHART_BOX.h,
      chartColors: CHART_COLORS,
    });
  } catch {
    addChartPlaceholder(slide, tone);
  }
};

const applyNotes = (slide: PptxGenJS.Slide, notes?: string) => {
  if (!notes?.trim()) return;
  if (typeof slide.addNotes === 'function') {
    slide.addNotes(notes);
  }
};

const estimateCharsPerLine = (fontSize: number) => {
  const widthPoints = BODY_BOX.w * POINTS_PER_INCH;
  const avgCharWidth = fontSize * CHAR_WIDTH_FACTOR;
  return Math.max(1, Math.floor(widthPoints / avgCharWidth));
};

const estimateParagraphLines = (paragraph: string, charsPerLine: number) => {
  return paragraph.split('\n').reduce((total, line) => {
    const length = line.length;
    return total + Math.max(1, Math.ceil(length / charsPerLine));
  }, 0);
};

const splitBodyTextIntoChunks = (text: string, tone: ToneStyle) => {
  if (!hasVisibleText(text)) return [text];
  const fontSize = scaled(BODY_FONT_SIZE, tone);
  const charsPerLine = estimateCharsPerLine(fontSize);
  const lineHeightInches = (fontSize * tone.lineSpacing) / POINTS_PER_INCH;
  const paragraphs = text.split(/\n\n/);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLines = 0;

  paragraphs.forEach((paragraph) => {
    const paragraphLines = estimateParagraphLines(paragraph, charsPerLine);
    const paragraphHeight = paragraphLines * lineHeightInches;
    if (current.length === 0) {
      current.push(paragraph);
      currentLines = paragraphLines;
      if (paragraphHeight > BODY_MAX_HEIGHT) {
        chunks.push(current.join('\n\n'));
        current = [];
        currentLines = 0;
      }
      return;
    }

    const nextLines = currentLines + 1 + paragraphLines;
    const nextHeight = nextLines * lineHeightInches;
    if (nextHeight > BODY_MAX_HEIGHT) {
      chunks.push(current.join('\n\n'));
      current = [paragraph];
      currentLines = paragraphLines;
      if (paragraphHeight > BODY_MAX_HEIGHT) {
        chunks.push(current.join('\n\n'));
        current = [];
        currentLines = 0;
      }
      return;
    }

    current.push(paragraph);
    currentLines = nextLines;
  });

  if (current.length > 0) {
    chunks.push(current.join('\n\n'));
  }

  return chunks.length ? chunks : [text];
};

const buildContinuedTitle = (title: string) => {
  if (!title.trim()) return title;
  return `${title} (continued)`;
};

const renderPaginatedBodySlides = (
  pptx: PptxGenJS,
  exportSlide: PresentationExportSlide,
  tone: ToneStyle,
  options: { isAppendix: boolean },
) => {
  const bodyText = buildBodyText(exportSlide.contentBlocks);
  // Paginate only within the fixed body area using deterministic line estimates.
  const chunks = splitBodyTextIntoChunks(bodyText, tone);
  if (DEV_PPTX_LAYOUT_DEBUG) {
    const counts = chunks.map((chunk) => chunk.length).join(', ');
    console.log(
      `[PptxLayout] ${exportSlide.slideId} chunks=${chunks.length} chars=[${counts}]`,
    );
  }
  chunks.forEach((chunk, index) => {
    const slide = pptx.addSlide();
    slide.background = { color: COLORS.background };
    if (options.isAppendix) {
      addAppendixLabel(slide, tone);
    }
    const title =
      index === 0 ? exportSlide.title : buildContinuedTitle(exportSlide.title);
    addSlideTitle(slide, title, tone);
    addBodyContent(slide, chunk, tone);
    if (index === 0) {
      applyNotes(slide, exportSlide.notes);
    }
  });
};

const renderSlide = (
  pptx: PptxGenJS,
  exportSlide: PresentationExportSlide,
  tone: ToneStyle,
) => {
  switch (exportSlide.slideType) {
    case 'title': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      if (exportSlide.title.trim()) {
        slide.addText(exportSlide.title, {
          x: TITLE_SLIDE_BOX.x,
          y: TITLE_SLIDE_BOX.y,
          w: TITLE_SLIDE_BOX.w,
          h: TITLE_SLIDE_BOX.h,
          fontSize: scaled(40, tone),
          fontFace: 'Calibri',
          color: COLORS.text,
          bold: true,
          align: 'center',
          valign: 'middle',
          lineSpacingMultiple: tone.lineSpacing,
        });
      }
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'insight': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      addSlideTitle(slide, exportSlide.title, tone);
      addInsightBody(slide, buildBodyText(exportSlide.contentBlocks), tone);
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'chart': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      addSlideTitle(slide, exportSlide.title, tone);
      addChartContent(slide, exportSlide, tone);
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'appendix': {
      renderPaginatedBodySlides(pptx, exportSlide, tone, { isAppendix: true });
      break;
    }
    case 'body':
    default: {
      renderPaginatedBodySlides(pptx, exportSlide, tone, { isAppendix: false });
      break;
    }
  }
};

export const buildPresentationPptx = (
  exportModel: PresentationExportModel,
): PptxGenJS => {
  const pptx = new PptxGenJS();
  pptx.layout = SLIDE_LAYOUT;
  pptx.author = 'EZWrite';
  pptx.title = exportModel.presentationId;
  pptx.theme = {
    headFontFace: 'Calibri',
    bodyFontFace: 'Calibri',
    lang: 'en-US',
  };

  const tone = TONE_STYLES[exportModel.tone] ?? TONE_STYLES.executive;
  exportModel.slides.forEach((slide) => {
    renderSlide(pptx, slide, tone);
  });

  return pptx;
};

export const buildPresentationPptxBuffer = async (
  exportModel: PresentationExportModel,
): Promise<Uint8Array> => {
  const pptx = buildPresentationPptx(exportModel);
  const output = await pptx.write({ outputType: 'uint8array' });
  return output instanceof Uint8Array
    ? output
    : new Uint8Array(output as ArrayBuffer);
};
