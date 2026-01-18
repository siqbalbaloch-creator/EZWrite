import { useSyncExternalStore } from 'react';
import type { LockRecord } from '../../lock/types';

let currentRecord: LockRecord | null = null;
const listeners = new Set<() => void>();

const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

export const getLockRecord = (): LockRecord | null => currentRecord;

export const setLockRecord = (record: LockRecord | null) => {
  currentRecord = record;
  notifyListeners();
};

export const subscribeToLockState = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useLockRecord = (): LockRecord | null =>
  useSyncExternalStore(subscribeToLockState, () => currentRecord, () => currentRecord);

export const useIsDocumentLocked = (): boolean => Boolean(useLockRecord());
