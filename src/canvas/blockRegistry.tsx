import React from 'react';
import { SpreadsheetBlock } from './SpreadsheetBlock';
import { EditorSurface } from '../editor/EditorSurface';
import { TextActionHandler } from '../ai/previewTypes';
import { TextContext } from './textContext';

export type BlockType = 'spreadsheet' | 'text' | 'chart' | 'derived_table' | 'insight';

export interface BaseBlock {
  id: string;
  type: BlockType;
}

export interface SpreadsheetViewBlock extends BaseBlock {
  type: 'spreadsheet';
  tableId: string;
}

export interface TextBlock extends BaseBlock {
  type: 'text';
  content: string;
}

export interface ChartBlock extends BaseBlock {
  type: 'chart';
  sourceTableId: string;
}

export interface DerivedTableBlock extends BaseBlock {
  type: 'derived_table';
  sourceTableId: string;
}

export interface InsightBlock extends BaseBlock {
  type: 'insight';
  sourceBlockId: string;
}

export interface CanvasSection {
  id: string;
  title: string;
  order: number;
  blocks: BaseBlock[];
}

export interface CanvasState {
  sections: CanvasSection[];
}

export type BlockRenderer = (
  block: BaseBlock,
  options?: {
    onTextContextChange?: (context: TextContext | null) => void;
    onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  },
) => JSX.Element;

const PlaceholderLayout: React.FC<{ children: React.ReactNode; label: string }> = ({
  children,
  label,
}) => (
  <div className="canvas-block-placeholder">
    <div className="canvas-block-placeholder-label">{label}</div>
    <div className="canvas-block-placeholder-body">{children}</div>
  </div>
);

const renderTextBlock: BlockRenderer = (block, options) => (
  <EditorSurface
    blockId={block.id}
    onTextContextChange={options?.onTextContextChange}
    onTextActionRegister={options?.onTextActionRegister}
  />
);

const renderChartBlock = (block: BaseBlock) => {
  const chartBlock = block as ChartBlock;
  const source = chartBlock.sourceTableId || 'unassigned';
  return (
    <PlaceholderLayout label="Chart">
      <p>Chart placeholder (source: {source})</p>
    </PlaceholderLayout>
  );
};

const renderDerivedTableBlock = (block: BaseBlock) => {
  const derived = block as DerivedTableBlock;
  const source = derived.sourceTableId || 'pending';
  return (
    <PlaceholderLayout label="Derived table">
      <p>Derived layout placeholder for {source}</p>
    </PlaceholderLayout>
  );
};

const renderInsightBlock = (block: BaseBlock) => {
  const insight = block as InsightBlock;
  return (
    <PlaceholderLayout label="Insight">
      <p>Insight derived from {insight.sourceBlockId || 'unknown source'}</p>
    </PlaceholderLayout>
  );
};

const renderUnknownBlock = (block: BaseBlock) => (
  <PlaceholderLayout label="Unknown block">
    <p>Unknown content type: {block.type}</p>
  </PlaceholderLayout>
);

export const blockRegistry: Record<BlockType, BlockRenderer> = {
  spreadsheet: (block) => {
    const spreadsheetBlock = block as SpreadsheetViewBlock;
    return (
      <SpreadsheetBlock
        tableId={spreadsheetBlock.tableId}
        embedId={spreadsheetBlock.id}
      />
    );
  },
  text: renderTextBlock,
  chart: renderChartBlock,
  derived_table: renderDerivedTableBlock,
  insight: renderInsightBlock,
};

export const getBlockRenderer = (type: BlockType): BlockRenderer => {
  return blockRegistry[type] ?? renderUnknownBlock;
};
