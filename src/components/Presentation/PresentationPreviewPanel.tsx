import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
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
  type CondensedSlidePreview,
  type PresentationPreviewSource,
  type PresentationTone,
} from '../../Services/presentationPreviewState';
import {
  resolveChartBlock,
  resolveChartSeries,
  resolveDerivedTableSourceRange,
  resolveDerivedTableSummaryText,
  resolveInsightBlock,
  resolveInsightContent,
  resolveSpreadsheetPlainText,
  resolveTextBlockHtml,
  resolveTextBlockPlainText,
  type ResolvedChartSeries,
} from '../../Services/presentationContentRegistry';
import './PresentationPreviewPanel.css';

interface PresentationPreviewPanelProps {
  source: PresentationPreviewSource;
  tone: PresentationTone;
  removedSlideIds: Set<string>;
  onToggleSlide: (slideId: string) => void;
  onToneChange: (tone: PresentationTone) => void;
  onClose: () => void;
  onExport: () => void;
  exportDisabled?: boolean;
  exportStatus?: { kind: 'success' | 'error'; message: string } | null;
  condensedSlideOverrides: Record<string, string>;
  onApplyCondensation: (slideId: string, condensedText: string) => void;
  onRejectCondensation: (slideId: string) => void;
}

const toneOptions: PresentationTone[] = ['executive', 'academic', 'sales'];

