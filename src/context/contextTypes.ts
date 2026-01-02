import type { BlockType } from '../canvas/blockRegistry';

export type FocusedBlockType = BlockType | 'derived' | null;

export interface SpreadsheetContext {
  hasSelection: boolean;
  selectedCellCount: number;
  selectedRowCount: number;
  selectedColumnCount: number;
  isSingleCell: boolean;
  isRange: boolean;
}

export interface DocumentContext {
  tableCount: number;
  chartCount: number;
  outdatedBlockCount: number;
}

export interface ContextAnalyzerResult {
  activeBlockId: string | null;
  activeBlockType: FocusedBlockType;
  spreadsheetContext?: SpreadsheetContext;
  documentContext: DocumentContext;
}
