import PptxGenJS from 'pptxgenjs';
export type PresentationExportFormat = 'pptx' | 'pdf';
import type {
  PresentationExportContentBlock,
  PresentationExportModel,
  PresentationExportSlide,
} from './presentationExportModel';
import {
  formatTableModelAsPlainText,
} from './presentationContentRegistry';
import { TABLE_SAMPLE_ROW_LIMIT } from './presentationPreviewState';
import {
  type ExportTheme,
  getContentWidth,
  getExportThemeForTone,
} from './presentationExportTheme';

type ToneStyle = {
  scale: number;
  bulletSpacing: number;
  bulletIndent: number;
};

const buildToneStyle = (theme: ExportTheme): ToneStyle => ({
  scale: 1,
  bulletSpacing: theme.bulletSpacing,
  bulletIndent: theme.bulletIndent,
});

const FONT_FAMILY = 'Calibri';
const INSIGHT_LINE_SPACING = 1.18;

const formatFooterTimestamp = (date: Date) => {
  const day = String(date.getDate()).padStart(2, '0');
  const month = date.toLocaleDateString(undefined, { month: 'short' });
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes}`;
};

type FooterContext = {
  docTitle: string;
  timestamp: string;
  totalSlides: number;
};

const COLORS = {
  background: 'FFFFFF',
  text: '0F172A',
  muted: '64748B',
  border: 'E2E8F0',
  grid: 'E2E8F0',
};
// Match the in-app chart palette for visual parity.
const CHART_COLORS = ['2563EB', '0F766E', 'F59E0B', 'EF4444', '22C55E'];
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
type PptxLayout = {
  theme: ExportTheme;
  slideWidth: number;
  slideHeight: number;
  marginX: number;
  marginY: number;
  marginBottom: number;
  contentWidth: number;
  titleBox: { x: number; y: number; w: number; h: number };
  titleBodyPadding: number;
  bodyStartY: number;
  bodyMaxHeight: number;
  bodyBox: { x: number; y: number; w: number; h: number };
  titleSlideBox: { x: number; y: number; w: number; h: number };
  chartBox: { x: number; y: number; w: number; h: number };
};

const createPptxLayout = (theme: ExportTheme): PptxLayout => {
  const contentWidth = getContentWidth(theme);
  const titleBox = {
    x: theme.marginX,
    y: theme.marginY,
    w: contentWidth,
    h: theme.titleHeight,
  };
  const bodyStartY = titleBox.y + titleBox.h + theme.titleBodyPadding;
  const bodyMaxHeight = theme.slideHeight - theme.marginBottom - bodyStartY;
  return {
    theme,
    slideWidth: theme.slideWidth,
    slideHeight: theme.slideHeight,
    marginX: theme.marginX,
    marginY: theme.marginY,
    marginBottom: theme.marginBottom,
    contentWidth,
    titleBox,
    titleBodyPadding: theme.titleBodyPadding,
    bodyStartY,
    bodyMaxHeight,
    bodyBox: {
      x: theme.marginX,
      y: bodyStartY,
      w: contentWidth,
      h: bodyMaxHeight,
    },
    titleSlideBox: {
      x: theme.marginX,
      y: theme.marginY + 1.1,
      w: contentWidth,
      h: 1.2,
    },
    chartBox: {
      x: theme.marginX,
      y: bodyStartY,
      w: contentWidth,
      h: bodyMaxHeight,
    },
  };
};
const SHAPE_RECT =
  (PptxGenJS as unknown as { ShapeType?: { rect?: string } }).ShapeType?.rect ??
  (PptxGenJS as unknown as { default?: { ShapeType?: { rect?: string } } })
    .default?.ShapeType?.rect ??
  'rect';
const HEADER_ROW_FILL = 'F1F5F9';
const STRIPE_ROW_FILL = 'F8FAFC';

const scaled = (value: number, tone: ToneStyle) =>
  Math.round(value * tone.scale);

const getChartAxisLabelFontSize = (theme: ExportTheme) =>
  Math.max(9, Math.round(theme.bodyFontSize * 0.6));

const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');

const hasVisibleText = (text: string) => text.replace(/\s/g, '').length > 0;
const LINE_LENGTH_CAP = 80;

const wrapLine = (line: string) => {
  const words = line.split(/\s+/).filter(Boolean);
  const wrapped: string[] = [];
  let current = '';
  words.forEach((word) => {
    if (current.length + word.length + 1 > LINE_LENGTH_CAP) {
      wrapped.push(current.trim());
      current = `${word} `;
    } else {
      current += `${word} `;
    }
  });
  if (current.trim()) {
    wrapped.push(current.trim());
  }
  return wrapped.join('\n');
};

const buildBulletParagraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((paragraph) => wrapLine(paragraph));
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
  layout: PptxLayout,
  options?: { align?: PptxGenJS.AlignH; y?: number; h?: number; bold?: boolean },
) => {
  if (!title.trim()) return;
  slide.addText(title, {
    x: layout.titleBox.x,
    y: options?.y ?? layout.titleBox.y,
    w: layout.titleBox.w,
    h: options?.h ?? layout.titleBox.h,
    fontSize: scaled(layout.theme.titleFontSize, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.text,
    bold: options?.bold ?? true,
    align: options?.align ?? 'left',
    valign: 'middle',
    // Slightly tighter leading gives titles more authority without growing size.
    lineSpacingMultiple: layout.theme.titleLineSpacing,
  });
};

const addAppendixLabel = (
  slide: PptxGenJS.Slide,
  tone: ToneStyle,
  layout: PptxLayout,
) => {
  slide.addText('Appendix', {
    x: layout.slideWidth - 2.2,
    y: 0.3,
    w: 1.6,
    h: 0.3,
    fontSize: scaled(layout.theme.appendixLabelSize, tone),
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

const estimateTableColumnWidths = (
  rows: Array<Array<{ text: string }>>,
  tone: ToneStyle,
  layout: PptxLayout,
) => {
  if (rows.length === 0) return [layout.bodyBox.w];
  const columnCount = Math.max(rows[0].length, 1);
  const fontSize = scaled(11, tone);
  const minWidth = 0.9;
  const cellPadding = 0.18;
  const maxChars = new Array(columnCount).fill(0);
  rows.forEach((row) => {
    row.forEach((cell, columnIndex) => {
      const length = cell.text?.length ?? 0;
      if (length > maxChars[columnIndex]) {
        maxChars[columnIndex] = length;
      }
    });
  });
  const rawWidths = maxChars.map((length) => {
    const textWidth = (length * fontSize * CHAR_WIDTH_FACTOR) / POINTS_PER_INCH;
    return Math.max(minWidth, textWidth + cellPadding);
  });
  const totalWidth = rawWidths.reduce((sum, width) => sum + width, 0);
  if (totalWidth <= layout.bodyBox.w) return rawWidths;
  const scale = layout.bodyBox.w / totalWidth;
  const scaledWidths = rawWidths.map((width) => width * scale);
  if (scaledWidths.some((width) => width < minWidth * 0.85)) {
    return new Array(columnCount).fill(layout.bodyBox.w / columnCount);
  }
  return scaledWidths;
};

const addBodyContent = (
  slide: PptxGenJS.Slide,
  text: string,
  tone: ToneStyle,
  layout: PptxLayout,
  options?: { fontSize?: number; lineSpacing?: number; paraSpacing?: number },
) => {
  if (!hasVisibleText(text)) return;
  const normalized = normalizeLineBreaks(text);
  const bulletLines = buildBulletParagraphs(normalized);
  const sharedOptions = {
    x: layout.bodyBox.x,
    y: layout.bodyStartY,
    w: layout.bodyBox.w,
    h: layout.bodyMaxHeight,
    fontSize: scaled(options?.fontSize ?? layout.theme.bodyFontSize, tone),
    fontFace: FONT_FAMILY,
    color: COLORS.text,
    valign: 'top' as const,
    lineSpacingMultiple: options?.lineSpacing ?? layout.theme.bodyLineSpacing,
    paraSpaceAfter: options?.paraSpacing ?? layout.theme.bodyParagraphSpacing,
  };
  const bulletRuns = bulletLines
    .map((line) => ({
      text: line,
      options: { bullet: true, breakLine: true },
    }))
    .filter((item) => !!item.text);
  if (bulletRuns.length === 0) return;
  slide.addText(bulletRuns as any, sharedOptions);
};

const addInsightBody = (
  slide: PptxGenJS.Slide,
  text: string,
  tone: ToneStyle,
  layout: PptxLayout,
) => {
  if (!text.trim()) return;
  slide.addText(text, {
    x: layout.bodyBox.x,
    y: layout.bodyBox.y,
    w: layout.bodyBox.w,
    h: layout.bodyBox.h,
    fontSize: scaled(layout.theme.insightFontSize, tone),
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
  layout: PptxLayout,
) => {
  slide.addShape(SHAPE_RECT, {
    x: layout.chartBox.x,
    y: layout.chartBox.y,
    w: layout.chartBox.w,
    h: layout.chartBox.h,
    fill: { color: COLORS.background },
    line: { color: COLORS.border, pt: 1 },
  });
  slide.addText('Chart placeholder', {
    x: layout.chartBox.x,
    y: layout.chartBox.y + layout.chartBox.h / 2 - 0.3,
    w: layout.chartBox.w,
    h: 0.6,
    fontSize: scaled(layout.theme.chartPlaceholderSize, tone),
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
  layout: PptxLayout,
) => {
  const chartBlock = findChartBlockForSlide(exportSlide);
  const labels = chartBlock?.labels ?? [];
  const values = chartBlock?.values ?? [];
  const count = Math.min(labels.length, values.length);
  if (!chartBlock || count === 0) {
    addChartPlaceholder(slide, tone, layout);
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
      x: layout.chartBox.x,
      y: layout.chartBox.y,
      w: layout.chartBox.w,
      h: layout.chartBox.h,
      chartColors: CHART_COLORS,
      showLegend: false,
      catAxisLabelColor: COLORS.muted,
      valAxisLabelColor: COLORS.muted,
      catAxisLabelFontFace: FONT_FAMILY,
      valAxisLabelFontFace: FONT_FAMILY,
      catAxisLabelFontSize: scaled(getChartAxisLabelFontSize(layout.theme), tone),
      valAxisLabelFontSize: scaled(getChartAxisLabelFontSize(layout.theme), tone),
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
    addChartPlaceholder(slide, tone, layout);
  }
};

const applyNotes = (slide: PptxGenJS.Slide, notes?: string) => {
  if (!notes?.trim()) return;
  if (typeof slide.addNotes === 'function') {
    slide.addNotes(notes);
  }
};

const estimateCharsPerLine = (fontSize: number, layout: PptxLayout) => {
  const widthPoints = layout.bodyBox.w * POINTS_PER_INCH;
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
  layout: PptxLayout,
  options?: { fontSize?: number; lineSpacing?: number },
) => {
  if (!hasVisibleText(text)) return [text];
  const fontSize = scaled(options?.fontSize ?? layout.theme.bodyFontSize, tone);
  const charsPerLine = estimateCharsPerLine(fontSize, layout);
  const lineHeightInches =
    (fontSize * (options?.lineSpacing ?? layout.theme.bodyLineSpacing)) /
    POINTS_PER_INCH;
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
      if (paragraphHeight > layout.bodyMaxHeight) {
        chunks.push(current.join('\n\n'));
        current = [];
        currentLines = 0;
      }
      return;
    }

    const nextLines = currentLines + 1 + paragraphLines;
    const nextHeight = nextLines * lineHeightInches;
    if (nextHeight > layout.bodyMaxHeight) {
      chunks.push(current.join('\n\n'));
      current = [paragraph];
      currentLines = paragraphLines;
      if (paragraphHeight > layout.bodyMaxHeight) {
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

const addSlideFooter = (
  slide: PptxGenJS.Slide,
  context: FooterContext,
  slideNumber: number,
  tone: ToneStyle,
  layout: PptxLayout,
) => {
  const fontSize = scaled(layout.theme.footerFontSize, tone);
  const baseY = layout.slideHeight - layout.marginBottom + 0.15;
  slide.addText(`Generated: ${context.timestamp}`, {
    x: layout.marginX,
    y: baseY,
    w: layout.contentWidth,
    fontSize,
    fontFace: FONT_FAMILY,
    color: COLORS.muted,
    align: 'right',
    valign: 'middle',
    lineSpacingMultiple: layout.theme.footerLineSpacing,
  });
  slide.addText(`${context.docTitle} • Slide ${slideNumber} of ${context.totalSlides}`, {
    x: layout.marginX,
    y: baseY + layout.theme.footerMarginY,
    w: layout.contentWidth,
    fontSize,
    fontFace: FONT_FAMILY,
    color: COLORS.muted,
    align: 'right',
    valign: 'middle',
    lineSpacingMultiple: layout.theme.footerLineSpacing,
  });
};

const countRenderedSlides = (
  slide: PresentationExportSlide,
  tone: ToneStyle,
  layout: PptxLayout,
) => {
  const tableBlock = slide.contentBlocks.find(
    (block): block is { kind: 'table' } & PresentationExportContentBlock =>
      block.kind === 'table' && block.rows.length > 0,
  );
  if (tableBlock) return 1;
  if (slide.slideType === 'title' || slide.slideType === 'insight' || slide.slideType === 'chart') {
    return 1;
  }
  const bodyText = buildBodyText(slide.contentBlocks);
  const fontSize = slide.isAppendix
    ? layout.theme.appendixBodyFontSize
    : layout.theme.bodyFontSize;
  const chunks = splitBodyTextIntoChunks(bodyText, tone, layout, {
    fontSize,
    lineSpacing: layout.theme.bodyLineSpacing,
  });
  return chunks.length;
};

const renderPaginatedBodySlides = (
  pptx: PptxGenJS,
  exportSlide: PresentationExportSlide,
  tone: ToneStyle,
  layout: PptxLayout,
  options: { isAppendix: boolean },
  footerContext: FooterContext,
  startSlideNumber: number,
) => {
  const bodyText = buildBodyText(exportSlide.contentBlocks);
  const fontSize = options.isAppendix
    ? layout.theme.appendixBodyFontSize
    : layout.theme.bodyFontSize;
  const chunks = splitBodyTextIntoChunks(bodyText, tone, layout, {
    fontSize,
    lineSpacing: layout.theme.bodyLineSpacing,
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
      addAppendixLabel(slide, tone, layout);
    }
    const title =
      index === 0 ? exportSlide.title : buildContinuedTitle(exportSlide.title);
    addSlideTitle(slide, title, tone, layout);
    addBodyContent(slide, chunk, tone, layout, {
      fontSize,
      lineSpacing: layout.theme.bodyLineSpacing,
      paraSpacing: layout.theme.bodyParagraphSpacing,
    });
    const slideNumber = startSlideNumber + index;
    addSlideFooter(slide, footerContext, slideNumber, tone, layout);
    if (index === 0) {
      applyNotes(slide, exportSlide.notes);
    }
  });
};

const renderSlide = (
  pptx: PptxGenJS,
  exportSlide: PresentationExportSlide,
  tone: ToneStyle,
  layout: PptxLayout,
  footerContext: FooterContext,
  slideNumberStart: number,
) => {
  const tableBlock = exportSlide.contentBlocks.find(
    (block): block is { kind: 'table' } & PresentationExportContentBlock =>
      block.kind === 'table' && block.rows.length > 0,
  );
  if (tableBlock) {
    const slide = pptx.addSlide();
    slide.background = { color: COLORS.background };
    addSlideTitle(slide, exportSlide.title, tone, layout);
    const headerCells = tableBlock.columns.map((column, index) => ({
      text: formatTableCell(column || `Column ${index + 1}`),
      options: {
        bold: true,
        fontFace: FONT_FAMILY,
        fontSize: scaled(11, tone),
        color: COLORS.text,
      },
    }));
    const dataRows = tableBlock.rows
      .slice(0, TABLE_SAMPLE_ROW_LIMIT)
      .map((row) =>
        row.map((cell) => ({
          text: formatTableCell(cell),
          options: {
            fontFace: FONT_FAMILY,
            fontSize: scaled(11, tone),
            color: COLORS.text,
          },
        })),
      )
      .filter((row) => row.some((cell) => cell.text.length > 0));
    const tableRows = [headerCells, ...dataRows];
    if (tableRows.length > 1) {
      const rowsWithFills = tableRows.map((row, rowIndex) =>
        row.map((cell) => {
          const fillColor =
            rowIndex === 0
              ? HEADER_ROW_FILL
              : rowIndex % 2 === 0
              ? STRIPE_ROW_FILL
              : undefined;
          return fillColor
            ? {
                text: cell.text,
                options: {
                  ...cell.options,
                  fill: { color: fillColor },
                },
              }
            : cell;
        }),
      );
      const columnWidths = estimateTableColumnWidths(rowsWithFills, tone, layout);
      const tableWidth = columnWidths.reduce((sum, width) => sum + width, 0);
      const tableHeight = rowsWithFills.length * layout.theme.tableRowHeight;
      slide.addTable(rowsWithFills as any, {
        x: layout.bodyBox.x,
        y: layout.bodyStartY,
        w: tableWidth,
        h: tableHeight,
        colW: columnWidths,
        fontFace: FONT_FAMILY,
        fontSize: scaled(11, tone),
        color: COLORS.text,
        fill: 'FFFFFF',
        align: 'left',
        valign: 'middle',
        rowH: layout.theme.tableRowHeight,
        border: { type: 'solid', pt: 1, color: COLORS.border },
        margin: 0.08,
      });
    }
    addSlideFooter(slide, footerContext, slideNumberStart, tone, layout);
    applyNotes(slide, exportSlide.notes);
    return;
  }
  switch (exportSlide.slideType) {
    case 'title': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      if (exportSlide.title.trim()) {
        slide.addText(exportSlide.title, {
          x: layout.titleSlideBox.x,
          y: layout.titleSlideBox.y,
          w: layout.titleSlideBox.w,
          h: layout.titleSlideBox.h,
          fontSize: scaled(40, tone),
          fontFace: FONT_FAMILY,
          color: COLORS.text,
          bold: true,
          align: 'center',
          valign: 'middle',
          // Tighter title leading keeps the hero slide decisive.
          lineSpacingMultiple: layout.theme.titleLineSpacing,
        });
      }
      addSlideFooter(slide, footerContext, slideNumberStart, tone, layout);
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'insight': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      addSlideTitle(slide, exportSlide.title, tone, layout);
      addInsightBody(slide, buildBodyText(exportSlide.contentBlocks), tone, layout);
      addSlideFooter(slide, footerContext, slideNumberStart, tone, layout);
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'chart': {
      const slide = pptx.addSlide();
      slide.background = { color: COLORS.background };
      addSlideTitle(slide, exportSlide.title, tone, layout);
      addChartContent(slide, exportSlide, tone, layout);
      addSlideFooter(slide, footerContext, slideNumberStart, tone, layout);
      applyNotes(slide, exportSlide.notes);
      break;
    }
    case 'appendix': {
      renderPaginatedBodySlides(
        pptx,
        exportSlide,
        tone,
        layout,
        { isAppendix: true },
        footerContext,
        slideNumberStart,
      );
      break;
    }
    case 'body':
    default: {
      renderPaginatedBodySlides(
        pptx,
        exportSlide,
        tone,
        layout,
        { isAppendix: false },
        footerContext,
        slideNumberStart,
      );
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

  const theme = getExportThemeForTone(exportModel.tone);
  const tone = buildToneStyle(theme);
  const layout = createPptxLayout(theme);
  const generatedAt = new Date();
  const timestamp = formatFooterTimestamp(generatedAt);
  const docTitle =
    exportModel.documentTitle && exportModel.documentTitle.trim().length
      ? exportModel.documentTitle
      : 'EZWrite Presentation';
  const totalSlides = exportModel.slides.reduce(
    (sum, slide) => sum + countRenderedSlides(slide, tone, layout),
    0,
  );
  let slideCursor = 0;
  exportModel.slides.forEach((slide) => {
    const slideNumberStart = slideCursor + 1;
    const footerContext: FooterContext = {
      docTitle,
      timestamp,
      totalSlides,
    };
    renderSlide(pptx, slide, tone, layout, footerContext, slideNumberStart);
    slideCursor += countRenderedSlides(slide, tone, layout);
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
