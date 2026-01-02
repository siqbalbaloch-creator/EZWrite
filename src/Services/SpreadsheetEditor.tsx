// SpreadsheetEditor.tsx - SIMPLE & CLEAN

import React, { useMemo } from 'react';
import { SpreadsheetGrid } from './SpreadsheetGrid';
import { SpreadsheetToolbar } from './SpreadsheetToolbar';
import { useDataStoreStore } from '../stores/dataStoreStore';
import './SpreadsheetEditor.css';

interface SpreadsheetEditorProps {
  documentId: string;
  tableId?: string;
}

// Entry point for the QuantumSheet Data View. Selects the active table (explicitly or first available)
// and renders the bounded grid against the central DataStore.
export const SpreadsheetEditor: React.FC<SpreadsheetEditorProps> = ({ documentId, tableId }) => {
  const getAllTables = useDataStoreStore((s) => s.getAllTables);
  const fallbackTableId = useMemo(() => {
    const all = getAllTables();
    return tableId || all[0]?.id || null;
  }, [getAllTables, tableId]);

  if (!fallbackTableId) {
    return (
      <div className="spreadsheet-editor empty">
        <SpreadsheetToolbar />
        <div className="spreadsheet-grid-container">
          <div style={{ padding: 16, color: '#6b7280' }}>No tables available. Create a table to start entering data.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="spreadsheet-editor">
      <SpreadsheetToolbar />
      <div className="spreadsheet-grid-container">
        <SpreadsheetGrid tableId={fallbackTableId} />
      </div>
    </div>
  );
};
