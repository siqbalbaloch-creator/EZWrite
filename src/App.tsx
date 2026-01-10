// App.tsx - COMPLETE with Welcome Page + Project System + DataStore

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { TopBar } from './components/TopBar/TopBar';
import { WelcomePage } from './components/Welcome/WelcomePage';
import './styles/print.css';
import { EditorComponent } from './components/Editor/EditorComponent';
import { SpreadsheetEditor } from './components/Spreadsheet/SpreadsheetEditor';
import { CanvasEditor } from './canvas/CanvasEditor';
import { AIAssistantPanel } from './components/AI/AIAssistantPanel';
import { QuantumSheetAIPanel } from './components/Spreadsheet/QuantumSheetAIPanel';
import { DocumentTabs } from './components/Layout/DocumentTabs';
import { TableOfContents } from './components/TOC/TableOfContents';
import { useEditorStore } from './stores/editorStore';
import { useDataStoreStore } from './stores/dataStoreStore';
import './components/Tables/NotionTable.css';
import { type Suggestion } from './commandPalette/suggestions/AISuggestionGenerator';
import { TextPreviewPayload } from './ai/previewTypes';
import { ContextActionPaletteController } from './components/ContextActionPaletteController';
import { PresentationPreviewPanel } from './components/Presentation/PresentationPreviewPanel';
import {
  buildPresentationMapKey,
  getPresentationPreviewEligibility,
  type PresentationPreviewSource,
  type PresentationTone,
} from './Services/presentationPreviewState';
import { buildPresentationExportModel } from './Services/presentationExportModel';
import { buildPresentationPptxBuffer } from './Services/presentationPptxExporter';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';

type AppView = 'welcome' | 'workspace';

function App() {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  // App state
  const [currentView, setCurrentView] = useState<AppView>('welcome');
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [canvasSuggestions, setCanvasSuggestions] = useState<Suggestion[]>([]);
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
    if (presentationExportStatusTimer.current) {
      window.clearTimeout(presentationExportStatusTimer.current);
      presentationExportStatusTimer.current = null;
    }
  }, []);

  const handlePresentationPreviewOpen = useCallback(() => {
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

  const presentationEligibility = getPresentationPreviewEligibility(presentationSource);
  const includedSlideCount = presentationSource
    ? presentationSource.map.slides.filter((slide) => !removedSlideIds.has(slide.slideId)).length
    : 0;

  const handlePresentationExport = useCallback(async () => {
    if (!presentationSource) return;
    if (includedSlideCount === 0) {
      setExportStatus({
        kind: 'error',
        message: 'No slides selected for export.',
      });
      return;
    }

    try {
      const exportModel = buildPresentationExportModel({
        presentationId: activeDoc?.id ?? 'presentation',
        tone: presentationTone,
        source: presentationSource,
        removedSlideIds,
      });
      const pptxBuffer = await buildPresentationPptxBuffer(exportModel);

      const baseTitle = activeDoc?.title?.trim() || 'Presentation';
      const defaultName = `${baseTitle}_Presentation.pptx`;
      const path = await saveDialog({
        filters: [{ name: 'PowerPoint', extensions: ['pptx'] }],
        defaultPath: defaultName,
      });

      if (!path) return;
      await writeFile(path, pptxBuffer);
      setExportStatus({
        kind: 'success',
        message: 'PowerPoint export complete.',
      });
    } catch (error) {
      console.error('Presentation export failed:', error);
      setExportStatus({
        kind: 'error',
        message: 'Export failed. Please try again.',
      });
    }
  }, [
    activeDoc?.id,
    activeDoc?.title,
    includedSlideCount,
    presentationSource,
    presentationTone,
    removedSlideIds,
    setExportStatus,
  ]);

  // Handle create new project
  const handleCreateProject = () => {
    console.log('📁 Creating new project...');
    const projectId = `project_${Date.now()}`;
    setCurrentProjectId(projectId);
    setCurrentView('workspace');
    console.log('✅ New project created:', projectId);
  };

  // Handle open existing project
  const handleOpenProject = () => {
    console.log('📂 Opening existing project...');
    // TODO: Integrate with Tauri file dialog
    // For now, create a new project
    const projectId = `project_${Date.now()}`;
    setCurrentProjectId(projectId);
    setCurrentView('workspace');
    console.log('✅ Project opened:', projectId);
  };

  // Handle open recent project
  const handleOpenRecentProject = (projectId: string) => {
    console.log('📂 Opening recent project:', projectId);
    setCurrentProjectId(projectId);
    setCurrentView('workspace');
    console.log('✅ Recent project loaded');
  };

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
            onRegisterPreviewHandler={handleRegisterPreviewHandler}
            onPreviewStateChange={handlePreviewStateChange}
            onPresentationMapChange={handlePresentationMapChange}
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
    if (!presentationEligibility.isEligible && presentationPreviewOpen) {
      resetPresentationPreviewState();
    }
  }, [presentationEligibility.isEligible, presentationPreviewOpen, resetPresentationPreviewState]);

  // Render Welcome Page or Workspace
  if (currentView === 'welcome') {
    return (
      <ContextActionPaletteController>
        <WelcomePage
          onCreateProject={handleCreateProject}
          onOpenProject={handleOpenProject}
          onOpenRecentProject={handleOpenRecentProject}
        />
      </ContextActionPaletteController>
    );
  }

  // Render Workspace (existing app)
  return (
    <ContextActionPaletteController>
      <div className="h-screen flex flex-col bg-white overflow-hidden">
      
      {/* Top Bar */}
      <TopBar />

      {/* MAIN LAYOUT: LEFT PANEL + CENTER */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT PANEL: AI ASSISTANT (Resizable, Context-Aware) */}
        {activeDoc?.type === 'spreadsheet' ? (
          <QuantumSheetAIPanel />
        ) : (
          <AIAssistantPanel
            canvasSuggestions={canvasSuggestions}
            preview={canvasPreview}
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
          />
        )}

        {/* CENTER: Document Tabs + Editor */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-[600px]">
          
          {/* Document Tabs */}
          <div className="w-full flex justify-start border-b tabs-bar">
            <DocumentTabs />
          </div>

          {/* Editor Area */}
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

      {/* Table of Contents (absolutely positioned) */}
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
          />
        )}
    </div>
  </ContextActionPaletteController>
);
}

export default App;
