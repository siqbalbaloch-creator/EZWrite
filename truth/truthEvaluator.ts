import type { AssertionGrammar, TruthReport, LogicView } from './types';
import type { AssertionBinding } from './types';

const safeNumber = (value?: number): number | undefined =>
  value !== undefined && Number.isFinite(value) ? value : undefined;

  const evaluateAssertion = (
    assertion: AssertionGrammar,
    binding: AssertionBinding | null,
    columnValues: number[],
  ): LogicView => {
  const result: LogicView = {
    originalText: assertion.originalText,
    parsed: assertion,
    binding,
    computed: {},
    evaluation: {
      status: 'UNBOUND',
      classification: 'NONE',
    },
    explain: [],
  };

  if (!binding) {
    result.explain.push('No binding could be resolved.');
    return result;
  }

  if (columnValues.length === 0) {
    result.explain.push('No column values available.');
    return result;
  }

  const lastValue = safeNumber(columnValues[columnValues.length - 1]);
  const priorValue =
    columnValues.length >= 2 ? safeNumber(columnValues[columnValues.length - 2]) : undefined;
  result.computed.lastValue = lastValue;
  result.computed.priorValue = priorValue;

  const setStatus = (status: LogicView['evaluation']['status']) => {
    result.evaluation.status = status;
  };

  if (lastValue === undefined) {
    result.explain.push('Last value is unavailable.');
    return result;
  }

  const evaluate = () => {
    switch (assertion.predicate) {
      case 'increased':
        if (priorValue === undefined) {
          return 'UNBOUND';
        }
        return lastValue > priorValue ? 'TRUE' : 'FALSE';
      case 'decreased':
        if (priorValue === undefined) {
          return 'UNBOUND';
        }
        return lastValue < priorValue ? 'TRUE' : 'FALSE';
      case 'remained_flat':
        if (priorValue === undefined) {
          return 'UNBOUND';
        }
        return lastValue === priorValue ? 'TRUE' : 'FALSE';
      case 'exceeded':
        if (assertion.threshold === undefined) return 'UNBOUND';
        return lastValue > assertion.threshold ? 'TRUE' : 'FALSE';
      case 'fell_below':
        if (assertion.threshold === undefined) return 'UNBOUND';
        return lastValue < assertion.threshold ? 'TRUE' : 'FALSE';
      default:
        return 'UNBOUND';
    }
  };

  const status = evaluate();
  setStatus(status);

  if (status === 'TRUE') {
    result.evaluation.classification = 'OK';
    result.explain.push('Assertion holds given the latest values.');
  } else if (status === 'FALSE') {
    result.evaluation.classification = 'CONTRADICTED';
    result.explain.push('Assertion contradicts the observed values.');
  }

  return result;
};

export const evaluateTruth = ({
  bindings,
}: {
  bindings: Array<{ assertion: AssertionGrammar; binding: AssertionBinding | null; columnValues: number[] }>;
}): TruthReport => {
  const logicViews = bindings.map(({ assertion, binding, columnValues }) =>
    evaluateAssertion(assertion, binding, columnValues),
  );

  const counts = {
    true: 0,
    false: 0,
    unbound: 0,
    stale: 0,
    contradicted: 0,
  };

  logicViews.forEach((view) => {
    const status = view.evaluation.status;
    if (status === 'TRUE') counts.true += 1;
    if (status === 'FALSE') {
      counts.false += 1;
      if (view.evaluation.classification === 'CONTRADICTED') {
        counts.contradicted += 1;
      }
    }
    if (status === 'UNBOUND') counts.unbound += 1;
    if (status === 'STALE') counts.stale += 1;
  });

  return {
    assertions: logicViews,
    counts,
  };
};
