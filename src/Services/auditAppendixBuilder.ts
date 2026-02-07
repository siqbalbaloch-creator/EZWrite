import type { PresentationPreviewSource } from './presentationPreviewState';
import type { PresentationExportSlide } from './presentationExportModel';
import type { Assertion } from '../truth/assertions';
import type { AssertionEvaluationResult } from './assertionEvaluationRegistry';
import type { TableData, ColumnSchema } from '../models/dataStore';
import type { SourceRecord } from '../stores/sourceRegistryStore';
import type { DerivedTableBlock, SpreadsheetViewBlock, InsightBlock, ChartBlock, CompoundBlock } from '../canvas/blockTypes';
import { buildAssertionEvaluationKey, buildAssertionScopeKey } from './assertionEvaluationRegistry';
import { resolveBlockById, resolveInsightContent } from './presentationContentRegistry';
import { computeFileHash } from '../utils/dataIngestion';

type SourceReceipt = {
  name: string;
  id: string;
  type: 'Spreadsheet' | 'CSV' | 'API' | 'Derived';
  snapshotTimestamp: string;
  hash: string;
};

type AssertionLedgerEntry = {
  text: string;
  type: string;
  logicSummary: string;
  status: 'Valid' | 'Contradicted' | 'Resolved' | 'Overridden';
  overrideLabel: string;
  justification: string;
  resolver: string;
  resolutionTimestamp: string;
  orderGroup: number;
};

type InsightDisclosureEntry = {
  title: string;
  sourceBlocks: string;
  measures: string;
  rankingLogic: string;
  thresholds: string;
  acceptance: 'Accepted' | 'Dismissed';
};

type AuditAppendixInput = {
  source: PresentationPreviewSource;
  assertions: Assertion[];
  evaluationResults: Map<string, AssertionEvaluationResult>;
  getTable: (tableId: string) => TableData | null;
  getSource: (sourceId: string) => SourceRecord | null;
};

const LINE_LENGTH_CAP = 80;
const MAX_LINES_PER_SLIDE = 16;

const wrapLine = (line: string) => {
  const words = line.split(/\s+/).filter(Boolean);
  const wrapped: string[] = [];
  let current = '';
  words.forEach((word) => {
    if (current.length + word.length + 1 > LINE_LENGTH_CAP) {
      wrapped.push(current.trim());
      current = `${word} `;
    } else {
      current += `${word} `;
    }
  });
  if (current.trim()) {
    wrapped.push(current.trim());
  }
  return wrapped.join('\n');
};

const countWrappedLines = (paragraph: string) =>
  wrapLine(paragraph)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean).length || 1;

const chunkParagraphs = (paragraphs: string[]) => {
  if (!paragraphs.length) return [['No entries recorded.']];
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentLines = 0;
  paragraphs.forEach((paragraph) => {
    const paraLines = countWrappedLines(paragraph);
    const nextLines = currentLines + paraLines + (current.length ? 1 : 0);
    if (current.length && nextLines > MAX_LINES_PER_SLIDE) {
      chunks.push(current);
      current = [paragraph];
      currentLines = paraLines;
    } else {
      current.push(paragraph);
      currentLines = nextLines;
    }
  });
  if (current.length) chunks.push(current);
  return chunks;
};

const formatTimestamp = (value: unknown): string => {
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    return value.trim();
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return '';
};

const formatSourceType = (record: SourceRecord | null): SourceReceipt['type'] => {
  if (!record) return 'Spreadsheet';
  switch (record.snapshot.fileType) {
    case 'csv':
    case 'tsv':
      return 'CSV';
    case 'xlsx':
    default:
      return 'Spreadsheet';
  }
};

const normalizeColumnName = (value: string | undefined | null, index: number) => {
  const trimmed = String(value ?? '').trim();
  return trimmed || `Column ${index + 1}`;
};

const buildRowsFromTable = (table: TableData, columns: ColumnSchema[]) => {
  if (table.rowData && table.rowData.length > 0) {
    return table.rowData.map((row) =>
      columns.map((column) => row.values?.[column.id] ?? ''),
    );
  }
  const rowCount = table.rows ?? 0;
  const colCount = columns.length;
  const rows: Array<Array<string | number | boolean | null>> = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row: Array<string | number | boolean | null> = [];
    for (let colIndex = 0; colIndex < colCount; colIndex += 1) {
      const colLetter = String.fromCharCode(65 + colIndex);
      const cellKey = `${colLetter}${rowIndex + 1}`;
      const value = table.cells?.[cellKey]?.value ?? '';
      row.push(value);
    }
    rows.push(row);
  }
  return rows;
};

