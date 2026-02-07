// stores/dataStoreStore.ts - Central data layer (datasets → tables → metrics → widgets) with ID-based access

import { create } from 'zustand';
import {
  Cell,
  CellValue,
  ChangeEvent,
  ChartData,
  DashboardView,
  DashboardWidget,
  DataStore,
  Dataset,
  Embed,
  Metric,
  ReportBlock,
  ReportView,
  SlideBlock,
  SlideDeck,
  SyncInfo,
  SyncStatus,
  TableData,
  Variable,
  createChart,
  createDashboard,
  createDataStore,
  createDataset,
  createEmbed,
  createMetric,
  createReport,
  createReportBlock,
  createSlideBlock,
  createSlideDeck,
  createTable,
  createVariable,
  createWidget,
  createColumnSchema,
  ColumnSchema,
} from '../models/dataStore';
import { getLockRecord } from '../lockState';

const AUTO_REFRESH_REPORT_EMBEDS_KEY = 'letters:autoRefreshReportEmbeds';
const getInitialAutoRefreshReportEmbeds = () => {
  try {
    return localStorage.getItem(AUTO_REFRESH_REPORT_EMBEDS_KEY) === 'true';
  } catch {
    return false;
  }
};

const isMutationLocked = () => Boolean(getLockRecord());

interface DataStoreState {
  // Core state
  dataStore: DataStore | null;
  subscribers: Map<string, Set<(entity: any | null) => void>>;

  // UI/behavior settings
  autoRefreshReportEmbeds: boolean;
  setAutoRefreshReportEmbeds: (enabled: boolean) => void;

  // Change tracking
  changeHistory: ChangeEvent[];

  // Initialization
  initDataStore: (projectId: string) => void;
  loadDataStore: (dataStore: DataStore) => void;

  // Central data APIs
  getDataById: (id: string) => any | null;
  subscribeToData: (id: string, cb: (entity: any | null) => void) => () => void;
  updateData: (id: string, updater: (current: any | null) => any) => void;
  createDerivedView: (
    type: 'dashboard' | 'report' | 'slide',
    name: string,
    opts?: { widgetIds?: string[]; blockIds?: string[] },
  ) => DashboardView | ReportView | SlideDeck;

  // Dataset APIs
  createDataset: (name: string, description?: string) => Dataset;
  getDataset: (datasetId: string) => Dataset | null;

  // Row/column APIs (schema-first)
  addRow: (tableId: string) => string | null;
  updateCellValue: (tableId: string, rowId: string, columnId: string, value: CellValue) => void;
  deleteRow: (tableId: string, rowId: string) => void;
  updateColumnSchema: (tableId: string, columnId: string, schema: Partial<ColumnSchema>) => void;
  addColumn: (tableId: string, schema?: Partial<ColumnSchema>) => ColumnSchema | null;

  // Table APIs
  createTableData: (name: string, rows?: number, cols?: number, datasetId?: string) => TableData;
  getTable: (tableId: string) => TableData | null;
  updateCell: (tableId: string, cellKey: string, cell: Cell) => void;
  updateTableName: (tableId: string, name: string) => void;
  deleteTable: (tableId: string) => void;
  getAllTables: () => TableData[];

  // Chart APIs
  createChartData: (name: string, sourceTableId: string, dataRange: string, type?: any) => ChartData;
  getChart: (chartId: string) => ChartData | null;
  updateChart: (chartId: string, updates: Partial<ChartData>) => void;
  deleteChart: (chartId: string) => void;
  getAllCharts: () => ChartData[];
  getChartsForTable: (tableId: string) => ChartData[];

  // Metric APIs
  createMetricData: (args: { name: string; tableId: string; column?: string; columnId?: string; aggregation?: Metric['aggregation']; expression?: string; description?: string }) => Metric;
  getMetric: (metricId: string) => Metric | null;

  // Widget / Dashboard
  createWidgetData: (args: { type: DashboardWidget['type']; title?: string; source?: DashboardWidget['source']; layout?: DashboardWidget['layout']; config?: Record<string, any> }) => DashboardWidget;
  getWidget: (widgetId: string) => DashboardWidget | null;
  getDashboard: (dashboardId: string) => DashboardView | null;

  // Report / Slide blocks
  createReportBlock: (args: { type: ReportBlock['type']; sourceId?: string; widgetId?: string; order?: number; title?: string }) => ReportBlock;
  createSlideBlock: (args: { type: SlideBlock['type']; sourceId?: string; widgetId?: string; order?: number; title?: string }) => SlideBlock;

