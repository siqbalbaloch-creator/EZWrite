import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  UnderlineType,
  PageBreak as DocxPageBreak,
  ExternalHyperlink,
  ImageRun,
  convertInchesToTwip,
} from 'docx';
import mammoth from 'mammoth';

interface DocumentData {
  id: string;
  title: string;
  content: string;
}

/**
 * Convert HTML content from TipTap to docx Document
 */
export const htmlToDocx = async (html: string): Promise<Blob> => {
  // Parse HTML content
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  
  const paragraphs: any[] = [];
  
  // Process each child node
  const processNode = async (node: Node, textRuns: TextRun[] = []): Promise<any[]> => {
    const results: any[] = [];
    
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      if (text.trim()) {
        textRuns.push(new TextRun({ text }));
      }
      return results;
    }
    
    if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as Element;
      const tagName = element.tagName.toLowerCase();
      
      // Handle page breaks
      if (element.getAttribute('data-type') === 'page-break' || 
          (tagName === 'hr' && element.getAttribute('style')?.includes('page-break'))) {
        results.push(new Paragraph({
          children: [new DocxPageBreak()],
        }));
        return results;
      }
      
      // Handle paragraphs
      if (tagName === 'p') {
        const runs: TextRun[] = [];
        await processChildren(element, runs);
        
        const alignment = getAlignment(element);
        results.push(new Paragraph({
          children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
          alignment,
        }));
        return results;
      }
      
      // Handle headings
      if (tagName === 'h1' || tagName === 'h2' || tagName === 'h3') {
        const runs: TextRun[] = [];
        await processChildren(element, runs);
        
        const headingLevel = 
          tagName === 'h1' ? HeadingLevel.HEADING_1 :
          tagName === 'h2' ? HeadingLevel.HEADING_2 :
          HeadingLevel.HEADING_3;
        
        results.push(new Paragraph({
          children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
          heading: headingLevel,
        }));
        return results;
      }
      
      // Handle lists
      if (tagName === 'ul' || tagName === 'ol') {
        for (const child of Array.from(element.children)) {
          if (child.tagName.toLowerCase() === 'li') {
            const runs: TextRun[] = [];
            await processChildren(child, runs);
            results.push(new Paragraph({
              children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
              bullet: tagName === 'ul' ? { level: 0 } : undefined,
              numbering: tagName === 'ol' ? { reference: 'default-numbering', level: 0 } : undefined,
            }));
          }
        }
        return results;
      }
      
      // Handle formatted text
      if (tagName === 'strong' || tagName === 'b') {
        const text = element.textContent || '';
        textRuns.push(new TextRun({ text, bold: true }));
        return results;
      }
      
      if (tagName === 'em' || tagName === 'i') {
        const text = element.textContent || '';
        textRuns.push(new TextRun({ text, italics: true }));
        return results;
      }
      
      if (tagName === 'u') {
        const text = element.textContent || '';
        textRuns.push(new TextRun({ text, underline: { type: UnderlineType.SINGLE } }));
        return results;
      }
      
      if (tagName === 'mark') {
        const text = element.textContent || '';
        const color = element.style.backgroundColor || 'yellow';
        textRuns.push(new TextRun({ 
          text, 
          highlight: color as any,
        }));
        return results;
      }
      
      // Handle links
      if (tagName === 'a') {
        const href = element.getAttribute('href') || '';
        const text = element.textContent || '';
        const link = new ExternalHyperlink({
          children: [new TextRun({ text, style: 'Hyperlink' })],
          link: href,
        });
        textRuns.push(link as any);
        return results;
      }
      
      // Handle images
      if (tagName === 'img') {
        const src = element.getAttribute('src') || '';
        try {
          // Fetch image and convert to buffer
          const response = await fetch(src);
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          
          results.push(new Paragraph({
            children: [
              new ImageRun({
                data: buffer,
                transformation: {
                  width: convertInchesToTwip(6),
                  height: convertInchesToTwip(4),
                },
              }),
            ],
          }));
        } catch (error) {
          console.error('Error loading image:', error);
          results.push(new Paragraph({
            children: [new TextRun({ text: `[Image: ${src}]` })],
          }));
        }
        return results;
      }
      
      // Process children for other elements
      await processChildren(element, textRuns);
    }
    
    return results;
  };
  
  const processChildren = async (element: Element, textRuns: TextRun[]) => {
    for (const child of Array.from(element.childNodes)) {
      const childResults = await processNode(child, textRuns);
      paragraphs.push(...childResults);
    }
  };
  
  const getAlignment = (element: Element): AlignmentType | undefined => {
    const textAlign = element.style.textAlign || 
                     element.getAttribute('style')?.match(/text-align:\s*(\w+)/)?.[1];
    
    switch (textAlign) {
      case 'center': return AlignmentType.CENTER;
      case 'right': return AlignmentType.RIGHT;
      case 'justify': return AlignmentType.JUSTIFIED;
      default: return AlignmentType.LEFT;
    }
  };
  
  // Process all body children
  for (const child of Array.from(doc.body.childNodes)) {
    const results = await processNode(child);
    paragraphs.push(...results);
  }
  
  // Create document
  const document = new Document({
    sections: [{
      properties: {},
      children: paragraphs.length > 0 ? paragraphs : [
        new Paragraph({ children: [new TextRun({ text: '' })] })
      ],
    }],
  });
  
  // Generate blob
  const blob = await Packer.toBlob(document);
  return blob;
};

