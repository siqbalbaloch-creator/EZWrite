import { createHash } from 'node:crypto';
import type { SourceSnapshot } from '../aggregator/types';
import type { SourceHash } from './types';

const buildSerializableSnapshot = (snapshot: SourceSnapshot): string => {
  const columnOrder = snapshot.columns.map((column) => column.name);
  const rowPayload = snapshot.rows
    .map((row) =>
      columnOrder
        .map((column) => String(row[column] ?? ''))
        .join('|'),
    )
    .join('|');

  return `${snapshot.sourceId}|${columnOrder.join(',')}|${rowPayload}`;
};

export const hashSourceSnapshot = (snapshot: SourceSnapshot): SourceHash => {
  const serializable = buildSerializableSnapshot(snapshot);
  const hash = createHash('sha256').update(serializable).digest('hex');
  return {
    sourceId: snapshot.sourceId,
    hash,
    columns: snapshot.columns.map((column) => column.name),
    rowCount: snapshot.rows.length,
  };
};
