import { jsPDF } from 'jspdf';
import type {
  PresentationExportModel,
  PresentationExportContentBlock,
  PresentationExportSlide,
} from './presentationExportModel';
import { TABLE_SAMPLE_ROW_LIMIT } from './presentationPreviewState';
import {
  type ExportTheme,
  getContentWidth,
  getExportThemeForTone,
} from './presentationExportTheme';

type PdfLayout = {
  theme: ExportTheme;
  pageWidth: number;
  pageHeight: number;
  contentMarginX: number;
  contentMarginY: number;
  bottomMargin: number;
  contentWidth: number;
  titleBox: { x: number; y: number; w: number; h: number };
  titleTextY: number;
  bodyStartY: number;
  bodyMaxHeight: number;
  bodyBox: { x: number; y: number; w: number; h: number };
  bodyWidth: number;
  bodyFontSize: number;
  bodyLineSpacing: number;
  bodyParagraphSpacing: number;
  lineHeightInches: number;
  paragraphGapInches: number;
  tableRowHeight: number;
  tableFontSize: number;
  sampleNoteFontSize: number;
  footerFontSize: number;
  footerBaseY: number;
  footerSpacing: number;
  chartBox: { x: number; y: number; w: number; h: number };
  chartCaptionFontSize: number;
  chartAxisLabelFontSize: number;
  chartPlaceholderFontSize: number;
};

const getTableFontSize = (theme: ExportTheme) =>
  Math.max(9, Math.round(theme.bodyFontSize * 0.6));

const getSampleNoteFontSize = (theme: ExportTheme) =>
  Math.max(8, Math.round(theme.bodyFontSize * 0.5));

const getChartAxisLabelFontSize = (theme: ExportTheme) =>
  Math.max(8, Math.round(theme.bodyFontSize * 0.55));

const getChartCaptionFontSize = (theme: ExportTheme) =>
  Math.max(10, Math.round(theme.bodyFontSize * 0.6));

const createPdfLayout = (theme: ExportTheme): PdfLayout => {
  const contentWidth = getContentWidth(theme);
  const titleBox = {
    x: theme.marginX,
    y: theme.marginY,
    w: contentWidth,
    h: theme.titleHeight,
  };
  const titleTextY =
    titleBox.y + titleBox.h / 2 + theme.titleFontSize / 72 / 4;
  const bodyStartY = titleBox.y + titleBox.h + theme.titleBodyPadding;
  const bodyMaxHeight = theme.slideHeight - theme.marginBottom - bodyStartY;
  const bodyFontSize = theme.bodyFontSize;
  const bodyLineSpacing = theme.bodyLineSpacing;
  const bodyParagraphSpacing = theme.bodyParagraphSpacing;
  return {
    theme,
    pageWidth: theme.slideWidth,
    pageHeight: theme.slideHeight,
    contentMarginX: theme.marginX,
    contentMarginY: theme.marginY,
    bottomMargin: theme.marginBottom,
    contentWidth,
    titleBox,
    titleTextY,
    bodyStartY,
    bodyMaxHeight,
    bodyBox: {
      x: theme.marginX,
      y: bodyStartY,
      w: contentWidth,
      h: bodyMaxHeight,
    },
    bodyWidth: contentWidth,
    bodyFontSize,
    bodyLineSpacing,
    bodyParagraphSpacing,
    lineHeightInches: (bodyFontSize * bodyLineSpacing) / 72,
    paragraphGapInches: bodyParagraphSpacing / 72,
    tableRowHeight: theme.tableRowHeight,
    tableFontSize: getTableFontSize(theme),
    sampleNoteFontSize: getSampleNoteFontSize(theme),
    footerFontSize: theme.footerFontSize,
    footerBaseY: theme.slideHeight - theme.marginBottom + 0.15,
    footerSpacing: theme.footerMarginY,
    chartBox: {
      x: theme.marginX,
      y: bodyStartY,
      w: contentWidth,
      h: bodyMaxHeight,
    },
    chartCaptionFontSize: getChartCaptionFontSize(theme),
    chartAxisLabelFontSize: getChartAxisLabelFontSize(theme),
    chartPlaceholderFontSize: theme.chartPlaceholderSize,
  };
};
const HEADER_ROW_FILL = '#F1F5F9';
const STRIPE_ROW_FILL = '#F8FAFC';
const TABLE_BORDER_COLOR = '#E2E8F0';
const CHART_AREA_PADDING = 0.18;
const CHART_AXIS_HEIGHT = 0.25;
const CHART_BAR_SPACING = 0.18;
const FONT_FAMILY = 'helvetica';
const COLORS = {
  background: '#FFFFFF',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  grid: '#E2E8F0',
};
const CHART_COLORS = ['#2563EB', '#0F766E', '#F59E0B', '#EF4444', '#22C55E'];
const BULLET_TEXT_INDENT = 0.22;
const BULLET_SYMBOL_OFFSET = 0.1;
const POINTS_PER_INCH = 72;
const CHAR_WIDTH_FACTOR = 0.52;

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

