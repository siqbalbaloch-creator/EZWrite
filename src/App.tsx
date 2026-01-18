// App.tsx - COMPLETE with Workspace + Project System + DataStore

import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import './styles/print.css';
import { EditorComponent } from './components/Editor/EditorComponent';
import { SpreadsheetEditor } from './components/Spreadsheet/SpreadsheetEditor';
import { CanvasEditor } from './canvas/CanvasEditor';
import { AIAssistantPanel } from './components/AI/AIAssistantPanel';
import { QuantumSheetAIPanel } from './components/Spreadsheet/QuantumSheetAIPanel';
import { TableOfContents } from './components/TOC/TableOfContents';
import { useEditorStore } from './stores/editorStore';
import { useDataStoreStore } from './stores/dataStoreStore';
import './components/Tables/NotionTable.css';
import { type Suggestion } from './commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from './ai/previewTypes';
import type { GuidanceHint } from './ai/guidance/guidanceAnalyzer';
import { ContextActionPaletteController } from './components/ContextActionPaletteController';
import { PresentationPreviewPanel } from './components/Presentation/PresentationPreviewPanel';
import { SystemTopBar } from './components/SystemTopBar/SystemTopBar';
import {
  TraceabilitySurfaceController,
  useTraceabilitySurfaceController,
} from './components/Traceability/TraceabilitySurfaceController';
import {
  buildPresentationMapKey,
  buildPresentationPreviewRevisionKey,
  getPresentationPreviewEligibility,
  type PresentationPreviewSource,
  type PresentationTone,
} from './Services/presentationPreviewState';
import {
  DEFAULT_AUDIENCE_VARIANT,
  type AudienceVariant,
} from './canvas/audienceVariants';
import type { UndoRedoState } from './components/SystemTopBar/types';

const VariantTraceabilityReset: React.FC<{ variant: AudienceVariant }> = ({ variant }) => {
  const { closeTraceability } = useTraceabilitySurfaceController();

  useEffect(() => {
    closeTraceability();
  }, [closeTraceability, variant]);

  return null;
};

function App() {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const [toolbarState, setToolbarState] = useState<UndoRedoState | null>(null);
  const handleToolbarStateChange = useCallback((state: UndoRedoState) => {
    setToolbarState(state);
  }, []);
  const documentsLength = useEditorStore((state) => state.documents.length);
  const addDocument = useEditorStore((state) => state.addDocument);

  useLayoutEffect(() => {
    if (documentsLength === 0) {
      addDocument('canvas');
    }
  }, [documentsLength, addDocument]);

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
  const [audienceVariant, setAudienceVariant] = useState<AudienceVariant>(
    DEFAULT_AUDIENCE_VARIANT,
  );
  const presentationExportStatusTimer = useRef<number | null>(null);
  const presentationMapKeyRef = useRef<string>('');

  // 🗄️ INITIALIZE CENTRAL DATA STORE
  const { dataStore, initDataStore } = useDataStoreStore();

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

  const handlePresentationPreviewOpen = useCallback(() => {
    setHasPresentationIntent(true);
    setPresentationPreviewOpen(true);
  }, []);

  const handlePresentationPreviewClose = useCallback(() => {
    resetPresentationPreviewState();
  }, [resetPresentationPreviewState]);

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
  const presentationPreviewRevisionKey = buildPresentationPreviewRevisionKey(
    presentationSource,
    presentationPreviewKey,
  );
  const includedSlideCount = presentationSource
    ? presentationSource.map.slides.filter((slide) => !removedSlideIds.has(slide.slideId)).length
    : 0;

  const handlePresentationExport = useCallback(async () => {
    setExportStatus({
      kind: 'error',
      message:
        'Export and sharing are unavailable until Review & Lock and Integrity Clearance are implemented.',
    });
  }, [
    setExportStatus,
  ]);

  // Render appropriate editor based on document type
  const renderEditor = () => {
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

      case 'canvas':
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
          />
        );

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
    if (!presentationEligibility.isEligible && presentationPreviewOpen) {
      resetPresentationPreviewState();
    }
  }, [presentationEligibility.isEligible, presentationPreviewOpen, resetPresentationPreviewState]);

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
            presentationSuggestion={{
              isVisible:
                activeDoc?.type === 'canvas' &&
                presentationEligibility.isEligible &&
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
          <SystemTopBar
            undoRedoState={toolbarState}
            currentView={audienceVariant}
            onViewChange={setAudienceVariant}
          />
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
        </div>
      </div>

      <TableOfContents />
      {presentationPreviewOpen &&
        presentationSource &&
        presentationEligibility.isEligible && (
          <PresentationPreviewPanel
            source={presentationSource}
            tone={presentationTone}
            removedSlideIds={removedSlideIds}
            onToggleSlide={handleTogglePresentationSlide}
            onToneChange={setPresentationTone}
            onClose={handlePresentationPreviewClose}
            onExport={handlePresentationExport}
            exportDisabled={includedSlideCount === 0}
            exportStatus={presentationExportStatus}
            condensedSlideOverrides={presentationCondensedOverrides}
            onApplyCondensation={handleApplyCondensation}
            onRejectCondensation={handleRejectCondensation}
          />
        )}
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
