import React, { useEffect, useMemo } from 'react';
import { ChartBlockView } from './ChartBlock';
import { SpreadsheetBlock } from './SpreadsheetBlock';
import { EditorSurface } from '../editor/EditorSurface';
import { DerivedTableBlockView } from './DerivedTableBlock';
import { InsightBlockContainer } from './InsightBlockContainer';
import { CompoundBlockView } from './CompoundBlock';
import {
  registerDerivedTableBlock,
  unregisterDerivedTableBlock,
} from './derivedTableRegistry';
import {
  BaseBlock,
  BlockRenderer,
  BlockRendererOptions,
  BlockType,
  ChartBlock,
  CompoundBlock,
  DerivedTableBlock,
  InsightBlock,
  SpreadsheetViewBlock,
  TextBlock,
} from './blockTypes';
import { useIsDocumentLocked } from '../lockState';
import { useAssertionStore } from '../stores/assertionStore';

const PlaceholderLayout: React.FC<{ children: React.ReactNode; label: string }> = ({
  children,
  label,
}) => (
  <div className="canvas-block-placeholder">
    <div className="canvas-block-placeholder-label">{label}</div>
    <div className="canvas-block-placeholder-body">{children}</div>
  </div>
);

const renderTextBlock: BlockRenderer = (block, options) => {
  const textBlock = block as TextBlock;
  const isLocked = useIsDocumentLocked();
  const assertionList = useAssertionStore((state) => state.assertions);
  const assertions = useMemo(
    () => assertionList.filter((item) => item.textBlockId === textBlock.id),
    [assertionList, textBlock.id],
  );
  return (
    <EditorSurface
      blockId={textBlock.id}
      content={textBlock.content ?? ''}
      isLocked={isLocked}
      onContentChange={(html) =>
        options?.onTextBlockContentChange?.(textBlock.id, html)
      }
      onTextContextChange={options?.onTextContextChange}
      onTextActionRegister={options?.onTextActionRegister}
      assertions={assertions}
      onMarkAssertion={(payload) =>
        options?.onTextMarkAssertion?.(textBlock.id, payload)
      }
      onInspectAssertion={options?.onAssertionInspect}
      pendingAssertionNodeId={options?.pendingAssertionNodeId ?? null}
    />
  );
};

const renderChartBlock = (block: BaseBlock, options?: BlockRendererOptions) => {
  const chartBlock = block as ChartBlock;
  return (
    <ChartBlockView
      block={chartBlock}
      onRequestUpdate={
        options?.onChartUpdate
          ? (updates) => options.onChartUpdate?.(chartBlock.id, updates)
          : undefined
      }
    />
  );
};

const DerivedTableRegistryBridge: React.FC<{
  block: DerivedTableBlock;
  children: React.ReactNode;
}> = ({ block, children }) => {
  useEffect(() => {
    registerDerivedTableBlock(block);
    return () => {
      unregisterDerivedTableBlock(block.id);
    };
  }, [block.id]);

  useEffect(() => {
    registerDerivedTableBlock(block);
  }, [block]);

  return <>{children}</>;
};

const renderDerivedTableBlock = (block: BaseBlock, options?: BlockRendererOptions) => {
  const derived = block as DerivedTableBlock;
  return (
    <DerivedTableRegistryBridge block={derived}>
        <DerivedTableBlockView
          block={derived}
          onRequestDelete={() => options?.onBlockRequestDelete?.(derived.id)}
          onRequestRegenerate={(intent) =>
            options?.onBlockRequestRegenerate?.(derived.id, intent)
          }
          onRequestTitleChange={(title) =>
            options?.onDerivedTableTitleChange?.(derived.id, title)
          }
          onNavigateToSource={(sourceBlockId) =>
            options?.onDerivedTableSourceNavigate?.(derived.id, sourceBlockId)
          }
          computeFingerprintForBlock={options?.onDerivedTableComputeFingerprint}
        />
      </DerivedTableRegistryBridge>
  );
};

const renderInsightBlock = (block: BaseBlock, options?: BlockRendererOptions) => {
  const insight = block as InsightBlock;
  return (
    <InsightBlockContainer
      block={insight}
      onRequestDelete={
        options?.onBlockRequestDelete
          ? () => options.onBlockRequestDelete?.(insight.id)
          : undefined
      }
      onRequestUpdate={
        options?.onInsightUpdate
          ? (updates) => options.onInsightUpdate?.(insight.id, updates)
          : undefined
      }
    />
  );
};

const renderCompoundBlock = (block: BaseBlock, options?: BlockRendererOptions) => {
  const compound = block as CompoundBlock;
  return (
    <CompoundBlockView
      block={compound}
      resolveBlockById={options?.resolveBlockById}
      renderEmbeddedBlock={options?.renderEmbeddedBlock}
    />
  );
};

const renderUnknownBlock = (block: BaseBlock) => (
  <PlaceholderLayout label="Unknown block">
    <p>Unknown content type: {block.type}</p>
  </PlaceholderLayout>
);

export const blockRegistry: Record<BlockType, BlockRenderer> = {
  spreadsheet: (block, options) => {
    const spreadsheetBlock = block as SpreadsheetViewBlock;
    return (
      <SpreadsheetBlock
        tableId={spreadsheetBlock.tableId}
        embedId={spreadsheetBlock.id}
        onInsertSource={options?.onSpreadsheetInsertSource}
      />
    );
  },
  text: renderTextBlock,
  chart: renderChartBlock,
  derived_table: renderDerivedTableBlock,
  insight: renderInsightBlock,
  compound: renderCompoundBlock,
};

export const getBlockRenderer = (type: BlockType): BlockRenderer => {
  return blockRegistry[type] ?? renderUnknownBlock;
};
