import type { ValidationResult } from '../aggregator/types';
import type { AggregationAppendix } from './types';

export const buildAggregationAppendixFromValidation = (
  results: ValidationResult[],
): AggregationAppendix => ({
  entries: results.map((result) => ({
    sources: result.logic.sources,
    joins: result.logic.joins,
    unitChecks: result.logic.unitChecks,
    aggregations: result.logic.aggregations,
    composedTable: result.composedTable,
    validationErrors: result.validationErrors,
  })),
});