const buildTabularHashPayload = (
  columns: string[],
  rows: Array<Array<string | number | boolean | null>>,
) => {
  const header = columns.join('|');
  const body = rows
    .map((row) => row.map((cell) => String(cell ?? '')).join('|'))
    .join('|');
  return `${header}|${body}`;
};

const hashPayload = async (payload: string): Promise<string> => {
  const encoder = new TextEncoder();
  const buffer = encoder.encode(payload).buffer;
  return computeFileHash(buffer);
};

const collectSourceDependencies = (
  source: PresentationPreviewSource,
): { sourceBlockIds: Set<string>; externalSourceIds: Set<string> } => {
  const visited = new Set<string>();
  const sourceBlockIds = new Set<string>();
  const externalSourceIds = new Set<string>();

  const walkBlock = (blockId?: string | null) => {
    if (!blockId) return;
    const normalized = blockId.trim();
    if (!normalized || visited.has(normalized)) return;
    visited.add(normalized);
    const block = resolveBlockById(normalized);
    if (!block) return;

    switch (block.type) {
      case 'spreadsheet': {
        sourceBlockIds.add(block.id);
        break;
      }
      case 'derived_table': {
        sourceBlockIds.add(block.id);
        const derived = block as DerivedTableBlock;
        derived.sources?.forEach((sourceItem) => {
          if (sourceItem.blockId) {
            walkBlock(sourceItem.blockId);
          } else if (sourceItem.sourceId && sourceItem.type !== 'source') {
            // Backfill older records where sourceId held the block id.
            walkBlock(sourceItem.sourceId);
          }
          if (sourceItem.type === 'source' && sourceItem.sourceId) {
            externalSourceIds.add(sourceItem.sourceId);
          }
        });
        if (derived.sourceBlockId) {
          walkBlock(derived.sourceBlockId);
        }
        break;
      }
      case 'chart': {
        const chart = block as ChartBlock;
        if (chart.derivedTableBlockId) {
          walkBlock(chart.derivedTableBlockId);
        }
        break;
      }
      case 'insight': {
        const insight = block as InsightBlock;
        if (insight.sourceBlockId) {
          walkBlock(insight.sourceBlockId);
        }
        break;
      }
      case 'compound': {
        const compound = block as CompoundBlock;
        compound.childBlockIds?.forEach((childId) => walkBlock(childId));
        break;
      }
      default:
        break;
    }
  };

  source.map.slides.forEach((slide) => {
    slide.sourceBlockIds?.forEach((blockId) => walkBlock(blockId));
  });

  return { sourceBlockIds, externalSourceIds };
};

const buildSourceReceipts = async (
  input: AuditAppendixInput,
): Promise<SourceReceipt[]> => {
  const { sourceBlockIds, externalSourceIds } = collectSourceDependencies(input.source);
  const receipts: SourceReceipt[] = [];

  for (const externalId of externalSourceIds) {
    const record = input.getSource(externalId);
    if (!record) {
      throw new Error(`Source record missing for ${externalId}`);
    }
    const snapshot = record.snapshot;
    const snapshotTimestamp =
      formatTimestamp(snapshot.importedAt) || formatTimestamp(snapshot.lastModified);
    if (!snapshotTimestamp) {
      throw new Error(`Snapshot timestamp missing for source ${record.id}`);
    }
    const hash = snapshot.fileHash?.trim();
    if (!hash) {
      throw new Error(`Source hash missing for source ${record.id}`);
    }
    const name =
      record.name?.trim() || snapshot.fileName?.trim() || 'Source';
    receipts.push({
      name,
      id: record.id,
      type: formatSourceType(record),
      snapshotTimestamp,
      hash,
    });
  }

  for (const blockId of sourceBlockIds) {
    const block = resolveBlockById(blockId);
    if (!block) {
      throw new Error(`Source block missing for ${blockId}`);
    }
    if (block.type === 'spreadsheet') {
      const spreadsheet = block as SpreadsheetViewBlock;
      const table = input.getTable(spreadsheet.tableId);
      if (!table) {
        throw new Error(`Spreadsheet data missing for ${spreadsheet.tableId}`);
      }
      const columns = (table.columns ?? []).map((column, index) =>
        normalizeColumnName(column?.name, index),
      );
      const rows = buildRowsFromTable(table, table.columns ?? []);
      const payload = buildTabularHashPayload(columns, rows);
      const hash = await hashPayload(payload);
      const snapshotTimestamp =
        formatTimestamp(table.updatedAt) || formatTimestamp(table.createdAt);
      if (!snapshotTimestamp) {
        throw new Error(`Snapshot timestamp missing for spreadsheet ${spreadsheet.tableId}`);
      }
      receipts.push({
        name: (table.name ?? block.title ?? 'Spreadsheet').trim(),
        id: spreadsheet.tableId,
        type: 'Spreadsheet',
        snapshotTimestamp,
        hash,
      });
    }

    if (block.type === 'derived_table') {
      const derived = block as DerivedTableBlock;
      const columns = (derived.resolvedData?.columns ?? derived.columns ?? []).map(
        (column, index) => normalizeColumnName(String(column ?? ''), index),
      );
      const rows = (derived.resolvedData?.rows ?? derived.rows ?? []).map((row) =>
        row.map((cell) => cell ?? ''),
      );
      const payload = buildTabularHashPayload(columns, rows);
      const hash = await hashPayload(payload);
      const snapshotTimestamp = formatTimestamp(derived.generatedAt);
      if (!snapshotTimestamp) {
        throw new Error(`Snapshot timestamp missing for derived table ${derived.id}`);
      }
      receipts.push({
        name: (derived.title ?? 'Derived table').trim(),
        id: derived.id,
        type: 'Derived',
        snapshotTimestamp,
        hash,
      });
    }
  }

  return receipts.sort((a, b) => {
    const typeOrder = (value: SourceReceipt['type']) => {
      switch (value) {
        case 'Spreadsheet':
          return 0;
        case 'CSV':
          return 1;
        case 'API':
          return 2;
        case 'Derived':
        default:
          return 3;
      }
    };
    const typeDelta = typeOrder(a.type) - typeOrder(b.type);
    if (typeDelta !== 0) return typeDelta;
    const nameDelta = a.name.localeCompare(b.name);
    if (nameDelta !== 0) return nameDelta;
    return a.id.localeCompare(b.id);
  });
};

