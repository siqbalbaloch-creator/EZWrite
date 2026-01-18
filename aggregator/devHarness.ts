import { createSourceSnapshot } from './SourceSnapshot';
import { Aggregator } from './Aggregator';

const sourceA = createSourceSnapshot(
  'sourceA',
  [
    { name: 'date' },
    { name: 'Revenue', unit: 'USD' },
  ],
  [
    { date: 1, Revenue: 100 },
    { date: 2, Revenue: 120 },
  ],
);

const sourceB = createSourceSnapshot(
  'sourceB',
  [
    { name: 'date' },
    { name: 'Cost', unit: 'EUR' },
  ],
  [
    { date: 1, Cost: 80 },
    { date: 2, Cost: 90 },
  ],
);

const planNoJoin = {
  sources: [sourceA, sourceB],
  joins: [],
  aggregations: [],
};

const planUnitMismatch = {
  sources: [sourceA, sourceB],
  joins: [
    {
      leftSourceId: 'sourceA',
      rightSourceId: 'sourceB',
      leftKey: 'date',
      rightKey: 'date',
      joinType: 'inner',
    },
  ],
  aggregations: [
    {
      alias: 'Profit',
      type: 'sum',
      terms: [
        { sourceId: 'sourceA', column: 'Revenue' },
        { sourceId: 'sourceB', column: 'Cost', multiplier: -1 },
      ],
    },
  ],
};

const planValid = {
  sources: [sourceA, sourceB],
  joins: [
    {
      leftSourceId: 'sourceA',
      rightSourceId: 'sourceB',
      leftKey: 'date',
      rightKey: 'date',
      joinType: 'inner',
    },
  ],
  aggregations: [
    {
      alias: 'Profit',
      type: 'sum',
      terms: [
        { sourceId: 'sourceA', column: 'Revenue', multiplier: 1 },
        { sourceId: 'sourceB', column: 'Cost', multiplier: -1 },
      ],
    },
  ],
};

console.log('No join spec:', Aggregator.execute(planNoJoin));
console.log('Unit mismatch:', Aggregator.execute(planUnitMismatch));
console.log('Valid plan:', Aggregator.execute(planValid));
