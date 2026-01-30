// EditorComponent.tsx - Fixed refresh to update table cells in DOM

import React, { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { enableImageWrapper, enableImageResize, forceWrapImagesNow } from '../../utils/imageWrapper';
import { DOMParser as ProseMirrorDOMParser } from 'prosemirror-model';
import { useEditorStore } from '../../stores/editorStore';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import { editorExtensions } from '../../utils/editorExtensions';

import { TableOfContents } from '../TOC/TableOfContents';

import './EditorComponent.css';
import '../../utils/resizableStyles.css';

export const EditorComponent = () => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const { getTable, getChart, getEmbed, getEmbedsInDocument } = useDataStoreStore();
  const dataStoreUpdatedAt = useDataStoreStore((s) => s.dataStore?.updatedAt);
  const autoRefreshReportEmbeds = useDataStoreStore((s) => s.autoRefreshReportEmbeds);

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
    const tableHtml = `<table class="embedded-table" data-table-id="${tableId}" data-embed-version="${tableVersionAttr}"${embedId ? ` data-embed-id="${embedId}"` : ''}><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
    
    return tableHtml;
  };

  const suggestTableTitle = (tableId: string) => {
    const table = getTable(tableId);
    if (!table) return 'Table';
    // Try to build a title from first header row (if mostly non-numeric)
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
    const headers = [];
    for (let c = 0; c <= maxCol; c++) {
      const v = rows[0]?.[c] ?? '';
      headers.push(v);
    }
    const nonNumericHeaders = headers.filter((h) => h && !/^-?\d+(\.\d+)?$/.test(h));
    if (nonNumericHeaders.length >= 1) {
      return nonNumericHeaders.join(' / ');
    }
    return table.name || 'Table';
  };

  const getNextFigureOrTableLabel = (type: 'Table' | 'Figure') => {
    if (!editor) return `${type} 1.0`;
    const html = editor.getHTML();
    const regex = new RegExp(`${type}\\s+(\\d+(?:\\.\\d+)?)`, 'gi');
    let max = 0;
    let m;
    while ((m = regex.exec(html)) !== null) {
      const num = parseFloat(m[1]);
      if (!Number.isNaN(num)) {
        max = Math.max(max, num);
      }
    }
    const next = max === 0 ? '1.0' : (max + 0.1).toFixed(1);
    return `${type} ${next}`;
  };

  const insertTableAtCursor = (tableId: string, embedId?: string) => {
    if (!editor) return;
    const tableHtml = buildTableHtml(tableId, embedId);
    if (!tableHtml) return;
    
    // Compute caption
    const nextLabel = getNextFigureOrTableLabel('Table');
    const tableTitle = suggestTableTitle(tableId);
    const captionId = `table-${nextLabel.replace(/[^0-9.]/g, '').replace(/\./g, '-')}`;
    const captionHtml = `<p id="${captionId}" class="table-caption" style="text-align:center;font-weight:600;margin:4px 0;">
      <strong>${nextLabel}:</strong> ${tableTitle}
    </p>`;

    // Insert caption then table
    editor.chain().focus().insertContent(captionHtml).insertContent(tableHtml).run();

    // Ensure embed metadata is stored in the TipTap document (not only in the DOM)
    setTimeout(() => {
      const table = getTable(tableId);
      const embedVersion = table?.version ?? 1;

      editor.commands.command(({ tr, dispatch, state }) => {
        let lastTablePos: number | null = null;
        let lastTableNode: any = null;

        state.doc.descendants((node, pos) => {
          if (node.type.name === 'table') {
            lastTablePos = pos;
            lastTableNode = node;
          }
        });

        if (lastTablePos == null || !lastTableNode) return false;

        tr.setNodeMarkup(lastTablePos, undefined, {
          ...lastTableNode.attrs,
          tableId,
          embedId: embedId ?? null,
          embedVersion: String(embedVersion),
        });

        if (dispatch) dispatch(tr);
        return true;
      });
    }, 0);
    
    // Immediately add data attributes to the wrapper div via DOM
    setTimeout(() => {
      const prosemirror = document.querySelector('.ProseMirror');
      if (!prosemirror) return;
      
      // Find the last table wrapper (the one we just inserted)
      const wrappers = prosemirror.querySelectorAll('.ez-table-wrapper');
      const lastWrapper = wrappers[wrappers.length - 1];
      
      if (lastWrapper) {
        const table = getTable(tableId);
        if (table) {
          lastWrapper.setAttribute('data-table-id', tableId);
          lastWrapper.setAttribute('data-embed-version', String(table.version));
          if (embedId) {
            lastWrapper.setAttribute('data-embed-id', embedId);
          }
          console.log('✅ Added data attributes to table wrapper');
        }
      }
    }, 50);
  };

  const buildChartHtml = (chartId: string, embedId?: string) => {
    const chart = getChart(chartId);
    if (!chart) return null;
    const table = getTable(chart.sourceTableId);
    if (!table) return null;

    const embedVersionAttr = chart.sourceVersion ?? 1;

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const isNumeric = (v: any) => {
      if (v === null || v === undefined || v === '') return false;
      const num = typeof v === 'number' ? v : parseFloat(String(v));
      return !Number.isNaN(num) && Number.isFinite(num);
    };

    const isEmpty = (v: any) => v === null || v === undefined || String(v).trim() === '';

    const parseA1 = (a1: string) => {
      const m = a1.match(/^([A-Z]+)(\d+)$/);
      if (!m) return null;
      const letters = m[1];
      const row = parseInt(m[2], 10) - 1;
      let col = 0;
      for (let i = 0; i < letters.length; i++) col = col * 26 + (letters.charCodeAt(i) - 64);
      col--;
      return { row, col };
    };

    const getCellVal = (row: number, col: number) => {
      const colLetters = (() => {
        let c = col;
        let out = '';
        while (c >= 0) {
          out = String.fromCharCode((c % 26) + 65) + out;
          c = Math.floor(c / 26) - 1;
        }
        return out;
      })();
      const key = `${colLetters}${row + 1}`;
      return table.cells[key]?.value ?? '';
    };

    const rangeParts = chart.dataRange.split(':');
    const start = parseA1(rangeParts[0]);
    const end = parseA1(rangeParts[1] || rangeParts[0]);
    if (!start || !end) return null;
    const minRow = Math.min(start.row, end.row);
    const maxRow = Math.max(start.row, end.row);
    const minCol = Math.min(start.col, end.col);
    const maxCol = Math.max(start.col, end.col);

    const rowCount = maxRow - minRow + 1;
    const colCount = maxCol - minCol + 1;

    const grid: any[][] = [];
    for (let r = minRow; r <= maxRow; r++) {
      const rowVals: any[] = [];
      for (let c = minCol; c <= maxCol; c++) rowVals.push(getCellVal(r, c));
      grid.push(rowVals);
    }

    // Header heuristic (similar to sheet, but simplified).
    let hasHeader = false;
    if (rowCount > 1) {
      const firstRow = grid[0];
      const rest = grid.slice(1);
      const anyNumericBelow = rest.flat().some(isNumeric);
      const firstHasNoNumeric = firstRow.filter(isNumeric).length === 0;
      hasHeader = firstHasNoNumeric && anyNumericBelow;
    }

    const dataRows = hasHeader ? grid.slice(1) : grid;

    // If there is no numeric data, build a frequency table for the "best" categorical column.
    const numericCols: number[] = [];
    for (let c = 0; c < colCount; c++) {
      const vals = dataRows.map((r) => r[c]).filter((v) => !isEmpty(v));
      const ratio = vals.length ? vals.filter(isNumeric).length / vals.length : 0;
      if (ratio >= 0.6) numericCols.push(c);
    }

    let categories: string[] = [];
    let seriesName = 'Value';
    let values: number[] = [];

    if (numericCols.length === 0) {
      const candidateCols = new Array(colCount).fill(0).map((_, c) => {
        const vals = dataRows.map((r) => r[c]).filter((v) => !isEmpty(v)).map((v) => String(v).trim());
        const unique = new Set(vals).size;
        return { c, unique, count: vals.length };
      });
      // Prefer the column with few unique values (like "Grade") but not empty.
      const chosen = candidateCols.filter((x) => x.count > 0).sort((a, b) => a.unique - b.unique)[0]?.c ?? 0;
      const label = hasHeader ? String(grid[0][chosen] || 'Category') : 'Category';
      seriesName = `Count of ${label}`;

      const counts = new Map<string, number>();
      dataRows.forEach((r) => {
        const raw = r[chosen];
        if (isEmpty(raw)) return;
        const k = String(raw).trim();
        counts.set(k, (counts.get(k) || 0) + 1);
      });
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      categories = sorted.map(([k]) => k);
      values = sorted.map(([, v]) => v);
    } else {
      // Use the first non-numeric column as categories, and first numeric column as series.
      const xCol = new Array(colCount).fill(0).findIndex((_, c) => !numericCols.includes(c));
      const catCol = xCol === -1 ? 0 : xCol;
      const yCol = numericCols[0];
      const xLabel = hasHeader ? String(grid[0][catCol] || 'Category') : 'Category';
      seriesName = hasHeader ? String(grid[0][yCol] || 'Value') : 'Value';
      categories = dataRows.map((r, idx) => {
        const raw = r[catCol];
        const s = String(raw ?? '').trim();
        return s || String(idx + 1);
      });
      values = dataRows.map((r) => {
        const raw = r[yCol];
        const num = typeof raw === 'number' ? raw : parseFloat(String(raw));
        return Number.isFinite(num) ? num : 0;
      });

      // If categories look like numbers and y is present, keep but still usable.
      void xLabel;
    }

    const title = chart.config?.title || chart.name || `Chart ${chart.dataRange}`;
    const xAxisLabel = chart.config?.xAxisLabel || '';
    const yAxisLabel = chart.config?.yAxisLabel || '';
    const showGrid = chart.config?.grid !== false;

    const svgW = 720;
    const svgH = 420;
    const margin = { top: 46, right: 22, bottom: 70, left: 60 };
    const innerW = svgW - margin.left - margin.right;
    const innerH = svgH - margin.top - margin.bottom;

    const maxY = Math.max(1, ...values);
    const yMax = maxY * 1.1;

    const xStep = categories.length > 0 ? innerW / categories.length : innerW;
    const barW = Math.max(10, Math.min(46, xStep * 0.6));

    const yFor = (v: number) => margin.top + innerH - (v / yMax) * innerH;
    const color = (chart.config?.colors && chart.config.colors[0]) || '#2563eb';

    const gridLines = showGrid
      ? new Array(5).fill(0).map((_, i) => {
          const t = i / 4;
          const y = margin.top + innerH * t;
          return `<line x1="${margin.left}" y1="${y}" x2="${margin.left + innerW}" y2="${y}" stroke="#e5e7eb" stroke-width="1"/>`;
        }).join('')
      : '';

    const xAxis = `<line x1="${margin.left}" y1="${margin.top + innerH}" x2="${margin.left + innerW}" y2="${margin.top + innerH}" stroke="#111827" stroke-width="1"/>`;
    const yAxis = `<line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + innerH}" stroke="#111827" stroke-width="1"/>`;

    const barsOrLine = chart.type === 'line'
      ? (() => {
          const points = values.map((v, i) => {
            const x = margin.left + xStep * i + xStep / 2;
            const y = yFor(v);
            return `${x},${y}`;
          }).join(' ');
          const dots = values.map((v, i) => {
            const x = margin.left + xStep * i + xStep / 2;
            const y = yFor(v);
            return `<circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`;
          }).join('');
          return `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${points}"/>${dots}`;
        })()
      : values.map((v, i) => {
          const xCenter = margin.left + xStep * i + xStep / 2;
          const x = xCenter - barW / 2;
          const y = yFor(v);
          const h = margin.top + innerH - y;
          return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="${color}" rx="2" />`;
        }).join('');

    const xTicks = categories.map((c, i) => {
      const x = margin.left + xStep * i + xStep / 2;
      const label = escapeHtml(String(c));
      return `<text x="${x}" y="${margin.top + innerH + 18}" text-anchor="middle" font-size="12" fill="#374151">${label}</text>`;
    }).join('');

    const yTicks = new Array(5).fill(0).map((_, i) => {
      const v = (yMax * (4 - i)) / 4;
      const y = margin.top + innerH * (i / 4);
      const label = escapeHtml(String(Math.round(v * 100) / 100));
      return `<text x="${margin.left - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#374151">${label}</text>`;
    }).join('');

    const titleSvg = `<text x="${svgW / 2}" y="26" text-anchor="middle" font-size="16" font-weight="700" fill="#111827">${escapeHtml(title)}</text>`;
    const xLabelSvg = xAxisLabel
      ? `<text x="${margin.left + innerW / 2}" y="${svgH - 18}" text-anchor="middle" font-size="12" fill="#374151">${escapeHtml(xAxisLabel)}</text>`
      : '';
    const yLabelSvg = yAxisLabel
      ? `<text x="18" y="${margin.top + innerH / 2}" text-anchor="middle" font-size="12" fill="#374151" transform="rotate(-90 18 ${margin.top + innerH / 2})">${escapeHtml(yAxisLabel)}</text>`
      : '';

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>
  ${titleSvg}
  ${gridLines}
  ${xAxis}
  ${yAxis}
  ${barsOrLine}
  ${xTicks}
  ${yTicks}
  ${xLabelSvg}
  ${yLabelSvg}
</svg>`;

    const base64 = btoa(unescape(encodeURIComponent(svg)));
    const dataUrl = `data:image/svg+xml;base64,${base64}`;
    const safeAlt = escapeHtml(title);

    const dataAttrs = `data-chart-id="${chartId}" data-embed-version="${embedVersionAttr}"${
      embedId ? ` data-embed-id="${embedId}"` : ''
    }`;

    // Wrap the image in a block so TipTap treats it as block content (avoid inserting the base64 as text).
    return `<p class="embedded-chart-block" ${dataAttrs} style="text-align:center;">
      <img class="embedded-chart-image" src="${dataUrl}" alt="${safeAlt}" style="width:520px;max-width:100%;height:auto;" ${dataAttrs} />
    </p>`;
  };

  const insertChartAtCursor = (chartId: string, embedId?: string) => {
    if (!editor) return;

    const chart = getChart(chartId);
    const nextLabel = getNextFigureOrTableLabel('Figure');
    const title = suggestTableTitle(chart?.sourceTableId || '') || chart?.name || 'Chart';
    const figId = `figure-${nextLabel.replace(/[^0-9.]/g, '').replace(/\./g, '-')}`;
    const captionHtml = `<p id="${figId}" class="figure-caption" style="text-align:center;font-weight:600;margin:4px 0;">
      <strong>${nextLabel}:</strong> ${title}
    </p>`;

    // Insert the chart node (interactive, resizable, persistent) and then caption below it
    editor.chain().focus().insertContent({
      type: 'chart',
      attrs: {
        chartId,
        embedId: embedId || null,
        width: 520,
        height: 320,
        kind: 'bar',
      },
    }).insertContent(captionHtml).run();
    if (activeDoc) {
      updateDocument(activeDoc.id, editor.getHTML());
    }
    // Ensure resize handles get attached to the newly inserted chart
    enableImageWrapper();
    enableImageResize();
    setTimeout(() => {
      forceWrapImagesNow();
      (window as any).__wrapImagesNow?.();
    }, 50);
  };

  const refreshEmbeddedTablesInEditor = () => {
    if (!editor) return 0;

    const replacements: Array<{ from: number; to: number; node: any }> = [];

    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'table') return;

      const embedId = (node.attrs as any).embedId as string | null | undefined;
      const tableIdAttr = (node.attrs as any).tableId as string | null | undefined;

      let tableId = tableIdAttr || undefined;
      if (!tableId && embedId) {
        const embed = getEmbed(embedId);
        if (embed?.type === 'table') {
          tableId = embed.sourceId;
        }
      }

      if (!tableId) return;

      const freshHtml = buildTableHtml(tableId, embedId || undefined);
      if (!freshHtml) return;

      const domParser = new DOMParser();
      const parsed = domParser.parseFromString(freshHtml, 'text/html');
      const container = parsed.createElement('div');
      container.innerHTML = freshHtml;

      const slice = ProseMirrorDOMParser.fromSchema(editor.schema).parseSlice(container);
      const freshTableNode = slice.content.firstChild;
      if (!freshTableNode) return;

      replacements.push({ from: pos, to: pos + node.nodeSize, node: freshTableNode });
    });

    if (replacements.length === 0) return 0;

    editor.commands.command(({ tr, dispatch }) => {
      replacements
        .sort((a, b) => b.from - a.from)
        .forEach(({ from, to, node }) => {
          tr.replaceWith(from, to, node);
        });

      if (dispatch) dispatch(tr);
      return true;
    });

    return replacements.length;
  };

  const refreshEmbeddedChartsInEditor = () => {
    if (!editor) return 0;
    let refreshed = 0;
    const { schema } = editor.state;
    const imgType = schema.nodes.image;
    if (!imgType) return 0;

    const tr = editor.state.tr;

    editor.state.doc.descendants((node, pos) => {
      if (node.type !== imgType) return;
      const chartId = (node.attrs as any)['data-chart-id'] as string | undefined;
      if (!chartId) return;
      const embedId = (node.attrs as any)['data-embed-id'] as string | undefined;
      const html = buildChartHtml(chartId, embedId);
      if (!html) return;
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      const img = parsed.querySelector('img.embedded-chart-image') as HTMLImageElement | null;
      if (!img) return;

      const attrs: any = {
        ...node.attrs,
        src: img.getAttribute('src') || node.attrs.src,
        alt: img.getAttribute('alt') || node.attrs.alt || 'Chart',
        'data-chart-id': img.getAttribute('data-chart-id') || chartId,
        'data-embed-version': img.getAttribute('data-embed-version') || node.attrs['data-embed-version'] || '1',
      };
      const embedAttr = img.getAttribute('data-embed-id');
      if (embedId || embedAttr) {
        attrs['data-embed-id'] = embedId || embedAttr;
      }

      const newNode = imgType.create(attrs);
      tr.replaceWith(pos, pos + node.nodeSize, newNode);
      refreshed++;
    });

    if (refreshed > 0) {
      editor.view.dispatch(tr);
    }

    return refreshed;
  };

  const tryLinkLegacyReportEmbeds = () => {
    if (!editor || !activeDoc) return 0;

    const tableEmbeds = getEmbedsInDocument(activeDoc.id).filter((e) => e.type === 'table');
    if (tableEmbeds.length !== 1) return 0;

    const tablesInDoc: Array<{ pos: number; node: any }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'table') {
        tablesInDoc.push({ pos, node });
      }
    });

    if (tablesInDoc.length !== 1) return 0;

    const embed = tableEmbeds[0];
    const tableId = embed.sourceId;
    const embedVersion = getTable(tableId)?.version ?? embed.sourceVersion ?? 1;

    const { pos, node } = tablesInDoc[0];

    editor.commands.command(({ tr, dispatch }) => {
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        tableId,
        embedId: embed.id,
        embedVersion: String(embedVersion),
      });

      if (dispatch) dispatch(tr);
      return true;
    });

    return 1;
  };

  const refreshReportEmbeds = () => {
    if (!editor) return;
    
    console.log('🔄 Starting refresh of embedded tables');
    
    // Prefer updating TipTap state (so it persists) rather than only mutating the DOM.
    const refreshedInState = refreshEmbeddedTablesInEditor();
    console.log(`dY"S Refreshed ${refreshedInState} table(s) via editor state`);
    if (refreshedInState > 0) return;

    // Migration path: older reports may have table embeds without stored tableId/embedId on the table node.
    // If there's exactly one table embed and one table in the report, we can safely link them.
    const linked = tryLinkLegacyReportEmbeds();
    if (linked > 0) {
      const refreshedAfterLink = refreshEmbeddedTablesInEditor();
      console.log(`dY"S Refreshed ${refreshedAfterLink} table(s) after legacy link`);
      if (refreshedAfterLink > 0) return;
    }
    
    const prosemirror = document.querySelector('.ProseMirror');
    if (!prosemirror) {
      console.error('❌ ProseMirror element not found');
      return;
    }

    // DEBUG: Log the actual HTML to see structure
    console.log('🔍 ProseMirror HTML (first 1000 chars):', prosemirror.innerHTML.substring(0, 1000));
    console.log('🔍 All divs in ProseMirror:', prosemirror.querySelectorAll('div').length);
    console.log('🔍 All tables in ProseMirror:', prosemirror.querySelectorAll('table').length);

    // Look for TipTap's table wrappers with our data attributes
    const embedWrappers = prosemirror.querySelectorAll('.ez-table-wrapper[data-table-id], .ez-table-wrapper[data-embed-id], table.embedded-table[data-table-id], table.embedded-table[data-embed-id]');
    console.log(`📊 Found ${embedWrappers.length} embedded table(s) to check`);

    // DEBUG: Log what we found
    embedWrappers.forEach((elem, idx) => {
      console.log(`  Wrapper ${idx}:`, {
        className: elem.className,
        embedId: elem.getAttribute('data-embed-id'),
        tableId: elem.getAttribute('data-table-id'),
        version: elem.getAttribute('data-embed-version'),
      });
    });

    let refreshedCount = 0;

    embedWrappers.forEach((wrapper) => {
      const tableElement =
        wrapper instanceof HTMLTableElement
          ? wrapper
          : (wrapper.querySelector('table') as HTMLTableElement | null);
      if (!tableElement) {
        console.error('ƒ?O Table element not found for embed');
        return;
      }

      const embedIdAttr =
        wrapper.getAttribute('data-embed-id') ||
        tableElement.getAttribute('data-embed-id') ||
        undefined;
      const tableIdAttr =
        wrapper.getAttribute('data-table-id') ||
        tableElement.getAttribute('data-table-id') ||
        undefined;

      let tableId = tableIdAttr;
      let embedId = embedIdAttr;

      // Fallback: resolve table id from embed
      if (!tableId && embedId) {
        const embed = getEmbed(embedId);
        if (embed?.type === 'table') {
          tableId = embed.sourceId;
        }
      }

      if (!tableId) {
        console.log('⚠️ Skipping wrapper - no table ID');
        return;
      }

      // Get fresh data from DataStore
      const table = getTable(tableId);
      if (!table) {
        console.error('❌ Table not found:', tableId);
        return;
      }

      // Organize cells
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

      console.log(`🔄 Refreshing table ${tableId} with ${Object.keys(table.cells).length} cells`);

      // Find the table inside the wrapper
      // const tableElement = wrapper.querySelector('table'); // resolved earlier (supports wrapper OR table element)
      if (!tableElement) {
        console.error('❌ Table element not found inside wrapper');
        return;
      }

      // Update header cells
      const thead = tableElement.querySelector('thead');
      if (thead) {
        const headerRow = thead.querySelector('tr');
        if (headerRow) {
          const headerCells = headerRow.querySelectorAll('th');
          headerCells.forEach((th, colIndex) => {
            const value = rows[0]?.[colIndex] ?? '';
            // Update the <p> inside <th> if it exists
            const p = th.querySelector('p');
            if (p) {
              p.textContent = value;
            } else {
              th.textContent = value;
            }
          });
          console.log('✅ Header row updated');
        }
      }

      // Update data cells
      const tbody = tableElement.querySelector('tbody');
      if (tbody) {
        const dataRows = tbody.querySelectorAll('tr');
        dataRows.forEach((tr, tbodyRowIndex) => {
          const spreadsheetRow = tbodyRowIndex + 1; // Row 1, 2, 3...
          const cells = tr.querySelectorAll('td');
          
          cells.forEach((td, colIndex) => {
            const value = rows[spreadsheetRow]?.[colIndex] ?? '';
            // Update the <p> inside <td> if it exists
            const p = td.querySelector('p');
            if (p) {
              p.textContent = value;
            } else {
              td.textContent = value;
            }
          });
        });
        console.log(`✅ ${dataRows.length} data row(s) updated`);
      }

      // Update version attribute on the wrapper/table
      wrapper.setAttribute('data-embed-version', String(table.version));
      tableElement.setAttribute('data-embed-version', String(table.version));
      console.log(`✅ Version updated to ${table.version}`);
      
      refreshedCount++;
    });

    // Refresh embedded charts (SVG snapshot embeds)
    const chartImages = prosemirror.querySelectorAll('img.embedded-chart-image[data-chart-id]');
    chartImages.forEach((img) => {
      const chartId = img.getAttribute('data-chart-id') || undefined;
      if (!chartId) return;

      const embedId = img.getAttribute('data-embed-id') || undefined;
      const nextHtml = buildChartHtml(chartId, embedId);
      if (!nextHtml) return;

      const parsed = new DOMParser().parseFromString(nextHtml, 'text/html');
      const nextImg = parsed.querySelector('img.embedded-chart-image') as HTMLImageElement | null;
      if (!nextImg) return;

      (img as HTMLImageElement).src = nextImg.src;

      const chart = getChart(chartId);
      const nextVersion = String(chart?.sourceVersion ?? 1);
      img.setAttribute('data-embed-version', nextVersion);
      if (embedId) {
        img.setAttribute('data-embed-id', embedId);
      }

      refreshedCount++;
    });

    // Save the updated HTML back to the store
    if (activeDoc && refreshedCount > 0) {
      const newHTML = prosemirror.innerHTML;
      if (newHTML !== activeDoc.content) {
        updateDocument(activeDoc.id, newHTML);
      }
      console.log(`✅ Refreshed ${refreshedCount} table(s) successfully`);
    }
  };

  // Auto-refresh embedded tables when DataStore updates while viewing a report.
  useEffect(() => {
    if (!editor) return;
    if (!activeDoc || activeDoc.type !== 'report') return;
    if (!autoRefreshReportEmbeds) return;
    if (!dataStoreUpdatedAt) return;
    refreshReportEmbeds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefreshReportEmbeds, dataStoreUpdatedAt, activeDoc?.id, activeDoc?.type, editor]);

  // When switching back to a report, regenerate embedded charts so they reappear.
  useEffect(() => {
    if (!editor) return;
    if (!activeDoc || activeDoc.type !== 'report') return;
    // Delay slightly to ensure content is mounted
    const timer = window.setTimeout(() => {
      refreshReportEmbeds();
      enableImageWrapper();
      enableImageResize();
      (window as any).__wrapImagesNow?.();
    }, 120);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDoc?.id, activeDoc?.type, editor]);

  // Expose helpers globally for RightPanel actions
  useEffect(() => {
    (window as any).insertTableIntoReport = insertTableAtCursor;
    (window as any).insertChartIntoReport = insertChartAtCursor;
    (window as any).refreshReportEmbeds = refreshReportEmbeds;
    // Make sure image wrappers are enabled whenever the editor mounts
    enableImageWrapper();
    enableImageResize();
    setTimeout(() => {
      forceWrapImagesNow();
      (window as any).__wrapImagesNow?.();
    }, 200);
    return () => {
      delete (window as any).insertTableIntoReport;
      delete (window as any).insertChartIntoReport;
      delete (window as any).refreshReportEmbeds;
    };
  }, [editor, getTable, getChart, getEmbed, activeDoc, updateDocument]);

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
