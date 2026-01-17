import React, { useState } from 'react';
import { EmbeddedSpreadsheetSurface } from '../components/Spreadsheet/EmbeddedSpreadsheetSurface';
import { SpreadsheetStoreProvider } from './SpreadsheetStoreProvider';
import { useSpreadsheetStore } from '../stores/spreadsheetStore';
import { SourceImportDialog } from '../components/DataIngestion/SourceImportDialog';
import { SourceLibraryDialog } from '../components/DataIngestion/SourceLibraryDialog';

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
  const activeSurfaceId = useSpreadsheetStore((s) => s.activeSurfaceId);
  const isActive = activeSurfaceId === embedId;
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSourceLibraryOpen, setIsSourceLibraryOpen] = useState(false);

  return (
    <SpreadsheetStoreProvider blockId={embedId}>
      <div className="canvas-spreadsheet-block">
        {isActive && (
          <div className="canvas-spreadsheet-toolbar">
            <button
              type="button"
              className="canvas-spreadsheet-action"
              onClick={() => setIsImportOpen(true)}
            >
              Import source
            </button>
            <button
              type="button"
              className="canvas-spreadsheet-action"
              onClick={() => setIsSourceLibraryOpen(true)}
            >
              Insert source
            </button>
          </div>
        )}
        <EmbeddedSpreadsheetSurface tableId={tableId} embedId={embedId} />
      </div>
      <SourceImportDialog
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
      />
      <SourceLibraryDialog
        isOpen={isSourceLibraryOpen}
        onClose={() => setIsSourceLibraryOpen(false)}
        onInsertSource={(sourceId) => onInsertSource?.(sourceId)}
      />
    </SpreadsheetStoreProvider>
  );
};
