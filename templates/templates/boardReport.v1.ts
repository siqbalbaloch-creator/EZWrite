import type { TemplateDefinition } from '../types';

export const boardReportV1: TemplateDefinition = {
  id: 'board-report-v1',
  version: '1',
  name: 'Board Report (v1)',
  requiredSections: [
    {
      role: 'Executive Summary',
      requiredBlocks: [{ type: 'text', required: true }],
    },
    {
      role: 'Financial Performance',
      requiredBlocks: [
        { type: 'spreadsheet', required: true },
        { type: 'derived_table', required: true },
      ],
    },
    {
      role: 'Key Insights',
      requiredBlocks: [{ type: 'insight', required: true }],
    },
    {
      role: 'Risks & Notes',
      requiredBlocks: [{ type: 'text', required: false }],
    },
  ],
  requiredBindings: [
    { from: 'insight', to: 'derived_table' },
    { from: 'insight', to: 'spreadsheet' },
  ],
};
