import type { BlockType } from '../canvas/blockTypes';

type DateInput = string | number | Date | null | undefined;

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  text: 'Text block',
  spreadsheet: 'Spreadsheet',
  chart: 'Chart',
  derived_table: 'Derived table',
  insight: 'Insight',
  compound: 'Compound block',
};

const parseDateInput = (value: DateInput): Date | null => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const parseBlockIdTimestamp = (blockId?: string | null): Date | null => {
  if (!blockId) return null;
  const match = blockId.match(/block-(\d{10,})-/);
  if (!match) return null;
  const millis = Number(match[1]);
  if (!Number.isFinite(millis)) return null;
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? null : date;
};

const parseTableIdTimestamp = (tableId?: string | null): Date | null => {
  if (!tableId) return null;
  const match = tableId.match(/table_(\d{10,})_/);
  if (!match) return null;
  const millis = Number(match[1]);
  if (!Number.isFinite(millis)) return null;
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDateLabel = (date: Date | null): string => {
  if (!date) return 'unknown';
  return date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });
};

const formatTypeLabel = (type?: string | null): string => {
  if (!type) return 'Block';
  const key = type as BlockType;
  if (BLOCK_TYPE_LABELS[key]) return BLOCK_TYPE_LABELS[key];
  return type
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export const formatBlockReferenceLabel = (params: {
  title?: string | null;
  type?: string | null;
  blockId?: string | null;
  createdAt?: DateInput;
}): string => {
  const title = params.title?.trim();
  if (title) return title;
  const typeLabel = formatTypeLabel(params.type);
  const createdAt =
    parseDateInput(params.createdAt) ?? parseBlockIdTimestamp(params.blockId);
  const dateLabel = formatDateLabel(createdAt);
  return `${typeLabel} (created ${dateLabel})`;
};

export const formatTableReferenceLabel = (params: {
  name?: string | null;
  tableId?: string | null;
  createdAt?: DateInput;
}): string => {
  const name = params.name?.trim();
  if (name) return name;
  const createdAt =
    parseDateInput(params.createdAt) ?? parseTableIdTimestamp(params.tableId);
  const dateLabel = formatDateLabel(createdAt);
  return `Table (created ${dateLabel})`;
};
