import React from 'react';
import { EmbeddedSpreadsheetSurface } from '../components/Spreadsheet/EmbeddedSpreadsheetSurface';
import { SpreadsheetStoreProvider } from './SpreadsheetStoreProvider';

interface SpreadsheetBlockProps {
  tableId: string;
  embedId: string;
}

export const SpreadsheetBlock: React.FC<SpreadsheetBlockProps> = ({ tableId, embedId }) => (
  <SpreadsheetStoreProvider blockId={embedId}>
    <div className="canvas-spreadsheet-block">
      <EmbeddedSpreadsheetSurface tableId={tableId} embedId={embedId} />
    </div>
  </SpreadsheetStoreProvider>
);
