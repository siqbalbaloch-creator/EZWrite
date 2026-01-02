// hooks/useDataIntegration.ts - Integration Layer for Data-Centric Architecture

import { useEffect, useState } from 'react';
import { useDataStoreStore } from '../stores/dataStoreStore';
import { useEditorStore } from '../stores/editorStore';
import {
  TableData,
  ChartData,
  SyncInfo,
  Cell,
  CellValue,
} from '../models/dataStore';

/**
 * INTEGRATION HOOKS
 * 
 * These hooks connect the central DataStore to your existing UI components.
 * They provide a bridge between the data-centric architecture and your current
 * Spreadsheet, Report, and Presentation editors.
 */

// ===== SPREADSHEET INTEGRATION =====

/**
 * Hook for QuantumSheet to sync with DataStore
 * 
 * Usage in SpreadsheetEditor.tsx:
 * const { table, updateCell, saveTable } = useSpreadsheetData(documentId);
 */
export const useSpreadsheetData = (documentId: string) => {
  const {
    dataStore,
    initDataStore,
    createTableData,
    getTable,
    updateCell: updateStoreCell,
    getAllTables,
  } = useDataStoreStore();

  const [currentTableId, setCurrentTableId] = useState<string | null>(null);
  const [table, setTable] = useState<TableData | null>(null);

  // Initialize DataStore if not already initialized
  useEffect(() => {
    if (!dataStore) {
      console.log('🔧 Initializing DataStore for spreadsheet:', documentId);
      initDataStore(documentId);
    }
  }, [dataStore, documentId, initDataStore]);

  // Load or create table for this spreadsheet
  useEffect(() => {
    if (!dataStore) return;

    const tables = getAllTables();
    
    // Check if table exists for this document
    const existingTable = tables.find(t => t.name === `Sheet_${documentId}`);
    
    if (existingTable) {
      console.log('📊 Loading existing table:', existingTable.id);
      setCurrentTableId(existingTable.id);
      setTable(existingTable);
    } else {
      // Create new table
      console.log('📊 Creating new table for document:', documentId);
      const newTable = createTableData(`Sheet_${documentId}`, 20, 10);
      setCurrentTableId(newTable.id);
      setTable(newTable);
    }
  }, [dataStore, documentId, getAllTables, createTableData]);

  // Update cell in DataStore
  const updateCell = (cellKey: string, value: CellValue, formula?: string) => {
    if (!currentTableId) return;

    const cell: Cell = {
      value,
      formula,
    };

    console.log(`📝 Updating cell ${cellKey} in table ${currentTableId}`);
    updateStoreCell(currentTableId, cellKey, cell);

    // Refresh local table
    const updatedTable = getTable(currentTableId);
    if (updatedTable) {
      setTable(updatedTable);
    }
  };

  // Get cell value
  const getCellValue = (cellKey: string): CellValue => {
    if (!table) return null;
    return table.cells[cellKey]?.value || null;
  };

  // Get all cells
  const getAllCells = () => {
    return table?.cells || {};
  };

  return {
    table,
    tableId: currentTableId,
    updateCell,
    getCellValue,
    getAllCells,
    isReady: !!table,
  };
};

// ===== REPORT INTEGRATION =====

/**
 * Hook for Report to embed tables/charts from DataStore
 * 
 * Usage in EditorComponent.tsx:
 * const { embedTable, embedChart, getEmbeds, syncStatus } = useReportEmbeds(documentId);
 */
export const useReportEmbeds = (documentId: string) => {
  const {
    dataStore,
    createEmbedLink,
    getEmbedsInDocument,
    checkSyncStatus,
    refreshEmbed,
    refreshAllEmbeds,
    getAllTables,
    getAllCharts,
  } = useDataStoreStore();

  const [embeds, setEmbeds] = useState<any[]>([]);
  const [syncStatuses, setSyncStatuses] = useState<{ [embedId: string]: SyncInfo }>({});

  // Load embeds for this document
  useEffect(() => {
    if (!dataStore) return;

    const docEmbeds = getEmbedsInDocument(documentId);
    setEmbeds(docEmbeds);

    // Check sync status for each embed
    const statuses: { [embedId: string]: SyncInfo } = {};
    docEmbeds.forEach(embed => {
      const status = checkSyncStatus(embed.id);
      if (status) {
        statuses[embed.id] = status;
      }
    });
    setSyncStatuses(statuses);
  }, [dataStore, documentId, getEmbedsInDocument, checkSyncStatus]);

  // Embed a table into the report
  const embedTable = (tableId: string) => {
    if (!dataStore) {
      console.error('❌ DataStore not initialized');
      return null;
    }

    console.log(`🔗 Embedding table ${tableId} into report ${documentId}`);
    const embed = createEmbedLink('table', tableId, 'report', documentId);
    
    // Refresh embeds list
    const docEmbeds = getEmbedsInDocument(documentId);
    setEmbeds(docEmbeds);

    return embed;
  };

  // Embed a chart into the report
  const embedChart = (chartId: string) => {
    if (!dataStore) {
      console.error('❌ DataStore not initialized');
      return null;
    }

    console.log(`🔗 Embedding chart ${chartId} into report ${documentId}`);
    const embed = createEmbedLink('chart', chartId, 'report', documentId);
    
    // Refresh embeds list
    const docEmbeds = getEmbedsInDocument(documentId);
    setEmbeds(docEmbeds);

    return embed;
  };

  // Refresh a specific embed
  const refreshEmbedData = (embedId: string) => {
    console.log(`🔄 Refreshing embed ${embedId}`);
    refreshEmbed(embedId);

    // Update sync status
    const status = checkSyncStatus(embedId);
    if (status) {
      setSyncStatuses(prev => ({
        ...prev,
        [embedId]: status,
      }));
    }
  };

  // Refresh all embeds in this document
  const refreshAllEmbedsInDocument = () => {
    console.log(`🔄 Refreshing all embeds in document ${documentId}`);
    refreshAllEmbeds(documentId);

    // Update all sync statuses
    const docEmbeds = getEmbedsInDocument(documentId);
    const statuses: { [embedId: string]: SyncInfo } = {};
    docEmbeds.forEach(embed => {
      const status = checkSyncStatus(embed.id);
      if (status) {
        statuses[embed.id] = status;
      }
    });
    setSyncStatuses(statuses);
  };

  // Get available tables and charts
  const availableTables = getAllTables();
  const availableCharts = getAllCharts();

  // Get outdated embeds count
  const outdatedCount = Object.values(syncStatuses).filter(
    s => s.status === 'outdated'
  ).length;

  return {
    embeds,
    syncStatuses,
    availableTables,
    availableCharts,
    outdatedCount,
    embedTable,
    embedChart,
    refreshEmbed: refreshEmbedData,
    refreshAll: refreshAllEmbedsInDocument,
  };
};

