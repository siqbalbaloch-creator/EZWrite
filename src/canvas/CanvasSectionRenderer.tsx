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
import { blockRegistry, getBlockRenderer } from './blockRegistry';
import type {
  BlockRenderer,
  BlockType,
  BaseBlock,
  CanvasSection,
  ChartBlock,
  DerivedTableBlock,
  InsightBlock,
  TextBlock,
} from './blockTypes';
import {
  DEFAULT_AUDIENCE_VARIANT,
  type AudienceVariant,
} from './audienceVariants';
import { TextContext } from './textContext';
import { TextActionHandler } from '../ai/previewTypes';
import { GripVertical, Trash2, Layers, Download } from 'lucide-react';
const BLOCK_TYPE_OPTIONS: BlockType[] = [
  'text',
  'spreadsheet',
  'chart',
  'derived_table',
  'insight',
];

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  text: 'Text',
  spreadsheet: 'Spreadsheet',
  chart: 'Chart',
  derived_table: 'Derived table',
  insight: 'Insight',
};

interface CanvasSectionRendererProps {
  sections: CanvasSection[];
  onTitleChange?: (sectionId: string, title: string) => void;
  onRequestAddBlock?: (sectionId: string) => void;
  activeAddMenuSectionId?: string | null;
  onBlockTypeSelect?: (sectionId: string, type: BlockType) => void;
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
    payload: { nodeId: string },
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
  onBlockPointerDown,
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
  const portalHostRef = useRef<HTMLElement | null>(null);
  const isTextBlock = block.type === 'text';
  const isSpreadsheetBlock = block.type === 'spreadsheet';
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

  const wrapperClassName = `canvas-block-shell${focusedBlockId === block.id ? ' is-focused' : ''}`;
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
        onMouseLeave={() => setIsConfirming(false)}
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
            onTextStructureNormalized: (normalizedHtml, receipt) =>
              onTextStructureNormalized?.(block.id, normalizedHtml, receipt),
            onTextMarkAssertion: (payload) =>
              onTextMarkAssertion?.(block.id, payload),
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
          })}
        </div>
      </div>
      {portalHostRef.current &&
        isConfirming &&
        confirmationStyle &&
        createPortal(
          <div className="canvas-block-confirmation" style={confirmationStyle} role="alert">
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

export const CanvasSectionRenderer: React.FC<CanvasSectionRendererProps> = ({
  sections,
  onTitleChange,
  onRequestAddBlock,
  activeAddMenuSectionId,
  onBlockTypeSelect,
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
}) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const showControls = variantMode === 'detailed';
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
      if (variantMode === 'executive') {
        return blocks.filter((block) => block.type === 'insight' || block.type === 'chart');
      }
      if (variantMode === 'board') {
        return blocks.filter((block) => block.type !== 'spreadsheet');
      }
      return blocks;
    },
    [variantMode],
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

      if (variantMode !== 'executive') {
        return {
          section,
          blocks: projectBlocks(section.blocks),
          supportingBlocks: [] as DerivedTableBlock[],
        };
      }

      const visibleBlocks = section.blocks.filter((block) => {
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
      };
    });

    if (variantMode !== 'executive') {
      return projected;
    }
    return projected.filter((entry) => entry.blocks.length > 0);
  }, [
    getDerivedTableDependencies,
    isExecutiveChartRenderable,
    orderedSections,
    projectBlocks,
    variantMode,
  ]);

  const handleDragEnd = (sectionId: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const section = sections.find((sec) => sec.id === sectionId);
    if (!section) return;
    const fromIndex = section.blocks.findIndex((block) => block.id === active.id);
    const toIndex = section.blocks.findIndex((block) => block.id === over.id);
    if (fromIndex === -1 || toIndex === -1) return;
    onReorderBlock?.(sectionId, fromIndex, toIndex);
  };

  const handleBlockFocus = useCallback((blockId: string) => {
    onBlockFocus?.(blockId);
  }, [onBlockFocus]);

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (canvasRef.current?.contains(target) && target.closest('.canvas-block')) return;
    onCanvasPointerDown?.();
  };

  return (
    <div
      ref={canvasRef}
      className={`canvas-section-list${focusedBlockId ? ' has-focus' : ''}`}
      onPointerDown={handleCanvasPointerDown}
    >
      {renderSections.map(({ section, blocks, supportingBlocks }) => {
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
              onDragEnd={(event) => handleDragEnd(section.id, event)}
            >
              <SortableContext
                items={blocks.map((block) => block.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="canvas-section-block-list">
                  {blocks.map((block) => {
                    const renderer = getBlockRenderer(block.type);
                    const isFocused = focusedBlockId === block.id;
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
                  onBlockPointerDown={onBlockPointerDown}
                  onBlockFocusIn={onBlockFocusIn}
                  showControls={showControls}
                  onDerivedTableComputeFingerprint={onDerivedTableComputeFingerprint}
                  onDerivedTableTitleChange={onDerivedTableTitleChange}
                  onDerivedTableSourceNavigate={onDerivedTableSourceNavigate}
                  onRequestNormalizeStructure={onRequestNormalizeStructure}
                />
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
              <div className="canvas-section-add-blocks">
                <button
                  type="button"
                  className="canvas-section-add-block-button"
                  onClick={() => onRequestAddBlock?.(section.id)}
                >
                  + Add block
                </button>
                {activeAddMenuSectionId === section.id ? (
                  <div className="canvas-add-menu">
                    {BLOCK_TYPE_OPTIONS.map((type) => (
                      <button
                        key={type}
                        type="button"
                        className="canvas-add-menu-btn"
                        onClick={() => onBlockTypeSelect?.(section.id, type)}
                      >
                        {BLOCK_TYPE_LABELS[type]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        );
        })}
    </div>
  );
};
