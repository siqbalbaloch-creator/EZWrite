// App.tsx - COMPLETE with Workspace + Project System + DataStore

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import './styles/print.css';
import { EditorComponent } from './components/Editor/EditorComponent';
import { SpreadsheetEditor } from './components/Spreadsheet/SpreadsheetEditor';
import { CanvasEditor, TEMPLATE_DEFINITIONS, TemplateId } from './canvas/CanvasEditor';
import { AIAssistantPanel } from './components/AI/AIAssistantPanel';
import { QuantumSheetAIPanel } from './components/Spreadsheet/QuantumSheetAIPanel';
import { TableOfContents } from './components/TOC/TableOfContents';
import { useEditorStore, type Document } from './stores/editorStore';
import { useDataStoreStore } from './stores/dataStoreStore';
import { useAssertionStore } from './stores/assertionStore';
import {
  buildAssertionEvaluationKey,
  buildAssertionScopeKey,
} from './Services/assertionEvaluationRegistry';
import './components/Tables/NotionTable.css';
import { type Suggestion } from './commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from './ai/previewTypes';
import type { GuidanceHint } from './ai/guidance/guidanceAnalyzer';
import { ContextActionPaletteController } from './components/ContextActionPaletteController';
import { PresentationPreviewPanel } from './components/Presentation/PresentationPreviewPanel';
import {
  TraceabilitySurfaceController,
  useLogicViewSurfaceController,
} from './components/Traceability/TraceabilitySurfaceController';
import {
  buildPresentationMapKey,
  buildPresentationPreviewRevisionKey,
  getPresentationPreviewEligibility,
  type PresentationPreviewSource,
  type PresentationTone,
} from './Services/presentationPreviewState';
import { buildPresentationExportModel } from './Services/presentationExportModel';
import {
  buildPresentationPptxBuffer,
  PresentationExportFormat,
} from './Services/presentationPptxExporter';
import { buildPresentationPdfBuffer } from './Services/presentationPdfExporter';
import { buildAuditAppendixSlides } from './Services/auditAppendixBuilder';
import {
  resolveChartBlock,
  resolveDerivedTableSourceRange,
  resolveInsightBlock,
  resolveSpreadsheetPlainText,
} from './Services/presentationContentRegistry';
import {
  DEFAULT_AUDIENCE_VARIANT,
  type AudienceVariant,
} from './canvas/audienceVariants';
import { SystemTopBar } from './components/SystemTopBar/SystemTopBar';
import type { UndoRedoState } from './components/SystemTopBar/types';
import type { Assertion } from './truth/assertions';
import { normalizeSentenceForMatch } from './utils/sentenceUtils';
import { useSourceRegistryStore } from './stores/sourceRegistryStore';
import { useIsDocumentLocked } from './lockState';

const VariantTraceabilityReset: React.FC<{ variant: AudienceVariant }> = ({ variant }) => {
  const { closeLogicView } = useLogicViewSurfaceController();

  useEffect(() => {
    closeLogicView();
  }, [closeLogicView, variant]);

  return null;
};

const formatRelativeTime = (value: Date | string | number): string => {
  const now = Date.now();
  const target = value instanceof Date ? value : new Date(value);
  const diff = now - target.getTime();
  if (diff < 60_000) {
    return 'moments ago';
  }
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.round(diff / 86_400_000);
  if (days < 7) {
    return `${days}d ago`;
  }
  return target.toLocaleDateString();
};

declare global {
  interface Window {
    __TAURI__?: unknown;
  }
}

const STATUS_LABELS = ['Draft', 'Needs attention', 'Locked'];

const MIN_PRESENTATION_CONTENT_BLOCKS = 3;

const sanitizeFileName = (value?: string) => {
  const raw = (value ?? '').trim();
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Presentation';
};

const deliverPresentationFile = async (
  buffer: Uint8Array,
  baseName: string,
  format: PresentationExportFormat,
): Promise<string | 'web' | null> => {
  const extension = format === 'pdf' ? '.pdf' : '.pptx';
  const mimeType =
    format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  const fileName =
    baseName.toLowerCase().endsWith(extension)
      ? baseName
      : `${baseName}${extension}`;
  const isTauri = typeof window !== 'undefined' && Boolean((window as Window).__TAURI__);
  if (isTauri) {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { writeFile } = await import('@tauri-apps/plugin-fs');
      const filePath = await save({
        filters: [{ name: format === 'pdf' ? 'PDF' : 'PowerPoint', extensions: [extension.slice(1)] }],
        defaultPath: fileName,
      });
      if (!filePath) {
        return null;
      }
      await writeFile(filePath, buffer);
      return filePath;
    } catch (error) {
      console.error('[PresentationExport] tauri save failed', error);
      throw error;
    }
  }

  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
  return 'web';
};