  // Variable APIs
  createVariableData: (name: string, value: CellValue, type?: any) => Variable;
  getVariable: (varId: string) => Variable | null;
  updateVariable: (varId: string, value: CellValue) => void;
  deleteVariable: (varId: string) => void;
  getAllVariables: () => Variable[];

  // Embed APIs
  createEmbedLink: (
    type: 'table' | 'chart' | 'variable',
    sourceId: string,
    documentType: 'report' | 'presentation',
    documentId: string,
  ) => Embed;
  getEmbed: (embedId: string) => Embed | null;
  getEmbedsInDocument: (documentId: string) => Embed[];
  deleteEmbed: (embedId: string) => void;

  // Sync
  checkSyncStatus: (embedId: string) => SyncInfo | null;
  getOutdatedEmbeds: () => SyncInfo[];
  refreshEmbed: (embedId: string) => void;
  refreshAllEmbeds: (documentId?: string) => void;

  // Dependencies
  getDependencies: (sourceId: string) => Embed[];
  getAffectedDocuments: (sourceId: string) => string[];

  // Utility
  exportDataStore: () => DataStore;
  getChangeHistory: () => ChangeEvent[];
  clearChangeHistory: () => void;
}

const notifySubscribers = (subs: Map<string, Set<(entity: any | null) => void>>, id: string, payload: any | null) => {
  const setForId = subs.get(id);
  if (!setForId) return;
  setForId.forEach((fn) => {
    try {
      fn(payload);
    } catch (e) {
      console.error('Subscriber error', e);
    }
  });
};