/**
 * Save document as .docx file
 */
export const saveAsDocx = async (documentData: DocumentData): Promise<void> => {
  try {
    const blob = await htmlToDocx(documentData.content);
    
    // Create download link
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${documentData.title || 'document'}.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error saving document:', error);
    throw new Error('Failed to save document as .docx');
  }
};

/**
 * Open and read .docx or .doc file
 */
export const openDocxFile = async (file: File): Promise<string> => {
  try {
    const arrayBuffer = await file.arrayBuffer();
    
    // Use mammoth to convert docx to HTML
    const result = await mammoth.convertToHtml({ arrayBuffer });
    return result.value;
  } catch (error) {
    console.error('Error opening document:', error);
    throw new Error('Failed to open document. Please ensure it is a valid .docx or .doc file.');
  }
};

/**
 * Export document as PDF with HIGH QUALITY rendering
 * This version converts to DOCX first, then uses LibreOffice/system PDF converter
 * For better quality than browser print
 */
export const exportAsPdf = async (documentData: DocumentData): Promise<void> => {
  try {
    // First, create a clean HTML version with proper styling
    const cleanHtml = prepareHtmlForPdf(documentData.content);
    
    // Create a hidden iframe for better print control
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);
    
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) throw new Error('Could not access iframe document');
    
    // Write content with HIGH QUALITY styling for PDF
    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${documentData.title}</title>
          <style>
            @page {
              size: A4;
              margin: 1in;
            }
            
            * {
              -webkit-font-smoothing: antialiased;
              -moz-osx-font-smoothing: grayscale;
              text-rendering: optimizeLegibility;
            }
            
            body {
              font-family: 'Times New Roman', Times, serif;
              font-size: 12pt;
              line-height: 1.5;
              color: #000000;
              background: white;
              max-width: 100%;
              margin: 0;
              padding: 0;
            }
            
            h1 {
              font-size: 24pt;
              font-weight: bold;
              margin: 24pt 0 12pt 0;
              page-break-after: avoid;
              line-height: 1.2;
            }
            
            h2 {
              font-size: 18pt;
              font-weight: bold;
              margin: 18pt 0 9pt 0;
              page-break-after: avoid;
              line-height: 1.2;
            }
            
            h3 {
              font-size: 14pt;
              font-weight: bold;
              margin: 14pt 0 7pt 0;
              page-break-after: avoid;
              line-height: 1.2;
            }
            
            p {
              margin: 0 0 12pt 0;
              orphans: 3;
              widows: 3;
              text-align: justify;
            }
            
            ul, ol {
              margin: 0 0 12pt 0;
              padding-left: 40pt;
            }
            
            li {
              margin: 0 0 6pt 0;
            }
            
            .page-break,
            [data-type="page-break"] {
              page-break-after: always;
              break-after: page;
              height: 0;
              margin: 0;
              padding: 0;
              border: none;
              display: block;
            }
            
            img {
              max-width: 100%;
              height: auto;
              page-break-inside: avoid;
            }
            
            a {
              color: #0066cc;
              text-decoration: underline;
            }
            
            strong, b {
              font-weight: bold;
            }
            
            em, i {
              font-style: italic;
            }
            
            u {
              text-decoration: underline;
            }
            
            /* High quality print settings */
            @media print {
              body {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                color-adjust: exact;
              }
              
              * {
                -webkit-font-smoothing: subpixel-antialiased;
                text-rendering: geometricPrecision;
              }
              
              .page-break,
              [data-type="page-break"] {
                page-break-after: always !important;
                break-after: page !important;
              }
              
              h1, h2, h3, h4, h5, h6 {
                page-break-after: avoid !important;
              }
              
              p {
                page-break-inside: avoid;
              }
            }
          </style>
        </head>
        <body>
          ${cleanHtml}
        </body>
      </html>
    `);
    iframeDoc.close();
    
    // Wait for content to fully render
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Trigger print with high quality settings
    if (iframe.contentWindow) {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }
    
    // Clean up after a delay
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 2000);
  } catch (error) {
    console.error('Error exporting PDF:', error);
    throw new Error('Failed to export document as PDF');
  }
};

/**
 * Prepare HTML for PDF by cleaning up TipTap artifacts
 */
function prepareHtmlForPdf(html: string): string {
  // Remove any editor-specific classes
  let cleaned = html.replace(/class="[^"]*ProseMirror[^"]*"/g, '');
  
  // Ensure page breaks are properly formatted
  cleaned = cleaned.replace(
    /<div[^>]*data-type="page-break"[^>]*>.*?<\/div>/g,
    '<div data-type="page-break" style="page-break-after: always; break-after: page;"></div>'
  );
  
  return cleaned;
}

/**
 * Alternative: Export as high-quality PDF via DOCX conversion
 * This creates a .docx first, which users can then convert to PDF
 * using Word/Google Docs for better quality
 */
export const exportAsPdfViaDocx = async (documentData: DocumentData): Promise<void> => {
  try {
    // Create message to user
    const message = `For best PDF quality, this will:
1. Save your document as .docx
2. Open the .docx file in Word/Google Docs
3. Use File > Save As > PDF for high quality output

Would you like to continue?`;
    
    if (window.confirm(message)) {
      await saveAsDocx(documentData);
      alert('Now open the downloaded .docx file and use "Save As PDF" from your word processor for best quality.');
    }
  } catch (error) {
    console.error('Error in PDF export:', error);
    throw error;
  }
};
