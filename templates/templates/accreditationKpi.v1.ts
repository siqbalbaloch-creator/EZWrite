import type { TemplateDefinition } from '../types';

export const accreditationKpiReportV1: TemplateDefinition = {
  id: 'accreditation-kpi-report-v1',
  version: '1',
  name: 'Accreditation KPI Report (v1)',
  requiredSections: [
    {
      role: 'Program Overview',
      requiredBlocks: [{ type: 'text', required: true }],
    },
    {
      role: 'KPI Data',
      requiredBlocks: [{ type: 'spreadsheet', required: true }],
    },
    {
      role: 'KPI Interpretation',
      requiredBlocks: [{ type: 'insight', required: true }],
    },
    {
      role: 'Evidence & Traceability',
      requiredBlocks: [{ type: 'derived_table', required: true }],
    },
  ],
  requiredBindings: [{ from: 'insight', to: 'spreadsheet' }],
};
