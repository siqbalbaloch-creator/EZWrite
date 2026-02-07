import React, {
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import './CanvasSectionRenderer.css';
import { createPortal } from 'react-dom';
import { getBlockRenderer } from './blockRegistry';
import type {
  BlockRenderer,
  BlockRendererOptions,
  BlockType,
  BaseBlock,
  CanvasSection,
  ChartBlock,
  CompoundBlock,
  DerivedTableBlock,
  InsightBlock,
  TextBlock,
} from './blockTypes';
import { DEFAULT_BLOCK_TITLES } from './blockTypes';
import {
  DEFAULT_AUDIENCE_VARIANT,
  type AudienceVariant,
} from './audienceVariants';
import { TextContext, AssertionSelectionPayload } from './textContext';
import { TextActionHandler } from '../ai/previewTypes';
import { useLogicViewSurfaceController } from '../components/Traceability/TraceabilitySurfaceController';
import { useIsDocumentLocked } from '../lockState';
import {
  GripVertical,
  Trash2,
  Layers,
  Download,
  Type,
  Target,
  BarChart3,
  Table2,
  Lightbulb,
  LayoutGrid,
  RefreshCw,
  Search,
} from 'lucide-react';
const BLOCK_TYPE_OPTIONS: BlockType[] = [
  'text',
  'chart',
  'spreadsheet',
  'insight',
  'compound',
];

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  text: 'Text',
  spreadsheet: 'Spreadsheet',
  chart: 'Chart',
  derived_table: 'Derived table',
  insight: 'Insight',
  compound: 'Comparison',
};

const BLOCK_TYPE_ICONS: Record<BlockType, React.ReactNode> = {
  text: <Type size={14} strokeWidth={1.5} />,
  spreadsheet: <Table2 size={14} strokeWidth={1.5} />,
  chart: <BarChart3 size={14} strokeWidth={1.5} />,
  derived_table: <Table2 size={14} strokeWidth={1.5} />,
  insight: <Lightbulb size={14} strokeWidth={1.5} />,
  compound: <LayoutGrid size={14} strokeWidth={1.5} />,
};

interface CanvasSectionRendererProps {
  sections: CanvasSection[];
  onTitleChange?: (sectionId: string, title: string) => void;
  onRequestAddBlock?: (sectionId: string, index: number) => void;
  activeAddMenuLocation?: { sectionId: string; index: number } | null;
  onBlockTypeSelect?: (sectionId: string, type: BlockType) => void;
  onRequestAddSection?: (insertIndex: number) => void;
  onBlockTitleChange?: (sectionId: string, blockId: string, title: string) => void;
  onDeleteBlock?: (sectionId: string, blockId: string) => void;
  onBlockRequestRegenerate?: (sectionId: string, blockId: string, intent?: string) => void;
  onInsightUpdate?: (
    sectionId: string,
    blockId: string,
    updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
  ) => void;
  onChartUpdate?: (
    sectionId: string,
    blockId: string,
    updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
  ) => void;
  onSpreadsheetInsertSource?: (
    sectionId: string,
    blockId: string,
    sourceId: string,
  ) => string | null;
  onReorderBlock?: (sectionId: string, from: number, to: number) => void;
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  onTextBlockContentChange?: (blockId: string, content: string) => void;
  onTextMarkAssertion?: (
    blockId: string,
    payload: AssertionSelectionPayload,
  ) => void;
  onAssertionInspect?: (
    blockId: string,
    assertionId: string,
    mode?: 'view' | 'edit',
  ) => void;
  onBlockPointerDown?: (block: BaseBlock) => void;
  onBlockFocus?: (blockId: string) => void;
  onBlockFocusIn?: (blockId: string) => void;
  onCanvasPointerDown?: () => void;
  focusedBlockId: string | null;
  onRequestNormalizeStructure?: (blockId: string) => void;
  variantMode?: AudienceVariant;
  onDerivedTableTitleChange?: (
    sectionId: string,
    blockId: string,
    title: string,
  ) => void;
  onDerivedTableSourceNavigate?: (
    sectionId: string,
    blockId: string,
    sourceBlockId: string,
  ) => void;
  onDerivedTableComputeFingerprint?: (blockId: string | null) => string | null;
  pendingAssertionNodeId?: string | null;
  insightEligibility?: boolean;
}