// ===== CHART INTEGRATION =====

/**
 * Hook for creating and managing charts
 * 
 * Usage in ChartCreator component:
 * const { createChart, getChartsForTable } = useChartManagement();
 */
export const useChartManagement = () => {
  const {
    createChartData,
    getAllCharts,
    getChartsForTable,
    updateChart,
    deleteChart,
  } = useDataStoreStore();

  const createNewChart = (
    name: string,
    sourceTableId: string,
    dataRange: string,
    type: 'bar' | 'line' | 'pie' | 'scatter' | 'area' = 'bar'
  ) => {
    console.log(`📈 Creating chart: ${name} from table ${sourceTableId}`);
    return createChartData(name, sourceTableId, dataRange, type);
  };

  return {
    createChart: createNewChart,
    getAllCharts,
    getChartsForTable,
    updateChart,
    deleteChart,
  };
};

// ===== SYNC STATUS WIDGET =====

/**
 * Hook for the Right Panel to show sync status
 * 
 * Usage in RightPanel.tsx:
 * const { outdatedItems, refreshItem, refreshAll } = useSyncStatus();
 */
export const useSyncStatus = () => {
  const {
    dataStore,
    getOutdatedEmbeds,
    refreshEmbed,
    refreshAllEmbeds,
    getEmbedsInDocument,
  } = useDataStoreStore();

  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  const [outdatedItems, setOutdatedItems] = useState<SyncInfo[]>([]);

  // Poll for outdated items
  useEffect(() => {
    if (!dataStore) return;

    const checkOutdated = () => {
      const outdated = getOutdatedEmbeds();
      setOutdatedItems(outdated);
    };

    checkOutdated();

    // Check every 5 seconds
    const interval = setInterval(checkOutdated, 5000);
    return () => clearInterval(interval);
  }, [dataStore, getOutdatedEmbeds]);

  // Get outdated items for current document only
  const outdatedInCurrentDoc = outdatedItems.filter(item => {
    if (!activeDoc) return false;
    const embeds = getEmbedsInDocument(activeDoc.id);
    return embeds.some(e => e.id === item.embedId);
  });

  const refreshItem = (embedId: string) => {
    console.log(`🔄 Refreshing item: ${embedId}`);
    refreshEmbed(embedId);
    
    // Update state
    setOutdatedItems(prev => prev.filter(item => item.embedId !== embedId));
  };

  const refreshAll = () => {
    console.log('🔄 Refreshing all items');
    refreshAllEmbeds();
    setOutdatedItems([]);
  };

  return {
    outdatedItems: outdatedInCurrentDoc,
    allOutdatedItems: outdatedItems,
    outdatedCount: outdatedInCurrentDoc.length,
    totalOutdatedCount: outdatedItems.length,
    refreshItem,
    refreshAll,
  };
};

// ===== DOCUMENT HEALTH =====

/**
 * Hook for overall document health tracking
 * 
 * Usage in RightPanel.tsx:
 * const health = useDocumentHealth();
 */
export const useDocumentHealth = () => {
  const { getAllTables, getAllCharts, getOutdatedEmbeds } = useDataStoreStore();
  const { documents } = useEditorStore();

  const spreadsheetDocs = documents.filter(d => d.type === 'spreadsheet');
  const reportDocs = documents.filter(d => d.type === 'report');
  const presentationDocs = documents.filter(d => d.type === 'presentation');

  const outdatedEmbeds = getOutdatedEmbeds();

  const health = {
    spreadsheet: spreadsheetDocs.length > 0 ? 'current' : 'empty',
    report: reportDocs.length > 0 
      ? (outdatedEmbeds.length > 0 ? 'outdated' : 'current')
      : 'empty',
    presentation: presentationDocs.length > 0 
      ? 'current' 
      : 'not-generated',
  };

  return health;
};
