import type { ContextSnapshot } from '../context/ContextAnalyzer';

export type ExecutionTarget = {
  range?: string;
  column?: string;
  cell?: string;
};

export type ExecutionPlan = {
  action: string;
  target: ExecutionTarget;
  parameters: Record<string, unknown>;
  source: {
    kind: 'prompt' | 'suggestion';
    value: string;
  };
};

export type InterpretationInput = {
  prompt?: string;
  suggestionId?: string;
  context: ContextSnapshot;
};

const normalizeInput = (input: InterpretationInput) => {
  const prompt = (input.prompt ?? '').trim();
  const suggestionId = (input.suggestionId ?? '').trim();
  if (prompt) {
    return { kind: 'prompt' as const, value: prompt };
  }
  return { kind: 'suggestion' as const, value: suggestionId };
};

export const interpretToExecutionPlan = (input: InterpretationInput): ExecutionPlan => {
  const source = normalizeInput(input);
  return {
    action: 'UNSUPPORTED',
    target: {},
    parameters: {},
    source,
  };
};