interface BlockItemProps {
  block: BaseBlock;
  sectionId: string;
  renderer: BlockRenderer;
  onDeleteBlock?: (sectionId: string, blockId: string) => void;
  focusedBlockId: string | null;
  onRequestFocus: (blockId: string) => void;
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  onTextBlockContentChange?: (blockId: string, content: string) => void;
  onBlockPointerDown?: (block: BaseBlock) => void;
  onBlockTitleChange?: (sectionId: string, blockId: string, title: string) => void;
  onBlockRequestRegenerate?: (sectionId: string, blockId: string, intent?: string) => void;
  onInsightUpdate?: (
    sectionId: string,
    blockId: string,
    updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
  ) => void;
  onChartUpdate?: (
    sectionId: string,
    blockId: string,
    updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
  ) => void;
  onSpreadsheetInsertSource?: (
    sectionId: string,
    blockId: string,
    sourceId: string,
  ) => string | null;
  onBlockFocusIn?: (blockId: string) => void;
  showControls: boolean;
  onDerivedTableComputeFingerprint?: (blockId: string | null) => string | null;
  onDerivedTableTitleChange?: (
    sectionId: string,
    blockId: string,
    title: string,
  ) => void;
  onDerivedTableSourceNavigate?: (
    sectionId: string,
    blockId: string,
    sourceBlockId: string,
  ) => void;
  onRequestNormalizeStructure?: (blockId: string) => void;
  resolveBlockById?: (blockId: string) => BaseBlock | null;
  renderEmbeddedBlock?: (
    block: BaseBlock,
    options?: { slot?: 'left' | 'right' },
  ) => JSX.Element;
  pendingAssertionNodeId?: string | null;
  onAssertionInspect?: (
    blockId: string,
    assertionId: string,
    mode?: 'view' | 'edit',
  ) => void;
}

