// models/dataStore.ts - Central Data Repository for EZWrite

/**
 * DATA-CENTRIC ARCHITECTURE
 * 
 * This is the single source of truth for all data in a project.
 * Spreadsheets, Reports, and Presentations all reference this central store.
 * 
 * Key Concepts:
 * - Dataset → Tables → Columns → Rows
 * - Metrics reference tables/columns by name (no A1 cells)
 * - Dashboards/Reports/Slides reference data by ID (never copy)
 * - Dependencies track what uses what (for sync detection)
 */

// ===== TYPES =====

export type CellValue = string | number | boolean | null;

export interface Cell {
  value: CellValue;
  formula?: string; // e.g., "=SUM(A1:A5)"
  format?: {
    bold?: boolean;
    italic?: boolean;
    color?: string;
    backgroundColor?: string;
    alignment?: 'left' | 'center' | 'right';
  };
}

export interface TableData {
  id: string; // e.g., "table_1"
  name: string; // e.g., "CLO Achievement Scores"
  datasetId?: string;
  rows: number;
  cols: number;
  cells: { [key: string]: Cell }; // e.g., { "A1": { value: "Student" }, "B1": { value: 85 } }
  headers?: string[]; // Optional column headers (legacy)
  columns?: ColumnSchema[]; // Preferred column schema (no A1 references)
  rowData?: RowData[]; // Preferred row data (object-per-row)
  createdAt: Date;
  updatedAt: Date;
  version: number; // Increment on each change for dependency tracking
}

export type ColumnType = 'string' | 'number' | 'boolean' | 'date' | 'datetime' | 'currency' | 'category' | 'json';

export interface ColumnSchema {
  id: string; // column-level ID (stable, name can change)
  name: string; // display name (e.g., "Revenue")
  type: ColumnType;
  description?: string;
  format?: string;
  isMetric?: boolean;
  required?: boolean;
  unique?: boolean;
}

export interface RowData {
  id: string;
  values: Record<string, CellValue>; // key: columnId
}

export type ChartType = 'bar' | 'line' | 'pie' | 'scatter' | 'area';

