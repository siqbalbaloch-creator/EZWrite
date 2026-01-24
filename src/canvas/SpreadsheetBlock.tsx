import React, { useEffect, useState } from 'react';
import { EmbeddedSpreadsheetSurface } from '../components/Spreadsheet/EmbeddedSpreadsheetSurface';
import { SpreadsheetStoreProvider } from './SpreadsheetStoreProvider';
import { SourceImportDialog } from '../components/DataIngestion/SourceImportDialog';

interface SpreadsheetBlockProps {
  tableId: string;
  embedId: string;
  onInsertSource?: (sourceId: string) => void;
}

export const SpreadsheetBlock: React.FC<SpreadsheetBlockProps> = ({
  tableId,
  embedId,
  onInsertSource,
}) => {
  const [isImportOpen, setIsImportOpen] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleImportEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ blockId: string }>).detail;
      if (detail?.blockId !== embedId) return;
      setIsImportOpen(true);
    };
    window.addEventListener('spreadsheet-block-import', handleImportEvent as EventListener);
    return () => {
      window.removeEventListener('spreadsheet-block-import', handleImportEvent as EventListener);
    };
  }, [embedId]);

  return (
    <SpreadsheetStoreProvider blockId={embedId}>
      <div className="canvas-spreadsheet-block">
        <EmbeddedSpreadsheetSurface tableId={tableId} embedId={embedId} />
      </div>
      <SourceImportDialog
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onInsertSource={(sourceId) => onInsertSource?.(sourceId)}
      />
    </SpreadsheetStoreProvider>
  );
};