const BlockItem: React.FC<BlockItemProps> = ({
  block,
  sectionId,
  renderer,
  onDeleteBlock,
  focusedBlockId,
  onRequestFocus,
  onTextContextChange,
  onTextActionRegister,
  onTextBlockContentChange,
  onTextMarkAssertion,
  onAssertionInspect,
  onBlockPointerDown,
  onBlockTitleChange,
  onBlockRequestRegenerate,
  onInsightUpdate,
  onChartUpdate,
  onSpreadsheetInsertSource,
  onBlockFocusIn,
  showControls,
  onDerivedTableComputeFingerprint,
  onDerivedTableTitleChange,
  onDerivedTableSourceNavigate,
  onRequestNormalizeStructure,
  resolveBlockById,
  renderEmbeddedBlock,
  pendingAssertionNodeId,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: block.id, disabled: !showControls });
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmationStyle, setConfirmationStyle] = useState<CSSProperties | null>(null);
  const removeButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmationRef = useRef<HTMLDivElement | null>(null);
  const portalHostRef = useRef<HTMLElement | null>(null);
  const isTextBlock = block.type === 'text';
  const isSpreadsheetBlock = block.type === 'spreadsheet';
  const isDerivedTableBlock = block.type === 'derived_table';
  const isInsightBlock = block.type === 'insight';
  const insightBlock = isInsightBlock ? (block as InsightBlock) : null;
  const hasTraceability = Boolean(insightBlock?.traceabilityHandle);
  const { openLogicView, closeLogicView, activeModel } = useLogicViewSurfaceController();
  const showTitle = block.showTitle === true;
  const titlePlaceholder = DEFAULT_BLOCK_TITLES[block.type];
  const rawTitle = block.title ?? '';
  const displayTitle = rawTitle === titlePlaceholder ? '' : rawTitle;
  const normalizedTextValue = isTextBlock
    ? ((block as TextBlock).content ?? '').replace(/<[^>]+>/g, '')
    : '';
  const isNormalizeDisabled = !normalizedTextValue.trim();

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const host = document.createElement('div');
    portalHostRef.current = host;
    document.body.appendChild(host);
    return () => {
      document.body.removeChild(host);
      portalHostRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isConfirming) {
      setConfirmationStyle(null);
    }
  }, [isConfirming]);

  useEffect(() => {
    if (!isConfirming || typeof document === 'undefined') return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (confirmationRef.current?.contains(target)) return;
      if (removeButtonRef.current?.contains(target)) return;
      setIsConfirming(false);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [isConfirming]);


  const showConfirmation = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!onDeleteBlock || !removeButtonRef.current || typeof window === 'undefined') return;
    const rect = removeButtonRef.current.getBoundingClientRect();
    setConfirmationStyle({
      position: 'absolute',
      top: rect.bottom + window.scrollY + 4,
      left: rect.right + window.scrollX,
    });
    setIsConfirming(true);
  };

  const handleIntentClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!isDerivedTableBlock || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('derived-table-intent-edit', {
        detail: { blockId: block.id },
      }),
    );
  };

  const handleDerivedInspect = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!isDerivedTableBlock) return;
    if (activeModel?.kind === 'derived_table' && activeModel.blockId === block.id) {
      closeLogicView();
      return;
    }
    openLogicView({ kind: 'derived_table', blockId: block.id });
  };

  const handleInsightAction = (
    action: 'regenerate' | 'traceability',
  ) => (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!isInsightBlock || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('insight-block-action', {
        detail: { blockId: block.id, action },
      }),
    );
  };

  const wrapperClassName = `canvas-block-shell${focusedBlockId === block.id ? ' is-focused' : ''}${showTitle ? ' has-heading' : ''}`;
  return (
    <div className={wrapperClassName}>
      {showControls ? (
        <div className="canvas-block-action-rail">
          <button
            type="button"
            className="canvas-block-handle"
            {...attributes}
            {...listeners}
            aria-label="Drag block"
            data-tooltip="Reorder block"
            data-tooltip-delay="300"
          >
            <GripVertical size={18} />
          </button>
          {isSpreadsheetBlock && (
            <button
              type="button"
              className="canvas-block-import-btn"
              aria-label="Import source"
              data-tooltip="Import source"
              data-tooltip-delay="300"
              onClick={(event) => {
                event.stopPropagation();
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('spreadsheet-block-import', {
                      detail: { blockId: block.id },
                    }),
                  );
                }
              }}
            >
              <Download size={16} />
            </button>
          )}
          {isTextBlock ? (
            <button
              type="button"
              className="canvas-block-normalize-btn"
              aria-label="Normalize structure"
              disabled={isNormalizeDisabled}
              onClick={(event) => {
                event.stopPropagation();
                onRequestNormalizeStructure?.(block.id);
              }}
              data-tooltip="Normalize structure"
              data-tooltip-delay="300"
            >
              <Layers size={16} />
            </button>
          ) : null}
          {isDerivedTableBlock ? (
            <>
              <button
                type="button"
                className="canvas-block-intent-btn"
                aria-label="Edit intent"
                data-tooltip="Intent"
                data-tooltip-delay="300"
                onClick={handleIntentClick}
              >
                <Target size={16} />
              </button>
              <button
                type="button"
                className="canvas-block-intent-btn"
                aria-label="Show my work"
                data-tooltip="Show my work"
                data-tooltip-delay="300"
                onClick={handleDerivedInspect}
              >
                <Search size={16} />
              </button>
            </>
          ) : null}
          {isInsightBlock ? (
            <>
              <button
                type="button"
                className="canvas-block-intent-btn"
                aria-label="Regenerate insight"
                data-tooltip="Regenerate"
                data-tooltip-delay="300"
                onClick={handleInsightAction('regenerate')}
              >
                <RefreshCw size={16} />
              </button>
              <button
                type="button"
                className="canvas-block-intent-btn"
                aria-label="Show my work"
                data-tooltip="Show my work"
                data-tooltip-delay="300"
                onClick={handleInsightAction('traceability')}
                disabled={!hasTraceability}
              >
                <Search size={16} />
              </button>
            </>
          ) : null}
          <div className="canvas-block-delete-wrapper">
            <button
              type="button"
              ref={removeButtonRef}
              className="canvas-block-remove-btn"
              aria-label="Remove block"
              onClick={showConfirmation}
              data-tooltip="Delete block"
              data-tooltip-delay="300"
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      ) : null}
      {showTitle ? (
        <div className="canvas-block-heading">
          <input
            className="canvas-block-title-input"
            value={displayTitle}
            placeholder={titlePlaceholder}
            onChange={
              showControls
                ? (event) =>
                    onBlockTitleChange?.(sectionId, block.id, event.target.value)
                : undefined
            }
            spellCheck={false}
            readOnly={!showControls}
            aria-label={`${BLOCK_TYPE_LABELS[block.type]} title`}
          />
        </div>
      ) : null}
      <div
        ref={setNodeRef}
        style={{
          transform: CSS.Transform.toString(transform),
          transition,
        }}
        className={`canvas-block${focusedBlockId === block.id ? ' is-focused' : ''}`}
        data-block-id={block.id}
        onPointerDownCapture={() => onBlockPointerDown?.(block)}
        onFocusCapture={() => onBlockFocusIn?.(block.id)}
        onMouseDown={(e) => {
          e.stopPropagation();
          onRequestFocus(block.id);
        }}
      >
        <div className="canvas-block-content">
          {renderer(block, {
            onTextContextChange,
            onTextActionRegister,
            onTextBlockContentChange,
            onTextMarkAssertion: (payload) =>
              onTextMarkAssertion?.(block.id, payload),
            onAssertionInspect,
            onBlockRequestDelete: (blockId) => onDeleteBlock?.(sectionId, blockId),
            onBlockRequestRegenerate: (blockId, intent) =>
              onBlockRequestRegenerate?.(sectionId, blockId, intent),
            onInsightUpdate: (blockId, updates) =>
              onInsightUpdate?.(sectionId, blockId, updates),
            onChartUpdate: (blockId, updates) =>
              onChartUpdate?.(sectionId, blockId, updates),
            onSpreadsheetInsertSource: (sourceId) =>
              onSpreadsheetInsertSource?.(sectionId, block.id, sourceId) ?? null,
            onDerivedTableTitleChange: (blockId, title) =>
              onDerivedTableTitleChange?.(sectionId, blockId, title),
            onDerivedTableSourceNavigate: (blockId, sourceBlockId) =>
              onDerivedTableSourceNavigate?.(sectionId, blockId, sourceBlockId),
            onDerivedTableComputeFingerprint,
            pendingAssertionNodeId,
            resolveBlockById,
            renderEmbeddedBlock,
          })}
        </div>
      </div>
      {portalHostRef.current &&
        isConfirming &&
        confirmationStyle &&
        createPortal(
          <div
            ref={confirmationRef}
            className="canvas-block-confirmation"
            style={confirmationStyle}
            role="alert"
          >
            <span>Remove block?</span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onDeleteBlock?.(sectionId, block.id);
                setIsConfirming(false);
              }}
            >
              Yes
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setIsConfirming(false);
              }}
            >
              Cancel
            </button>
          </div>,
          portalHostRef.current,
        )}
    </div>
  );
};