const buildAssertionLedger = (
  assertions: Assertion[],
  evaluationResults: Map<string, AssertionEvaluationResult>,
): AssertionLedgerEntry[] => {
  return assertions
    .map((assertion) => {
      const scopeKey = buildAssertionScopeKey(assertion);
      const evalKey = buildAssertionEvaluationKey(assertion.id, scopeKey);
      const evaluation = evaluationResults.get(evalKey) ?? null;
      const statusLabel: AssertionLedgerEntry['status'] = (() => {
        switch (assertion.status) {
          case 'OVERRIDDEN':
            return 'Overridden';
          case 'CONTRADICTED':
            return 'Contradicted';
          case 'UNBOUND':
            return 'Resolved';
          case 'BOUND':
          default:
            return 'Valid';
        }
      })();
      const orderGroup =
        statusLabel === 'Valid' || statusLabel === 'Contradicted'
          ? 0
          : statusLabel === 'Resolved'
            ? 1
            : 2;
      const scopeParts = [
        assertion.scope?.timeRangeLabel || assertion.scope?.timeRangeId,
        assertion.scope?.segmentLabel || assertion.scope?.segmentId,
      ].filter(Boolean);
      const logicBlocks = (assertion.logicBlocks ?? [])
        .map((block) => `${block.label}: ${block.value}`)
        .filter(Boolean);
      const logicSummaryParts = [
        `Metric: ${assertion.metricLabel || assertion.metricId}`,
        scopeParts.length ? `Scope: ${scopeParts.join(' / ')}` : null,
        logicBlocks.length ? `Logic: ${logicBlocks.join('; ')}` : null,
      ].filter(Boolean);
      const override = assertion.override;
      const resolutionTimestamp =
        override?.timestamp ??
        evaluation?.evaluatedAt ??
        assertion.updatedAt ??
        assertion.createdAt;
      return {
        text: assertion.statement || '(Unlabeled assertion)',
        type: assertion.type || 'unknown',
        logicSummary: logicSummaryParts.join(' | ') || 'None recorded',
        status: statusLabel,
        overrideLabel: override ? 'Override applied' : 'None',
        justification: override?.justification?.trim() || 'None',
        resolver: override?.userId?.trim() || (override ? 'Unknown' : 'None'),
        resolutionTimestamp: formatTimestamp(resolutionTimestamp) || 'Unknown',
        orderGroup,
      };
    })
    .sort((a, b) => {
      if (a.orderGroup !== b.orderGroup) return a.orderGroup - b.orderGroup;
      const textDelta = a.text.localeCompare(b.text);
      if (textDelta !== 0) return textDelta;
      return a.type.localeCompare(b.type);
    });
};

