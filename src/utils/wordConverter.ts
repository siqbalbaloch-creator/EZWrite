import { invoke } from "@tauri-apps/api/core";
import * as docx from 'docx';
import { Document, Packer, Paragraph, TextRun } from 'docx';

// Function for Rust backend
export async function htmlToDocxFile(html: string, title: string, savePath: string) {
  return await invoke("generate_docx_from_html", {
    html,
    title,
    savePath
  });
}

// Function that returns a Blob (for email functionality)
export async function htmlToDocx(html: string, title: string): Promise<Blob> {
  // Strip HTML tags and convert to plain text
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;
  const text = tempDiv.textContent || tempDiv.innerText || '';
  
  // Create a simple Word document
  const doc = new Document({
    sections: [{
      properties: {},
      children: text.split('\n').map(line => 
        new Paragraph({
          children: [new TextRun(line)]
        })
      )
    }]
  });
  
  // Generate and return blob
  const blob = await Packer.toBlob(doc);
  return blob;
}