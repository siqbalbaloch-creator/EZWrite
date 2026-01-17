export type TraceabilityAssertionCategory =
  | 'direction'
  | 'rank'
  | 'threshold'
  | 'stability';

export interface AssertionBindingMetadata {
  assertionId: string;
  blockId: string;
  blockType: 'text' | 'insight' | 'derived_table' | 'chart';
  statement: string;
  category: TraceabilityAssertionCategory;
  metricId: string;
  metricName: string;
  entityScopeId: string;
  entityScopeLabel?: string;
  entityId?: string | null;
  entityLabel?: string | null;
  aggregationId: string;
  aggregationLabel?: string;
  timeGranularityId: string;
  timeGranularityLabel?: string;
  selectionStart?: number;
  selectionEnd?: number;
  sourceBlockIds?: string[];
  derivedBlockIds?: string[];
  chartBlockIds?: string[];
  predicate?: string;
  thresholdDetail?: string;
  ruleDetail?: string;
}

type TraceabilityListener = () => void;

let assertionBindings = new Map<string, AssertionBindingMetadata>();
const listeners = new Set<TraceabilityListener>();

const normalizeId = (value: string) => value.trim();

const notifyListeners = () => {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
};

export const registerAssertionBinding = (binding: AssertionBindingMetadata) => {
  const id = normalizeId(binding.assertionId);
  if (!id) return;
  assertionBindings.set(id, { ...binding, assertionId: id });
  notifyListeners();
};

export const unregisterAssertionBinding = (assertionId: string) => {
  const id = normalizeId(assertionId);
  if (!id) return;
  if (assertionBindings.delete(id)) {
    notifyListeners();
  }
};

export const getAssertionBinding = (assertionId: string): AssertionBindingMetadata | null => {
  const id = normalizeId(assertionId);
  if (!id) return null;
  return assertionBindings.get(id) ?? null;
};

export const getAssertionBindingsForBlock = (blockId: string): AssertionBindingMetadata[] => {
  const normalized = normalizeId(blockId);
  if (!normalized) return [];
  return Array.from(assertionBindings.values()).filter(
    (binding) => normalizeId(binding.blockId) === normalized,
  );
};

export const getUniqueAssertionBindingForBlock = (
  blockId: string,
): AssertionBindingMetadata | null => {
  const matches = getAssertionBindingsForBlock(blockId);
  return matches.length === 1 ? matches[0] : null;
};

export const findAssertionBindingForSelection = (
  blockId: string,
  selectionStart: number,
  selectionEnd: number,
): AssertionBindingMetadata | null => {
  if (!Number.isFinite(selectionStart) || !Number.isFinite(selectionEnd)) return null;
  const matches = getAssertionBindingsForBlock(blockId).filter((binding) => {
    if (!Number.isFinite(binding.selectionStart) || !Number.isFinite(binding.selectionEnd)) {
      return false;
    }
    return (
      binding.selectionStart === selectionStart &&
      binding.selectionEnd === selectionEnd
    );
  });
  return matches.length === 1 ? matches[0] : null;
};

export const subscribeAssertionBindings = (listener: TraceabilityListener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
