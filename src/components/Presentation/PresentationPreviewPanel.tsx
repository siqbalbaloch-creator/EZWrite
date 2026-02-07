import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Info, Lock, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildPresentationOutlineItems,
  buildCondensedSlidePreview,
  hasVisibleTableRow,
  type CondensedSlidePreview,
  type PresentationOutlineItem,
  type PresentationPreviewSource,
  type PresentationTone,
  TABLE_SAMPLE_ROW_LIMIT,
} from '../../Services/presentationPreviewState';
import {
  resolveChartBlock,
  resolveChartSeries,
  resolveDerivedTableSourceRange,
  resolveDerivedTableSummaryText,
  resolveInsightBlock,
  resolveInsightContent,
  resolveSpreadsheetPlainText,
  resolveSpreadsheetTableModel,
  formatTableModelAsPlainText,
  resolveTextBlockHtml,
  resolveTextBlockPlainText,
  type ResolvedChartSeries,
} from '../../Services/presentationContentRegistry';
import './PresentationPreviewPanel.css';
import type { PresentationExportFormat } from '../../Services/presentationPptxExporter';

interface PresentationPreviewPanelProps {
  source: PresentationPreviewSource;
  tone: PresentationTone;
  removedSlideIds: Set<string>;
  onToggleSlide: (slideId: string) => void;
  onToneChange: (tone: PresentationTone) => void;
  onClose: () => void;
  onExport: (format: PresentationExportFormat) => void;
  exportDisabled?: boolean;
  exportStatus?: { kind: 'success' | 'error'; message: string } | null;
  exportBlockedReason?: string | null;
  onReviewAssertions?: () => void;
  onLockDocument?: () => void;
  lockDisabledReason?: string | null;
  isLocked?: boolean;
  condensedSlideOverrides: Record<string, string>;
  onApplyCondensation: (slideId: string, condensedText: string) => void;
  onRejectCondensation: (slideId: string) => void;
}

const toneOptions: PresentationTone[] = ['executive', 'academic', 'sales'];

const formatToneLabel = (tone: PresentationTone) =>
  tone.charAt(0).toUpperCase() + tone.slice(1);

type TablePreview = {
  columns: string[];
  rows: string[][];
  totalRows: number;
};

const formatTableCellValue = (value: string | number | boolean | null | undefined) => {
  if (value === null || value === undefined) return '—';
  const text = String(value).trim();
  return text.length ? text : '—';
};

const buildSpreadsheetTablePreview = (
  model: {
    columns: string[];
    rows: Array<Array<string | number | boolean | null>>;
    kind?: string;
  },
): TablePreview | null => {
  if (model.kind !== 'inserted-source') return null;
  if (!model.columns.length) return null;
  const visibleRows = model.rows.filter(hasVisibleTableRow);
  if (!visibleRows.length) return null;
  const sampleRows = visibleRows.slice(0, TABLE_SAMPLE_ROW_LIMIT);
  const columns = model.columns.map((column, index) =>
    column.trim().length ? column : `Column ${index + 1}`,
  );
  return {
    columns,
    rows: sampleRows.map((row) => row.map((cell) => formatTableCellValue(cell))),
    totalRows: visibleRows.length,
  };
};

type PreviewContent = {
  text: string;
  isChart: boolean;
  chartSeries: ResolvedChartSeries | null;
  tablePreview: TablePreview | null;
};

const PREVIEW_CHART_COLORS = ['#2563eb', '#0f766e', '#f59e0b', '#ef4444', '#22c55e'];

