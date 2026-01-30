import type { TextActionHandler } from '../ai/previewTypes';
import type { TextContext, AssertionSelectionPayload } from './textContext';
import type { HeadingLevel, ListSegment } from '../utils/textStructureNormalizer';

export type BlockType =
  | 'spreadsheet'
  | 'text'
  | 'chart'
  | 'derived_table'
  | 'insight'
  | 'compound';

export const DEFAULT_DERIVED_TABLE_INTENT =
  'Summarize the selected data into a clean table.';

export const DEFAULT_BLOCK_TITLES: Record<BlockType, string> = {
  text: 'Untitled Text',
  spreadsheet: 'Untitled Spreadsheet',
  chart: 'Untitled Chart',
  derived_table: 'Untitled Derived table',
  insight: 'Untitled Insight',
  compound: 'Untitled Comparison / Layout',
};

export interface BaseBlock {
  id: string;
  type: BlockType;
  title?: string;
  showTitle?: boolean;
}

export interface SpreadsheetViewBlock extends BaseBlock {
  type: 'spreadsheet';
  tableId: string;
}

export interface TextBlock extends BaseBlock {
  type: 'text';
  content: string;
  assertionIds?: string[];
  normalizationReceipts?: TextNormalizationReceipt[];
}

export type StructureProposalDecision = 'accept' | 'reject' | 'downgrade';

export interface TextNormalizationReceipt {
  id: string;
  timestamp: number;
  userId: string;
  blockId: string;
  action: 'Structure normalization (user-approved)';
  proposalDecision: StructureProposalDecision;
  headingDepth?: HeadingLevel;
  rulesApplied: string[];
  headingApplications: Array<{
    lineIndex: number;
    level: HeadingLevel;
    text: string;
  }>;
  listSegments: ListSegment[];
  hashBefore: string;
  hashAfter: string;
}

export interface ChartBlock extends BaseBlock {
  type: 'chart';
  sourceTableId: string;
  derivedTableBlockId?: string;
  derivedTableVersion?: string;
  derivedTableUpdatedAt?: string;
  chartType?: 'bar' | 'line' | 'pie';
}

export type DerivedTableSourceType = 'spreadsheet' | 'source';

export interface DerivedTableSource {
  sourceId?: string;
  blockId?: string;
  schemaVersionId?: string;
  label: string;
  type: DerivedTableSourceType;
}

export type DerivedFilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export interface DerivedFilter {
  column: string;
  operator: DerivedFilterOperator;
  value?: string;
}

export type DerivedAggregationOp = 'sum' | 'avg' | 'min' | 'max' | 'count';

export interface DerivedAggregation {
  column: string;
  op: DerivedAggregationOp;
  alias?: string;
}

export interface DerivedSort {
  column: string;
  direction: 'asc' | 'desc';
}

export interface DerivedTableLogic {
  selectedColumns: string[];
  selectedColumnIds?: string[];
  filters: DerivedFilter[];
  groupBy: string[];
  aggregations: DerivedAggregation[];
  renames: Record<string, string>;
  sortBy: DerivedSort[];
}

export interface DerivedTableSchemaColumn {
  name: string;
  type: string;
  unit?: string;
  sourceColumn?: string;
}

export interface DerivedTableBlock extends BaseBlock {
  type: 'derived_table';
  title: string;
  sources: DerivedTableSource[];
  logic: DerivedTableLogic;
  schema: DerivedTableSchemaColumn[];
  sourceTableId?: string;
  sourceBlockId?: string;
  sourceRange?: string;
  originalIntent: string;
  lastRegeneratedIntent: string;
  sourceId?: string;
  schemaVersionId?: string;
  sourceSchemaFingerprintAtCreation?: string | null;
  sourceHeaderFingerprintAtCreation?: string | null;
  generatedAt: string;
  isChartable: boolean;
  chartReason?: string;
  chartSpec?: {
    categoryKey: string;
    metricKey: string;
    metricKeys?: string[];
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
  staleReason?: string;
  statusMessage?: string;
}

export interface InsightBlock extends BaseBlock {
  type: 'insight';
  sourceBlockId: string;
  sourceType?: 'derived_table' | 'chart' | null;
  manualTitle?: string;
  manualParagraphs?: string[];
  traceabilityHandle?: TraceabilityHandle;
}

export type CompoundLayoutType = 'two_chart' | 'table_chart' | 'kpi_pair';

export interface CompoundBlock extends BaseBlock {
  type: 'compound';
  layout: CompoundLayoutType;
  childBlockIds: string[];
}

export type TraceabilityHandle = {
  sourceBlockIds: string[];
  metricName: string;
  aggregation: string;
  timeWindow: string;
};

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
  onRequestNormalizeStructure?: (blockId: string) => void;
  onBlockRequestRegenerate?: (blockId: string, intent?: string) => void;
  onInsightUpdate?: (
    blockId: string,
    updates: Partial<InsightBlock> | ((block: InsightBlock) => InsightBlock),
  ) => void;
  onChartUpdate?: (
    blockId: string,
    updates: Partial<ChartBlock> | ((block: ChartBlock) => ChartBlock),
  ) => void;
  onSpreadsheetInsertSource?: (sourceId: string) => string | null;
  onDerivedTableTitleChange?: (blockId: string, title: string) => void;
  onDerivedTableSourceNavigate?: (
    blockId: string,
    sourceBlockId: string,
  ) => boolean;
  onDerivedTableComputeFingerprint?: (blockId: string | null) => string | null;
  onTextMarkAssertion?: (
    blockId: string,
    payload: AssertionSelectionPayload,
  ) => void;
  onAssertionInspect?: (
    blockId: string,
    assertionId: string,
    mode?: 'view' | 'edit',
  ) => void;
  pendingAssertionNodeId?: string | null;
  resolveBlockById?: (blockId: string) => BaseBlock | null;
  renderEmbeddedBlock?: (
    block: BaseBlock,
    options?: { slot?: 'left' | 'right' },
  ) => JSX.Element;
};

export type BlockRenderer = (block: BaseBlock, options?: BlockRendererOptions) => JSX.Element;
