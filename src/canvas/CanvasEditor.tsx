import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Document } from '../stores/editorStore';
import { useDataStoreStore } from '../stores/dataStoreStore';
import { useSpreadsheetStore, parseCellId, getCellId } from '../stores/spreadsheetStore';
import { getSpreadsheetStoreByBlockId } from './SpreadsheetStoreProvider';
import { ContextAnalyzer } from '../commandPalette/context/ContextAnalyzer';
import { getSuggestions, type Suggestion } from '../commandPalette/suggestions/AISuggestionGenerator';
import { QuantumSelectionPalette } from '../components/Spreadsheet/QuantumSelectionPalette';
import { CanvasSectionRenderer } from './CanvasSectionRenderer';
import { arrayMove } from '@dnd-kit/sortable';
import { getCommandPaletteController } from '../commandPalette/controller';
import type {
  BaseBlock,
  BlockType,
  CanvasSection,
  CanvasState,
  SpreadsheetViewBlock,
} from './blockRegistry';
import { TextContext } from './textContext';
import { TextActionHandler, TextPreviewPayload } from '../ai/previewTypes';

const computeSelectionBounds = (ids: string[]) => {
  if (ids.length === 0) return null;
  let minRow = Infinity;
  let maxRow = -Infinity;
  let minCol = Infinity;
  let maxCol = -Infinity;
  ids.forEach((id) => {
    const { row, col } = parseCellId(id);
    minRow = Math.min(minRow, row);
    maxRow = Math.max(maxRow, row);
    minCol = Math.min(minCol, col);
    maxCol = Math.max(maxCol, col);
  });
  return { minRow, maxRow, minCol, maxCol };
};

const TEXT_SUGGESTIONS: Suggestion[] = [
  {
    id: 'text_improve_clarity',
    label: 'Improve clarity',
    description: 'Make the selected paragraph easier to understand.',
  },
  {
    id: 'text_rewrite_professional',
    label: 'Rewrite more professionally',
    description: 'Adjust word choice and tone for a polished voice.',
  },
  {
    id: 'text_make_concise',
    label: 'Make this more concise',
    description: 'Trim filler words while keeping the meaning intact.',
  },
  {
    id: 'text_summarize_paragraph',
    label: 'Summarize this paragraph',
    description: 'Capture the key takeaway in a short summary.',
  },
  {
    id: 'text_change_tone_formal',
    label: 'Change tone to formal',
    description: 'Switch to a more formal, professional voice.',
  },
];

const AGGREGATE_SUGGESTIONS: Record<
  string,
  { fn: 'SUM' | 'AVERAGE' | 'COUNT'; description: string }
> = {
  suggestion_average: {
    fn: 'AVERAGE',
    description: 'Insert an AVERAGE formula for the current selection.',
  },
  suggestion_sum: {
    fn: 'SUM',
    description: 'Insert a SUM formula for the current selection.',
  },
  suggestion_count: {
    fn: 'COUNT',
    description: 'Insert a COUNT formula for the current selection.',
  },
};

const collapseSpaces = (value: string) => value.replace(/\s+/g, ' ').trim();

const removeFillerWords = (value: string) => {
  const fillers = ['very', 'really', 'just', 'basically', 'actually', 'quite', 'literally'];
  const pattern = new RegExp(`\\b(${fillers.join('|')})\\b`, 'gi');
  return value.replace(pattern, '').replace(/\s{2,}/g, ' ').trim();
};

const ensureChange = (original: string, transformed: string) => {
  const trimmedOriginal = original.trim();
  const trimmedTransformed = transformed.trim();
  if (!trimmedTransformed) {
    return trimmedOriginal;
  }
  if (trimmedTransformed === trimmedOriginal) {
    return `${trimmedTransformed} (refined)`;
  }
  return trimmedTransformed;
};

const TEXT_PREVIEW_TRANSFORMS: Record<
  string,
  { reason: string; transform: (text: string) => string }
