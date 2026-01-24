import PptxGenJS from 'pptxgenjs';
import type {
  PresentationExportContentBlock,
  PresentationExportModel,
  PresentationExportSlide,
  PresentationTone,
} from './presentationExportModel';
import {
  formatTableModelAsPlainText,
} from './presentationContentRegistry';
import { TABLE_SAMPLE_ROW_LIMIT } from './presentationPreviewState';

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

// Default presentation system: calm neutrals, generous margins, clear hierarchy.
const FONT_FAMILY = 'Calibri';
const TITLE_FONT_SIZE = 30;
const BODY_FONT_SIZE = 18;
const APPENDIX_BODY_FONT_SIZE = 17;
const INSIGHT_FONT_SIZE = 24;
const APPENDIX_LABEL_SIZE = 10;
const CHART_PLACEHOLDER_SIZE = 12;
// Typography tuning: restrained line heights and subtle paragraph spacing.
const TITLE_LINE_SPACING = 1.05;
const BODY_LINE_SPACING = 1.22;
const BODY_PARA_SPACING = 3;
const INSIGHT_LINE_SPACING = 1.18;

const COLORS = {
  background: 'FFFFFF',
  text: '0F172A',
  muted: '64748B',
  border: 'E2E8F0',
  grid: 'E2E8F0',
};
// Muted chart palette for professional, low-noise visuals.
const CHART_COLORS = ['334155', '475569', '64748B', '94A3B8'];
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

// Generous margins and a consistent text column keep slides calm and readable.
const TOP_MARGIN = 0.6;
const BOTTOM_MARGIN = 0.8;
const CONTENT_MARGIN_X = 0.85;
const CONTENT_WIDTH = SLIDE_WIDTH - CONTENT_MARGIN_X * 2;
const TITLE_BOX = { x: CONTENT_MARGIN_X, y: TOP_MARGIN, w: CONTENT_WIDTH, h: 0.85 };
const TITLE_BODY_PADDING = 0.35;
const BODY_START_Y = TITLE_BOX.y + TITLE_BOX.h + TITLE_BODY_PADDING;
const BODY_MAX_HEIGHT = SLIDE_HEIGHT - BOTTOM_MARGIN - BODY_START_Y;
const BODY_BOX = {
  x: CONTENT_MARGIN_X,
  y: BODY_START_Y,
  w: CONTENT_WIDTH,
  h: BODY_MAX_HEIGHT,
};
const TITLE_SLIDE_BOX = { x: CONTENT_MARGIN_X, y: 2.4, w: CONTENT_WIDTH, h: 1.2 };
const CHART_BOX = { x: CONTENT_MARGIN_X, y: BODY_START_Y, w: CONTENT_WIDTH, h: BODY_MAX_HEIGHT };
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
      case 'table': {
        const tableText = formatTableModelAsPlainText({
          kind: block.origin,
          columns: block.columns,
          rows: block.rows,
          sourceRange: block.sourceRange,
        });
        if (hasVisibleText(tableText)) {
          parts.push(tableText);
        }
        break;
      }
      case 'chart':
        // Chart rendering is handled on chart slides; avoid inline placeholders in body text.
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
    fontSize: scaled(TITLE_FONT_SIZE, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.text,
    bold: options?.bold ?? true,
    align: options?.align ?? 'left',
    valign: 'middle',
    // Slightly tighter leading gives titles more authority without growing size.
    lineSpacingMultiple: TITLE_LINE_SPACING,
  });
};

