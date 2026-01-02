// EditorComponent.tsx - Restored layout with CommandPalette/TOC and live table refresh

import React, { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { useEditorStore } from '../../stores/editorStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { editorExtensions } from '../../utils/editorExtensions';

import { TableOfContents } from '../TOC/TableOfContents';

import './EditorComponent.css';
import '../../utils/resizableStyles.css';

export const EditorComponent = () => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const { getTable, getEmbed } = useDataStoreStore();

  const editor = useEditor({
    extensions: editorExtensions,
    content: activeDoc?.content || '',
    onUpdate: ({ editor }) => {
      if (activeDoc) {
        const html = editor.getHTML();
        updateDocument(activeDoc.id, html);
      }
    },
  });

  // Keep editor content in sync when switching documents
  useEffect(() => {
    if (editor && activeDoc) {
      const currentContent = editor.getHTML();
      if (currentContent !== activeDoc.content) {
        editor.commands.setContent(activeDoc.content || '', false);
      }
    }
  }, [activeDoc?.content, activeDoc?.id, editor]);

  // Build table HTML from datastore (header row + data rows)
  const buildTableHtml = (tableId: string, embedId?: string) => {
    const table = getTable(tableId);
    if (!table) return null;

    const rows: Record<number, Record<number, string>> = {};
    let maxRow = 0;
    let maxCol = 0;

    Object.entries(table.cells).forEach(([cellKey, cell]) => {
      const col = cellKey.charCodeAt(0) - 65;
      const row = parseInt(cellKey.slice(1), 10) - 1;
      rows[row] ??= {};
      rows[row][col] = String(cell.value ?? '');
      maxRow = Math.max(maxRow, row);
      maxCol = Math.max(maxCol, col);
    });

    const colCount = maxCol + 1;
    const rowNumbers = Object.keys(rows).map(Number);
    const hasContent = (rowIndex: number) =>
      Object.values(rows[rowIndex] ?? {}).some((v) => (v ?? '').toString().trim() !== '');
    const dataRows = rowNumbers.filter((r) => r > 0 && hasContent(r));
    const dataMaxRow = dataRows.length ? Math.max(...dataRows) : 0;
    const rowCount = dataMaxRow + 1; // header + data rows

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const cellHtml = (value: string) => `<p>${escapeHtml(value)}</p>`;

    const headerHtml = Array.from({ length: colCount }, (_, c) => `<th>${cellHtml(rows[0]?.[c] ?? '')}</th>`).join('');
    const bodyHtml = Array.from({ length: rowCount - 1 }, (_, idx) => {
      const r = idx + 1;
      const cells = Array.from({ length: colCount }, (_, c) => `<td>${cellHtml(rows[r]?.[c] ?? '')}</td>`).join('');
      return `<tr>${cells}</tr>`;
    }).join('');

    const tableVersionAttr = table.version ?? 1;
    const tableHtml = `<table class="embedded-table"><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
    const wrapperOpen = embedId
      ? `<div data-embed-id="${embedId}" data-table-id="${tableId}" data-embed-version="${tableVersionAttr}" class="embedded-table-wrapper">`
      : `<div data-table-id="${tableId}" data-embed-version="${tableVersionAttr}" class="embedded-table-wrapper">`;

    return `${wrapperOpen}${tableHtml}</div>`;
  };

  const insertTableAtCursor = (tableId: string, embedId?: string) => {
    if (!editor) return;
    const tableHtml = buildTableHtml(tableId, embedId);
    if (!tableHtml) return;
    editor.chain().focus().insertContent(tableHtml).run();
  };

  const refreshReportEmbeds = () => {
    if (!editor) return;
    const html = editor.getHTML();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const embedNodes = doc.querySelectorAll('[data-table-id], [data-embed-id]');

    embedNodes.forEach((node) => {
      const embedIdAttr = node.getAttribute('data-embed-id') || undefined;
      const tableIdAttr = node.getAttribute('data-table-id') || undefined;

      let tableId = tableIdAttr;
      let embedId = embedIdAttr;

      // Fallback: resolve table id from embed
      if (!tableId && embedId) {
        const embed = getEmbed(embedId);
        if (embed?.type === 'table') {
          tableId = embed.sourceId;
        }
      }

      if (!tableId) return;

      const updated = buildTableHtml(tableId, embedId);
      if (updated) {
        node.outerHTML = updated;
      }
    });

    editor.commands.setContent(doc.body.innerHTML, true);
  };

  // Expose helpers globally for RightPanel actions
  useEffect(() => {
    (window as any).insertTableIntoReport = insertTableAtCursor;
    (window as any).refreshReportEmbeds = refreshReportEmbeds;
    return () => {
      delete (window as any).insertTableIntoReport;
      delete (window as any).refreshReportEmbeds;
    };
  }, [editor, getTable]);

  if (!activeDoc) {
    return (
      <div className="editor-empty">
        <div className="empty-state">
          <div className="empty-icon">📄</div>
          <h3>No Document Open</h3>
          <p>Click the + button to create a new document and start writing.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-container-with-ai">
      <TableOfContents />

      <div className="editor-main-area">
        <div className="editor-scroll-container">
          <div className="editor-pages-wrapper">
            <div className="editor-page">
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};
