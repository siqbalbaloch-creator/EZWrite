import { useSyncExternalStore } from 'react';
import type { LockRecord } from '../../lock/types';
import { useEditorStore } from '../stores/editorStore';

const lockRecordsByDocumentId = new Map<string, LockRecord>();
const listeners = new Set<() => void>();

const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

const resolveDocumentId = (documentId?: string | null): string | null => {
  if (documentId) return documentId;
  return useEditorStore.getState().activeDocumentId ?? null;
};

export const getLockRecord = (documentId?: string | null): LockRecord | null => {
  const resolvedId = resolveDocumentId(documentId);
  if (!resolvedId) return null;
  return lockRecordsByDocumentId.get(resolvedId) ?? null;
};

export const setLockRecord = (record: LockRecord | null, documentId?: string | null) => {
  const resolvedId = resolveDocumentId(documentId);
  if (!resolvedId) return;
  if (!record) {
    if (!lockRecordsByDocumentId.has(resolvedId)) return;
    return;
  }
  if (lockRecordsByDocumentId.has(resolvedId)) return;
  lockRecordsByDocumentId.set(resolvedId, record);
  notifyListeners();
};

export const subscribeToLockState = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useLockRecord = (documentId?: string | null): LockRecord | null => {
  const activeDocumentId = useEditorStore((state) => state.activeDocumentId);
  const resolvedId = documentId ?? activeDocumentId;
  return useSyncExternalStore(
    subscribeToLockState,
    () => (resolvedId ? lockRecordsByDocumentId.get(resolvedId) ?? null : null),
    () => (resolvedId ? lockRecordsByDocumentId.get(resolvedId) ?? null : null),
  );
};

export const useIsDocumentLocked = (documentId?: string | null): boolean =>
  Boolean(useLockRecord(documentId));