export interface ChartData {
  id: string; // e.g., "chart_1"
  name: string; // e.g., "CLO Performance Chart"
  type: ChartType;
  sourceTableId: string; // Reference to TableData.id
  dataRange: string; // e.g., "A1:B10"
  config: {
    title?: string;
    xAxisLabel?: string;
    yAxisLabel?: string;
    colors?: string[];
    legend?: boolean;
    grid?: boolean;
    trendline?: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
  sourceVersion: number; // Version of source table when chart was last updated
}

export interface Variable {
  id: string; // e.g., "var_semester"
  name: string; // e.g., "Current Semester"
  value: CellValue;
  type: 'string' | 'number' | 'boolean';
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Dataset {
  id: string;
  name: string;
  description?: string;
  tableIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type MetricAggregation = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct' | 'median' | 'custom';

export interface Metric {
  id: string;
  name: string;
  description?: string;
  tableId: string;
  column?: string; // column name (human readable)
  columnId?: string; // stable column id
  aggregation: MetricAggregation;
  expression?: string; // optional expression using column names (no A1)
  lastValue?: CellValue;
  updatedAt: Date;
  createdAt: Date;
}

export type WidgetType = 'table' | 'chart' | 'metric' | 'text' | 'number';

export interface DashboardWidget {
  id: string;
  type: WidgetType;
  title?: string;
  source: {
    tableId?: string;
    chartId?: string;
    metricId?: string;
  };
  layout?: {
    x?: number;
    y?: number;
    w?: number;
    h?: number;
  };
  config?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface DashboardView {
  id: string;
  name: string;
  widgetIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type BlockType = 'table' | 'chart' | 'metric' | 'widget' | 'text';

export interface ReportBlock {
  id: string;
  type: BlockType;
  sourceId?: string; // table/chart/metric/widget id
  widgetId?: string;
  order: number;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SlideBlock {
  id: string;
  type: BlockType;
  sourceId?: string;
  widgetId?: string;
  order: number;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReportView {
  id: string;
  name: string;
  blockIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SlideDeck {
  id: string;
  name: string;
  blockIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

// ===== DEPENDENCY TRACKING =====

export type EmbedType = 'table' | 'chart' | 'variable';

export interface Embed {
  id: string; // e.g., "embed_1"
  type: EmbedType;
  sourceId: string; // ID of table, chart, or variable
  sourceVersion: number; // Version when embedded
  documentType: 'report' | 'presentation';
  documentId: string; // Which document contains this embed
  position?: string; // Location in document (optional)
  createdAt: Date;
}

export interface DependencyGraph {
  // Track what depends on what
  // Key: sourceId (table, chart, variable)
  // Value: Array of embeds that use this source
  [sourceId: string]: Embed[];
}

// ===== MAIN DATA STORE =====

export interface DataStore {
  id: string; // Unique ID for this data store
  projectId: string; // Link to parent project
  
  // Core data
  datasets: { [id: string]: Dataset };
  tables: { [id: string]: TableData };
  charts: { [id: string]: ChartData };
  metrics: { [id: string]: Metric };
  widgets: { [id: string]: DashboardWidget };
  dashboards: { [id: string]: DashboardView };
  reports: { [id: string]: ReportView };
  slides: { [id: string]: SlideDeck };
  reportBlocks: { [id: string]: ReportBlock };
  slideBlocks: { [id: string]: SlideBlock };
  variables: { [id: string]: Variable };
  
  // Dependency tracking
  embeds: { [id: string]: Embed };
  dependencies: DependencyGraph;
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
  version: number; // Overall store version
}

// ===== SYNC STATUS =====

export type SyncStatus = 'current' | 'outdated' | 'broken';

export interface SyncInfo {
  embedId: string;
  status: SyncStatus;
  sourceVersion: number; // Current version of source
  embedVersion: number; // Version when embedded
  versionDiff: number; // How many versions behind
  lastChecked: Date;
  message?: string; // e.g., "Data updated 5 minutes ago"
}

// ===== UTILITY TYPES =====

export interface CellAddress {
  row: number; // 0-based
  col: number; // 0-based
}

export interface CellRange {
  start: CellAddress;
  end: CellAddress;
}

// Helper to convert "A1" to { row: 0, col: 0 }
export const parseA1Notation = (a1: string): CellAddress => {
  const match = a1.match(/^([A-Z]+)(\d+)$/);
  if (!match) throw new Error(`Invalid A1 notation: ${a1}`);
  
  const col = match[1].split('').reduce((acc, char) => {
    return acc * 26 + (char.charCodeAt(0) - 'A'.charCodeAt(0) + 1);
  }, 0) - 1;
  
  const row = parseInt(match[2]) - 1;
  
  return { row, col };
};

// Helper to convert { row: 0, col: 0 } to "A1"
export const toA1Notation = (addr: CellAddress): string => {
  let col = addr.col;
  let colStr = '';
  
  while (col >= 0) {
    colStr = String.fromCharCode((col % 26) + 'A'.charCodeAt(0)) + colStr;
    col = Math.floor(col / 26) - 1;
  }
  
  return `${colStr}${addr.row + 1}`;
};

// Helper to parse "A1:B10" to range
export const parseRange = (rangeStr: string): CellRange => {
  const [startStr, endStr] = rangeStr.split(':');
  return {
    start: parseA1Notation(startStr),
    end: parseA1Notation(endStr || startStr),
  };
};

// ===== CHANGE DETECTION =====

export interface ChangeEvent {
  type: 'table_updated' | 'chart_updated' | 'variable_updated' | 'table_created' | 'chart_created';
  sourceId: string;
  oldVersion: number;
  newVersion: number;
  timestamp: Date;
  affectedEmbeds: string[]; // IDs of embeds that need refresh
}

// ===== FACTORY FUNCTIONS =====

export const createTable = (name: string, rows = 10, cols = 5): TableData => {
  return {
    id: `table_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name,
    datasetId: undefined,
    rows,
    cols,
    cells: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 1,
  };
};

export const createColumnSchema = (name: string, type: ColumnType = 'string'): ColumnSchema => ({
  id: `col_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name,
  type,
});

export const createChart = (
  name: string,
  sourceTableId: string,
  dataRange: string,
  type: ChartType = 'bar'
): ChartData => {
  return {
    id: `chart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name,
    type,
    sourceTableId,
    dataRange,
    config: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    sourceVersion: 1,
  };
};

export const createVariable = (
  name: string,
  value: CellValue,
  type: 'string' | 'number' | 'boolean' = 'string'
): Variable => {
  return {
    id: `var_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name,
    value,
    type,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
};

export const createEmbed = (
  type: EmbedType,
  sourceId: string,
  sourceVersion: number,
  documentType: 'report' | 'presentation',
  documentId: string
): Embed => {
  return {
    id: `embed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    type,
    sourceId,
    sourceVersion,
    documentType,
    documentId,
    createdAt: new Date(),
  };
};

export const createDataStore = (projectId: string): DataStore => {
  return {
    id: `datastore_${Date.now()}`,
    projectId,
    datasets: {},
    tables: {},
    charts: {},
    metrics: {},
    widgets: {},
    dashboards: {},
    reports: {},
    slides: {},
    reportBlocks: {},
    slideBlocks: {},
    variables: {},
    embeds: {},
    dependencies: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 1,
  };
};

export const createDataset = (name: string, description?: string): Dataset => ({
  id: `dataset_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name,
  description,
  tableIds: [],
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createMetric = (params: {
  name: string;
  tableId: string;
  column?: string;
  columnId?: string;
  aggregation?: MetricAggregation;
  expression?: string;
  description?: string;
}): Metric => ({
  id: `metric_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name: params.name,
  tableId: params.tableId,
  column: params.column,
  columnId: params.columnId,
  aggregation: params.aggregation || 'sum',
  expression: params.expression,
  description: params.description,
  lastValue: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createWidget = (params: {
  type: WidgetType;
  title?: string;
  source?: { tableId?: string; chartId?: string; metricId?: string };
  layout?: DashboardWidget['layout'];
  config?: Record<string, any>;
}): DashboardWidget => ({
  id: `widget_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  type: params.type,
  title: params.title,
  source: params.source || {},
  layout: params.layout,
  config: params.config,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createDashboard = (name: string, widgetIds: string[] = []): DashboardView => ({
  id: `dashboard_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name,
  widgetIds,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createReport = (name: string, blockIds: string[] = []): ReportView => ({
  id: `report_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name,
  blockIds,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createSlideDeck = (name: string, blockIds: string[] = []): SlideDeck => ({
  id: `slide_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  name,
  blockIds,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createReportBlock = (params: {
  type: BlockType;
  sourceId?: string;
  widgetId?: string;
  order?: number;
  title?: string;
}): ReportBlock => ({
  id: `rblock_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  type: params.type,
  sourceId: params.sourceId,
  widgetId: params.widgetId,
  order: params.order ?? 0,
  title: params.title,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createSlideBlock = (params: {
  type: BlockType;
  sourceId?: string;
  widgetId?: string;
  order?: number;
  title?: string;
}): SlideBlock => ({
  id: `sblock_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
  type: params.type,
  sourceId: params.sourceId,
  widgetId: params.widgetId,
  order: params.order ?? 0,
  title: params.title,
  createdAt: new Date(),
  updatedAt: new Date(),
});
