import type { CellValue, TableData } from '../../models/dataStore';
import type {
  CanvasSection,
  DerivedTableBlock,
  SpreadsheetViewBlock,
  TextBlock,
} from '../../canvas/blockTypes';
import type { GuidanceHint } from './types';
import { getTemplateGuidance } from './templateGuidance';

export interface GuidanceContext {
  sections: CanvasSection[];
  getTable: (tableId: string) => TableData | null;
}

const collapseSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();

const stripHtml = (value: string) => value.replace(/<[^>]+>/gi, ' ');

const normalizeText = (content: string) =>
  collapseSpaces(stripHtml(content.replace(/&nbsp;/gi, ' ')));

const PLACEHOLDER_TEXTS = new Set([
  'start typing…',
  'start typing...',
  'start typing',
]);

const MIN_NARRATIVE_LENGTH = 3;

const hasMeaningfulNarrative = (content: string) => {
  const normalized = normalizeText(content);
  if (normalized.length < MIN_NARRATIVE_LENGTH) return false;
  return !PLACEHOLDER_TEXTS.has(normalized.toLowerCase());
};

const placeholderColumnRegex = /^column\s*\d+$/i;

const hasMeaningfulColumnNames = (table: TableData): boolean => {
  const candidates = [
    ...(table.headers ?? []),
    ...(table.columns?.map((column) => column.name ?? '') ?? []),
  ].filter(Boolean) as string[];
  return candidates.some((name) => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    return !placeholderColumnRegex.test(trimmed);
  });
};

const valueHasContent = (value: CellValue | undefined | null) =>
  value !== null && value !== undefined && `${value}`.trim().length > 0;

const hasNonEmptyCellValue = (table: TableData): boolean => {
  const rowData = table.rowData ?? [];
  if (
    rowData.some((row) =>
      Object.values(row.values).some((value) => valueHasContent(value)),
    )
  ) {
    return true;
  }
  const cells = table.cells ?? {};
  return Object.values(cells).some((cell) => cell && valueHasContent(cell.value));
};

const spreadsheetHasMeaningfulData = (table: TableData | null): table is TableData => {
  if (!table) return false;
  return (
    hasMeaningfulColumnNames(table) ||
    hasNonEmptyCellValue(table)
  );
};

const normalizeSourceId = (id?: string | null) =>
  id?.trim() ? id!.trim() : null;

export const getCanvasGuidance = ({ sections, getTable }: GuidanceContext): GuidanceHint[] => {
  const textBlocks = sections.flatMap((section) =>
    section.blocks.filter((block): block is TextBlock => block.type === 'text'),
  );
  const narrativeBlocks = textBlocks.filter((block) =>
    hasMeaningfulNarrative(block.content ?? ''),
  );

  const spreadsheetBlocks = sections.flatMap((section) =>
    section.blocks.filter(
      (block): block is SpreadsheetViewBlock => block.type === 'spreadsheet',
    ),
  );
  const spreadsheetsWithData = spreadsheetBlocks.filter((block) =>
    spreadsheetHasMeaningfulData(getTable(block.tableId)),
  );

  const derivedTableBlocks = sections.flatMap((section) =>
    section.blocks.filter(
      (block): block is DerivedTableBlock => block.type === 'derived_table',
    ),
  );
  const derivedTableBlockIds = new Set<string>();
  const derivedTableTableIds = new Set<string>();
  derivedTableBlocks.forEach((derived) => {
    const blockId = normalizeSourceId(derived.sourceBlockId);
    if (blockId) derivedTableBlockIds.add(blockId);
    if (derived.sourceTableId?.trim()) {
      derivedTableTableIds.add(derived.sourceTableId.trim());
    }
  });

  const insightExists = sections.some((section) =>
    section.blocks.some((block) => block.type === 'insight'),
  );

  const hints: GuidanceHint[] = [];

  const shouldShowSpreadsheetGuidance =
    narrativeBlocks.length > 0 && spreadsheetBlocks.length === 0;
  if (shouldShowSpreadsheetGuidance) {
    hints.push({
      id: 'guidance_missing_spreadsheet',
      title: 'Missing data source',
      message: 'This narrative references data without a linked spreadsheet source.',
      target: 'Section toolbar → Add block → Spreadsheet',
    });
  }

  const spreadsheetsNeedingDerived = spreadsheetsWithData.filter((spreadsheet) => {
    if (derivedTableBlockIds.has(spreadsheet.id)) {
      return false;
    }
    if (spreadsheet.tableId && derivedTableTableIds.has(spreadsheet.tableId)) {
      return false;
    }
    return true;
  });
  const shouldShowDerivedTableGuidance = spreadsheetsNeedingDerived.length > 0;
  if (shouldShowDerivedTableGuidance) {
    hints.push({
      id: 'guidance_missing_derived_table',
      title: 'No derived view present',
      message: 'This spreadsheet contains raw data without a derived representation.',
      target: 'Section toolbar → Add block → Derived table',
    });
  }

  const hasDataBlock =
    spreadsheetsWithData.length > 0 ||
    derivedTableBlocks.some((derived) => derived.hasData);
  const shouldShowInsightGuidance =
    hasDataBlock && narrativeBlocks.length > 0 && !insightExists;
  if (shouldShowInsightGuidance) {
    hints.push({
      id: 'guidance_missing_insight',
      title: 'Insight structure missing',
      message: 'Data and narrative are present without an insight block.',
      target: 'Section toolbar → Add block → Insight',
    });
  }

  const templateHints = getTemplateGuidance(sections);
  return [...hints, ...templateHints];
};
