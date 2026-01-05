import type { DerivedTableBlock } from './blockTypes';

type DerivedTableListener = () => void;

const derivedTableStore = new Map<string, DerivedTableBlock>();
const derivedTableListeners = new Set<DerivedTableListener>();

const notifyDerivedTableListeners = () => {
  derivedTableListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  });
};

export const registerDerivedTableBlock = (block: DerivedTableBlock) => {
  const previous = derivedTableStore.get(block.id);
  if (previous === block) return;
  derivedTableStore.set(block.id, block);
  notifyDerivedTableListeners();
};

export const unregisterDerivedTableBlock = (blockId: string) => {
  if (!derivedTableStore.delete(blockId)) return;
  notifyDerivedTableListeners();
};

export const subscribeDerivedTableBlocks = (listener: DerivedTableListener) => {
  derivedTableListeners.add(listener);
  return () => {
    derivedTableListeners.delete(listener);
  };
};

export const getDerivedTableBlock = (blockId: string) => {
  return derivedTableStore.get(blockId) ?? null;
};

export const getDerivedTableBlocks = () => {
  return Array.from(derivedTableStore.values());
};
