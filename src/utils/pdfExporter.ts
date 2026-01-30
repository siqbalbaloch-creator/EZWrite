// src/utils/pdfExporter.ts
// High-quality PDF export from the live editor DOM.
// Uses html2pdf.js (html2canvas + jsPDF) with high scale,
// respects manual page-break nodes, and adds page numbers.

import html2pdf from 'html2pdf.js';
import type { PresentationTone } from '../Services/presentationPreviewState';
import {
  DefaultEnterpriseTheme,
  getExportThemeForTone,
} from '../Services/presentationExportTheme';

export interface PdfExportOptions {
  title?: string;
  author?: string;
  addPageNumbers?: boolean;
  fontSize?: number;
  lineHeight?: number;
  tone?: PresentationTone;
}

/**
 * Generate a PDF blob from the current editor page.
 *
 * NOTE: The `html` argument is kept for backwards compatibility
 * with existing calls, but we ignore it and instead clone the
 * live `.editor-page` DOM so the PDF matches exactly what the
 * user sees on screen.
 */
export async function generatePdfFromHtml(
  _html: string,
  options: PdfExportOptions = {}
): Promise<Blob> {
  const {
    title = 'Document',
    author = 'EZWrite',
    addPageNumbers = true,
    tone,
  } = options;

  // 1. Find the rendered editor page
  const source = document.querySelector('.editor-page') as HTMLElement | null;
  if (!source) {
    throw new Error('Editor page not found in DOM (.editor-page)');
  }

  // 2. Clone the editor page into an off-screen container
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.width = `${source.offsetWidth}px`;
  container.style.background = '#ffffff'; // always export on white
  container.style.zIndex = '-1';

  const clone = source.cloneNode(true) as HTMLElement;
  clone.style.boxShadow = 'none'; // remove page shadow in export if you have one
  clone.classList.add('export-theme');

  const theme = getExportThemeForTone(tone);
  const paddingScaleX = theme.marginX / DefaultEnterpriseTheme.marginX;
  const paddingScaleY = theme.marginY / DefaultEnterpriseTheme.marginY;
  const fontScale = theme.bodyFontSize / DefaultEnterpriseTheme.bodyFontSize;
  const lineScale = theme.bodyLineSpacing / DefaultEnterpriseTheme.bodyLineSpacing;
  const basePadding = 96;
  const paddingX = Math.round(basePadding * paddingScaleX);
  const paddingY = Math.round(basePadding * paddingScaleY);

  const themeStyle = document.createElement('style');
  themeStyle.textContent = `
    .export-theme {
      padding: ${paddingY}px ${paddingX}px;
    }
    .export-theme .ProseMirror {
      font-size: ${(11 * fontScale).toFixed(2)}pt;
      line-height: ${(1.6 * lineScale).toFixed(2)};
    }
  `;

  container.appendChild(clone);
  container.appendChild(themeStyle);
  document.body.appendChild(container);

  try {
    // 3. Configure html2pdf
    const marginScaleX = theme.marginX / DefaultEnterpriseTheme.marginX;
    const marginScaleY = theme.marginY / DefaultEnterpriseTheme.marginY;
    const marginTop = Math.round(20 * marginScaleY);
    const marginLeft = Math.round(20 * marginScaleX);
    const marginBottom = Math.round(30 * marginScaleY);
    const marginRight = Math.round(20 * marginScaleX);

    const worker = html2pdf()
      .from(clone)
      .set({
        margin: [marginTop, marginLeft, marginBottom, marginRight], // top, left, bottom, right (pt)
        filename: `${title}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          // High scale = sharper text/images, but slower.
          scale: 2.5,
          useCORS: true,
          logging: false,
        },
        jsPDF: {
          unit: 'pt',
          format: 'a4', // A4; change to 'letter' if you prefer.
          compress: true,
        },
        // Respect manual page-break elements, if you use them.
        // For example, your PageBreak extension could render
        // <div class="page-break"></div>
        pagebreak: {
          mode: ['css', 'legacy'],
          before: '.page-break',
        },
      });

    // 4. Generate jsPDF instance
    const pdf: any = await worker.toPdf().get('pdf');

    // 5. Optional: add page numbers to each page
    if (addPageNumbers) {
      const totalPages = pdf.internal.getNumberOfPages();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      pdf.setFontSize(9);
      pdf.setTextColor(120, 120, 120);

      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);
        const label = `${i} / ${totalPages}`;
        pdf.text(label, pageWidth / 2, pageHeight - 16, {
          align: 'center',
        });
      }
    }

    // Optional metadata
    if (pdf.setProperties) {
      pdf.setProperties({
        title,
        author,
        creator: 'EZWrite',
        subject: 'EZWrite Export',
      });
    }

    // 6. Return as Blob for Tauri writer
    const blob: Blob = pdf.output('blob');
    return blob;
  } finally {
    // 7. Clean up the off-screen DOM so it doesn’t clutter memory
    document.body.removeChild(container);
  }
}
