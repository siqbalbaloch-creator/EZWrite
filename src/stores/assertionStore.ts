import { create } from 'zustand';
import type {
  Assertion,
  AssertionStatus,
  AssertionType,
  RankPolarity,
  ThresholdPolarity,
  DirectionalPolarity,
} from '../truth/assertions';
import type { AssertionEvaluationResult } from '../Services/assertionEvaluationRegistry';
import { getContradictedAssertionIds } from '../Services/assertionEvaluationRegistry';

type AssertionStore = {
  assertions: Assertion[];
  evaluationResults: Map<string, AssertionEvaluationResult>;
  addAssertion: (assertion: Assertion) => void;
  updateAssertion: (id: string, updates: Partial<Assertion>) => void;
  removeAssertion: (id: string) => void;
  getAssertion: (id: string) => Assertion | null;
  getAssertionsForBlock: (blockId: string) => Assertion[]; 
  setEvaluationResults: (results: AssertionEvaluationResult[]) => void;
  recomputeContradictions: () => void;
};

const normalizeId = (value: string) => value.trim();

const buildScopeKey = (assertion: Assertion) => {
  const timeKey = assertion.scope.timeRangeId || assertion.scope.timeRangeLabel || 'none';
  const segmentKey = assertion.scope.segmentId || assertion.scope.segmentLabel || 'none';
  return [normalizeId(assertion.metricId), timeKey, segmentKey].join('|');
};

const detectDirectionalConflicts = (items: Assertion[]) => {
  const byKey = new Map<string, Assertion[]>();
  items.forEach((item) => {
    if (item.type !== 'directional') return;
    const key = buildScopeKey(item);
    const existing = byKey.get(key) ?? [];
    existing.push(item);
    byKey.set(key, existing);
  });
  const conflicts = new Set<string>();
  byKey.forEach((group) => {
    const directions = new Map<DirectionalPolarity, Assertion[]>();
    group.forEach((item) => {
      const polarity = item.polarity as DirectionalPolarity | undefined;
      if (!polarity) return;
      const list = directions.get(polarity) ?? [];
      list.push(item);
      directions.set(polarity, list);
    });
    if (directions.size > 1) {
      directions.forEach((list) => {
        list.forEach((item) => conflicts.add(item.id));
      });
    }
  });
  return conflicts;
};

const detectThresholdConflicts = (items: Assertion[]) => {
  const byKey = new Map<string, Assertion[]>();
  items.forEach((item) => {
    if (item.type !== 'threshold') return;
    const thresholdValue = item.thresholdValue;
    if (!Number.isFinite(thresholdValue)) return;
    const key = `${buildScopeKey(item)}|${thresholdValue}`;
    const existing = byKey.get(key) ?? [];
    existing.push(item);
    byKey.set(key, existing);
  });
  const conflicts = new Set<string>();
  byKey.forEach((group) => {
    const polarities = new Map<ThresholdPolarity, Assertion[]>();
    group.forEach((item) => {
      const polarity = item.polarity as ThresholdPolarity | undefined;
      if (!polarity) return;
      const list = polarities.get(polarity) ?? [];
      list.push(item);
      polarities.set(polarity, list);
    });
    if (polarities.size > 1) {
      polarities.forEach((list) => {
        list.forEach((item) => conflicts.add(item.id));
      });
    }
  });
  return conflicts;
};

const detectRankConflicts = (items: Assertion[]) => {
  const byKey = new Map<string, Assertion[]>();
  items.forEach((item) => {
    if (item.type !== 'rank') return;
    const rankValue = item.rankValue;
    if (!Number.isFinite(rankValue)) return;
    const key = `${buildScopeKey(item)}|${rankValue}`;
    const existing = byKey.get(key) ?? [];
    existing.push(item);
    byKey.set(key, existing);
  });
  const conflicts = new Set<string>();
  byKey.forEach((group) => {
    const polarities = new Map<RankPolarity, Assertion[]>();
    group.forEach((item) => {
      const polarity = item.polarity as RankPolarity | undefined;
      if (!polarity) return;
      const list = polarities.get(polarity) ?? [];
      list.push(item);
      polarities.set(polarity, list);
    });
    if (polarities.size > 1) {
      polarities.forEach((list) => {
        list.forEach((item) => conflicts.add(item.id));
      });
    }
  });
  return conflicts;
};

const updateContradictionStatuses = (assertions: Assertion[]) => {
  const active = assertions.filter(
    (item) => (item.status === 'BOUND' || item.status === 'CONTRADICTED') && !item.override,
  );
  const conflicts = new Set<string>();
  [detectDirectionalConflicts, detectThresholdConflicts, detectRankConflicts].forEach(
    (detector) => {
      detector(active).forEach((id) => conflicts.add(id));
    },
  );
  const evaluationContradictions = getContradictedAssertionIds();
  let changed = false;
  const next = assertions.map((item) => {
    if (item.status === 'OVERRIDDEN') return item;
    if (item.status === 'UNBOUND') return item;
    if (
      (conflicts.has(item.id) || evaluationContradictions.has(item.id)) &&
      item.status !== 'CONTRADICTED'
    ) {
      changed = true;
      return { ...item, status: 'CONTRADICTED', updatedAt: Date.now() };
    }
    if (
      !conflicts.has(item.id) &&
      !evaluationContradictions.has(item.id) &&
      item.status === 'CONTRADICTED'
    ) {
      changed = true;
      return { ...item, status: 'BOUND', updatedAt: Date.now() };
    }
    return item;
  });
  return changed ? next : assertions;
};

export const useAssertionStore = create<AssertionStore>((set, get) => ({
  assertions: [],
  evaluationResults: new Map(),
  addAssertion: (assertion) => {
    set((state) => ({
      assertions: updateContradictionStatuses([...state.assertions, assertion]),
    }));
  },
  updateAssertion: (id, updates) => {
    set((state) => ({
      assertions: updateContradictionStatuses(
        state.assertions.map((item) =>
          normalizeId(item.id) === normalizeId(id)
            ? { ...item, ...updates, updatedAt: Date.now() }
            : item,
        ),
      ),
    }));
  },
  removeAssertion: (id) => {
    set((state) => ({
      assertions: updateContradictionStatuses(
        state.assertions.filter((item) => normalizeId(item.id) !== normalizeId(id)),
      ),
    }));
  },
  getAssertion: (id) =>
    get().assertions.find((item) => normalizeId(item.id) === normalizeId(id)) ?? null,
  getAssertionsForBlock: (blockId) =>
    get().assertions.filter(
      (item) => normalizeId(item.textBlockId) === normalizeId(blockId),
    ),
  setEvaluationResults: (results) => {
    const next = new Map<string, AssertionEvaluationResult>();
    results.forEach((result) => {
      const id = normalizeId(result.assertionId);
      if (!id) return;
      next.set(id, { ...result, assertionId: id });
    });
    set({ evaluationResults: next });
  },
  recomputeContradictions: () => {
    set((state) => ({
      assertions: updateContradictionStatuses(state.assertions),
    }));
  },
}));