const addAppendixLabel = (slide: PptxGenJS.Slide, tone: ToneStyle) => {
  slide.addText('Appendix', {
    x: SLIDE_WIDTH - 2.2,
    y: 0.3,
    w: 1.6,
    h: 0.3,
    fontSize: scaled(APPENDIX_LABEL_SIZE, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.muted,
    align: 'right',
    valign: 'middle',
  });
};

const formatTableCell = (value: string | number | boolean | null | undefined) => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

const addBodyContent = (
  slide: PptxGenJS.Slide,
  text: string,
  tone: ToneStyle,
  options?: { fontSize?: number; lineSpacing?: number; paraSpacing?: number },
) => {
  if (!hasVisibleText(text)) return;
  const normalized = normalizeLineBreaks(text);
  const bulletLines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const isCondensedBulletList =
    bulletLines.length > 0 && bulletLines.every((line) => /^-\s+/.test(line));
  const sharedOptions = {
    x: BODY_BOX.x,
    y: BODY_START_Y,
    w: BODY_BOX.w,
    h: BODY_MAX_HEIGHT,
    fontSize: scaled(options?.fontSize ?? BODY_FONT_SIZE, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.text,
    valign: 'top' as const,
    // Tuned for readability on dense slides.
    lineSpacingMultiple: options?.lineSpacing ?? BODY_LINE_SPACING,
    paraSpaceAfter: options?.paraSpacing ?? BODY_PARA_SPACING,
  };

  if (isCondensedBulletList) {
    const bulletRuns = bulletLines
      .map((line) => line.replace(/^-+\s+/, '').trim())
      .filter(Boolean)
      .map((line) => ({
        text: line,
        options: { bullet: true, breakLine: true },
      }));
    slide.addText(bulletRuns as any, sharedOptions);
    return;
  }

  slide.addText(normalized, sharedOptions);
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
    fontSize: scaled(INSIGHT_FONT_SIZE, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.text,
    bold: true,
    align: 'center',
    valign: 'middle',
    // Insight stays slightly more compact to feel intentional, not loud.
    lineSpacingMultiple: INSIGHT_LINE_SPACING,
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
    fontSize: scaled(CHART_PLACEHOLDER_SIZE, tone),
    fontFace: FONT_FAMILY,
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
    // Chart styling stays understated: thin axes, light grid, muted colors.
    slide.addChart(CHART_TYPE_MAP[chartType] ?? CHART_TYPE_MAP.bar, data, {
      x: CHART_BOX.x,
      y: CHART_BOX.y,
      w: CHART_BOX.w,
      h: CHART_BOX.h,
      chartColors: CHART_COLORS,
      showLegend: false,
      catAxisLabelColor: COLORS.muted,
      valAxisLabelColor: COLORS.muted,
      catAxisLabelFontFace: FONT_FAMILY,
      valAxisLabelFontFace: FONT_FAMILY,
      catAxisLabelFontSize: scaled(11, tone),
      valAxisLabelFontSize: scaled(11, tone),
      catAxisLineColor: COLORS.border,
      valAxisLineColor: COLORS.border,
      catAxisLineSize: 1,
      valAxisLineSize: 1,
      catAxisLineStyle: 'solid',
      valAxisLineStyle: 'solid',
      catGridLine: { style: 'none' },
      valGridLine: { color: COLORS.grid, size: 1, style: 'solid' },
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

const splitBodyTextIntoChunks = (
  text: string,
  tone: ToneStyle,
  options?: { fontSize?: number; lineSpacing?: number },
) => {
  if (!hasVisibleText(text)) return [text];
  const fontSize = scaled(options?.fontSize ?? BODY_FONT_SIZE, tone);
  const charsPerLine = estimateCharsPerLine(fontSize);
  const lineHeightInches =
    (fontSize * (options?.lineSpacing ?? BODY_LINE_SPACING)) / POINTS_PER_INCH;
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
  const fontSize = options.isAppendix ? APPENDIX_BODY_FONT_SIZE : BODY_FONT_SIZE;
  const chunks = splitBodyTextIntoChunks(bodyText, tone, {
    fontSize,
    lineSpacing: BODY_LINE_SPACING,
  });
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
    addBodyContent(slide, chunk, tone, {
      fontSize,
      lineSpacing: BODY_LINE_SPACING,
      paraSpacing: BODY_PARA_SPACING,
    });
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
  const tableBlock = exportSlide.contentBlocks.find(
    (block): block is { kind: 'table' } & PresentationExportContentBlock =>
      block.kind === 'table' && block.rows.length > 0,
  );
  if (tableBlock) {
    const slide = pptx.addSlide();
    slide.background = { color: COLORS.background };
    addSlideTitle(slide, exportSlide.title, tone);
    const columnCount = Math.max(tableBlock.columns.length, 1);
    const tableRows = [
      tableBlock.columns.map((column, index) =>
        formatTableCell(column || `Column ${index + 1}`),
      ),
      ...tableBlock.rows.slice(0, TABLE_SAMPLE_ROW_LIMIT).map((row) =>
        row.map((cell) => formatTableCell(cell)),
      ),
    ].filter((row) => row.some((cell) => cell.length > 0));
    if (tableRows.length > 1) {
      slide.addTable(tableRows, {
        x: BODY_BOX.x,
        y: BODY_START_Y,
        w: BODY_BOX.w,
        h: BODY_BOX.h,
        colW: BODY_BOX.w / columnCount,
        fontFace: FONT_FAMILY,
        fontSize: scaled(11, tone),
        color: COLORS.text,
        fill: 'FFFFFF',
        align: 'center',
        valign: 'middle',
        border: { type: 'solid', pt: 1, color: COLORS.border },
        margin: 0.08,
      });
    }
    applyNotes(slide, exportSlide.notes);
    return;
  }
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
          fontFace: FONT_FAMILY,
          color: COLORS.text,
          bold: true,
          align: 'center',
          valign: 'middle',
          // Tighter title leading keeps the hero slide decisive.
          lineSpacingMultiple: TITLE_LINE_SPACING,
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
    headFontFace: FONT_FAMILY,
    bodyFontFace: FONT_FAMILY,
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
