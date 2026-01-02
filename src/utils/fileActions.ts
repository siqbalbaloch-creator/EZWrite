import { open as openShell } from '@tauri-apps/plugin-shell';
import { writeFile } from '@tauri-apps/plugin-fs';
import { htmlToPdf } from './pdfConverter';

// Convert current document to PDF and open it
export async function convertAndOpenPdf(content: string, title: string): Promise<string | null> {
  try {
    console.log('Starting PDF conversion for:', title);
    
    const blob = await htmlToPdf(content, title);
    const arrayBuffer = await blob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);
    
    const { save } = await import('@tauri-apps/plugin-dialog');
    
    const filePath = await save({
      filters: [{
        name: 'PDF Document',
        extensions: ['pdf']
      }],
      defaultPath: `${title}.pdf`
    });
    
    if (!filePath) {
      return null;
    }
    
    await writeFile(filePath, uint8Array);
    await openShell(filePath);
    
    return filePath;
  } catch (error) {
    console.error('Error converting to PDF:', error);
    return null;
  }
}

// Open email client with attachment
export async function openEmailWithAttachment(filePath: string, asGmail: boolean = false) {
  try {
    console.log('Processing email attachment:', filePath);
    
    // Open the folder - use direct shell:allow-open
    const folderPath = filePath.substring(0, filePath.lastIndexOf('\\'));
    console.log('Opening folder:', folderPath);
    
    await openShell(folderPath);
    console.log('Folder opened');
    
    // Open Gmail
    if (asGmail) {
      setTimeout(() => {
        const fileName = filePath.split('\\').pop() || 'document';
        const title = fileName.replace(/\.(docx|pdf)$/, '');
        
        const link = document.createElement('a');
        link.href = `https://mail.google.com/mail/?view=cm&su=${encodeURIComponent(title)}`;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        console.log('Gmail opened');
      }, 1000);
    }
    
    const fileName = filePath.split('\\').pop() || 'document';
    alert(`✅ Saved and opened email.\n\nDrag & drop:\n${fileName}`);
    
  } catch (error) {
    console.error('Error:', error);
  }
}