const hexToRgb = (hex: string) => {
  const sanitized = hex.replace('#', '');
  const value = parseInt(sanitized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
};

const buildBodyText = (blocks: PresentationExportContentBlock[]) => {
  const parts: string[] = [];
  blocks.forEach((block) => {
    switch (block.kind) {
      case 'text':
      case 'insight':
        parts.push(normalizeLineBreaks(block.text));
        break;
      case 'derived_table': {
        const summary = normalizeLineBreaks(block.summary);
        if (hasVisibleText(summary)) {
          parts.push(summary);
        } else {
          parts.push('Appendix data derived from source.');
        }
        break;
      }
      case 'table':
      case 'chart':
      default:
        break;
    }
  });
  return parts.filter((text) => hasVisibleText(text)).join('\n\n');
};

const formatTableCellValue = (value: string | number | boolean | null | undefined) => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

const estimateTableColumnWidths = (
  columns: string[],
  rows: string[][],
  layout: PdfLayout,
) => {
  const columnCount = Math.max(columns.length, 1);
  const minWidth = 0.9;
  const cellPadding = 0.18;
  const minTargetWidth = layout.bodyBox.w * 0.65;
  const maxChars = new Array(columnCount).fill(0);
  const registerCell = (text: string, columnIndex: number) => {
    const length = text?.length ?? 0;
    if (length > maxChars[columnIndex]) {
      maxChars[columnIndex] = length;
    }
  };
  columns.forEach((text, columnIndex) => registerCell(text, columnIndex));
  rows.forEach((row) => {
    row.forEach((text, columnIndex) => registerCell(text, columnIndex));
  });
  const rawWidths = maxChars.map((length) => {
    const textWidth =
      (length * layout.tableFontSize * CHAR_WIDTH_FACTOR) / POINTS_PER_INCH;
    return Math.max(minWidth, textWidth + cellPadding);
  });
  const totalWidth = rawWidths.reduce((sum, width) => sum + width, 0);
  if (!Number.isFinite(totalWidth) || totalWidth <= 0) {
    return new Array(columnCount).fill(layout.bodyBox.w / columnCount);
  }
  const targetWidth = Math.min(
    layout.bodyBox.w,
    Math.max(totalWidth, minTargetWidth),
  );
  const scale = targetWidth / totalWidth;
  const scaledWidths = rawWidths.map((width) => width * scale);
  if (scaledWidths.some((width) => width < minWidth * 0.85)) {
    return new Array(columnCount).fill(targetWidth / columnCount);
  }
  return scaledWidths;
};

const addSlideTitle = (doc: jsPDF, title: string, layout: PdfLayout) => {
  if (!title.trim()) return;
  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(layout.theme.titleFontSize);
  doc.text(title, layout.contentMarginX, layout.titleTextY, {
    maxWidth: layout.bodyWidth,
  });
};

const addBodyText = (doc: jsPDF, content: string, layout: PdfLayout) => {
  if (!content) return;
  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(layout.bodyFontSize);
  doc.setTextColor(COLORS.text);
  const bullets = buildBulletParagraphs(content);
  let cursorY = layout.bodyBox.y;
  const maxBodyY = layout.bodyBox.y + layout.bodyBox.h;
  const textMaxWidth = layout.bodyBox.w - BULLET_TEXT_INDENT;
  const bulletX = layout.contentMarginX + BULLET_SYMBOL_OFFSET;
  const lineX = layout.contentMarginX + BULLET_TEXT_INDENT;

  const sanitizeBulletLine = (line: string) =>
    line.replace(/^\s*([•\u2022\u00B7\-*]|[–—])\s+/, '').trim();

  const drawParagraph = (paragraph: string) => {
    const lines = paragraph
      .split('\n')
      .map((line) => sanitizeBulletLine(line))
      .filter(Boolean);
    if (lines.length === 0) return true;
    let isFirstLine = true;
    for (const line of lines) {
      const wrapped = doc.splitTextToSize(line, textMaxWidth) as string[];
      for (const fragment of wrapped) {
        if (cursorY + layout.lineHeightInches > maxBodyY) {
          return false;
        }
        if (isFirstLine) {
          doc.text('•', bulletX, cursorY);
          isFirstLine = false;
        }
        doc.text(fragment, lineX, cursorY);
        cursorY += layout.lineHeightInches;
      }
    }
    cursorY += layout.paragraphGapInches;
    return true;
  };

  for (const paragraph of bullets) {
    if (!drawParagraph(paragraph)) break;
  }
};

type PdfFooterContext = {
  docTitle: string;
  timestamp: string;
  totalSlides: number;
};

const formatFooterTimestamp = (date: Date) => {
  const day = String(date.getDate()).padStart(2, '0');
  const month = date.toLocaleDateString(undefined, { month: 'short' });
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes}`;
};

const addPdfFooter = (
  doc: jsPDF,
  context: PdfFooterContext,
  slideNumber: number,
  layout: PdfLayout,
) => {
  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(layout.footerFontSize);
  doc.setTextColor(COLORS.muted);
  const lineX = layout.pageWidth - layout.contentMarginX;
  const line1Y = layout.footerBaseY;
  const line2Y = line1Y + layout.footerSpacing;
  doc.text(`Generated: ${context.timestamp}`, lineX, line1Y, {
    align: 'right',
    maxWidth: layout.bodyWidth,
  });
  doc.text(`${context.docTitle} • Slide ${slideNumber} of ${context.totalSlides}`, lineX, line2Y, {
    align: 'right',
    maxWidth: layout.bodyWidth,
  });
};

const addTableSlide = (
  doc: jsPDF,
  tableBlock: { columns: string[]; rows: string[][] },
  context: PdfFooterContext,
  slideNumber: number,
  layout: PdfLayout,
) => {
  const tableStartY = layout.bodyBox.y;
  const tableStartX = layout.bodyBox.x;

  const normalizedColumns = tableBlock.columns.map((column, index) =>
    column.trim().length ? column : `Column ${index + 1}`,
  );
  const rows = [
    normalizedColumns,
    ...tableBlock.rows.slice(0, TABLE_SAMPLE_ROW_LIMIT),
  ];

  const columnWidths = estimateTableColumnWidths(normalizedColumns, rows, layout);
  const tableWidth = columnWidths.reduce((sum, width) => sum + width, 0);
  const columnOffsets: number[] = [];
  let currentOffset = 0;
  columnWidths.forEach((width) => {
    columnOffsets.push(currentOffset);
    currentOffset += width;
  });
  const columnCount = columnWidths.length;

  const tableHeight = rows.length * layout.tableRowHeight;
  const tableBottom = tableStartY + tableHeight;
  const borderRgb = hexToRgb(TABLE_BORDER_COLOR);
  doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
  doc.setLineWidth(0.45);
  doc.line(tableStartX, tableStartY, tableStartX + tableWidth, tableStartY);
  doc.line(tableStartX, tableBottom, tableStartX + tableWidth, tableBottom);
  doc.line(tableStartX, tableStartY, tableStartX, tableBottom);
  doc.line(tableStartX + tableWidth, tableStartY, tableStartX + tableWidth, tableBottom);

  doc.setTextColor(COLORS.text);
  rows.forEach((row, rowIndex) => {
    const y = tableStartY + rowIndex * layout.tableRowHeight;
    const fillColor =
      rowIndex === 0
        ? HEADER_ROW_FILL
        : rowIndex % 2 === 0
        ? STRIPE_ROW_FILL
        : 'FFFFFF';
    if (fillColor !== 'FFFFFF') {
      const { r, g, b } = hexToRgb(fillColor);
      doc.setFillColor(r, g, b);
      doc.rect(tableStartX, y, tableWidth, layout.tableRowHeight, 'F');
    }
    doc.line(
      tableStartX,
      y + layout.tableRowHeight,
      tableStartX + tableWidth,
      y + layout.tableRowHeight,
    );
    row.forEach((cell, columnIndex) => {
      const x = tableStartX + columnOffsets[columnIndex];
      const cellWidth = columnWidths[columnIndex];
      doc.setFont(FONT_FAMILY, rowIndex === 0 ? 'bold' : 'normal');
      doc.setFontSize(layout.tableFontSize);
      doc.line(x, y, x, y + layout.tableRowHeight);
      if (columnIndex === columnCount - 1) {
        doc.line(x + cellWidth, y, x + cellWidth, y + layout.tableRowHeight);
      }
      doc.text(cell, x + 0.08, y + layout.tableRowHeight / 2 + 0.04, {
        maxWidth: cellWidth - 0.16,
        align: 'left',
      });
    });
  });

  for (let index = 1; index < columnCount; index += 1) {
    const x = tableStartX + columnOffsets[index];
    doc.line(x, tableStartY, x, tableBottom);
  }

  const noteY = tableStartY + rows.length * layout.tableRowHeight + 0.25;
  doc.setTextColor(COLORS.muted);
  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(layout.sampleNoteFontSize);
  doc.text('Sample rows shown — full dataset available in source.', tableStartX, noteY, {
    maxWidth: tableWidth,
  });
  addPdfFooter(doc, context, slideNumber, layout);
};

const findChartBlockForSlide = (slide: PresentationExportSlide) => {
  const chartBlocks = slide.contentBlocks.filter((block) => block.kind === 'chart');
  if (chartBlocks.length === 0) return null;
  const matched = chartBlocks.find((block) =>
    slide.slideId.endsWith(`_${block.sourceBlockId}`),
  );
  return matched ?? chartBlocks[0];
};

type ChartEntry = { label: string; value: number };
type ChartArea = { x: number; y: number; w: number; h: number };

const drawChartFrame = (doc: jsPDF, area: ChartArea) => {
  const borderRgb = hexToRgb(COLORS.border);
  doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
  doc.setLineWidth(0.4);
  doc.rect(area.x, area.y, area.w, area.h, 'S');
};

const drawPieChart = (doc: jsPDF, entries: ChartEntry[], area: ChartArea) => {
  const total = entries.reduce((sum, entry) => sum + Math.max(entry.value, 0), 0);
  if (total <= 0) return false;
  const centerX = area.x + area.w / 2;
  const centerY = area.y + area.h / 2;
  const radius = Math.min(area.w, area.h) * 0.35;
  const innerRadius = radius * 0.55;
  let startAngle = -Math.PI / 2;
  const ctx = (doc as jsPDF & { context2d?: CanvasRenderingContext2D }).context2d;
  const hasPathApi =
    ctx &&
    typeof ctx.beginPath === 'function' &&
    typeof ctx.arc === 'function' &&
    typeof ctx.closePath === 'function' &&
    typeof ctx.fill === 'function';
  if (!hasPathApi) {
    return false;
  }
  entries.forEach((entry, index) => {
    const value = Math.max(entry.value, 0);
    if (value <= 0) return;
    const sliceAngle = (value / total) * Math.PI * 2;
    const endAngle = startAngle + sliceAngle;
    const color = hexToRgb(CHART_COLORS[index % CHART_COLORS.length]);
    doc.setFillColor(color.r, color.g, color.b);
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, radius, startAngle, endAngle, false);
    ctx.closePath();
    ctx.fill();
    startAngle = endAngle;
  });
  const bg = hexToRgb(COLORS.background);
  doc.setFillColor(bg.r, bg.g, bg.b);
  doc.circle(centerX, centerY, innerRadius, 'F');
  return true;
};

const drawLineChart = (
  doc: jsPDF,
  entries: ChartEntry[],
  area: ChartArea,
  axisBaselineY: number,
  plotHeight: number,
  minValue: number,
  range: number,
  layout: PdfLayout,
) => {
  const plotWidth = area.w - CHART_BAR_SPACING * 2;
  const step = entries.length > 1 ? plotWidth / (entries.length - 1) : 0;
  const points = entries.map((entry, index) => {
    const normalized = (entry.value - minValue) / range;
    return {
      x: area.x + CHART_BAR_SPACING + step * index,
      y: axisBaselineY - normalized * plotHeight,
      label: entry.label,
    };
  });

  const lineColor = hexToRgb(CHART_COLORS[0]);
  doc.setDrawColor(lineColor.r, lineColor.g, lineColor.b);
  doc.setLineWidth(0.6);
  points.forEach((point, index) => {
    if (index === 0) return;
    const prev = points[index - 1];
    doc.line(prev.x, prev.y, point.x, point.y);
  });

  doc.setFillColor(lineColor.r, lineColor.g, lineColor.b);
  points.forEach((point) => {
    doc.circle(point.x, point.y, 0.04, 'F');
  });

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setTextColor(COLORS.muted);
  doc.setFontSize(layout.chartAxisLabelFontSize);
  points.forEach((point) => {
    doc.text(point.label, point.x, axisBaselineY + 0.16, {
      align: 'center',
      maxWidth: 0.8,
    });
  });
};

const addPdfChartSlide = (
  doc: jsPDF,
  slide: PresentationExportSlide,
  context: PdfFooterContext,
  slideNumber: number,
  layout: PdfLayout,
) => {
  addSlideTitle(doc, slide.title, layout);
  const chartBlock = findChartBlockForSlide(slide);
  const { x: chartAreaX, y: chartAreaY, w: chartAreaWidth, h: chartAreaHeight } =
    layout.chartBox;
  const chartArea = { x: chartAreaX, y: chartAreaY, w: chartAreaWidth, h: chartAreaHeight };
  drawChartFrame(doc, chartArea);
  if (chartBlock && chartBlock.caption && chartBlock.caption.trim()) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setTextColor(COLORS.text);
    doc.setFontSize(layout.chartCaptionFontSize);
    doc.text(chartBlock.caption, chartAreaX, chartAreaY - 0.1, {
      maxWidth: chartAreaWidth,
    });
  }

  const entries: ChartEntry[] = [];
  if (chartBlock?.labels && chartBlock?.values) {
    const limit = Math.min(chartBlock.labels.length, chartBlock.values.length);
    for (let index = 0; index < limit; index += 1) {
      const raw = chartBlock.values[index];
      const numeric = Number(raw);
      if (!Number.isFinite(numeric)) continue;
      const label =
        chartBlock.labels[index] && chartBlock.labels[index].trim().length
          ? chartBlock.labels[index]
          : `Series ${index + 1}`;
      entries.push({ label, value: numeric });
    }
  }

  if (!entries.length) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setTextColor(COLORS.muted);
    doc.setFontSize(layout.chartPlaceholderFontSize);
    doc.text('Chart preview not available', chartAreaX + chartAreaWidth / 2, chartAreaY + chartAreaHeight / 2, {
      align: 'center',
    });
    addPdfFooter(doc, context, slideNumber, layout);
    return;
  }

  const chartType = chartBlock?.chartType ?? 'bar';

  const axisBaselineY = chartAreaY + chartAreaHeight - CHART_AXIS_HEIGHT;
  const plotHeight = Math.max(axisBaselineY - chartAreaY - CHART_AREA_PADDING, 0.4);
  const gridRgb = hexToRgb(COLORS.grid);
  const borderRgb = hexToRgb(COLORS.border);
  doc.setLineWidth(0.25);
  doc.setDrawColor(gridRgb.r, gridRgb.g, gridRgb.b);
  const gridLines = 3;
  for (let index = 1; index <= gridLines; index += 1) {
    const y = axisBaselineY - (plotHeight / (gridLines + 1)) * index;
    doc.line(chartAreaX, y, chartAreaX + chartAreaWidth, y);
  }
  doc.setDrawColor(borderRgb.r, borderRgb.g, borderRgb.b);
  doc.setLineWidth(0.4);
  doc.line(chartAreaX, axisBaselineY, chartAreaX + chartAreaWidth, axisBaselineY);
  doc.line(chartAreaX, chartAreaY, chartAreaX, axisBaselineY);

  const values = entries.map((entry) => entry.value);
  const maxValue = Math.max(...values, 0);
  const minValue = Math.min(...values, 0);
  const range = Math.max(maxValue - minValue, 1);
  if (chartType === 'pie') {
    const didDraw = drawPieChart(doc, entries, chartArea);
    if (didDraw) {
      addPdfFooter(doc, context, slideNumber, layout);
      return;
    }
  }

  if (chartType === 'line') {
    drawLineChart(
      doc,
      entries,
      chartArea,
      axisBaselineY,
      plotHeight,
      minValue,
      range,
      layout,
    );
  } else {
    const availableWidth = chartAreaWidth - CHART_BAR_SPACING * (entries.length + 1);
    const barWidth = Math.max(0.4, availableWidth / entries.length);
    let barX = chartAreaX + CHART_BAR_SPACING;
    entries.forEach((entry, index) => {
      const normalized = (entry.value - minValue) / range;
      const barHeight = normalized * plotHeight;
      const barY = axisBaselineY - barHeight;
      const color = hexToRgb(CHART_COLORS[index % CHART_COLORS.length]);
      doc.setFillColor(color.r, color.g, color.b);
      doc.rect(barX, barY, barWidth, Math.max(barHeight, 0.05), 'F');
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setTextColor(COLORS.muted);
      doc.setFontSize(layout.chartAxisLabelFontSize);
      doc.text(entry.label, barX + barWidth / 2, axisBaselineY + 0.16, {
        align: 'center',
        maxWidth: barWidth + 0.2,
      });
      barX += barWidth + CHART_BAR_SPACING;
    });
  }

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(layout.chartAxisLabelFontSize);
  doc.setTextColor(COLORS.muted);
  doc.text(maxValue.toString(), chartAreaX - 0.05, chartAreaY + 0.2, {
    align: 'right',
  });
  doc.text(minValue.toString(), chartAreaX - 0.05, axisBaselineY - 0.05, {
    align: 'right',
  });
  addPdfFooter(doc, context, slideNumber, layout);
};

const renderSlide = (
  doc: jsPDF,
  slide: PresentationExportModel['slides'][number],
  context: PdfFooterContext,
  slideNumber: number,
  layout: PdfLayout,
) => {
  if (slide.slideType === 'chart') {
    addPdfChartSlide(doc, slide, context, slideNumber, layout);
    return;
  }
  addSlideTitle(doc, slide.title, layout);
  const tableBlock = slide.contentBlocks.find((block) => block.kind === 'table');
  if (tableBlock && tableBlock.rows.length > 0) {
    const rows = tableBlock.rows.map((row) => row.map((cell) => formatTableCellValue(cell)));
    addTableSlide(doc, { columns: tableBlock.columns, rows }, context, slideNumber, layout);
    return;
  }
  const bodyText = buildBodyText(slide.contentBlocks);
  addBodyText(doc, bodyText, layout);
  addPdfFooter(doc, context, slideNumber, layout);
};

export const buildPresentationPdfBuffer = async (
  exportModel: PresentationExportModel,
): Promise<Uint8Array> => {
  const theme = getExportThemeForTone(exportModel.tone);
  const layout = createPdfLayout(theme);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'in',
    format: [layout.pageWidth, layout.pageHeight],
  });
  doc.setProperties({ title: exportModel.presentationId, author: 'EZWrite' });
  const docTitle =
    exportModel.documentTitle && exportModel.documentTitle.trim().length
      ? exportModel.documentTitle
      : 'EZWrite Presentation';
  const timestamp = formatFooterTimestamp(new Date());
  const totalSlides = exportModel.slides.length;

  exportModel.slides.forEach((slide, index) => {
    if (index > 0) doc.addPage();
    const context: PdfFooterContext = {
      docTitle,
      timestamp,
      totalSlides,
    };
    renderSlide(doc, slide, context, index + 1, layout);
  });

  const arrayBuffer = doc.output('arraybuffer');
  return arrayBuffer instanceof ArrayBuffer
    ? new Uint8Array(arrayBuffer)
    : new Uint8Array(arrayBuffer.buffer);
};