interface EmbeddedBlockItemProps {
  block: BaseBlock;
  renderer: BlockRenderer;
  focusedBlockId: string | null;
  onRequestFocus: (blockId: string) => void;
  onBlockPointerDown?: (block: BaseBlock) => void;
  onBlockFocusIn?: (blockId: string) => void;
  renderOptions?: BlockRendererOptions;
}

const EmbeddedBlockItem: React.FC<EmbeddedBlockItemProps> = ({
  block,
  renderer,
  focusedBlockId,
  onRequestFocus,
  onBlockPointerDown,
  onBlockFocusIn,
  renderOptions,
}) => {
  return (
    <div
      className={`canvas-block${focusedBlockId === block.id ? ' is-focused' : ''}`}
      data-block-id={block.id}
      onPointerDownCapture={() => onBlockPointerDown?.(block)}
      onFocusCapture={() => onBlockFocusIn?.(block.id)}
      onMouseDown={(event) => {
        event.stopPropagation();
        onRequestFocus(block.id);
      }}
    >
      <div className="canvas-block-content">
        {renderer(block, renderOptions)}
      </div>
    </div>
  );
};

const collectCompoundChildren = (blocks: BaseBlock[]) => {
  const childIds = new Set<string>();
  const childrenByCompound = new Map<string, string[]>();
  blocks.forEach((block) => {
    if (block.type !== 'compound') return;
    const compound = block as CompoundBlock;
    const ids = compound.childBlockIds ?? [];
    childrenByCompound.set(compound.id, ids);
    ids.forEach((id) => childIds.add(id));
  });
  return { childIds, childrenByCompound };
};

