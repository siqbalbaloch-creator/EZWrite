import { useMemo } from 'react';
import { useDataStoreStore } from '../stores/dataStoreStore';
import { useSpreadsheetStore, parseCellId } from '../stores/spreadsheetStore';
import type { CanvasSection } from '../canvas/blockTypes';
import type { ContextAnalyzerResult, FocusedBlockType } from './contextTypes';

interface ContextAnalyzerInput {
  focusBlockId: string | null;
  sections: CanvasSection[];
}

const mapBlockType = (type: string): FocusedBlockType => {
  if (type === 'derived_table') return 'derived';
  return (type as FocusedBlockType) ?? null;
};

const resolveBlockType = (focusBlockId: string | null, sections: CanvasSection[]): FocusedBlockType => {
  if (!focusBlockId) return null;
  for (const section of sections) {
    const found = section.blocks.find((block) => block.id === focusBlockId);
    if (found) return mapBlockType(found.type);
  }
  return null;
};

const computeSpreadsheetContext = (selectedCells: Set<string>) => {
  const hasSelection = selectedCells.size > 0;
  const rows = new Set<number>();
  const cols = new Set<number>();
  for (const cellId of selectedCells) {
    const parsed = parseCellId(cellId);
    rows.add(parsed.row);
    cols.add(parsed.col);
  }
  return {
    hasSelection,
    selectedCellCount: selectedCells.size,
    selectedRowCount: rows.size,
    selectedColumnCount: cols.size,
    isSingleCell: selectedCells.size === 1,
    isRange: selectedCells.size > 1,
  };
};

export const useContextAnalyzer = ({ focusBlockId, sections }: ContextAnalyzerInput): ContextAnalyzerResult => {
  const selectedCells = useSpreadsheetStore((s) => s.selectedCells);
  const tablesById = useDataStoreStore((s) => s.dataStore?.tables);
  const chartsById = useDataStoreStore((s) => s.dataStore?.charts);

  const result = useMemo(() => {
    const spreadsheetContext = hasSelection(selectedCells)
      ? computeSpreadsheetContext(selectedCells)
      : {
          hasSelection: false,
          selectedCellCount: 0,
          selectedRowCount: 0,
          selectedColumnCount: 0,
          isSingleCell: false,
          isRange: false,
        };

    const documentContext = {
      tableCount: tablesById ? Object.keys(tablesById).length : 0,
      chartCount: chartsById ? Object.keys(chartsById).length : 0,
      outdatedBlockCount: 0,
    };

    return {
      activeBlockId: focusBlockId,
      activeBlockType: resolveBlockType(focusBlockId, sections),
      spreadsheetContext,
      documentContext,
    };
  }, [focusBlockId, sections, selectedCells, tablesById, chartsById]);

  return result;
};

const hasSelection = (selectedCells: Set<string>) => selectedCells.size > 0;
