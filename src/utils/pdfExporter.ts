// src/utils/pdfExporter.ts
// High-quality PDF export from the live editor DOM.
// Uses html2pdf.js (html2canvas + jsPDF) with high scale,
// respects manual page-break nodes, and adds page numbers.

import html2pdf from 'html2pdf.js';

export interface PdfExportOptions {
  title?: string;
  author?: string;
  addPageNumbers?: boolean;
  fontSize?: number;
  lineHeight?: number;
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

  container.appendChild(clone);
  document.body.appendChild(container);

  try {
    // 3. Configure html2pdf
    const worker = html2pdf()
      .from(clone)
      .set({
        margin: [20, 20, 30, 20], // top, left, bottom, right (pt)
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
