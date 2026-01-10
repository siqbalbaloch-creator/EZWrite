import type { TextActionHandler } from '../ai/previewTypes';
import type { TextContext } from './textContext';

export const DEFAULT_DERIVED_TABLE_INTENT =
  'Summarize the selected data into a clean table.';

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
  derivedTableBlockId?: string;
  derivedTableVersion?: string;
  derivedTableUpdatedAt?: string;
  chartType?: 'bar' | 'line' | 'pie';
}

export interface DerivedTableBlock extends BaseBlock {
  type: 'derived_table';
  sourceTableId: string;
  sourceBlockId: string;
  sourceRange: string;
  originalIntent: string;
  lastRegeneratedIntent: string;
  generatedAt: string;
  isChartable: boolean;
  chartReason?: string;
  chartSpec?: {
    categoryKey: string;
    metricKey: string;
  };
  resolvedData: {
    columns: string[];
    rows: Array<Array<string | number | boolean | null>>;
  };
  columns: string[];
  rows: string[][];
  summaryRowMeta?: Array<{
    emphasized?: boolean;
  }>;
  hasData: boolean;
  isStale?: boolean;
}

export interface InsightBlock extends BaseBlock {
  type: 'insight';
  sourceBlockId: string;
  sourceType?: 'derived_table' | 'chart' | null;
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

export type BlockRendererOptions = {
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  onTextBlockContentChange?: (blockId: string, content: string) => void;
  onBlockRequestDelete?: (blockId: string) => void;
  onBlockRequestRegenerate?: (blockId: string, intent?: string) => void;
  onInsightUpdate?: (
    blockId: string,
    updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
  ) => void;
  onChartUpdate?: (
    blockId: string,
    updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
  ) => void;
};

export type BlockRenderer = (block: BaseBlock, options?: BlockRendererOptions) => JSX.Element;
