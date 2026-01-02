import type { ExecutionPlan } from '../interpretation/ExecutionPlan';
import { validateExecutionPlan } from '../validation/ExecutionPlanValidator';
import { executePlan, findAverageExecutor } from './ExecutionAdapter';

export type ExecutionOutcome = {
  success: boolean;
  reason?: string;
};

export const runExecutionPlan = (plan: ExecutionPlan): ExecutionOutcome => {
  const validation = validateExecutionPlan(plan);
  if (!validation.valid) {
    return { success: false, reason: validation.reason ?? 'invalid_plan' };
  }
  try {
    const result = executePlan(plan, { find_average: findAverageExecutor });
    if (!result.executed) {
      return { success: false, reason: result.rejection?.reason ?? 'rejected' };
    }
    return { success: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'execution_error';
    return { success: false, reason };
  }
};