function App() {
  const addDocument = useEditorStore((state) => state.addDocument);
  const setActiveDocument = useEditorStore((state) => state.setActiveDocument);
  const updateDocumentTitle = useEditorStore((state) => state.updateDocumentTitle);
  const documents = useEditorStore((state) => state.documents);
  const getActiveDocument = useEditorStore((state) => state.getActiveDocument);
  const activeDoc = getActiveDocument();
  const [landingPageOpen, setLandingPageOpen] = useState(true);
  const [pendingTemplate, setPendingTemplate] = useState<
    { docId: string; templateId: TemplateId } | null
  >(null);
  const [pendingDataDropId, setPendingDataDropId] = useState<string | null>(null);
  const [showHistorySelector, setShowHistorySelector] = useState(false);
  const goToLandingPage = useCallback(() => {
    setLandingPageOpen(true);
    setPendingTemplate(null);
    setPendingDataDropId(null);
    setShowHistorySelector(false);
  }, []);
  const openExistingCanvas = useCallback(
    (docId: string) => {
      setActiveDocument(docId);
      setLandingPageOpen(false);
      setPendingTemplate(null);
      setPendingDataDropId(null);
      setShowHistorySelector(false);
    },
    [setActiveDocument],
  );
  const createCanvasFromTemplate = useCallback(
    (templateId: TemplateId) => {
      addDocument('canvas');
      const headState = useEditorStore.getState();
      const newDoc = headState.documents[headState.documents.length - 1];
      if (!newDoc) return;
      setActiveDocument(newDoc.id);
      setLandingPageOpen(false);
      setPendingTemplate({ docId: newDoc.id, templateId });
      setPendingDataDropId(null);
      setShowHistorySelector(false);
    },
    [addDocument, setActiveDocument],
  );
  const createDataDropCanvas = useCallback(() => {
    addDocument('canvas');
    const headState = useEditorStore.getState();
    const newDoc = headState.documents[headState.documents.length - 1];
    if (!newDoc) return;
    setActiveDocument(newDoc.id);
    setLandingPageOpen(false);
    setPendingTemplate(null);
    setPendingDataDropId(newDoc.id);
    setShowHistorySelector(false);
  }, [addDocument, setActiveDocument]);
  const sortedDocuments = useMemo(
    () =>
      [...documents].sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      ),
    [documents],
  );
  const recentDocuments = sortedDocuments.slice(0, 5);
  const isDataDropActive =
    pendingDataDropId !== null && activeDoc?.id === pendingDataDropId;
  const activeDocIndex = activeDoc
    ? sortedDocuments.findIndex((doc) => doc.id === activeDoc.id)
    : -1;
  const activeDocStatus =
    activeDocIndex >= 0
      ? STATUS_LABELS[activeDocIndex % STATUS_LABELS.length]
      : STATUS_LABELS[0];
  const handleDocumentTitleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      if (!activeDoc) return;
      updateDocumentTitle(activeDoc.id, event.target.value);
    },
    [activeDoc, updateDocumentTitle],
  );

  const [toolbarState, setToolbarState] = useState<UndoRedoState | null>(null);
  const handleToolbarStateChange = useCallback((state: UndoRedoState) => {
    setToolbarState(state);
  }, []);

  // App state
  const [currentProjectId] = useState<string>(() => `project_${Date.now()}`);
  const [canvasSuggestions, setCanvasSuggestions] = useState<Suggestion[]>([]);
  const [canvasGuidance, setCanvasGuidance] = useState<GuidanceHint[]>([]);
  const [canvasPreview, setCanvasPreview] = useState<TextPreviewPayload | null>(null);
  const [canvasPreviewActions, setCanvasPreviewActions] = useState<
    { onApply?: () => void; onCancel?: () => void } | null
  >(null);
  const previewHandlerRef = useRef<(suggestion: Suggestion) => void>(() => {});
  const [presentationSource, setPresentationSource] =
    useState<PresentationPreviewSource | null>(null);
  const [presentationPreviewOpen, setPresentationPreviewOpen] = useState(false);
  const [presentationPreviewDismissed, setPresentationPreviewDismissed] = useState(false);
  const [presentationTone, setPresentationTone] = useState<PresentationTone>('executive');
  const [removedSlideIds, setRemovedSlideIds] = useState<Set<string>>(new Set());
  const [presentationExportStatus, setPresentationExportStatus] = useState<
    { kind: 'success' | 'error'; message: string } | null
  >(null);
  const [hasPresentationIntent, setHasPresentationIntent] = useState(false);
  const [presentationPreviewKey, setPresentationPreviewKey] = useState(0);
  const [presentationCondensedOverrides, setPresentationCondensedOverrides] = useState<
    Record<string, string>
  >({});
  const [assertionFilter, setAssertionFilter] = useState<'all' | 'flagged'>('all');
  const [assertionPanelOpen, setAssertionPanelOpen] = useState(false);
  const [reviewSummaryOpen, setReviewSummaryOpen] = useState(false);
  const [overlayIntent, setOverlayIntent] = useState<
    'none' | 'assertion' | 'presentation' | 'review'
  >('none');
  const [overlayMode, setOverlayMode] = useState<
    'none' | 'assertion' | 'presentation' | 'review'
  >('none');
  const [overlayPhase, setOverlayPhase] = useState<'idle' | 'enter' | 'active' | 'exit'>('idle');
  const [audienceVariant, setAudienceVariant] = useState<AudienceVariant>(
    DEFAULT_AUDIENCE_VARIANT,
  );
  const isDocumentLocked = useIsDocumentLocked();
  const [lockRequestToken, setLockRequestToken] = useState(0);
  const [lockEligibility, setLockEligibility] = useState<{
    eligible: boolean;
    blockingReasons: string[];
  }>({ eligible: false, blockingReasons: [] });
  const presentationExportStatusTimer = useRef<number | null>(null);
  const presentationMapKeyRef = useRef<string>('');

  // 🗄️ INITIALIZE CENTRAL DATA STORE
  const { dataStore, initDataStore } = useDataStoreStore();
  const getTable = useDataStoreStore((state) => state.getTable);
  const getSource = useSourceRegistryStore((state) => state.getSource);
  const assertions = useAssertionStore((state) => state.assertions);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
  const flaggedAssertions = useMemo(
    () =>
      assertions.filter((assertion) => {
        const evaluation = evaluationResults.get(
          buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
        );
        return (
          evaluation?.status === 'contradicted' ||
          evaluation?.status === 'insufficient_data' ||
          assertion.sentenceStatus === 'needs_review' ||
          (!evaluation && assertion.status === 'CONTRADICTED')
        );
      }),
    [assertions, evaluationResults],
  );
  const flaggedCount = flaggedAssertions.length;
  const hasFlaggedAssertions = flaggedCount > 0;
  const integrityBannerDetail = useMemo(
    () =>
      flaggedCount === 1
        ? '1 assertion needs review before export'
        : `${flaggedCount} assertions need review before export`,
    [flaggedCount],
  );

  // Initialize DataStore when project is loaded
  useEffect(() => {
    if (currentProjectId && !dataStore) {
      console.log('🗄️ Initializing Central DataStore for project:', currentProjectId);
      initDataStore(currentProjectId);
      console.log('✅ DataStore initialized and ready');
    }
  }, [currentProjectId, dataStore, initDataStore]);


  const handlePreviewStateChange = useCallback(
    (
      payload: TextPreviewPayload | null,
      actions?: { onApply: () => void; onCancel: () => void },
    ) => {
      setCanvasPreview(payload);
      setCanvasPreviewActions(actions ?? null);
    },
    [],
  );

  const handleRegisterPreviewHandler = useCallback(
    (handler: ((suggestion: Suggestion) => void) | null) => {
      previewHandlerRef.current = handler ?? (() => {});
    },
    [],
  );

  const handleSuggestionSelect = useCallback((suggestion: Suggestion) => {
    previewHandlerRef.current?.(suggestion);
  }, []);

  const handlePresentationMapChange = useCallback(
    (source: PresentationPreviewSource) => {
      setPresentationSource(source);
    },
    [],
  );

  const resetPresentationPreviewState = useCallback(() => {
    setPresentationPreviewOpen(false);
    setPresentationTone('executive');
    setRemovedSlideIds(new Set());
    setPresentationExportStatus(null);
    setHasPresentationIntent(false);
    setPresentationPreviewKey(0);
    setPresentationCondensedOverrides({});
    if (presentationExportStatusTimer.current) {
      window.clearTimeout(presentationExportStatusTimer.current);
      presentationExportStatusTimer.current = null;
    }
  }, []);

  const handleReviewSummaryOpen = useCallback(() => {
    setReviewSummaryOpen(true);
    setAssertionPanelOpen(false);
    resetPresentationPreviewState();
    setOverlayIntent('review');
  }, [resetPresentationPreviewState]);

  const handleLockRequest = useCallback(() => {
    if (isDocumentLocked) return;
    if (!lockEligibility.eligible) return;
    setReviewSummaryOpen(true);
    setAssertionPanelOpen(false);
    resetPresentationPreviewState();
    setOverlayIntent('review');
    setLockRequestToken((prev) => prev + 1);
  }, [isDocumentLocked, lockEligibility.eligible, resetPresentationPreviewState]);

  const handleReviewSummaryClose = useCallback(() => {
    setReviewSummaryOpen(false);
    setOverlayIntent('none');
  }, []);

  const handlePresentationPreviewOpen = useCallback(() => {
    setHasPresentationIntent(true);
    setPresentationPreviewOpen(true);
    setReviewSummaryOpen(false);
    setOverlayIntent('presentation');
  }, []);

  const handlePresentationPreviewClose = useCallback(() => {
    resetPresentationPreviewState();
  }, [resetPresentationPreviewState, setAssertionPanelOpen, setOverlayIntent]);

  const handlePresentationPreviewDismiss = useCallback(() => {
    setPresentationPreviewDismissed(true);
    resetPresentationPreviewState();
  }, [resetPresentationPreviewState]);

  const setExportStatus = useCallback((status: { kind: 'success' | 'error'; message: string }) => {
    setPresentationExportStatus(status);
    if (presentationExportStatusTimer.current) {
      window.clearTimeout(presentationExportStatusTimer.current);
    }
    presentationExportStatusTimer.current = window.setTimeout(() => {
      setPresentationExportStatus(null);
      presentationExportStatusTimer.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    if (!hasFlaggedAssertions && assertionFilter === 'flagged') {
      setAssertionFilter('all');
    }
  }, [assertionFilter, hasFlaggedAssertions]);

  const handleAssertionSelect = useCallback(
    (assertion: Assertion, mode?: 'view' | 'edit') => {
      if (typeof document === 'undefined') return;
      setReviewSummaryOpen(false);
      const target =
        document.querySelector<HTMLElement>(
          `.qs-block-shell[data-block-id="${assertion.textBlockId}"]`,
        ) ??
        document.querySelector<HTMLElement>(
          `.canvas-block[data-block-id="${assertion.textBlockId}"]`,
        );
      const nodeId = assertion.anchor?.nodeId ?? '';
      const statement = assertion.statement ?? '';
      const normalizedStatement = normalizeSentenceForMatch(statement);
      const findSentenceTarget = () => {
        if (nodeId) {
          const directMatch =
            document.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`) ??
            target?.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`) ??
            null;
          if (directMatch) return directMatch;
        }
        const scopedCandidates = Array.from(
          (target ?? document).querySelectorAll<HTMLElement>(
            '.paragraph-has-assertion, p[data-node-id]',
          ),
        );
        if (!scopedCandidates.length) return null;
        if (!normalizedStatement) {
          return scopedCandidates[0] ?? null;
        }
        let bestMatch: { element: HTMLElement; score: number } | null = null;
        scopedCandidates.forEach((element) => {
          const normalized = normalizeSentenceForMatch(element.textContent ?? '');
          if (!normalized) return;
          let score = 0;
          if (normalized === normalizedStatement) {
            score = 3;
          } else if (
            normalized.includes(normalizedStatement) ||
            normalizedStatement.includes(normalized)
          ) {
            score = 2;
          }
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = { element, score };
          }
        });
        if (bestMatch && bestMatch.score > 0) {
          return bestMatch.element;
        }
        return scopedCandidates[0] ?? null;
      };
      const evaluation = evaluationResults.get(
        buildAssertionEvaluationKey(assertion.id, buildAssertionScopeKey(assertion)),
      );
      const isContradicted =
        evaluation?.status === 'contradicted' ||
        (!evaluation && assertion.status === 'CONTRADICTED');
      const isInsufficient = evaluation?.status === 'insufficient_data';
      const isUnbound = assertion.status === 'UNBOUND';
      const needsReview = assertion.sentenceStatus === 'needs_review';
      const shouldOpen =
        mode === 'edit' || isContradicted || isInsufficient || isUnbound || needsReview;
      if (shouldOpen) {
        setOverlayIntent('assertion');
      }
      const highlightSentence = () => {
        const sentenceTarget = findSentenceTarget();
        if (!sentenceTarget) return false;
        sentenceTarget.classList.add('assertion-sentence-highlight');
        sentenceTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => {
          sentenceTarget.classList.remove('assertion-sentence-highlight');
        }, 900);
        return true;
      };
      if (!highlightSentence()) {
        window.setTimeout(() => {
          highlightSentence();
        }, 120);
      }
      if (!shouldOpen) {
        return;
      }
      window.dispatchEvent(
        new CustomEvent('assertion-open', {
          detail: { assertionId: assertion.id, mode: 'edit' },
        }),
      );
    },
    [evaluationResults, setOverlayIntent, setReviewSummaryOpen],
  );

  const handleAssertionRemove = useCallback((assertion: Assertion) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('assertion-remove', {
        detail: { assertionId: assertion.id },
      }),
    );
  }, []);

  const handleReviewAssertions = useCallback(() => {
    setAssertionFilter('flagged');
    if (typeof document === 'undefined') return;
    const target = document.querySelector<HTMLElement>('#assertions-panel');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }, [setAssertionFilter]);

  const handleTogglePresentationSlide = useCallback((slideId: string) => {
    setRemovedSlideIds((prev) => {
      const next = new Set(prev);
      if (next.has(slideId)) {
        next.delete(slideId);
      } else {
        next.add(slideId);
      }
      return next;
    });
  }, []);

  const handleApplyCondensation = useCallback((slideId: string, condensedText: string) => {
    setPresentationCondensedOverrides((prev) => ({
      ...prev,
      [slideId]: condensedText,
    }));
  }, []);

  const handleRejectCondensation = useCallback((slideId: string) => {
    setPresentationCondensedOverrides((prev) => {
      if (!prev[slideId]) return prev;
      const next = { ...prev };
      delete next[slideId];
      return next;
    });
  }, []);

  const buildCondensedContentResolver = useCallback(
    (source: PresentationPreviewSource) => {
      const overrideEntries = Object.entries(presentationCondensedOverrides);
      if (overrideEntries.length === 0) return undefined;
      const overrides = new Map<string, string>();
      source.map.slides.forEach((slide) => {
        const condensedText = presentationCondensedOverrides[slide.slideId];
        if (!condensedText) return;
        const blockIds = slide.sourceBlockIds ?? [];
        blockIds.forEach((blockId, index) => {
          overrides.set(blockId, index === 0 ? condensedText : '');
        });
      });
      if (overrides.size === 0) return undefined;
      const resolveOverride = (blockId: string) =>
        overrides.has(blockId) ? overrides.get(blockId) ?? '' : null;
      return {
        resolveText: resolveOverride,
        resolveInsight: resolveOverride,
        resolveDerivedTableSummary: resolveOverride,
      };
    },
    [presentationCondensedOverrides],
  );

  const presentationEligibility = getPresentationPreviewEligibility(presentationSource);
  const presentationSuggestionEligible =
    presentationSource?.map.slides.length >= MIN_PRESENTATION_CONTENT_BLOCKS;
  const presentationPreviewRevisionKey = buildPresentationPreviewRevisionKey(
    presentationSource,
    presentationPreviewKey,
  );
  const includedSlideCount = presentationSource
    ? presentationSource.map.slides.filter((slide) => !removedSlideIds.has(slide.slideId)).length
    : 0;
  const exportBlockedReason = hasFlaggedAssertions
    ? 'This document contains assertions that cannot be evaluated. Resolve all contradicted or insufficient-data assertions before export.'
    : null;