const buildInsightDisclosure = (source: PresentationPreviewSource): InsightDisclosureEntry[] => {
  const insightBlocks = new Map<string, InsightBlock>();
  source.map.slides.forEach((slide) => {
    slide.sourceBlockIds?.forEach((blockId) => {
      const block = resolveBlockById(blockId);
      if (block && block.type === 'insight') {
        insightBlocks.set(block.id, block as InsightBlock);
      }
    });
  });

  const entries: InsightDisclosureEntry[] = [];
  insightBlocks.forEach((block) => {
    const content = resolveInsightContent(block.id);
    const title =
      content?.title?.trim() ||
      block.manualTitle?.trim() ||
      'Insight';
    const handle = block.traceabilityHandle;
    const sourceBlocks =
      handle?.sourceBlockIds?.length
        ? handle.sourceBlockIds.join(', ')
        : block.sourceBlockId || 'Unassigned';
    const measures = handle?.metricName?.trim() || 'Not recorded';
    const acceptance =
      content && content.paragraphs?.length ? 'Accepted' : 'Dismissed';
    entries.push({
      title,
      sourceBlocks,
      measures,
      rankingLogic: 'None recorded',
      thresholds: 'None recorded',
      acceptance,
    });
  });

  return entries.sort((a, b) => {
    const titleDelta = a.title.localeCompare(b.title);
    if (titleDelta !== 0) return titleDelta;
    return a.sourceBlocks.localeCompare(b.sourceBlocks);
  });
};

const renderSectionParagraphs = (title: string, entries: string[]) => {
  const chunks = chunkParagraphs(entries);
  return chunks.map((paragraphs, index) => ({
    title: index === 0 ? title : `${title} (continued)`,
    text: paragraphs.join('\n\n'),
  }));
};

const formatSourceReceiptParagraph = (entry: SourceReceipt) =>
  [
    `Source: ${entry.name}`,
    `ID: ${entry.id}`,
    `Type: ${entry.type}`,
    `Snapshot: ${entry.snapshotTimestamp}`,
    `Hash: ${entry.hash}`,
  ].join('\n');

const formatAssertionParagraph = (entry: AssertionLedgerEntry) =>
  [
    `Assertion: ${entry.text}`,
    `Type: ${entry.type}`,
    `Logic: ${entry.logicSummary}`,
    `Status: ${entry.status}`,
    `Override: ${entry.overrideLabel}`,
    `Justification: ${entry.justification}`,
    `Resolver: ${entry.resolver}`,
    `Resolution: ${entry.resolutionTimestamp}`,
  ].join('\n');

const formatInsightParagraph = (entry: InsightDisclosureEntry) =>
  [
    `Insight: ${entry.title}`,
    `Source blocks: ${entry.sourceBlocks}`,
    `Contributing measures: ${entry.measures}`,
    `Ranking / comparison logic: ${entry.rankingLogic}`,
    `Thresholds: ${entry.thresholds}`,
    `Acceptance: ${entry.acceptance}`,
  ].join('\n');

export const buildAuditAppendixSlides = async (
  input: AuditAppendixInput,
): Promise<PresentationExportSlide[]> => {
  if (!input.source) {
    throw new Error('Audit appendix source is unavailable.');
  }

  const sourceReceipts = await buildSourceReceipts(input);
  const assertionEntries = buildAssertionLedger(input.assertions, input.evaluationResults);
  const insightEntries = buildInsightDisclosure(input.source);

  const sourceParagraphs = sourceReceipts.map(formatSourceReceiptParagraph);
  const assertionParagraphs = assertionEntries.map(formatAssertionParagraph);
  const insightParagraphs = insightEntries.map(formatInsightParagraph);

  const sections = [
    {
      key: 'sources',
      title: 'Audit Appendix — Source Receipts',
      paragraphs: sourceParagraphs,
    },
    {
      key: 'assertions',
      title: 'Audit Appendix — Assertion Ledger',
      paragraphs: assertionParagraphs,
    },
    {
      key: 'insights',
      title: 'Audit Appendix — Insight Disclosure',
      paragraphs: insightParagraphs,
    },
  ];

  const slides: PresentationExportSlide[] = [];
  sections.forEach((section) => {
    const chunks = renderSectionParagraphs(section.title, section.paragraphs);
    chunks.forEach((chunk, index) => {
      slides.push({
        slideId: `appendix_${section.key}_${index + 1}`,
        slideType: 'appendix',
        title: chunk.title,
        contentBlocks: [{ kind: 'text', text: chunk.text }],
        sourceBlockIds: [],
        isAppendix: true,
      });
    });
  });

  return slides;
};