> = {
  text_improve_clarity: {
    reason: 'Clarifies sentence structure with cleaner wording.',
    transform: (value) => {
      const base = collapseSpaces(value);
      const final = base.endsWith('.') ? base : `${base}.`;
      return ensureChange(value, final);
    },
  },
  text_rewrite_professional: {
    reason: 'Adjusts the tone to sound more professional and composed.',
    transform: (value) => {
      const polished = collapseSpaces(value)
        .replace(/\bI\b/gi, 'the author')
        .replace(/\bmy\b/gi, 'the author’s')
        .replace(/\byou\b/gi, 'the reader')
        .replace(/\bwe\b/gi, 'our team');
      const capitalized =
        polished.charAt(0).toUpperCase() + polished.slice(1);
      return ensureChange(value, capitalized);
    },
  },
  text_make_concise: {
    reason: 'Removes filler words to keep the idea concise.',
    transform: (value) => ensureChange(value, removeFillerWords(value)),
  },
  text_summarize_paragraph: {
    reason: 'Summarizes the paragraph into a single key sentence.',
    transform: (value) => {
      const normalized = collapseSpaces(value);
      const sentences = normalized.split(/(?<=[.!?])\s+/);
      const summary =
        sentences.length > 1 ? `${sentences[0]}…` : sentences[0];
      return ensureChange(value, summary);
    },
  },
  text_change_tone_formal: {
    reason: 'Delivers a formal tone with polished phrasing.',
    transform: (value) => {
      const formal = collapseSpaces(value)
        .replace(/\bgonna\b/gi, 'going to')
        .replace(/\b(pls|please)\b/gi, 'kindly')
        .replace(/\b(yeah|yep)\b/gi, 'yes')
        .replace(/\beth\b/gi, 'the');
      return ensureChange(value, `Kindly ${formal}`);
    },
  },
};

interface CanvasEditorProps {
  document: Document;
  projectId: string | null;
  onSuggestionsChange?: (suggestions: Suggestion[]) => void;
  onRegisterPreviewHandler?: (handler: ((suggestion: Suggestion) => void) | null) => void;
  onPreviewStateChange?: (
    payload: TextPreviewPayload | null,
    actions?: { onApply: () => void; onCancel: () => void },
  ) => void;
}

const createDefaultSections = (): CanvasSection[] => [
  {
    id: 'canvas-section-overview',
    title: 'Overview',
    order: 1,
    blocks: [
      {
        id: 'block-text-overview',
        type: 'text',
        content: 'Overview narrative: calm, intent-driven surface.',
      },
      {
        id: 'block-chart-overview',
        type: 'chart',
        sourceTableId: '',
      },
    ],
  },
  {
    id: 'canvas-section-data',
    title: 'Data',
    order: 2,
    blocks: [
      {
        id: 'block-derived-data',
        type: 'derived_table',
        sourceTableId: '',
      },
      {
        id: 'block-insight-data',
        type: 'insight',
        sourceBlockId: 'block-text-overview',
      },
    ],
  },
  {
    id: 'canvas-section-insights',
    title: 'Insights',
    order: 3,
    blocks: [],
  },
];

type CanvasHistoryState = {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
};

type CanvasAction =
  | { type: 'ADD_SECTION'; section: CanvasSection }
  | { type: 'UPDATE_SECTION_TITLE'; sectionId: string; title: string }
  | { type: 'ADD_BLOCK'; sectionId: string; block: BaseBlock }
  | { type: 'DELETE_BLOCK'; sectionId: string; blockId: string }
  | { type: 'MOVE_BLOCK'; sectionId: string; from: number; to: number }
  | { type: 'UNDO' }
  | { type: 'REDO' };

const createInitialHistory = (): CanvasHistoryState => ({
  past: [],
  present: { sections: createDefaultSections() },
  future: [],
});

const pushPresent = (
  state: CanvasHistoryState,
  nextPresent: CanvasState,
): CanvasHistoryState => ({
  past: [...state.past, state.present],
  present: nextPresent,
  future: [],
});

