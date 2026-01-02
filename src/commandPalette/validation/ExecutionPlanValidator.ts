import type { ExecutionPlan } from '../interpretation/ExecutionPlan';

export type ValidationResult = {
  valid: boolean;
  reason?: string;
};

export const allowedActions = [
  'FORMULA_INSERT',
  'VALUE_FILL',
  'RANGE_TRANSFORM',
  'CLEAR_CONTENT',
  'COPY_PATTERN',
  'find_average',
] as const;

const isAllowedAction = (action: string) =>
  (allowedActions as readonly string[]).includes(action);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const hasValidTarget = (target: ExecutionPlan['target']) => {
  if (!target || typeof target !== 'object') return false;
  const { range, column, cell } = target;
  const fields = [range, column, cell].filter((field) => field !== undefined);
  if (fields.length !== 1) return false;
  if (range !== undefined) return isNonEmptyString(range);
  if (column !== undefined) return isNonEmptyString(column);
  if (cell !== undefined) return isNonEmptyString(cell);
  return false;
};

export const validateExecutionPlan = (plan: ExecutionPlan): ValidationResult => {
  if (!plan || typeof plan !== 'object') return { valid: false, reason: 'invalid_plan' };
  if (!isAllowedAction(plan.action)) return { valid: false, reason: 'invalid_action' };
  if (!hasValidTarget(plan.target)) return { valid: false, reason: 'invalid_target' };
  if (!isPlainObject(plan.parameters)) return { valid: false, reason: 'invalid_parameters' };
  if (!plan.source || typeof plan.source !== 'object') return { valid: false, reason: 'invalid_source' };
  if (plan.source.kind !== 'prompt' && plan.source.kind !== 'suggestion') {
    return { valid: false, reason: 'invalid_source' };
  }
  if (!isNonEmptyString(plan.source.value)) {
    return { valid: false, reason: 'invalid_source' };
  }
  return { valid: true };
};