const formatToneLabel = (tone: PresentationTone) =>
  tone.charAt(0).toUpperCase() + tone.slice(1);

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
  condensedSlideOverrides,
  onApplyCondensation,
  onRejectCondensation,
}) => {
  const outlineItems = useMemo(
    () => buildPresentationOutlineItems(source, removedSlideIds),
    [source, removedSlideIds],
  );
  const hasIncludedSlides = outlineItems.some((item) => !item.isRemoved);
  const isExportDisabled = exportDisabled || !hasIncludedSlides;
  const [exportState, setExportState] = useState<
    'idle' | 'exporting' | 'exported' | 'error'
  >('idle');
  const [activeCondenseSlideId, setActiveCondenseSlideId] = useState<string | null>(
    null,
  );
  const [condensePreview, setCondensePreview] = useState<CondensedSlidePreview | null>(
    null,
  );
  const [condenseRevisionKey, setCondenseRevisionKey] = useState(0);
  const [hoveredFlowSlideId, setHoveredFlowSlideId] = useState<string | null>(null);
  const [flowAnchorRect, setFlowAnchorRect] = useState<DOMRect | null>(null);
  const [flowTooltipStyle, setFlowTooltipStyle] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [previewSlideId, setPreviewSlideId] = useState<string | null>(null);
  const flowTooltipRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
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
    if (!activeItem || !activeItem.isDense) {
      setActiveCondenseSlideId(null);
      setCondensePreview(null);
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
    ? `${hoveredFlowItem.flowHint.label} — ${hoveredFlowItem.flowHint.suggestion}`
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

  const handleExportClick = () => {
    if (isExportDisabled || exportState === 'exporting') return;
    clearExportTimer();
    setExportState('exporting');
    onExport();
  };

  const parseCondensedBullets = (text: string) =>
    text
      .split(/\n+/)
      .map((line) => line.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean);

  const buildPreviewForSlide = (slideId: string, regenerationKey = 0) => {
    const preview = buildCondensedSlidePreview(source, slideId, regenerationKey);
    if (!preview) return null;
    const override = condensedSlideOverrides[slideId];
    if (!override || regenerationKey > 0) return preview;
    return {
      ...preview,
      bullets: parseCondensedBullets(override),
      condensedText: override,
    };
  };

  const handleOpenCondense = (slideId: string) => {
    const preview = buildPreviewForSlide(slideId, 0);
    if (!preview) return;
    setActiveCondenseSlideId(slideId);
    setCondenseRevisionKey(0);
    setCondensePreview(preview);
  };

  const handleRedoCondense = () => {
    if (!activeCondenseSlideId) return;
    const nextKey = condenseRevisionKey + 1;
    const preview = buildPreviewForSlide(activeCondenseSlideId, nextKey);
    if (!preview) return;
    setCondenseRevisionKey(nextKey);
    setCondensePreview(preview);
  };

  const handleAcceptCondense = () => {
    if (!condensePreview) return;
    onApplyCondensation(condensePreview.slideId, condensePreview.condensedText);
    setActiveCondenseSlideId(null);
    setCondensePreview(null);
  };

  const handleRejectCondense = () => {
    if (!activeCondenseSlideId) return;
    onRejectCondensation(activeCondenseSlideId);
    setActiveCondenseSlideId(null);
    setCondensePreview(null);
  };

  const handleCollapseCondense = () => {
    setActiveCondenseSlideId(null);
    setCondensePreview(null);
  };

  const handleClosePreview = () => {
    setPreviewSlideId(null);
  };

  const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');
  const hasVisibleText = (text: string) => text.replace(/\s/g, '').length > 0;

  const resolvePreviewContent = (slideId: string) => {
    const slide = source.map.slides.find((entry) => entry.slideId === slideId);
    if (!slide) return { text: '', isChart: false, chartSeries: null };
    const blockIds = slide.sourceBlockIds ?? [];
    const parts: string[] = [];
    let chartSeries: ResolvedChartSeries | null = null;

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
          parts.push(normalizeLineBreaks(insight.paragraphs.join('\n\n')));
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

      const spreadsheetText = resolveSpreadsheetPlainText(blockId);
      if (spreadsheetText && spreadsheetText.trim()) {
        parts.push(normalizeLineBreaks(spreadsheetText));
      }
    });

    if (slide.slideType === 'chart') {
      return {
        text: 'Chart preview — layout and data will match export.',
        isChart: true,
        chartSeries,
      };
    }

    const combined = parts.filter((text) => hasVisibleText(text)).join('\n\n');
    if (combined) return { text: combined, isChart: false, chartSeries: null };
    return { text: '', isChart: false, chartSeries: null };
  };

  const handlePreviewToggle = (slideId: string) => {
    setPreviewSlideId((prev) => (prev === slideId ? null : slideId));
  };

  const exportLabel = (() => {
    switch (exportState) {
      case 'exporting':
        return 'Exporting...';
      case 'exported':
        return '✓ Exported';
      case 'error':
        return 'Export failed';
      default:
        return 'Export PowerPoint (.pptx)';
    }
  })();
  const isButtonDisabled = isExportDisabled || exportState !== 'idle';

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
              const isCondenseOpen = activeCondenseSlideId === item.slideId;
              const showCondense = item.isDense;
              const showPreview = !item.isDense;
              const showRemoveTooltip = !item.isRemoved;
              const showFlowHint = Boolean(item.flowHint);
              const showPreviewPopover = previewSlideId === item.slideId;
              const previewContent = showPreviewPopover
                ? resolvePreviewContent(item.slideId)
                : { text: '', isChart: false, chartSeries: null };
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
                        onClick={() => handleOpenCondense(item.slideId)}
                      >
                        Condense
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
                        ×
                      </button>
                      {previewContent.isChart ? (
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
                        previewContent.text
                      )}
                    </div>
                  ) : null}
                  {isCondenseOpen && condensePreview && (
                    <div className="presentation-condense-panel">
                      <div className="presentation-condense-header">
                        <div className="presentation-condense-title">
                          {condensePreview.title}
                        </div>
                        <button
                          type="button"
                          className="presentation-condense-collapse"
                          onClick={handleCollapseCondense}
                          aria-label="Collapse condensed preview"
                        >
                          ×
                        </button>
                      </div>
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
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      <div className="presentation-preview-footer">
        <button
          type="button"
          className={`presentation-export-button${
            exportState !== 'idle' ? ' is-busy' : ''
          }`}
          onClick={handleExportClick}
          disabled={isButtonDisabled}
          data-export-state={exportState}
        >
          <span className="presentation-export-label">{exportLabel}</span>
        </button>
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