export const useDataStoreStore = create<DataStoreState>((set, get) => ({
  dataStore: null,
  subscribers: new Map(),
  autoRefreshReportEmbeds: getInitialAutoRefreshReportEmbeds(),
  setAutoRefreshReportEmbeds: (enabled) => {
    try {
      localStorage.setItem(AUTO_REFRESH_REPORT_EMBEDS_KEY, String(enabled));
    } catch {
      // ignore
    }
    set({ autoRefreshReportEmbeds: enabled });
  },
  changeHistory: [],

  // ===== INITIALIZATION =====
  initDataStore: (projectId: string) => {
    const newStore = createDataStore(projectId);
    set({ dataStore: newStore, changeHistory: [] });
  },

  loadDataStore: (dataStore: DataStore) => {
    const normalized: DataStore = {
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
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...dataStore,
    };
    // Ensure required maps exist
    normalized.datasets = normalized.datasets || {};
    normalized.tables = normalized.tables || {};
    normalized.charts = normalized.charts || {};
    normalized.metrics = normalized.metrics || {};
    normalized.widgets = normalized.widgets || {};
    normalized.dashboards = normalized.dashboards || {};
    normalized.reports = normalized.reports || {};
    normalized.slides = normalized.slides || {};
    normalized.reportBlocks = normalized.reportBlocks || {};
    normalized.slideBlocks = normalized.slideBlocks || {};
    normalized.variables = normalized.variables || {};
    normalized.embeds = normalized.embeds || {};
    normalized.dependencies = normalized.dependencies || {};
    set({ dataStore: normalized, changeHistory: [] });
  },

  // ===== CENTRAL DATA LAYER APIS =====
  getDataById: (id) => {
    const store = get().dataStore;
    if (!store) return null;
    return (
      store.datasets[id] ||
      store.tables[id] ||
      store.charts[id] ||
      store.metrics[id] ||
      store.variables[id] ||
      store.widgets[id] ||
      store.dashboards[id] ||
      store.reports[id] ||
      store.slides[id] ||
      store.reportBlocks[id] ||
      store.slideBlocks[id] ||
      null
    );
  },

  subscribeToData: (id, cb) => {
    const subs = get().subscribers;
    const next = new Map(subs);
    const setForId = new Set(next.get(id) || []);
    setForId.add(cb);
    next.set(id, setForId);
    set({ subscribers: next });
    cb(get().getDataById(id));
    return () => {
      const current = get().subscribers;
      const updated = new Map(current);
      const setFor = new Set(updated.get(id) || []);
      setFor.delete(cb);
      if (setFor.size === 0) {
        updated.delete(id);
      } else {
        updated.set(id, setFor);
      }
      set({ subscribers: updated });
    };
  },

  updateData: (id, updater) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store) return;

    const apply = <T extends object>(collection: Record<string, T>, key: string, assign: (next: Record<string, T>) => void) => {
      if (!collection[key]) return false;
      const nextVal = updater(collection[key]);
      if (!nextVal) return false;
      assign({ ...collection, [key]: { ...collection[key], ...nextVal, updatedAt: new Date() } as T });
      notifySubscribers(get().subscribers, key, { ...collection[key], ...nextVal });
      return true;
    };

    let handled = false;
    const assignStore = (partial: Partial<DataStore>) => set({ dataStore: { ...(store as DataStore), ...partial } as DataStore });

    handled ||= apply(store.datasets, id, (next) => assignStore({ datasets: next, updatedAt: new Date() }));
    handled ||= apply(store.tables, id, (next) => assignStore({ tables: next, updatedAt: new Date() }));
    handled ||= apply(store.charts, id, (next) => assignStore({ charts: next, updatedAt: new Date() }));
    handled ||= apply(store.metrics, id, (next) => assignStore({ metrics: next, updatedAt: new Date() }));
    handled ||= apply(store.variables, id, (next) => assignStore({ variables: next, updatedAt: new Date() }));
    handled ||= apply(store.widgets, id, (next) => assignStore({ widgets: next, updatedAt: new Date() }));
    handled ||= apply(store.dashboards, id, (next) => assignStore({ dashboards: next, updatedAt: new Date() }));
    handled ||= apply(store.reports, id, (next) => assignStore({ reports: next, updatedAt: new Date() }));
    handled ||= apply(store.slides, id, (next) => assignStore({ slides: next, updatedAt: new Date() }));
    handled ||= apply(store.reportBlocks, id, (next) => assignStore({ reportBlocks: next, updatedAt: new Date() }));
    handled ||= apply(store.slideBlocks, id, (next) => assignStore({ slideBlocks: next, updatedAt: new Date() }));

    if (!handled) console.warn('updateData: entity not found for id', id);
  },

  createDerivedView: (type, name, opts = {}) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    if (type === 'dashboard') {
      const dash = createDashboard(name, opts.widgetIds || []);
      set({ dataStore: { ...store, dashboards: { ...store.dashboards, [dash.id]: dash }, updatedAt: new Date() } });
      return dash;
    }
    if (type === 'report') {
      const report = createReport(name, opts.blockIds || []);
      set({ dataStore: { ...store, reports: { ...store.reports, [report.id]: report }, updatedAt: new Date() } });
      return report;
    }
    const slide = createSlideDeck(name, opts.blockIds || []);
    set({ dataStore: { ...store, slides: { ...store.slides, [slide.id]: slide }, updatedAt: new Date() } });
    return slide;
  },

  // ===== DATASETS =====
  createDataset: (name, description) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const ds = createDataset(name, description);
    set({ dataStore: { ...store, datasets: { ...store.datasets, [ds.id]: ds }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, ds.id, ds);
    return ds;
  },

  getDataset: (datasetId) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.datasets[datasetId] || null;
  },

  // ===== ROW / COLUMN (schema-first) =====
  addRow: (tableId) => {
    if (isMutationLocked()) return null;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return null;
    const rowId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const table = store.tables[tableId];
    const nextRows = [...(table.rowData || []), { id: rowId, values: {} }];
    const nextTable = { ...table, rowData: nextRows, rows: nextRows.length, updatedAt: new Date(), version: table.version + 1 };
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: nextTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, nextTable);
    return rowId;
  },

  updateCellValue: (tableId, rowId, columnId, value) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return;
    const table = store.tables[tableId];
    const rows = table.rowData || [];
    const idx = rows.findIndex((r) => r.id === rowId);
    if (idx === -1) return;
    const row = rows[idx];
    const nextRow = { ...row, values: { ...row.values, [columnId]: value } };
    const nextRows = [...rows];
    nextRows[idx] = nextRow;
    const nextTable: TableData = {
      ...table,
      rowData: nextRows,
      rows: Math.max(nextRows.length, table.rows),
      updatedAt: new Date(),
      version: table.version + 1,
    };
    // Legacy shim: update cell map for backward compatibility if column index is known
    const colIndex = table.columns?.findIndex((c) => c.id === columnId) ?? -1;
    if (colIndex >= 0) {
      const colLetter = String.fromCharCode(65 + colIndex);
      const cellKey = `${colLetter}${idx + 1}`;
      nextTable.cells = { ...nextTable.cells, [cellKey]: { value } as any };
    }
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: nextTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, nextTable);
  },

  deleteRow: (tableId, rowId) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return;
    const table = store.tables[tableId];
    const nextRows = (table.rowData || []).filter((r) => r.id !== rowId);
    const nextTable = { ...table, rowData: nextRows, rows: nextRows.length, updatedAt: new Date(), version: table.version + 1 };
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: nextTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, nextTable);
  },

  updateColumnSchema: (tableId, columnId, schema) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return;
    const table = store.tables[tableId];
    const cols = table.columns || [];
    const idx = cols.findIndex((c) => c.id === columnId);
    if (idx === -1) return;
    const nextCols = [...cols];
    nextCols[idx] = { ...nextCols[idx], ...schema } as any;
    const nextTable = { ...table, columns: nextCols, updatedAt: new Date(), version: table.version + 1 };
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: nextTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, nextTable);
  },

  addColumn: (tableId, schema) => {
    if (isMutationLocked()) return null;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return null;
    const table = store.tables[tableId];
    const count = (table.columns || []).length + 1;
    const base = createColumnSchema(schema?.name || `Column ${count}`, schema?.type || 'string');
    const nextCol: ColumnSchema = { ...base, ...schema };
    const nextCols = [...(table.columns || []), nextCol];
    const nextTable = { ...table, columns: nextCols, updatedAt: new Date(), version: table.version + 1 };
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: nextTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, nextTable);
    return nextCol;
  },

  // ===== TABLES =====
  createTableData: (name: string, rows = 10, cols = 5, datasetId?: string) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const newTable = createTable(name, rows, cols);
    newTable.datasetId = datasetId;
    const columnSchemas: ColumnSchema[] = Array.from({ length: cols }, (_, index) =>
      createColumnSchema(`Column ${index + 1}`),
    );
    const rowData = Array.from({ length: rows }, (_, index) => ({
      id: `row_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
      values: {},
    }));
    newTable.columns = columnSchemas;
    newTable.rowData = rowData;
    newTable.rows = rowData.length;
    newTable.cols = columnSchemas.length;
    const nextStore: DataStore = {
      ...store,
      tables: { ...store.tables, [newTable.id]: newTable },
      updatedAt: new Date(),
      version: store.version + 1,
    };
    if (datasetId && store.datasets[datasetId]) {
      const ds = store.datasets[datasetId];
      nextStore.datasets = {
        ...store.datasets,
        [datasetId]: { ...ds, tableIds: [...ds.tableIds, newTable.id], updatedAt: new Date() },
      };
    }
    set({ dataStore: nextStore });
    set((state) => ({
      changeHistory: [
        ...state.changeHistory,
        { type: 'table_created', sourceId: newTable.id, oldVersion: 0, newVersion: 1, timestamp: new Date(), affectedEmbeds: [] },
      ],
    }));
    notifySubscribers(get().subscribers, newTable.id, newTable);
    return newTable;
  },

  getTable: (tableId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.tables[tableId] || null;
  },

  updateCell: (tableId: string, cellKey: string, cell: Cell) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return;
    const table = store.tables[tableId];
    const updatedTable: TableData = {
      ...table,
      cells: { ...table.cells, [cellKey]: cell },
      updatedAt: new Date(),
      version: table.version + 1,
    };
    set({
      dataStore: {
        ...store,
        tables: { ...store.tables, [tableId]: updatedTable },
        updatedAt: new Date(),
      },
    });
    notifySubscribers(get().subscribers, tableId, updatedTable);
  },

  updateTableName: (tableId: string, name: string) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store || !store.tables[tableId]) return;
    const updatedTable = { ...store.tables[tableId], name, updatedAt: new Date() };
    set({ dataStore: { ...store, tables: { ...store.tables, [tableId]: updatedTable }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, tableId, updatedTable);
  },

  deleteTable: (tableId: string) => {
    if (isMutationLocked()) return;
    const store = get().dataStore;
    if (!store) return;
    const { [tableId]: removed, ...remainingTables } = store.tables;
    const { [tableId]: removedDeps, ...remainingDeps } = store.dependencies;
    const embedsToRemove = get().getDependencies(tableId).map((e) => e.id);
    const remainingEmbeds = { ...store.embeds };
    embedsToRemove.forEach((embedId) => delete remainingEmbeds[embedId]);
    set({
      dataStore: {
        ...store,
        tables: remainingTables,
        embeds: remainingEmbeds,
        dependencies: remainingDeps,
        updatedAt: new Date(),
      },
    });
    notifySubscribers(get().subscribers, tableId, null);
  },

  getAllTables: () => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.values(store.tables);
  },

  // ===== CHARTS =====
  createChartData: (name: string, sourceTableId: string, dataRange: string, type: any = 'bar') => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    if (!store.tables[sourceTableId]) throw new Error(`Source table ${sourceTableId} not found`);
    const sourceTable = store.tables[sourceTableId];
    const newChart = createChart(name, sourceTableId, dataRange, type);
    newChart.sourceVersion = sourceTable.version;
    set({
      dataStore: { ...store, charts: { ...store.charts, [newChart.id]: newChart }, updatedAt: new Date() },
    });
    set((state) => ({
      changeHistory: [
        ...state.changeHistory,
        { type: 'chart_created', sourceId: newChart.id, oldVersion: 0, newVersion: 1, timestamp: new Date(), affectedEmbeds: [] },
      ],
    }));
    notifySubscribers(get().subscribers, newChart.id, newChart);
    return newChart;
  },

  getChart: (chartId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.charts[chartId] || null;
  },

  updateChart: (chartId: string, updates: Partial<ChartData>) => {
    const store = get().dataStore;
    if (!store || !store.charts[chartId]) return;
    const updated = { ...store.charts[chartId], ...updates, updatedAt: new Date() };
    set({ dataStore: { ...store, charts: { ...store.charts, [chartId]: updated }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, chartId, updated);
  },

  deleteChart: (chartId: string) => {
    const store = get().dataStore;
    if (!store) return;
    const { [chartId]: removed, ...remaining } = store.charts;
    set({ dataStore: { ...store, charts: remaining, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, chartId, null);
  },

  getAllCharts: () => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.values(store.charts);
  },

  getChartsForTable: (tableId: string) => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.values(store.charts).filter((chart) => chart.sourceTableId === tableId);
  },

  // ===== METRICS =====
  createMetricData: (args) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const metric = createMetric(args);
    set({ dataStore: { ...store, metrics: { ...store.metrics, [metric.id]: metric }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, metric.id, metric);
    return metric;
  },

  getMetric: (metricId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.metrics[metricId] || null;
  },

  // ===== WIDGETS / DASHBOARDS =====
  createWidgetData: (args) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const widget = createWidget(args);
    set({ dataStore: { ...store, widgets: { ...store.widgets, [widget.id]: widget }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, widget.id, widget);
    return widget;
  },

  getWidget: (widgetId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.widgets[widgetId] || null;
  },

  getDashboard: (dashboardId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.dashboards[dashboardId] || null;
  },

  // ===== BLOCKS =====
  createReportBlock: (args) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const block = createReportBlock(args);
    set({ dataStore: { ...store, reportBlocks: { ...store.reportBlocks, [block.id]: block }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, block.id, block);
    return block;
  },

  createSlideBlock: (args) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const block = createSlideBlock(args);
    set({ dataStore: { ...store, slideBlocks: { ...store.slideBlocks, [block.id]: block }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, block.id, block);
    return block;
  },

  // ===== VARIABLES =====
  createVariableData: (name: string, value: CellValue, type: any = 'string') => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    const newVar = createVariable(name, value, type);
    set({ dataStore: { ...store, variables: { ...store.variables, [newVar.id]: newVar }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, newVar.id, newVar);
    return newVar;
  },

  getVariable: (varId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.variables[varId] || null;
  },

  updateVariable: (varId: string, value: CellValue) => {
    const store = get().dataStore;
    if (!store || !store.variables[varId]) return;
    const updated = { ...store.variables[varId], value, updatedAt: new Date() };
    set({ dataStore: { ...store, variables: { ...store.variables, [varId]: updated }, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, varId, updated);
  },

  deleteVariable: (varId: string) => {
    const store = get().dataStore;
    if (!store) return;
    const { [varId]: removed, ...remaining } = store.variables;
    set({ dataStore: { ...store, variables: remaining, updatedAt: new Date() } });
    notifySubscribers(get().subscribers, varId, null);
  },

  getAllVariables: () => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.values(store.variables);
  },

  // ===== EMBEDS =====
  createEmbedLink: (type, sourceId, documentType, documentId) => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    let sourceVersion = 1;
    if (type === 'table' && store.tables[sourceId]) sourceVersion = store.tables[sourceId].version;
    else if (type === 'chart' && store.charts[sourceId]) sourceVersion = store.charts[sourceId].sourceVersion;
    const newEmbed = createEmbed(type, sourceId, sourceVersion, documentType, documentId);
    const updatedEmbeds = { ...store.embeds, [newEmbed.id]: newEmbed };
    const existingDeps = store.dependencies[sourceId] || [];
    const updatedDependencies = { ...store.dependencies, [sourceId]: [...existingDeps, newEmbed] };
    set({ dataStore: { ...store, embeds: updatedEmbeds, dependencies: updatedDependencies, updatedAt: new Date() } });
    return newEmbed;
  },

  getEmbed: (embedId: string) => {
    const store = get().dataStore;
    if (!store) return null;
    return store.embeds[embedId] || null;
  },

  getEmbedsInDocument: (documentId: string) => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.values(store.embeds).filter((embed) => embed.documentId === documentId);
  },

  deleteEmbed: (embedId: string) => {
    const store = get().dataStore;
    if (!store) return;
    const embed = store.embeds[embedId];
    if (!embed) return;
    const { [embedId]: removed, ...remainingEmbeds } = store.embeds;
    const sourceId = embed.sourceId;
    const updatedDependencies = {
      ...store.dependencies,
      [sourceId]: (store.dependencies[sourceId] || []).filter((e) => e.id !== embedId),
    };
    set({ dataStore: { ...store, embeds: remainingEmbeds, dependencies: updatedDependencies, updatedAt: new Date() } });
  },

  // ===== SYNC =====
  checkSyncStatus: (embedId: string): SyncInfo | null => {
    const store = get().dataStore;
    if (!store) return null;
    const embed = store.embeds[embedId];
    if (!embed) return null;
    let currentVersion = 0;
    if (embed.type === 'table' && store.tables[embed.sourceId]) currentVersion = store.tables[embed.sourceId].version;
    else if (embed.type === 'chart' && store.charts[embed.sourceId]) currentVersion = store.charts[embed.sourceId].sourceVersion;
    else if (embed.type === 'variable' && store.variables[embed.sourceId]) currentVersion = 1;
    const versionDiff = currentVersion - embed.sourceVersion;
    let status: SyncStatus = 'current';
    let message = 'Up to date';
    if (versionDiff > 0) {
      status = 'outdated';
      message = `Source updated ${versionDiff} time${versionDiff > 1 ? 's' : ''}`;
    } else if (currentVersion === 0) {
      status = 'broken';
      message = 'Source not found';
    }
    return { embedId, status, sourceVersion: currentVersion, embedVersion: embed.sourceVersion, versionDiff, lastChecked: new Date(), message };
  },

  getOutdatedEmbeds: () => {
    const store = get().dataStore;
    if (!store) return [];
    return Object.keys(store.embeds)
      .map((id) => get().checkSyncStatus(id))
      .filter((info): info is SyncInfo => !!info && info.status === 'outdated');
  },

  refreshEmbed: (embedId: string) => {
    const store = get().dataStore;
    if (!store) return;
    const embed = store.embeds[embedId];
    if (!embed) return;
    let currentVersion = embed.sourceVersion;
    if (embed.type === 'table' && store.tables[embed.sourceId]) currentVersion = store.tables[embed.sourceId].version;
    else if (embed.type === 'chart' && store.charts[embed.sourceId]) currentVersion = store.charts[embed.sourceId].sourceVersion;
    set({
      dataStore: {
        ...store,
        embeds: { ...store.embeds, [embedId]: { ...embed, sourceVersion: currentVersion } },
        updatedAt: new Date(),
      },
    });
  },

  refreshAllEmbeds: (documentId?: string) => {
    const store = get().dataStore;
    if (!store) return;
    const embedsToRefresh = documentId ? get().getEmbedsInDocument(documentId) : Object.values(store.embeds);
    embedsToRefresh.forEach((embed) => get().refreshEmbed(embed.id));
  },

  // ===== DEPENDENCIES =====
  getDependencies: (sourceId: string) => {
    const store = get().dataStore;
    if (!store) return [];
    return store.dependencies[sourceId] || [];
  },

  getAffectedDocuments: (sourceId: string) => {
    const embeds = get().getDependencies(sourceId);
    const docIds = new Set(embeds.map((e) => e.documentId));
    return Array.from(docIds);
  },

  // ===== UTILITY =====
  exportDataStore: () => {
    const store = get().dataStore;
    if (!store) throw new Error('DataStore not initialized');
    return store;
  },

  getChangeHistory: () => get().changeHistory,

  clearChangeHistory: () => set({ changeHistory: [] }),
}));