export const CanvasSectionRenderer: React.FC<CanvasSectionRendererProps> = ({
  sections,
  onTitleChange,
  onRequestAddBlock,
  activeAddMenuLocation,
  onBlockTypeSelect,
  onBlockTitleChange,
  onDeleteBlock,
  onBlockRequestRegenerate,
  onInsightUpdate,
  onChartUpdate,
  onSpreadsheetInsertSource,
  onReorderBlock,
  onTextContextChange,
  onTextActionRegister,
  onTextBlockContentChange,
  onTextMarkAssertion,
  onAssertionInspect,
  onBlockPointerDown,
  onBlockFocus,
  onBlockFocusIn,
  onCanvasPointerDown,
  focusedBlockId,
  onDerivedTableTitleChange,
  onDerivedTableSourceNavigate,
  onDerivedTableComputeFingerprint,
  onRequestNormalizeStructure,
  variantMode = DEFAULT_AUDIENCE_VARIANT,
  onRequestAddSection,
  insightEligibility,
}) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const isLocked = useIsDocumentLocked();
  const showControls = variantMode === 'detailed' && !isLocked;
  const insightAllowed = insightEligibility !== false;
  const filterInsightBlocks = useCallback(
    (blocks: BaseBlock[]) =>
      insightAllowed ? blocks : blocks.filter((block) => block.type !== 'insight'),
    [insightAllowed],
  );
  const availableBlockTypes = useMemo(
    () =>
      insightAllowed
        ? BLOCK_TYPE_OPTIONS
        : BLOCK_TYPE_OPTIONS.filter((type) => type !== 'insight'),
    [insightAllowed],
  );
  const isExecutiveChartRenderable = useCallback(
    (block: BaseBlock, derivedTableById: Map<string, DerivedTableBlock>) => {
    if (block.type !== 'chart') return false;
    const chartBlock = block as ChartBlock;
    const sourceId = (
      chartBlock.derivedTableBlockId ??
      chartBlock.sourceTableId ??
      ''
    ).trim();
    if (!sourceId) return false;
    const derivedTable = derivedTableById.get(sourceId);
    if (!derivedTable || !derivedTable.isChartable) return false;
    const rows = derivedTable.resolvedData?.rows ?? [];
    const columns = derivedTable.resolvedData?.columns ?? [];
    return rows.length > 0 && columns.length > 0;
    },
    [],
  );

  const getDerivedTableDependencies = useCallback(
    (
      block: BaseBlock,
      derivedTableById: Map<string, DerivedTableBlock>,
      chartById: Map<string, ChartBlock>,
    ) => {
      const ids: string[] = [];
      if (block.type === 'chart') {
        const sourceId = (block.derivedTableBlockId ?? block.sourceTableId ?? '').trim();
        if (sourceId && derivedTableById.has(sourceId)) {
          ids.push(sourceId);
        }
      }
      if (block.type === 'insight') {
        const sourceBlockId = (block.sourceBlockId ?? '').trim();
        if (block.sourceType === 'derived_table' && derivedTableById.has(sourceBlockId)) {
          ids.push(sourceBlockId);
        }
        if (block.sourceType === 'chart' && chartById.has(sourceBlockId)) {
          const chartBlock = chartById.get(sourceBlockId);
          const derivedId = (chartBlock?.derivedTableBlockId ?? chartBlock?.sourceTableId ?? '').trim();
          if (derivedId && derivedTableById.has(derivedId)) {
            ids.push(derivedId);
          }
        }
        if (block.traceabilityHandle?.sourceBlockIds?.length) {
          block.traceabilityHandle.sourceBlockIds.forEach((id) => {
            if (derivedTableById.has(id)) {
              ids.push(id);
            }
          });
        }
      }
      return ids;
    },
    [],
  );

  const orderedSections = useMemo(
    () => sections.slice().sort((a, b) => a.order - b.order),
    [sections],
  );
  const projectBlocks = useCallback(
    (blocks: BaseBlock[]) => {
      const gatedBlocks = filterInsightBlocks(blocks);
      if (variantMode === 'executive') {
        return gatedBlocks.filter(
          (block) =>
            block.type === 'compound' ||
            block.type === 'insight' ||
            block.type === 'chart',
        );
      }
      if (variantMode === 'board') {
        return gatedBlocks.filter(
          (block) => block.type === 'compound' || block.type !== 'spreadsheet',
        );
      }
      return gatedBlocks;
    },
    [filterInsightBlocks, variantMode],
  );

  const renderSections = useMemo(() => {
    const projected = orderedSections.map((section) => {
      const derivedTableById = new Map<string, DerivedTableBlock>();
      const chartById = new Map<string, ChartBlock>();
      section.blocks.forEach((block) => {
        if (block.type === 'derived_table') {
          derivedTableById.set(block.id, block as DerivedTableBlock);
        }
        if (block.type === 'chart') {
          chartById.set(block.id, block as ChartBlock);
        }
      });

      const { childIds, childrenByCompound } = collectCompoundChildren(section.blocks);

      if (variantMode !== 'executive') {
        const visibleBlocks = projectBlocks(section.blocks).filter(
          (block) => !childIds.has(block.id),
        );
        return {
          section,
          blocks: visibleBlocks,
          supportingBlocks: [] as DerivedTableBlock[],
          compoundChildren: childrenByCompound,
          childIds,
        };
      }

      const executiveBlocks = filterInsightBlocks(section.blocks);
      const visibleBlocks = executiveBlocks.filter((block) => {
        if (childIds.has(block.id)) return false;
        if (block.type === 'compound') return true;
        if (block.type === 'insight') return true;
        if (block.type === 'chart') {
          return isExecutiveChartRenderable(block, derivedTableById);
        }
        return false;
      });

      const supportingIds = new Set<string>();
      visibleBlocks.forEach((block) => {
        getDerivedTableDependencies(block, derivedTableById, chartById).forEach((id) => {
          supportingIds.add(id);
        });
      });

      const supportingBlocks = Array.from(supportingIds)
        .map((id) => derivedTableById.get(id))
        .filter((block): block is DerivedTableBlock => Boolean(block));

      return {
        section,
        blocks: visibleBlocks,
        supportingBlocks,
        compoundChildren: childrenByCompound,
        childIds,
      };
    });

    if (variantMode !== 'executive') {
      return projected;
    }
    return projected.filter((entry) => entry.blocks.length > 0);
  }, [
    filterInsightBlocks,
    getDerivedTableDependencies,
    isExecutiveChartRenderable,
    orderedSections,
    projectBlocks,
    variantMode,
  ]);

  const handleDragEnd = (
    sectionId: string,
    event: DragEndEvent,
    indexById: Map<string, number>,
  ) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIndex = indexById.get(String(active.id));
    const toIndex = indexById.get(String(over.id));
    if (typeof fromIndex !== 'number' || typeof toIndex !== 'number') return;
    onReorderBlock?.(sectionId, fromIndex, toIndex);
  };

  const handleBlockFocus = useCallback((blockId: string) => {
    onBlockFocus?.(blockId);
  }, [onBlockFocus]);

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (canvasRef.current?.contains(target) && target.closest('.canvas-block')) return;
    if (target.closest('.canvas-block-inserter')) return;
    if (target.closest('.canvas-add-menu')) return;
    if (target.closest('.canvas-section-add-section-button')) return;
    onCanvasPointerDown?.();
  };

  const renderBlockTypeMenu = (sectionId: string) => (
    <div className="canvas-add-menu" role="menu">
      {availableBlockTypes.map((type) => (
        <button
          key={type}
          type="button"
          className="canvas-add-menu-btn"
          onClick={() => onBlockTypeSelect?.(sectionId, type)}
          role="menuitem"
        >
          <span className="canvas-add-menu-icon" aria-hidden="true">
            {BLOCK_TYPE_ICONS[type]}
          </span>
          <span className="canvas-add-menu-label">{BLOCK_TYPE_LABELS[type]}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={canvasRef}
      className={`canvas-section-list${focusedBlockId ? ' has-focus' : ''}`}
      onPointerDown={handleCanvasPointerDown}
    >
      {renderSections.map(({ section, blocks, supportingBlocks, compoundChildren, childIds }, sectionIndex) => {
          const blockLookup = new Map(
            section.blocks.map((block) => [block.id, block]),
          );
          const resolveBlockById = (blockId: string) =>
            blockLookup.get(blockId) ?? null;
          const blockIndexById = new Map(
            section.blocks.map((block, index) => [block.id, index]),
          );
          const insertIndexByBlockId = new Map<string, number>();
          section.blocks.forEach((block) => {
            const baseIndex = blockIndexById.get(block.id);
            if (typeof baseIndex !== 'number') return;
            if (block.type !== 'compound') {
              if (!childIds.has(block.id)) {
                insertIndexByBlockId.set(block.id, baseIndex + 1);
              }
              return;
            }
            const childList = compoundChildren.get(block.id) ?? [];
            const childIndices = childList
              .map((id) => blockIndexById.get(id))
              .filter((value): value is number => typeof value === 'number');
            const endIndex =
              childIndices.length > 0
                ? Math.max(baseIndex, ...childIndices)
                : baseIndex;
            insertIndexByBlockId.set(block.id, endIndex + 1);
          });

          const renderEmbeddedBlock = (
            embeddedBlock: BaseBlock,
            options?: { slot?: 'left' | 'right' },
          ) => {
            const renderer = getBlockRenderer(embeddedBlock.type);
            const isFocused = focusedBlockId === embeddedBlock.id;
            return (
              <div
                className={`qs-block-shell qs-compound-child ${isFocused ? 'is-focused' : ''}`}
                data-block-id={embeddedBlock.id}
                data-block-type={embeddedBlock.type}
                data-slot={options?.slot ?? ''}
              >
                <EmbeddedBlockItem
                  block={embeddedBlock}
                  renderer={renderer}
                  focusedBlockId={focusedBlockId}
                  onRequestFocus={handleBlockFocus}
                  onBlockPointerDown={onBlockPointerDown}
                  onBlockFocusIn={onBlockFocusIn}
                  renderOptions={{
                    onTextContextChange,
                    onTextActionRegister,
                    onTextBlockContentChange,
                    onTextMarkAssertion: (payload) =>
                      onTextMarkAssertion?.(embeddedBlock.id, payload),
                    onAssertionInspect,
                    onBlockRequestRegenerate: (blockId, intent) =>
                      onBlockRequestRegenerate?.(section.id, blockId, intent),
                    onInsightUpdate: (blockId, updates) =>
                      onInsightUpdate?.(section.id, blockId, updates),
                    onChartUpdate: (blockId, updates) =>
                      onChartUpdate?.(section.id, blockId, updates),
                    onSpreadsheetInsertSource: (sourceId) =>
                      onSpreadsheetInsertSource?.(
                        section.id,
                        embeddedBlock.id,
                        sourceId,
                      ) ?? null,
                    onDerivedTableTitleChange: (blockId, title) =>
                      onDerivedTableTitleChange?.(section.id, blockId, title),
                    onDerivedTableSourceNavigate: (blockId, sourceBlockId) =>
                      onDerivedTableSourceNavigate?.(section.id, blockId, sourceBlockId),
                    onDerivedTableComputeFingerprint,
                    pendingAssertionNodeId,
                  }}
                />
              </div>
            );
          };

          return (
            <section key={section.id} className="canvas-section">
              <input
                className="canvas-section-title-input"
                value={section.title}
                onChange={
                  showControls
                    ? (event) => onTitleChange?.(section.id, event.target.value)
                    : undefined
                }
                aria-label={`Section title ${section.title}`}
                spellCheck={false}
                readOnly={!showControls}
              />

                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCorners}
                  onDragEnd={(event) => handleDragEnd(section.id, event, blockIndexById)}
                >
                <SortableContext
                  items={blocks.map((block) => block.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="canvas-section-block-list">
                    {showControls && blocks.length === 0 ? (
                      <div
                        className={`canvas-block-inserter canvas-block-inserter--empty${
                          activeAddMenuLocation?.sectionId === section.id &&
                          activeAddMenuLocation?.index === 0
                            ? ' is-active'
                            : ''
                        }`}
                      >
                        <div className="canvas-block-inserter-line" />
                        <button
                          type="button"
                          className="canvas-block-inserter-trigger"
                          aria-label="Add block"
                          onClick={(event) => {
                            event.stopPropagation();
                            onRequestAddBlock?.(section.id, 0);
                          }}
                        >
                          <span className="canvas-block-inserter-dot" aria-hidden="true" />
                        </button>
                        {activeAddMenuLocation?.sectionId === section.id &&
                        activeAddMenuLocation?.index === 0
                          ? renderBlockTypeMenu(section.id)
                          : null}
                      </div>
                    ) : null}
                    {blocks.map((block, index) => {
                      const renderer = getBlockRenderer(block.type);
                      const compoundChildIds = compoundChildren.get(block.id) ?? [];
                      const isFocused =
                        focusedBlockId === block.id ||
                        (focusedBlockId ? compoundChildIds.includes(focusedBlockId) : false);
                      const insertIndex =
                        insertIndexByBlockId.get(block.id) ?? section.blocks.length;
                      const isAddMenuActive =
                        activeAddMenuLocation?.sectionId === section.id &&
                        activeAddMenuLocation?.index === insertIndex;
                      const isTerminal = index === blocks.length - 1;
                      return (
                        <div
                          key={block.id}
                          className={`qs-block-shell ${isFocused ? 'is-focused' : 'is-unfocused'}`}
                          data-block-id={block.id}
                          data-block-type={block.type}
                          data-focused={isFocused ? 'true' : 'false'}
                        >
                          <BlockItem
                            block={block}
                            sectionId={section.id}
                            renderer={renderer}
                            onDeleteBlock={onDeleteBlock}
                            onBlockRequestRegenerate={onBlockRequestRegenerate}
                            onInsightUpdate={onInsightUpdate}
                            onChartUpdate={onChartUpdate}
                            onSpreadsheetInsertSource={onSpreadsheetInsertSource}
                            focusedBlockId={focusedBlockId}
                            onRequestFocus={handleBlockFocus}
                            onTextContextChange={onTextContextChange}
                            onTextActionRegister={onTextActionRegister}
                            onTextBlockContentChange={onTextBlockContentChange}
                            onTextMarkAssertion={onTextMarkAssertion}
                            onAssertionInspect={onAssertionInspect}
                            onBlockPointerDown={onBlockPointerDown}
                            onBlockTitleChange={onBlockTitleChange}
                            onBlockFocusIn={onBlockFocusIn}
                            showControls={showControls}
                            onDerivedTableComputeFingerprint={onDerivedTableComputeFingerprint}
                            onDerivedTableTitleChange={onDerivedTableTitleChange}
                            onDerivedTableSourceNavigate={onDerivedTableSourceNavigate}
                            onRequestNormalizeStructure={onRequestNormalizeStructure}
                            resolveBlockById={resolveBlockById}
                            renderEmbeddedBlock={renderEmbeddedBlock}
                          />
                          {showControls ? (
                            <div
                              className={`canvas-block-inserter${
                                isAddMenuActive ? ' is-active' : ''
                              }${isTerminal ? ' is-terminal' : ''}`}
                            >
                              <div className="canvas-block-inserter-line" />
                              <button
                                type="button"
                                className="canvas-block-inserter-trigger"
                                aria-label="Add block"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onRequestAddBlock?.(section.id, insertIndex);
                                }}
                              >
                                <span className="canvas-block-inserter-dot" aria-hidden="true" />
                              </button>
                              {isAddMenuActive ? renderBlockTypeMenu(section.id) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>

              {variantMode === 'executive' && supportingBlocks.length > 0 ? (
                <div className="canvas-executive-supporting" aria-hidden="true">
                  {supportingBlocks.map((block) => {
                    const renderer = getBlockRenderer(block.type);
                    return (
                      <div key={block.id} className="canvas-executive-supporting-block">
                        {renderer(block, {
                          onTextContextChange,
                          onTextActionRegister,
                          onTextBlockContentChange,
                          onAssertionInspect,
                          onBlockRequestDelete: (blockId) => onDeleteBlock?.(section.id, blockId),
                          onBlockRequestRegenerate: (blockId, intent) =>
                            onBlockRequestRegenerate?.(section.id, blockId, intent),
                          onInsightUpdate: (blockId, updates) =>
                            onInsightUpdate?.(section.id, blockId, updates),
                          onChartUpdate: (blockId, updates) =>
                            onChartUpdate?.(section.id, blockId, updates),
                          onDerivedTableTitleChange: (blockId, title) =>
                            onDerivedTableTitleChange?.(section.id, blockId, title),
                          onDerivedTableSourceNavigate: (blockId, sourceBlockId) =>
                            onDerivedTableSourceNavigate?.(
                              section.id,
                              blockId,
                              sourceBlockId,
                            ),
                          onDerivedTableComputeFingerprint: onDerivedTableComputeFingerprint,
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {showControls ? (
                <div className="canvas-section-boundary">
                  <div className="canvas-section-divider-row">
                    <span
                      className="canvas-section-divider-segment canvas-section-divider-segment--leading"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      className="canvas-section-add-section-button"
                      onClick={() => onRequestAddSection?.(sectionIndex + 1)}
                    >
                      <span className="canvas-section-add-label canvas-section-add-label--quiet">
                        Section
                      </span>
                      <span className="canvas-section-add-label canvas-section-add-label--loud">
                        New section
                      </span>
                    </button>
                    <span
                      className="canvas-section-divider-segment canvas-section-divider-segment--trailing"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
    </div>
  );
};