const canvasReducer = (
  state: CanvasHistoryState,
  action: CanvasAction,
): CanvasHistoryState => {
  switch (action.type) {
    case 'ADD_SECTION':
      return pushPresent(state, {
        sections: [...state.present.sections, action.section],
      });
    case 'UPDATE_SECTION_TITLE':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? { ...section, title: action.title }
            : section,
        ),
      });
    case 'ADD_BLOCK':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? { ...section, blocks: [...section.blocks, action.block] }
            : section,
        ),
      });
    case 'DELETE_BLOCK':
      return pushPresent(state, {
        sections: state.present.sections.map((section) =>
          section.id === action.sectionId
            ? {
                ...section,
                blocks: section.blocks.filter(
                  (block) => block.id !== action.blockId,
                ),
              }
            : section,
        ),
      });
    case 'MOVE_BLOCK': {
      return pushPresent(state, {
        sections: state.present.sections.map((section) => {
          if (section.id !== action.sectionId) return section;
          if (
            action.from < 0 ||
            action.to < 0 ||
            action.from >= section.blocks.length ||
            action.to >= section.blocks.length
          ) {
            return section;
          }
          return {
            ...section,
            blocks: arrayMove(section.blocks, action.from, action.to),
          };
        }),
      });
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        past: [...state.past, state.present],
        present: next,
        future: rest,
      };
    }
    default:
      return state;
  }
};

