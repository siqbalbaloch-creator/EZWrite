import type { PresentationTone } from './presentationPreviewState';

export const DefaultEnterpriseTheme = {
  slideWidth: 13.33,
  slideHeight: 7.5,
  marginX: 0.85,
  marginY: 0.6,
  marginBottom: 0.8,
  titleHeight: 0.85,
  titleFontSize: 30,
  bodyFontSize: 18,
  appendixBodyFontSize: 17,
  titleLineSpacing: 1.05,
  bodyLineSpacing: 1.22,
  bodyParagraphSpacing: 3,
  titleBodyPadding: 0.35,
};

export const getContentWidth = (theme: typeof DefaultEnterpriseTheme) =>
  theme.slideWidth - theme.marginX * 2;

export type ExportTheme = typeof DefaultEnterpriseTheme & {
  name: string;
  tone: PresentationTone;
  insightFontSize: number;
  appendixLabelSize: number;
  chartPlaceholderSize: number;
  footerFontSize: number;
  footerLineSpacing: number;
  footerMarginY: number;
  bulletSpacing: number;
  bulletIndent: number;
  tableRowHeight: number;
};

export const ExportThemesByTone: Record<PresentationTone, ExportTheme> = {
  executive: {
    ...DefaultEnterpriseTheme,
    name: 'Boardroom Blueprint',
    tone: 'executive',
    marginX: 1.1,
    marginY: 0.8,
    marginBottom: 1.0,
    titleHeight: 1.0,
    titleFontSize: 34,
    bodyFontSize: 19,
    appendixBodyFontSize: 18,
    titleLineSpacing: 1.08,
    bodyLineSpacing: 1.32,
    bodyParagraphSpacing: 5,
    titleBodyPadding: 0.5,
    insightFontSize: 28,
    appendixLabelSize: 10,
    chartPlaceholderSize: 12,
    footerFontSize: 9,
    footerLineSpacing: 1.1,
    footerMarginY: 0.32,
    bulletSpacing: 8,
    bulletIndent: 24,
    tableRowHeight: 0.38,
  },
  academic: {
    ...DefaultEnterpriseTheme,
    name: 'Paper Record',
    tone: 'academic',
    marginX: 0.65,
    marginY: 0.5,
    marginBottom: 0.65,
    titleHeight: 0.7,
    titleFontSize: 24,
    bodyFontSize: 15,
    appendixBodyFontSize: 14,
    titleLineSpacing: 1.0,
    bodyLineSpacing: 1.1,
    bodyParagraphSpacing: 1.5,
    titleBodyPadding: 0.2,
    insightFontSize: 18,
    appendixLabelSize: 9,
    chartPlaceholderSize: 11,
    footerFontSize: 8,
    footerLineSpacing: 1.02,
    footerMarginY: 0.22,
    bulletSpacing: 3,
    bulletIndent: 16,
    tableRowHeight: 0.3,
  },
  sales: {
    ...DefaultEnterpriseTheme,
    name: 'High-Stakes Brief',
    tone: 'sales',
    marginX: 0.75,
    marginY: 0.55,
    marginBottom: 0.7,
    titleHeight: 0.86,
    titleFontSize: 32,
    bodyFontSize: 19,
    appendixBodyFontSize: 18,
    titleLineSpacing: 1.04,
    bodyLineSpacing: 1.18,
    bodyParagraphSpacing: 2.5,
    titleBodyPadding: 0.28,
    insightFontSize: 26,
    appendixLabelSize: 10,
    chartPlaceholderSize: 12,
    footerFontSize: 9,
    footerLineSpacing: 1.08,
    footerMarginY: 0.24,
    bulletSpacing: 5,
    bulletIndent: 20,
    tableRowHeight: 0.34,
  },
};

export const getExportThemeForTone = (
  tone?: PresentationTone,
): ExportTheme => {
  if (!tone) return ExportThemesByTone.executive;
  return ExportThemesByTone[tone] ?? ExportThemesByTone.executive;
};