const handlePresentationExport = useCallback(async (format: PresentationExportFormat) => {
    if (hasFlaggedAssertions) {
      setExportStatus({
        kind: 'error',
        message:
          'This document contains assertions that cannot be evaluated. Resolve all contradicted or insufficient-data assertions before export.',
      });
      return;
    }
    if (!presentationSource) {
      setExportStatus({
        kind: 'error',
        message: 'No presentation source available.',
      });
      return;
    }
    if (!hasPresentationIntent) {
      setExportStatus({
        kind: 'error',
        message: 'Generate or open the presentation preview before exporting.',
      });
      return;
    }
    const slideDiagnostics = presentationSource.map.slides.map((slide) => {
      const blockId = slide.sourceBlockIds?.[0] ?? '';
      let sourceKind = 'unknown';
      if (blockId) {
        if (resolveDerivedTableSourceRange(blockId) !== null) {
          sourceKind = 'derived';
        } else if (resolveSpreadsheetPlainText(blockId).trim()) {
          sourceKind = 'inserted-source';
        } else if (resolveChartBlock(blockId)) {
          sourceKind = 'chart';
        } else if (resolveInsightBlock(blockId)) {
          sourceKind = 'insight';
        }
      }
      return {
        slideId: slide.slideId,
        slideType: slide.slideType,
        sourceKind,
      };
    });
    console.info('[PresentationExport] slides', slideDiagnostics);
    const contentResolver = buildCondensedContentResolver(presentationSource);
    try {
      const exportModel = buildPresentationExportModel({
        presentationId: activeDoc?.id ?? 'canvas',
        tone: presentationTone,
        source: presentationSource,
        removedSlideIds,
        contentResolver,
        documentTitle: activeDoc?.title ?? 'EZWrite Presentation',
      });
      let exportModelWithAppendix = exportModel;
      try {
        const auditAppendixSlides = await buildAuditAppendixSlides({
          source: presentationSource,
          assertions,
          evaluationResults,
          getTable,
          getSource,
        });
        exportModelWithAppendix = {
          ...exportModel,
          slides: [...exportModel.slides, ...auditAppendixSlides],
        };
      } catch (appendixError) {
        const message =
          appendixError instanceof Error
            ? appendixError.message
            : 'Audit appendix generation failed.';
        throw new Error(`Audit appendix generation failed: ${message}`);
      }
      const buffer =
        format === 'pdf'
          ? await buildPresentationPdfBuffer(exportModelWithAppendix)
          : await buildPresentationPptxBuffer(exportModelWithAppendix);
      const fileNameBase = sanitizeFileName(activeDoc?.title);
      const deliveryResult = await deliverPresentationFile(buffer, fileNameBase, format);
      if (!deliveryResult) {
        setExportStatus({
          kind: 'error',
          message: `${format === 'pdf' ? 'PDF' : 'PowerPoint'} export was canceled.`,
        });
        return;
      }
      const successMessage =
        deliveryResult === 'web'
          ? `${format === 'pdf' ? 'PDF' : 'PowerPoint'} download triggered.`
          : `${format === 'pdf' ? 'PDF' : 'PowerPoint'} saved to ${deliveryResult}.`;
      setExportStatus({
        kind: 'success',
        message: successMessage,
      });
    } catch (error) {
      console.error('[PresentationExport]', error);
      setExportStatus({
        kind: 'error',
        message:
          error instanceof Error
            ? `PowerPoint export failed: ${error.message}`
            : 'PowerPoint export failed.',
      });
    }
  }, [
    activeDoc?.id,
    activeDoc?.title,
    buildCondensedContentResolver,
    hasPresentationIntent,
    presentationSource,
    presentationTone,
    removedSlideIds,
    resolveChartBlock,
    resolveDerivedTableSourceRange,
    resolveInsightBlock,
    resolveSpreadsheetPlainText,
    setExportStatus,
    hasFlaggedAssertions,
    assertions,
    evaluationResults,
    getTable,
    getSource,
  ]);

  // Render appropriate editor based on document type
  const renderEditor = () => {
    if (landingPageOpen) {
      return (
        <div className="landing-page-shell">
          <div className="landing-page-content">
            <header className="landing-page-header">
              <p className="landing-page-brand">EZWrite</p>
              <h1 className="landing-page-title">
                Audit-ready canvases for structured decision narratives
              </h1>
              <p className="landing-page-subtext">
                Every canvas preserves traceability, review status, and locking integrity.
              </p>
            </header>

            <section className="landing-section landing-recent-section">
              <div className="landing-section-heading">
                <h2>Recent canvases</h2>
              </div>
              {recentDocuments.length ? (
                <div className="landing-recent-list">
                  {recentDocuments.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      className="landing-recent-row"
                      onClick={() => openExistingCanvas(doc.id)}
                    >
                      <div className="landing-recent-row-main">
                        <span className="landing-recent-title">{doc.title}</span>
                        <span className="landing-status-badge">
                          {
                            STATUS_LABELS[
                              sortedDocuments.findIndex((entry) => entry.id === doc.id) %
                                STATUS_LABELS.length
                            ]
                          }
                        </span>
                      </div>
                      <span className="landing-recent-meta">
                        {formatRelativeTime(doc.updatedAt)} last opened
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="landing-empty-state">
                  No canvases yet. Create one to get started.
                </p>
              )}
              <button
                type="button"
                className="landing-secondary-button"
                onClick={() => setShowHistorySelector(true)}
                disabled={!documents.length}
              >
                Open older canvases
              </button>
            </section>

            <section className="landing-section landing-create-section">
              <div className="landing-section-heading">
                <h2>New canvas</h2>
              </div>
              <div className="landing-template-grid">
                {TEMPLATE_DEFINITIONS.map((template) => (
                  <button
                    key={template.id}
                      type="button"
                      className="landing-template-card"
                      onClick={() => createCanvasFromTemplate(template.id)}
                    >
                      <span className="landing-template-title">{template.name}</span>
                      <span className="landing-template-description">{template.description}</span>
                    </button>
                ))}
              </div>
            </section>

            <section className="landing-section landing-data-section">
              <div className="landing-section-heading">
                <h2>Start from existing data</h2>
              </div>
              <p className="landing-data-subtext">
                Turn Excel or CSV files into structured, professional canvases ready for review.
              </p>
              <button
                type="button"
                className="landing-primary-button landing-primary-ghost"
                onClick={createDataDropCanvas}
              >
                Create canvas from Excel or CSV
              </button>
            </section>
          </div>

          {showHistorySelector && (
            <div className="landing-history-overlay">
              <div className="landing-history-panel">
                <header className="landing-history-header">
                  <h3>Older canvases</h3>
                  <button
                    type="button"
                    className="landing-history-close"
                    onClick={() => setShowHistorySelector(false)}
                  >
                    Close
                  </button>
                </header>
                <div className="landing-history-list">
                  {sortedDocuments.length ? (
                    sortedDocuments.map((doc, index) => (
                      <button
                        key={doc.id}
                        type="button"
                        className="landing-history-item"
                        onClick={() => openExistingCanvas(doc.id)}
                      >
                        <span className="landing-history-title">{doc.title}</span>
                        <div className="landing-history-meta">
                          <span className="landing-history-status">
                            {STATUS_LABELS[index % STATUS_LABELS.length]}
                          </span>
                          <span>{formatRelativeTime(doc.updatedAt)}</span>
                        </div>
                      </button>
                    ))
                  ) : (
                    <p className="landing-empty-state">No historical canvases available.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (!activeDoc) {
      return (
        <div className="flex items-center justify-center h-full">
          <div className="text-center p-8">
            <p className="text-xl font-semibold text-gray-700">
              📄 No Document Open
            </p>
            <p className="text-gray-500 mt-2">
              Create a new document to get started
            </p>
          </div>
        </div>
      );
    }

    switch (activeDoc.type) {
      case 'spreadsheet':
        return <SpreadsheetEditor documentId={activeDoc.id} />;

      case 'presentation':
        return (
          <div className="flex items-center justify-center h-full">
            <div className="text-center p-8">
              <p className="text-xl font-semibold text-gray-700">
                🎬 Presentation Editor
              </p>
              <p className="text-gray-500 mt-2">
                Coming soon...
              </p>
              <p className="text-sm text-gray-400 mt-4">
                Will generate slides from your report and spreadsheet data
              </p>
            </div>
          </div>
        );

      case 'canvas': {
        const isPendingTemplate = pendingTemplate?.docId === activeDoc?.id;
          return (
            <CanvasEditor
            document={activeDoc}
            projectId={currentProjectId}
            onSuggestionsChange={setCanvasSuggestions}
            onGuidanceChange={setCanvasGuidance}
            onRegisterPreviewHandler={handleRegisterPreviewHandler}
            onPreviewStateChange={handlePreviewStateChange}
            onPresentationMapChange={handlePresentationMapChange}
            audienceVariant={audienceVariant}
            onToolbarStateChange={handleToolbarStateChange}
            initialTemplateId={isPendingTemplate ? pendingTemplate?.templateId ?? null : null}
            initialTemplateDocumentId={isPendingTemplate ? pendingTemplate?.docId ?? null : null}
            onInitialTemplateApplied={() => setPendingTemplate(null)}
            isDataDropMode={isDataDropActive}
            onAssertionPanelOpenChange={setAssertionPanelOpen}
            reviewOverlayMode={overlayMode}
            onReviewSummaryClose={handleReviewSummaryClose}
            lockRequestToken={lockRequestToken}
            onLockEligibilityChange={setLockEligibility}
          />
        );
      }

      case 'report':
      default:
        return <EditorComponent />;
    }
  };

  useEffect(() => {
    if (activeDoc?.type !== 'canvas') {
      setCanvasSuggestions([]);
      setCanvasPreview(null);
      setCanvasPreviewActions(null);
      setPresentationSource(null);
      setPresentationPreviewDismissed(false);
      resetPresentationPreviewState();
      setCanvasGuidance([]);
      presentationMapKeyRef.current = '';
      setAssertionPanelOpen(false);
      setReviewSummaryOpen(false);
      setOverlayIntent('none');
    }
  }, [activeDoc?.type, resetPresentationPreviewState]);

  useEffect(() => {
    if (!presentationSource) return;
    const nextKey = buildPresentationMapKey(presentationSource.map);
    if (presentationMapKeyRef.current && presentationMapKeyRef.current !== nextKey) {
      setPresentationPreviewDismissed(false);
      resetPresentationPreviewState();
    }
    presentationMapKeyRef.current = nextKey;
  }, [presentationSource, resetPresentationPreviewState]);

  useEffect(() => {
    if (!hasPresentationIntent || !presentationSource) return;
    setPresentationPreviewKey((prev) => prev + 1);
  }, [hasPresentationIntent, presentationSource]);

  useEffect(() => {
    if (!presentationSuggestionEligible && presentationPreviewOpen) {
      resetPresentationPreviewState();
    }
  }, [presentationSuggestionEligible, presentationPreviewOpen, resetPresentationPreviewState]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleLogicViewOpen = () => {
      setAssertionPanelOpen(false);
      setReviewSummaryOpen(false);
      setOverlayIntent('none');
      resetPresentationPreviewState();
    };
    window.addEventListener('logic-view-open', handleLogicViewOpen as EventListener);
    return () => {
      window.removeEventListener('logic-view-open', handleLogicViewOpen as EventListener);
    };
  }, [resetPresentationPreviewState]);

  const presentationEligible =
    presentationPreviewOpen && presentationSource && presentationSuggestionEligible;
  const lockDisabledReason = lockEligibility.eligible
    ? null
    : lockEligibility.blockingReasons.join('; ');
  const canOpenReviewSummary = activeDoc?.type === 'canvas';

  const previousAssertionOpenRef = useRef(assertionPanelOpen);
  useEffect(() => {
    const wasOpen = previousAssertionOpenRef.current;
    if (assertionPanelOpen && !wasOpen) {
      if (reviewSummaryOpen) {
        setReviewSummaryOpen(false);
      }
      setOverlayIntent('assertion');
    }
    if (!assertionPanelOpen && wasOpen && overlayIntent === 'assertion') {
      setOverlayIntent(presentationEligible ? 'presentation' : 'none');
    }
    previousAssertionOpenRef.current = assertionPanelOpen;
  }, [assertionPanelOpen, overlayIntent, presentationEligible, reviewSummaryOpen]);

  const canShowAssertion = assertionPanelOpen;
  const canShowPresentation = presentationEligible;
  const canShowReview = reviewSummaryOpen;
  const desiredOverlayMode =
    overlayIntent === 'review'
      ? canShowReview
        ? 'review'
        : canShowPresentation
          ? 'presentation'
          : canShowAssertion
            ? 'assertion'
            : 'none'
      : overlayIntent === 'presentation'
        ? canShowPresentation
          ? 'presentation'
          : canShowReview
            ? 'review'
            : canShowAssertion
              ? 'assertion'
              : 'none'
        : overlayIntent === 'assertion'
          ? canShowAssertion
            ? 'assertion'
            : canShowReview
              ? 'review'
              : canShowPresentation
                ? 'presentation'
                : 'none'
          : canShowReview
            ? 'review'
            : canShowAssertion
              ? 'assertion'
              : canShowPresentation
                ? 'presentation'
                : 'none';

  useEffect(() => {
    const durationMs = 240;
    if (overlayMode === desiredOverlayMode) {
      if (overlayMode === 'none') {
        if (overlayPhase !== 'idle') {
          setOverlayPhase('idle');
        }
      } else if (overlayPhase === 'idle' || overlayPhase === 'exit') {
        setOverlayPhase('active');
      }
      return;
    }
    let exitTimer: number | null = null;
    let enterTimer: number | null = null;

    const startEnter = () => {
      if (desiredOverlayMode === 'none') {
        setOverlayPhase('idle');
        return;
      }
      setOverlayPhase('enter');
      enterTimer = window.setTimeout(() => {
        setOverlayPhase('active');
      }, durationMs);
    };

    if (overlayMode !== 'none') {
      setOverlayPhase('exit');
      exitTimer = window.setTimeout(() => {
        setOverlayMode(desiredOverlayMode);
        startEnter();
      }, durationMs);
    } else {
      setOverlayMode(desiredOverlayMode);
      startEnter();
    }

    return () => {
      if (exitTimer) {
        window.clearTimeout(exitTimer);
      }
      if (enterTimer) {
        window.clearTimeout(enterTimer);
      }
    };
  }, [desiredOverlayMode, overlayMode, overlayPhase]);

  const workspaceContent = (
    <div className="h-screen flex flex-col bg-white overflow-hidden">
      <div className="flex-1 flex overflow-hidden">
        {activeDoc?.type === 'spreadsheet' ? (
          <QuantumSheetAIPanel />
        ) : (
          <AIAssistantPanel
            canvasSuggestions={canvasSuggestions}
            preview={canvasPreview}
            guidanceHints={canvasGuidance}
            onSuggestionSelect={handleSuggestionSelect}
            onPreviewApply={canvasPreviewActions?.onApply}
            onPreviewCancel={canvasPreviewActions?.onCancel}
            assertionFilter={assertionFilter}
            onClearAssertionFilter={() => setAssertionFilter('all')}
            onAssertionSelect={handleAssertionSelect}
            onAssertionRemove={handleAssertionRemove}
            presentationSuggestion={{
              isVisible:
                activeDoc?.type === 'canvas' &&
                presentationSuggestionEligible &&
                !presentationPreviewDismissed,
              isPreviewOpen: presentationPreviewOpen,
              onPreview: handlePresentationPreviewOpen,
              onDismiss: handlePresentationPreviewDismiss,
            }}
            hasDenseSlides={false}
            previewRevisionKey={presentationPreviewRevisionKey}
            hasPresentationIntent={hasPresentationIntent}
          />
        )}

        <div className="flex-1 flex flex-col overflow-hidden min-w-[600px]">
          {hasFlaggedAssertions && (
            <div
              className="assertion-contradiction-banner"
              role="status"
            >
              <div className="assertion-contradiction-banner__content">
                <span className="assertion-contradiction-banner__icon" aria-hidden="true">
                  ℹ️
                </span>
                <div className="assertion-contradiction-banner__text">
                  <strong>Integrity review required</strong>
                  <span>{integrityBannerDetail}</span>
                </div>
              </div>
              <button
                type="button"
                className="assertion-contradiction-link"
                onClick={handleReviewAssertions}
              >
                Review assertions
              </button>
            </div>
          )}
          <SystemTopBar
            undoRedoState={toolbarState}
            currentView={audienceVariant}
            onViewChange={setAudienceVariant}
            onReviewSummaryOpen={
              canOpenReviewSummary ? handleReviewSummaryOpen : undefined
            }
            reviewSummaryActive={reviewSummaryOpen}
          />
          <div className="editor-overlay-shell">
            <div
              className={`flex-1 overflow-hidden editor-mode-shell ${
                activeDoc?.type === 'spreadsheet' ? 'bg-white' : 'bg-[#F2F2F2]'
              }`}
              data-editor-mode={activeDoc?.type || 'none'}
            >
              <div key={activeDoc?.id || 'none'} className="editor-mode-frame">
                {renderEditor()}
              </div>
            </div>
            <div
              id="review-overlay-lane"
              className={`review-overlay-lane review-overlay-lane--${overlayPhase} ${
                overlayMode !== 'none' ? 'review-overlay-lane--active' : ''
              }`}
            >
              {overlayMode === 'presentation' && presentationSource && (
                <PresentationPreviewPanel
                  source={presentationSource}
                  tone={presentationTone}
                  removedSlideIds={removedSlideIds}
                  onToggleSlide={handleTogglePresentationSlide}
                  onToneChange={setPresentationTone}
                  onClose={handlePresentationPreviewClose}
                  onExport={handlePresentationExport}
                  exportDisabled={includedSlideCount === 0}
                  exportBlockedReason={exportBlockedReason}
                  exportStatus={presentationExportStatus}
                  onReviewAssertions={handleReviewAssertions}
                  onLockDocument={handleLockRequest}
                  lockDisabledReason={lockDisabledReason}
                  isLocked={isDocumentLocked}
                  condensedSlideOverrides={presentationCondensedOverrides}
                  onApplyCondensation={handleApplyCondensation}
                  onRejectCondensation={handleRejectCondensation}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <TableOfContents />
    </div>
  );

  return (
    <TraceabilitySurfaceController>
      <ContextActionPaletteController>
        <VariantTraceabilityReset variant={audienceVariant} />
        {workspaceContent}
      </ContextActionPaletteController>
    </TraceabilitySurfaceController>
  );
}

export default App;