export const PresentationPreviewPanel: React.FC<PresentationPreviewPanelProps> = ({
  source,
  tone,
  removedSlideIds,
  onToggleSlide,
  onToneChange,
  onClose,
  onExport,
  exportDisabled = false,
  exportStatus = null,
  exportBlockedReason = null,
  onReviewAssertions,
  isLocked = false,
  condensedSlideOverrides,
  onApplyCondensation,
  onRejectCondensation,
}) => {
  const outlineItems = useMemo(
    () => buildPresentationOutlineItems(source, removedSlideIds),
    [source, removedSlideIds],
  );
  const hasIncludedSlides = outlineItems.some((item) => !item.isRemoved);
  const isExportDisabled = exportDisabled || !hasIncludedSlides || Boolean(exportBlockedReason);
  const [exportState, setExportState] = useState<
    'idle' | 'exporting' | 'exported' | 'error'
  >('idle');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportWrapperRef = useRef<HTMLDivElement | null>(null);
  const [activeCondenseSlideId, setActiveCondenseSlideId] = useState<string | null>(
    null,
  );
  const [condensePreview, setCondensePreview] = useState<CondensedSlidePreview | null>(
    null,
  );
  const [condenseRevisionKey, setCondenseRevisionKey] = useState(0);
  const [condenseLoadingSlideId, setCondenseLoadingSlideId] = useState<string | null>(null);
  const [hoveredFlowSlideId, setHoveredFlowSlideId] = useState<string | null>(null);
  const [flowAnchorRect, setFlowAnchorRect] = useState<DOMRect | null>(null);
  const [flowTooltipStyle, setFlowTooltipStyle] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [previewSlideId, setPreviewSlideId] = useState<string | null>(null);
  const flowTooltipRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const condenseRequestRef = useRef<string | null>(null);
  const exportResetTimerRef = useRef<number | null>(null);
  const EXPORT_RESET_MS = 1800;

  const clearExportTimer = () => {
    if (exportResetTimerRef.current) {
      window.clearTimeout(exportResetTimerRef.current);
      exportResetTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearExportTimer();
    };
  }, []);

  useEffect(() => {
    if (!activeCondenseSlideId) return;
    const activeItem = outlineItems.find(
      (item) => item.slideId === activeCondenseSlideId,
    );
    if (!activeItem) {
      setActiveCondenseSlideId(null);
      setCondensePreview(null);
      setCondenseLoadingSlideId(null);
      condenseRequestRef.current = null;
    }
  }, [activeCondenseSlideId, outlineItems]);

  useEffect(() => {
    if (!exportStatus) return;
    if (exportStatus.kind !== 'success' && exportStatus.kind !== 'error') return;
    if (exportState !== 'exporting') return;
    setExportState(exportStatus.kind === 'success' ? 'exported' : 'error');
    clearExportTimer();
    exportResetTimerRef.current = window.setTimeout(() => {
      setExportState('idle');
      exportResetTimerRef.current = null;
    }, EXPORT_RESET_MS);
  }, [exportState, exportStatus]);

  const hoveredFlowItem = hoveredFlowSlideId
    ? outlineItems.find((item) => item.slideId === hoveredFlowSlideId)
    : null;
  const flowTooltipText = hoveredFlowItem?.flowHint
    ? `${hoveredFlowItem.flowHint.label} – ${hoveredFlowItem.flowHint.suggestion}`
    : '';

  useLayoutEffect(() => {
    if (!flowAnchorRect || !hoveredFlowItem || !panelRef.current || !flowTooltipRef.current) {
      setFlowTooltipStyle(null);
      return;
    }

    const panelRect = panelRef.current.getBoundingClientRect();
    const tooltipRect = flowTooltipRef.current.getBoundingClientRect();
    const desiredLeft =
      flowAnchorRect.left -
      panelRect.left +
      flowAnchorRect.width / 2 -
      tooltipRect.width / 2;
    const minLeft = 8;
    const maxLeft = panelRect.width - tooltipRect.width - 8;
    const clampedLeft = Math.min(Math.max(desiredLeft, minLeft), Math.max(minLeft, maxLeft));
    const top = flowAnchorRect.top - panelRect.top - tooltipRect.height - 6;

    setFlowTooltipStyle({ left: clampedLeft, top });
  }, [flowAnchorRect, hoveredFlowItem, flowTooltipText]);

  const handleFlowMouseEnter = (
    slideId: string,
    event: React.MouseEvent<HTMLSpanElement>,
  ) => {
    setHoveredFlowSlideId(slideId);
    setFlowAnchorRect(event.currentTarget.getBoundingClientRect());
  };

  const handleFlowMouseLeave = () => {
    setHoveredFlowSlideId(null);
    setFlowAnchorRect(null);
    setFlowTooltipStyle(null);
  };

  const handleExportToggle = () => {
    if (exportState === 'exporting') return;
    setExportMenuOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        exportWrapperRef.current &&
        !exportWrapperRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, [exportMenuOpen]);

  const handleExportSelect = (format: PresentationExportFormat) => {
    if (isExportDisabled || exportState === 'exporting') return;
    clearExportTimer();
    setExportState('exporting');
    setExportMenuOpen(false);
    onExport(format);
  };

  const parseCondensedBullets = (text: string) =>
    text
      .split(/\n+/)
      .map((line) => line.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean);

  const resetCondensePanel = () => {
    condenseRequestRef.current = null;
    setCondenseLoadingSlideId(null);
    setCondensePreview(null);
    setCondenseRevisionKey(0);
  };

  const loadCondensePreview = useCallback(
    async (slideId: string, slideTitle: string, regenerationKey: number) => {
      const requestId = `${slideId}:${regenerationKey}`;
      condenseRequestRef.current = requestId;
      setCondenseLoadingSlideId(slideId);
      setCondensePreview(null);

      const override = condensedSlideOverrides[slideId];
      if (override) {
        const preview: CondensedSlidePreview = {
          slideId,
          title: slideTitle,
          bullets: parseCondensedBullets(override),
          condensedText: override,
          origin: 'ai',
        };
        if (condenseRequestRef.current === requestId) {
          setCondensePreview(preview);
          setCondenseLoadingSlideId(null);
          condenseRequestRef.current = null;
        }
        return preview;
      }

      try {
        const preview = await buildCondensedSlidePreview(
          source,
          slideId,
          tone,
          regenerationKey,
        );
        if (!preview) {
          if (condenseRequestRef.current === requestId) {
            setActiveCondenseSlideId(null);
          }
          return null;
        }
        if (condenseRequestRef.current !== requestId) return null;
        setCondensePreview(preview);
        return preview;
      } catch (error) {
        console.error('[Condense] failed to load preview', error);
        return null;
      } finally {
        if (condenseRequestRef.current === requestId) {
          setCondenseLoadingSlideId(null);
          condenseRequestRef.current = null;
        }
      }
    },
    [condensedSlideOverrides, source, tone],
  );

  const handleOpenCondense = (item: PresentationOutlineItem) => {
    const slide = source.map.slides.find((entry) => entry.slideId === item.slideId);
    if (!slide) return;
    if (activeCondenseSlideId === slide.slideId) {
      handleCollapseCondense();
      return;
    }
    setPreviewSlideId(null);
    setActiveCondenseSlideId(slide.slideId);
    setCondenseRevisionKey(0);
    resetCondensePanel();
    void loadCondensePreview(slide.slideId, item.title, 0);
  };

  const handleRedoCondense = () => {
    if (!activeCondenseSlideId) return;
    if (condensedSlideOverrides[activeCondenseSlideId]) return;
    const slide = source.map.slides.find((entry) => entry.slideId === activeCondenseSlideId);
    const outlineItem = outlineItems.find((item) => item.slideId === activeCondenseSlideId);
    if (!slide || !outlineItem) return;
    const nextKey = condenseRevisionKey + 1;
    setCondenseRevisionKey(nextKey);
    void loadCondensePreview(slide.slideId, outlineItem.title, nextKey);
  };

  const handleAcceptCondense = () => {
    if (!condensePreview) return;
    onApplyCondensation(condensePreview.slideId, condensePreview.condensedText);
    setActiveCondenseSlideId(null);
    resetCondensePanel();
  };

  const handleRejectCondense = () => {
    if (!activeCondenseSlideId) return;
    onRejectCondensation(activeCondenseSlideId);
    setActiveCondenseSlideId(null);
    resetCondensePanel();
  };

  const handleCollapseCondense = () => {
    setActiveCondenseSlideId(null);
    resetCondensePanel();
  };

  const handleClosePreview = () => {
    setPreviewSlideId(null);
  };

  const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');
  const hasVisibleText = (text: string) => text.replace(/\s/g, '').length > 0;

  const resolvePreviewContent = (slideId: string): PreviewContent => {
    const slide = source.map.slides.find((entry) => entry.slideId === slideId);
    if (!slide) {
      return { text: '', isChart: false, chartSeries: null, tablePreview: null };
    }
    const blockIds = slide.sourceBlockIds ?? [];
    const parts: string[] = [];
    let chartSeries: ResolvedChartSeries | null = null;
    let tablePreview: TablePreview | null = null;

    blockIds.forEach((blockId) => {
      const textHtml = resolveTextBlockHtml(blockId);
      if (textHtml !== null && textHtml !== undefined) {
        const text = resolveTextBlockPlainText(blockId, textHtml);
        if (text) parts.push(normalizeLineBreaks(text));
        return;
      }

      const insightBlock = resolveInsightBlock(blockId);
      if (insightBlock) {
        const insight = resolveInsightContent(blockId);
        if (insight?.paragraphs?.length) {
          parts.push(normalizeLineBreaks(insight.paragraphs.join('\\n\\n')));
        }
        return;
      }

      const derivedRange = resolveDerivedTableSourceRange(blockId);
      if (derivedRange !== null && derivedRange !== undefined) {
        const summary = resolveDerivedTableSummaryText(blockId);
        if (summary) parts.push(normalizeLineBreaks(summary));
        return;
      }

      const chartBlock = resolveChartBlock(blockId);
      if (chartBlock) {
        if (!chartSeries) {
          chartSeries = resolveChartSeries(blockId);
        }
        return;
      }

      const tableModel = resolveSpreadsheetTableModel(blockId);
      if (tableModel) {
        if (!tablePreview) {
          tablePreview = buildSpreadsheetTablePreview(tableModel);
        }
        const shouldIncludeTableText =
          tableModel.kind !== 'inserted-source' || !tablePreview;
        if (tableModel.columns.length && shouldIncludeTableText) {
          const tableText = formatTableModelAsPlainText(tableModel);
          if (tableText) {
            parts.push(normalizeLineBreaks(tableText));
          }
        }
        return;
      }

      const spreadsheetText = resolveSpreadsheetPlainText(blockId);
      if (spreadsheetText && spreadsheetText.trim()) {
        parts.push(normalizeLineBreaks(spreadsheetText));
      }
    });

    if (slide.slideType === 'chart') {
      return {
        text: 'Chart preview – layout and data will match export.',
        isChart: true,
        chartSeries,
        tablePreview: null,
      };
    }

    const combined = parts.filter((text) => hasVisibleText(text)).join('\\n\\n');
    if (combined) {
      return {
        text: combined,
        isChart: false,
        chartSeries: null,
        tablePreview,
      };
    }
    return { text: '', isChart: false, chartSeries: null, tablePreview };
  };

  const handlePreviewToggle = (slideId: string) => {
    if (previewSlideId === slideId) {
      setPreviewSlideId(null);
      return;
    }
    setActiveCondenseSlideId(null);
    resetCondensePanel();
    setPreviewSlideId(slideId);
  };


  const exportLabel = (() => {
    switch (exportState) {
      case 'exporting':
        return 'Exporting...';
      case 'exported':
        return 'Exported';
      case 'error':
        return 'Export failed';
      default:
        return 'Export Presentation';
    }
  })();
  const exportPdfLabel = (() => {
    switch (exportState) {
      case 'exporting':
        return 'Exporting...';
      case 'exported':
        return 'Exported';
      case 'error':
        return 'Export failed';
      default:
        return 'Export PDF';
    }
  })();
  const isButtonDisabled = isExportDisabled || exportState !== 'idle';
  const exportMessage = exportBlockedReason ?? exportStatus?.message ?? null;
  const exportMessageKind = exportBlockedReason
    ? 'error'
    : exportStatus?.kind ?? null;

  return (
      <aside
        ref={panelRef}
        className="presentation-preview-panel"
        role="complementary"
        aria-label="Presentation outline preview"
      >
      <header className="presentation-preview-header">
        <div>
          <h2 className="presentation-preview-title">Presentation Preview</h2>
          <p className="presentation-preview-subtitle">Outline only</p>
        </div>
        <button
          type="button"
          className="presentation-preview-close"
          onClick={onClose}
          aria-label="Close presentation preview"
        >
          <X size={16} />
        </button>
      </header>

      <div className="presentation-preview-body">
        <section className="presentation-tone">
          <div className="presentation-tone-label">Tone</div>
          <div className="presentation-tone-controls">
            {toneOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`presentation-tone-button${
                  tone === option ? ' is-active' : ''
                }`}
                onClick={() => onToneChange(option)}
              >
                {formatToneLabel(option)}
              </button>
            ))}
          </div>
        </section>

        <section className="presentation-outline">
          <div className="presentation-outline-header">
            <span>Slides</span>
            <span className="presentation-outline-count">{outlineItems.length}</span>
          </div>
          <ol className="presentation-outline-list">
            {outlineItems.map((item, index) => {
              const slide = source.map.slides.find(
                (entry) => entry.slideId === item.slideId,
              );
              const isCondenseOpen = activeCondenseSlideId === item.slideId;
              const allowCondense =
                Boolean(slide) &&
                (slide.slideType === 'text' || slide.slideType === 'insight') &&
                item.isDense &&
                !item.isRemoved;
              const showCondense = allowCondense;
              const showPreview =
                Boolean(slide) && slide.slideType !== 'chart';
              const showRemoveTooltip = !item.isRemoved;
              const showFlowHint = Boolean(item.flowHint);
              const showPreviewPopover = previewSlideId === item.slideId;
              const previewContent = showPreviewPopover
                ? resolvePreviewContent(item.slideId)
                : { text: '', isChart: false, chartSeries: null, tablePreview: null };
              const isTerminalCondensed = Boolean(condensedSlideOverrides[item.slideId]);
              const condenseLabel = isTerminalCondensed ? 'Condensed' : 'Condense';
              const chartPreviewData =
                previewContent.isChart && previewContent.chartSeries
                  ? previewContent.chartSeries.labels.map((label, idx) => ({
                      name: label,
                      value: previewContent.chartSeries?.values[idx] ?? 0,
                    }))
                  : [];
              return (
                <li
                  key={item.slideId}
                  className={`presentation-outline-item${
                    item.isRemoved ? ' is-removed' : ''
                  }`}
                  style={{ position: 'relative' }}
                >
                  <div className="presentation-outline-row">
                    <div className="presentation-outline-index">{index + 1}</div>
                    <div className="presentation-outline-content">
                      <div className="presentation-outline-title-row">
                        <span className="presentation-outline-title">{item.title}</span>
                        {showFlowHint ? (
                          <span
                            className="presentation-flow-icon"
                            aria-label="Flow intelligence hint"
                            onMouseEnter={(event) => handleFlowMouseEnter(item.slideId, event)}
                            onMouseLeave={handleFlowMouseLeave}
                            style={{ display: 'inline-flex' }}
                          >
                            <Info size={12} />
                          </span>
                        ) : null}
                      </div>
                      <div className="presentation-outline-meta">
                        {item.typeLabel}
                      </div>
                    </div>
                    {showPreview && (
                      <button
                        type="button"
                        className="presentation-outline-toggle"
                        onClick={() => handlePreviewToggle(item.slideId)}
                      >
                        Preview
                      </button>
                    )}
                    {showCondense && (
                      <button
                        type="button"
                        className="presentation-outline-toggle presentation-tooltip"
                        data-tooltip="Bulletize text-heavy slide"
                        onClick={() => handleOpenCondense(item)}
                      >
                        {condenseLabel}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`presentation-outline-toggle${
                        showRemoveTooltip ? ' presentation-tooltip' : ''
                      }`}
                      data-tooltip={showRemoveTooltip ? 'Remove from presentation' : undefined}
                      onClick={() => onToggleSlide(item.slideId)}
                    >
                      {item.isRemoved ? 'Include' : 'Remove'}
                    </button>
                  </div>
                  {showPreviewPopover ? (
                    <div
                      style={{
                        marginTop: 8,
                        background: '#ffffff',
                        borderRadius: 12,
                        border: '1px solid rgba(148, 163, 184, 0.35)',
                        boxShadow: '0 10px 24px rgba(15, 23, 42, 0.12)',
                        padding: '16px 12px 12px',
                        fontSize: 12,
                        color: '#1f2937',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.45,
                        position: 'relative',
                      }}
                    >
                      <button
                        type="button"
                        className="presentation-condense-collapse"
                        onClick={handleClosePreview}
                        aria-label="Close preview"
                        style={{ position: 'absolute', top: 8, right: 8 }}
                      >
                        <X size={14} />
                      </button>
                      {previewContent.tablePreview ? (
                        <div className="presentation-table-preview">
                          <div className="presentation-table-preview-header">
                            <span className="presentation-table-preview-title">
                              Spreadsheet preview
                            </span>
                            <span className="presentation-table-preview-note">
                              Showing sample rows (
                              {previewContent.tablePreview.rows.length} of{' '}
                              {previewContent.tablePreview.totalRows} total)
                            </span>
                          </div>
                          <div className="presentation-table-preview-scroll">
                            <table className="presentation-table-preview-table">
                              <thead>
                                <tr>
                                  {previewContent.tablePreview.columns.map((column, columnIndex) => (
                                    <th key={`column-${columnIndex}`} scope="col">
                                      {column}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {previewContent.tablePreview.rows.map((row, rowIndex) => (
                                  <tr key={`row-${rowIndex}`}>
                                    {row.map((cell, columnIndex) => (
                                      <td key={`cell-${rowIndex}-${columnIndex}`}>
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : previewContent.isChart ? (
                        chartPreviewData.length > 0 ? (
                          <div style={{ width: '100%', height: 160 }}>
                            <ResponsiveContainer width="100%" height="100%">
                              {previewContent.chartSeries?.chartType === 'pie' ? (
                                <PieChart>
                                  <Pie
                                    data={chartPreviewData}
                                    dataKey="value"
                                    nameKey="name"
                                    innerRadius={26}
                                    outerRadius={58}
                                    isAnimationActive={false}
                                  >
                                    {chartPreviewData.map((entry, chartIndex) => (
                                      <Cell
                                        key={`${entry.name}-${chartIndex}`}
                                        fill={
                                          PREVIEW_CHART_COLORS[
                                            chartIndex % PREVIEW_CHART_COLORS.length
                                          ]
                                        }
                                      />
                                    ))}
                                  </Pie>
                                </PieChart>
                              ) : previewContent.chartSeries?.chartType === 'line' ? (
                                <LineChart data={chartPreviewData}>
                                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                                  <XAxis
                                    dataKey="name"
                                    tick={{ fontSize: 10, fill: '#64748b' }}
                                    interval="preserveStartEnd"
                                  />
                                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                                  <Line
                                    type="monotone"
                                    dataKey="value"
                                    stroke={PREVIEW_CHART_COLORS[0]}
                                    strokeWidth={2}
                                    dot={false}
                                    isAnimationActive={false}
                                  />
                                </LineChart>
                              ) : (
                                <BarChart data={chartPreviewData}>
                                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                                  <XAxis
                                    dataKey="name"
                                    tick={{ fontSize: 10, fill: '#64748b' }}
                                    interval="preserveStartEnd"
                                  />
                                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                                  <Bar
                                    dataKey="value"
                                    fill={PREVIEW_CHART_COLORS[0]}
                                    radius={[3, 3, 0, 0]}
                                    isAnimationActive={false}
                                  />
                                </BarChart>
                              )}
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <div
                            style={{
                              border: '1px dashed rgba(148, 163, 184, 0.6)',
                              borderRadius: 10,
                              padding: '16px 12px',
                              textAlign: 'center',
                              color: '#64748b',
                              fontSize: 12,
                            }}
                          >
                            {previewContent.text}
                          </div>
                        )
                      ) : (
                        previewContent.text || (
                          <div className="presentation-preview-empty">
                            Preview unavailable.
                          </div>
                        )
                      )}
                    </div>
                  ) : null}
                  {isCondenseOpen && (
                    <div className="presentation-condense-panel">
                      <div className="presentation-condense-header">
                        <div className="presentation-condense-title">
                          {condensePreview?.title}
                        </div>
                        <button
                          type="button"
                          className="presentation-condense-collapse"
                          onClick={handleCollapseCondense}
                          aria-label="Collapse condensed preview"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {condenseLoadingSlideId === item.slideId ? (
                        <div className="presentation-condense-loading presentation-condense-loading--status">
                          <span>
                            Generating
                            <span className="presentation-condense-dots" aria-hidden="true" />
                          </span>
                        </div>
                      ) : condensePreview && condensePreview.slideId === item.slideId ? (
                        <>
                          <ul className="presentation-condense-list">
                            {condensePreview.bullets.map((bullet, bulletIndex) => (
                              <li
                                key={`${condensePreview.slideId}-${bulletIndex}`}
                                className="presentation-condense-item"
                              >
                                {bullet}
                              </li>
                            ))}
                          </ul>
                          {!isTerminalCondensed && (
                            <div className="presentation-condense-actions">
                              <button
                                type="button"
                                className="presentation-condense-action is-primary"
                                onClick={handleAcceptCondense}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                className="presentation-condense-action"
                                onClick={handleRedoCondense}
                              >
                                Redo
                              </button>
                              <button
                                type="button"
                                className="presentation-condense-action"
                                onClick={handleRejectCondense}
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="presentation-condense-loading">
                          Condensed content unavailable.
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      <div className="presentation-preview-footer">
        <div className="presentation-export-wrapper" ref={exportWrapperRef}>
          {exportMessage ? (
            <p
              className={`presentation-export-status${
                exportMessageKind === 'error' ? ' is-error' : ''
              }`}
            >
              {exportMessage}
              {exportBlockedReason && onReviewAssertions ? (
                <>
                  {' '}
                  <button
                    type="button"
                    className="presentation-export-link"
                    onClick={onReviewAssertions}
                  >
                    Review assertions
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
          {isLocked ? (
            <div
              className="presentation-lock-label"
              aria-live="polite"
            >
              <Lock size={14} className="presentation-lock-label__icon" />
              <span>Document locked</span>
            </div>
          ) : null}
          <button
            type="button"
            className={`presentation-export-button${
              exportState !== 'idle' ? ' is-busy' : ''
            }`}
            onClick={handleExportToggle}
            disabled={isButtonDisabled}
            data-export-state={exportState}
            aria-haspopup="true"
            aria-expanded={exportMenuOpen}
          >
            <span className="presentation-export-label">{exportLabel}</span>
          </button>
          {exportMenuOpen && (
          <div
            className="presentation-export-menu presentation-export-menu--dropup"
            role="menu"
          >
              <button
                type="button"
                className="presentation-export-menu-item"
                onClick={() => handleExportSelect('pptx')}
                disabled={isButtonDisabled}
              >
                Export as PowerPoint (.pptx)
              </button>
              <button
                type="button"
                className="presentation-export-menu-item"
                onClick={() => handleExportSelect('pdf')}
                disabled={isButtonDisabled}
              >
                Export as PDF
              </button>
            </div>
          )}
        </div>
      </div>
      {hoveredFlowItem && flowTooltipText ? (
        <span
          ref={flowTooltipRef}
          style={{
            position: 'absolute',
            left: flowTooltipStyle?.left ?? 0,
            top: flowTooltipStyle?.top ?? 0,
            background: '#ffffff',
            color: '#475569',
            fontSize: 11,
            padding: '8px 10px',
            borderRadius: 10,
            boxShadow: '0 6px 16px rgba(15, 23, 42, 0.12)',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            maxWidth: 280,
            width: 'max-content',
            minHeight: 'unset',
            lineHeight: 1.3,
            zIndex: 3,
            display: 'inline-flex',
            flexDirection: 'row',
            alignItems: 'center',
            whiteSpace: 'normal',
            overflowWrap: 'break-word',
            visibility: flowTooltipStyle ? 'visible' : 'hidden',
            pointerEvents: 'none',
          }}
        >
          <span>{flowTooltipText}</span>
        </span>
      ) : null}
    </aside>
  );
};

