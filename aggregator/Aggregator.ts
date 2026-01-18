import {
  Aggregation,
  AggregationPlan,
  AggregationColumn,
  AggregatedTable,
  SourceSnapshot,
  ValidationResult,
  JoinSpec,
} from './types';
import { LogicView } from './LogicView';

const formatColumnKey = (sourceId: string, column: string) => `${sourceId}.${column}`;

const getColumnValue = (
  row: Record<string, number>,
  key: string,
): number | undefined => {
  const value = row[key];
  if (value === undefined) {
    return undefined;
  }
  return value;
};

const buildCombinedRows = (
  left: SourceSnapshot,
  right: SourceSnapshot,
  join: JoinSpec,
): { rows: Array<Record<string, number>>; errors: string[] } => {
  const errors: string[] = [];
  const leftKeyExists = left.columns.some((col) => col.name === join.leftKey);
  const rightKeyExists = right.columns.some((col) => col.name === join.rightKey);
  if (!leftKeyExists || !rightKeyExists) {
    errors.push(`Join columns missing: ${join.leftKey} or ${join.rightKey}`);
    return { rows: [], errors };
  }

  const rightIndex = new Map<number, Record<string, number>[]>();
  right.rows.forEach((row) => {
    const key = row[join.rightKey];
    if (!rightIndex.has(key)) {
      rightIndex.set(key, []);
    }
    rightIndex.get(key)!.push(row);
  });

  const combinedRows: Array<Record<string, number>> = [];
  left.rows.forEach((row) => {
    const key = row[join.leftKey];
    const matching = rightIndex.get(key) ?? [];
    if (!matching.length) {
      if (join.joinType === 'inner') {
        return;
      }
      const combined: Record<string, number> = {};
      left.columns.forEach((col) => {
        combined[formatColumnKey(left.sourceId, col.name)] = row[col.name];
      });
      combinedRows.push(combined);
      return;
    }

    matching.forEach((rightRow) => {
      const combined: Record<string, number> = {};
      left.columns.forEach((col) => {
        combined[formatColumnKey(left.sourceId, col.name)] = row[col.name];
      });
      right.columns.forEach((col) => {
        combined[formatColumnKey(right.sourceId, col.name)] = rightRow[col.name];
      });
      combinedRows.push(combined);
    });
  });

  return { rows: combinedRows, errors };
};

const validateUnits = (
  plan: AggregationPlan,
  columnsMap: Map<string, string | undefined>,
): string[] => {
  const errors: string[] = [];
  plan.aggregations.forEach((aggregation) => {
    const units = new Set<string>();
    aggregation.terms.forEach((term) => {
      const key = `${term.sourceId}.${term.column}`;
      const unit = columnsMap.get(key);
      if (unit) {
        units.add(unit);
      }
    });
    if (units.size > 1) {
      errors.push(`Unit mismatch in aggregation ${aggregation.alias}`);
    }
  });
  return errors;
};

export class Aggregator {
  static execute(plan: AggregationPlan): ValidationResult {
    const validationErrors: string[] = [];
    if (!plan.joins.length) {
      validationErrors.push('JOIN_REQUIRED');
      return {
        validationErrors,
        logic: {
          sources: plan.sources.map((source) => source.sourceId),
          joins: [],
          unitChecks: [],
          aggregations: [],
        },
      };
    }

    const join = plan.joins[0];
    const left = plan.sources.find((source) => source.sourceId === join.leftSourceId);
    const right = plan.sources.find((source) => source.sourceId === join.rightSourceId);
    if (!left || !right) {
      validationErrors.push('JOIN_SOURCES_MISSING');
      return {
        validationErrors,
        logic: {
          sources: plan.sources.map((source) => source.sourceId),
          joins: [],
          unitChecks: [],
          aggregations: [],
        },
      };
    }

    const { rows, errors: joinErrors } = buildCombinedRows(left, right, join);
    validationErrors.push(...joinErrors);
    if (!rows.length) {
      validationErrors.push('NO_ROWS_AFTER_JOIN');
    }

    const columnsMap = new Map<string, string | undefined>();
    [...left.columns, ...right.columns].forEach((column) => {
      const key = `${column.name}`;
      columnsMap.set(`${left.sourceId}.${column.name}`, column.unit);
      columnsMap.set(`${right.sourceId}.${column.name}`, column.unit);
    });

    const unitErrors = validateUnits(plan, columnsMap);
    validationErrors.push(...unitErrors);

    const logicView: LogicView = {
      sources: plan.sources.map((source) => source.sourceId),
      joins: [
        {
          left: join.leftSourceId,
          right: join.rightSourceId,
          leftKey: join.leftKey,
          rightKey: join.rightKey,
          type: join.joinType,
        },
      ],
      unitChecks: unitErrors,
      aggregations: plan.aggregations.map(
        (aggregation) =>
          `${aggregation.alias}: ${aggregation.type} over ${aggregation.terms
            .map((term) => `${term.sourceId}.${term.column}`)
            .join(', ')}`,
      ),
    };

    if (!rows.length || validationErrors.length) {
      return {
        validationErrors,
        logic: logicView,
      };
    }

    const aggregatedColumns: AggregationColumn[] = plan.aggregations.map((aggregation) => ({
      name: aggregation.alias,
      unit:
        aggregation.terms
          .map((term) => columnsMap.get(`${term.sourceId}.${term.column}`))
          .find(Boolean) ?? undefined,
    }));

    const composedRows = plan.aggregations.map((aggregation) => {
      const values = rows.map((row) =>
        aggregation.terms.reduce((sum, term) => {
          const key = `${term.sourceId}.${term.column}`;
          const value = getColumnValue(row, key);
          if (value === undefined) return sum;
          return sum + value * (term.multiplier ?? 1);
        }, 0),
      );
      const sum = values.reduce((acc, value) => acc + value, 0);
      const aggregatedValue =
        aggregation.type === 'avg' ? sum / (values.length || 1) : sum;
      return { [aggregation.alias]: aggregatedValue };
    });

    return {
      validationErrors,
      composedTable: {
        columns: aggregatedColumns,
        rows: composedRows,
      },
      logic: logicView,
    };
  }
}
