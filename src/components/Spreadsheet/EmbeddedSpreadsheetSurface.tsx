import React from 'react';
import { useIsolatedSpreadsheetStore } from '../../canvas/SpreadsheetStoreProvider';
import { useSpreadsheetStore } from '../../stores/spreadsheetStore';
import { SpreadsheetGrid } from './SpreadsheetGrid';

interface EmbeddedSpreadsheetSurfaceProps {
  tableId: string;
  embedId: string;
}

export const EmbeddedSpreadsheetSurface: React.FC<EmbeddedSpreadsheetSurfaceProps> = ({
  tableId,
  embedId,
}) => {
  const store = useIsolatedSpreadsheetStore();
  const setActiveSurface = store((s) => s.setActiveSurface);
  const setActiveSheetId = store((s) => s.setActiveSheetId);
  const setGlobalActiveSurface = useSpreadsheetStore((s) => s.setActiveSurface);
  const setGlobalActiveSheetId = useSpreadsheetStore((s) => s.setActiveSheetId);

  const handlePointerDown = () => {
    setActiveSurface(embedId, tableId);
    setActiveSheetId(embedId);
    setGlobalActiveSurface(embedId, tableId);
    setGlobalActiveSheetId(embedId);
  };

  return (
    <div className="embedded-spreadsheet-surface" onPointerDownCapture={handlePointerDown}>
      <SpreadsheetGrid tableId={tableId} />
    </div>
  );
};
