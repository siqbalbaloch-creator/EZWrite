import { boardReportV1 } from './templates/boardReport.v1';
import { fpnaMonthlyReviewV1 } from './templates/fpnaMonthly.v1';
import { accreditationKpiReportV1 } from './templates/accreditationKpi.v1';
import type { TemplateDefinition } from './types';

export const TEMPLATES: TemplateDefinition[] = [
  boardReportV1,
  fpnaMonthlyReviewV1,
  accreditationKpiReportV1,
];

export const ACTIVE_TEMPLATE_ID = 'board-report-v1';

export const getTemplateById = (id: string): TemplateDefinition | undefined =>
  TEMPLATES.find((template) => template.id === id);
