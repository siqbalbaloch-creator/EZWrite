import type { TemplateDefinition } from '../types';

export const fpnaMonthlyReviewV1: TemplateDefinition = {
  id: 'fpna-monthly-review-v1',
  version: '1',
  name: 'FP&A Monthly Review (v1)',
  requiredSections: [
    {
      role: 'Overview',
      requiredBlocks: [{ type: 'text', required: true }],
    },
    {
      role: 'Actuals vs Budget',
      requiredBlocks: [
        { type: 'spreadsheet', required: true },
        { type: 'derived_table', required: true },
      ],
    },
    {
      role: 'Variance Analysis',
      requiredBlocks: [{ type: 'insight', required: true }],
    },
    {
      role: 'Commentary',
      requiredBlocks: [{ type: 'text', required: true }],
    },
  ],
  requiredBindings: [{ from: 'insight', to: 'derived_table' }],
};