export const CanvasEditor: React.FC<CanvasEditorProps> = ({
  document,
  projectId,
  onSuggestionsChange = () => {},
  onRegisterPreviewHandler,
  onPreviewStateChange,
}) => {
  void document;
  void projectId;

  const hasDataStore = useDataStoreStore((s) => Boolean(s.dataStore));
  const createTableData = useDataStoreStore((s) => s.createTableData);

  const [history, dispatch] = useReducer(
    canvasReducer,
    createInitialHistory(),
  );
  const canvasState = history.present;
  const [activeAddMenuSectionId, setActiveAddMenuSectionId] = useState<string | null>(null);
  const selectedCells = useSpreadsheetStore((s) => s.selectedCells);
  const activeCell = useSpreadsheetStore((s) => s.activeCell);
  const headerRowEnabled = useSpreadsheetStore((s) => s.headerRowEnabled);
  const activeTableId = useSpreadsheetStore((s) => s.activeTableId);
  const activeSurfaceId = useSpreadsheetStore((s) => s.activeSurfaceId);
  const clearSpreadsheetSelection = useSpreadsheetStore((s) => s.clearSelection);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [textContext, setTextContext] = useState<TextContext | null>(null);
  const [activeContextOwner, setActiveContextOwner] = useState<'text' | 'spreadsheet' | null>(null);
  const [previewPayload, setPreviewPayload] = useState<TextPreviewPayload | null>(null);
  const [aggregateHandler, setAggregateHandler] = useState<
    ((fn: 'SUM' | 'AVERAGE' | 'COUNT') => boolean) | null
  >(null);
  const [pendingAggregate, setPendingAggregate] = useState<'SUM' | 'AVERAGE' | 'COUNT' | null>(null);
  const registerAggregateHandler = useCallback(
    (handler: ((fn: 'SUM' | 'AVERAGE' | 'COUNT') => boolean) | null) => {
      setAggregateHandler((prev) => (prev === handler ? prev : handler));
    },
    [],
  );
  const previewPayloadRef = useRef<TextPreviewPayload | null>(null);
  const textActionHandlers = useRef<Map<string, TextActionHandler>>(new Map());

  const clearActiveSpreadsheetSelection = useCallback(() => {
    clearSpreadsheetSelection();
    if (!activeSurfaceId) return;
    const blockStore = getSpreadsheetStoreByBlockId(activeSurfaceId);
    blockStore?.getState().clearSelection();
  }, [activeSurfaceId, clearSpreadsheetSelection]);

  const handleTextContextChange = useCallback(
    (context: TextContext | null) => {
      if (context && context.hasSelection && context.selectionLength > 0) {
        clearActiveSpreadsheetSelection();
        setTextContext(context);
        return;
      }
      if (context && context.selectionLength === 0) {
        setTextContext(null);
        return;
      }
      // ignore null contexts that occur while palette focus changes
    },
    [clearActiveSpreadsheetSelection],
  );

  useEffect(() => {
    previewPayloadRef.current = previewPayload;
  }, [previewPayload]);

  const handleTextActionRegister = useCallback(
    (blockId: string, handler: TextActionHandler | null) => {
      if (handler) {
        textActionHandlers.current.set(blockId, handler);
        return;
      }
      textActionHandlers.current.delete(blockId);
    },
    [],
  );

  const handleCancelPreview = useCallback(() => {
    setPreviewPayload(null);
    setPendingAggregate(null);
    onPreviewStateChange?.(null);
  }, [onPreviewStateChange]);

  const handleBlockPointerDown = useCallback(
    (block: BaseBlock) => {
      if (block.type === 'text') {
        clearActiveSpreadsheetSelection();
        return;
      }
      if (block.type === 'spreadsheet') {
        setTextContext(null);
        handleCancelPreview();
      }
    },
    [clearActiveSpreadsheetSelection, handleCancelPreview],
  );

  const handleCanvasBackgroundPointerDown = useCallback(() => {
    clearActiveSpreadsheetSelection();
    setTextContext(null);
    handleCancelPreview();
  }, [clearActiveSpreadsheetSelection, handleCancelPreview]);

  const handleApplyPreview = useCallback(() => {
    if (pendingAggregate && aggregateHandler) {
      aggregateHandler(pendingAggregate);
      setPendingAggregate(null);
      setPreviewPayload(null);
      onPreviewStateChange?.(null);
      return;
    }
    const payload = previewPayloadRef.current;
    if (!payload) return;
    const handler = textActionHandlers.current.get(payload.blockId);
    if (!handler) return;
    handler.applyEdit(payload);
    setPreviewPayload(null);
    onPreviewStateChange?.(null);
  }, [aggregateHandler, onPreviewStateChange, pendingAggregate]);

  const selectionIds = useMemo(() => {
    if (selectedCells.size > 0) return Array.from(selectedCells);
    if (activeCell) return [activeCell];
    return [];
  }, [selectedCells, activeCell]);

  const selectionBounds = useMemo(
    () => computeSelectionBounds(selectionIds),
    [selectionIds],
  );

  const handleSuggestionClick = useCallback(
    (suggestion: Suggestion) => {
      if (textContext && textContext.hasSelection) {
        const original = textContext.selectedText ?? '';
        if (!original.trim()) return;
        const transform = TEXT_PREVIEW_TRANSFORMS[suggestion.id];
        if (!transform) return;
        const proposed = transform.transform(original);
        if (!proposed.trim()) return;
        const handler = textActionHandlers.current.get(textContext.blockId);
        handler?.restoreSelection?.(textContext.selectionStart, textContext.selectionEnd);
        getCommandPaletteController().close();
        const payload: TextPreviewPayload = {
          blockId: textContext.blockId,
          suggestionId: suggestion.id,
          suggestionLabel: suggestion.label,
          reason: transform.reason,
          selectionStart: textContext.selectionStart,
          selectionEnd: textContext.selectionEnd,
          originalText: original,
          proposedText: proposed,
        };
        setPreviewPayload(payload);
        onPreviewStateChange?.(payload, {
          onApply: handleApplyPreview,
          onCancel: handleCancelPreview,
        });
        return;
      }
      if (
        activeContextOwner === 'spreadsheet' &&
        aggregateHandler &&
        selectionBounds
      ) {
        const aggregate = AGGREGATE_SUGGESTIONS[suggestion.id];
        if (!aggregate) return;
        const start = getCellId(selectionBounds.minRow, selectionBounds.minCol);
        const end = getCellId(selectionBounds.maxRow, selectionBounds.maxCol);
        const range = start === end ? start : `${start}:${end}`;
        const payload: TextPreviewPayload = {
          blockId: 'spreadsheet',
          suggestionId: suggestion.id,
          suggestionLabel: suggestion.label,
          reason: aggregate.description,
          selectionStart: selectionBounds.minRow,
          selectionEnd: selectionBounds.maxRow,
          originalText: `Range ${range}`,
          proposedText: `Will insert ${aggregate.fn}(${range})`,
        };
        setPendingAggregate(aggregate.fn);
        getCommandPaletteController().close();
        setPreviewPayload(payload);
        onPreviewStateChange?.(payload, {
          onApply: handleApplyPreview,
          onCancel: handleCancelPreview,
        });
      }
    },
    [
      activeContextOwner,
      aggregateHandler,
      AGGREGATE_SUGGESTIONS,
      handleApplyPreview,
      handleCancelPreview,
      onPreviewStateChange,
      selectionBounds,
      textActionHandlers,
      textContext,
    ],
  );

  useEffect(() => {
    if (!previewPayload) return;
    if (!textContext || previewPayload.blockId !== textContext.blockId) {
      handleCancelPreview();
    }
  }, [handleCancelPreview, previewPayload, textContext]);

  useEffect(() => {
    if (!onRegisterPreviewHandler) return undefined;
    onRegisterPreviewHandler(handleSuggestionClick);
    return () => {
      onRegisterPreviewHandler(null);
    };
  }, [handleSuggestionClick, onRegisterPreviewHandler]);

  const handleAddSection = () => {
    const maxOrder = canvasState.sections.reduce(
      (acc, section) => Math.max(acc, section.order),
      0,
    );

    const nextSection: CanvasSection = {
      id: `canvas-section-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`,
      title: 'New section',
      order: maxOrder + 1,
      blocks: [],
    };

    dispatch({ type: 'ADD_SECTION', section: nextSection });
  };

  const handleTitleChange = (sectionId: string, title: string) => {
    dispatch({ type: 'UPDATE_SECTION_TITLE', sectionId, title });
  };

  const table = useDataStoreStore((s) =>
    activeTableId ? s.getTable(activeTableId) : null,
  );

  const generateBlockId = () =>
    `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const handleAddBlockRequest = (sectionId: string) => {
    setActiveAddMenuSectionId((prev) =>
      prev === sectionId ? null : sectionId,
    );
  };

  const handleBlockTypeSelect = (sectionId: string, type: BlockType) => {
    setActiveAddMenuSectionId(null);
    const blockId = generateBlockId();
    const section = canvasState.sections.find((sec) => sec.id === sectionId);
    let block: BaseBlock | null = null;
    switch (type) {
      case 'text':
        block = {
          id: blockId,
          type,
          content: 'New text block',
        };
        break;
      case 'chart':
        block = {
          id: blockId,
          type,
          sourceTableId: '',
        };
        break;
      case 'derived_table':
        block = {
          id: blockId,
          type,
          sourceTableId: '',
        };
        break;
      case 'insight':
        block = {
          id: blockId,
          type,
          sourceBlockId: section?.blocks[0]?.id || 'insight-source',
        };
        break;
      case 'spreadsheet':
        if (!hasDataStore) return;
        const tableData = createTableData(
          `Canvas_${sectionId}_${Date.now()}`,
          6,
          5,
        );
        block = {
          id: blockId,
          type,
          tableId: tableData.id,
        } as SpreadsheetViewBlock;
        break;
      default:
        break;
    }
    if (block) {
      dispatch({ type: 'ADD_BLOCK', sectionId, block });
    }
  };

  const handleDeleteBlock = (sectionId: string, blockId: string) => {
    dispatch({ type: 'DELETE_BLOCK', sectionId, blockId });
  };

  const handleReorderBlock = (
    sectionId: string,
    from: number,
    to: number,
  ) => {
    if (from === to) return;
    dispatch({ type: 'MOVE_BLOCK', sectionId, from, to });
  };

  const handleUndo = () => dispatch({ type: 'UNDO' });
  const handleRedo = () => dispatch({ type: 'REDO' });

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const lastSuggestionKey = useRef<string>('');

  const emitSuggestionsIfChanged = useCallback(
    (items: Suggestion[]) => {
      const key = JSON.stringify(items.map((item) => item.id));
      if (lastSuggestionKey.current !== key) {
        lastSuggestionKey.current = key;
        onSuggestionsChange(items);
      }
    },
    [onSuggestionsChange],
  );

  const hasTextSelection =
    Boolean(textContext && textContext.hasSelection && textContext.selectionLength > 0);
  const hasSpreadsheetSelection = selectedCells.size > 0;
  const hasSpreadsheetContext = Boolean(activeSurfaceId && activeTableId);

  useEffect(() => {
    if (hasTextSelection) {
      setActiveContextOwner('text');
      return;
    }
    if (hasSpreadsheetSelection) {
      setActiveContextOwner('spreadsheet');
      return;
    }
    setActiveContextOwner(null);
  }, [hasTextSelection, hasSpreadsheetSelection]);

  const activeCanvasSuggestions = useMemo(() => {
    if (activeContextOwner === 'text') {
      return TEXT_SUGGESTIONS;
    }
    if (activeContextOwner === 'spreadsheet') {
      return suggestions;
    }
    return [];
  }, [activeContextOwner, suggestions]);

  useEffect(() => {
    emitSuggestionsIfChanged(activeCanvasSuggestions);
  }, [activeCanvasSuggestions, emitSuggestionsIfChanged]);

  useEffect(() => {
    if (activeContextOwner !== 'spreadsheet') {
      setSuggestions([]);
      return;
    }
    if (!selectionBounds || !table) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;

    const values: Array<Array<string | number | null>> = [];
    for (let r = selectionBounds.minRow; r <= selectionBounds.maxRow; r += 1) {
      const rowValues: Array<string | number | null> = [];
      const rowData = table.rowData?.[r];
      for (let c = selectionBounds.minCol; c <= selectionBounds.maxCol; c += 1) {
        const colId = table.columns?.[c]?.id;
        const raw = rowData && colId ? rowData.values?.[colId] : undefined;
        rowValues.push(raw ?? null);
      }
      values.push(rowValues);
    }

    const context = ContextAnalyzer({
      startRow: selectionBounds.minRow,
      endRow: selectionBounds.maxRow,
      startCol: selectionBounds.minCol,
      endCol: selectionBounds.maxCol,
      values,
      headerHint: headerRowEnabled,
    });

    void getSuggestions(context).then((next) => {
      if (!cancelled) {
        setSuggestions(next);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeContextOwner, selectionBounds, table, headerRowEnabled]);

  return (
      <div
        className="canvas-editor-shell"
        style={{
          width: '100%',
          minHeight: 0,
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          boxSizing: 'border-box',
          overflowY: 'auto',
          overflowX: 'hidden',
          flex: 1,
        }}
      >
      <div className="canvas-editor-toolbar">
        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo}
          className="canvas-toolbar-btn"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={!canRedo}
          className="canvas-toolbar-btn"
        >
          Redo
        </button>
      </div>
      <p
        style={{
          margin: 0,
          fontSize: '1rem',
          color: '#4b5563',
          letterSpacing: '0.015em',
        }}
      >
        Canvas Editor (Phase C3 – static sections + creation)
      </p>

      <CanvasSectionRenderer
        sections={canvasState.sections}
        onTitleChange={handleTitleChange}
        onRequestAddBlock={handleAddBlockRequest}
        activeAddMenuSectionId={activeAddMenuSectionId}
        onBlockTypeSelect={handleBlockTypeSelect}
        onDeleteBlock={handleDeleteBlock}
        onReorderBlock={handleReorderBlock}
        onTextContextChange={handleTextContextChange}
        onTextActionRegister={handleTextActionRegister}
        onBlockPointerDown={handleBlockPointerDown}
        onCanvasPointerDown={handleCanvasBackgroundPointerDown}
      />

      <button
        type="button"
        onClick={handleAddSection}
        style={{
          alignSelf: 'flex-start',
          padding: '8px 16px',
          borderRadius: '999px',
          border: '1px solid #d1d5db',
          background: 'transparent',
          color: '#1d4ed8',
          fontWeight: 600,
          cursor: 'pointer',
          letterSpacing: '0.02em',
        }}
      >
        + Add section
      </button>

      {hasSpreadsheetContext && (
        <QuantumSelectionPalette
          key={`${activeSurfaceId}-${activeTableId}`}
          sheetId={activeSurfaceId}
          tableId={activeTableId}
          suggestions={suggestions}
          onRecordUndo={() => {}}
          onRegisterAggregateHandler={registerAggregateHandler}
        />
      )}
    </div>
  );
};
