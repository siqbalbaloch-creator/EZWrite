export async function smartPrint() {
  console.log("🖨 Starting perfect print...");

  const pages = document.querySelectorAll(".editor-page");
  if (!pages.length) return console.error("❌ No .editor-page found!");

  const allStyles =
    [...document.querySelectorAll('link[rel="stylesheet"]'),
     ...document.querySelectorAll("style")]
      .map(el => el.outerHTML)
      .join("\n");

  let printable = `
  <html>
  <head>
    ${allStyles}
    <style>

      /* REAL PRINT PAGES WITH AUTO PAGE NUMBERS */
      @page {
        size: A4;
        margin: 20mm 15mm 20mm 15mm;

        /* Automatic page numbers */
        @bottom-center {
          content: "Page " counter(page) " / " counter(pages);
          font-family: Arial, sans-serif;
          font-size: 11px;
          color: #444;
        }
      }

      html { counter-reset: page; }

      body {
        margin: 0 !important;
        padding: 0 !important;
      }

      .print-page {
        page-break-before: always;
        break-before: page;
        min-height: 100%;
      }

      img { max-width: 100% !important; }
      table { width: 100% !important; border-collapse: collapse !important; }

      .resizable-image-handle,
      .table-resize-handle-left,
      .table-resize-handle-right,
      .table-resize-handle-bottom,
      .selectedCell,
      .ez-image-selected {
        display: none !important;
      }

    </style>
  </head>
  <body>
  `;

  pages.forEach((page) => {
    const html = page.cloneNode(true) as HTMLElement;

    printable += `
      <div class="print-page">
        ${html.innerHTML}
      </div>
    `;
  });

  printable += `</body></html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow!.document;
  doc.open();
  doc.write(printable);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 500);
  }, 400);
}
