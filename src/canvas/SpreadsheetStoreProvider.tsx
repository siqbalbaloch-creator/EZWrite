import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { createSpreadsheetStore } from '../stores/spreadsheetStore';

const spreadsheetStoreRegistry = new Map<string, ReturnType<typeof createSpreadsheetStore>>();

const registerSpreadsheetStore = (blockId: string, store: ReturnType<typeof createSpreadsheetStore>) => {
  spreadsheetStoreRegistry.set(blockId, store);
};

const unregisterSpreadsheetStore = (blockId: string) => {
  spreadsheetStoreRegistry.delete(blockId);
};

export const getSpreadsheetStoreByBlockId = (blockId: string | null) => {
  if (!blockId) return null;
  return spreadsheetStoreRegistry.get(blockId) ?? null;
};

const SpreadsheetStoreContext = createContext<ReturnType<typeof createSpreadsheetStore> | null>(null);

interface SpreadsheetStoreProviderProps {
  blockId: string;
  children: ReactNode;
}

export const SpreadsheetStoreProvider = ({ blockId, children }: SpreadsheetStoreProviderProps) => {
  const store = useMemo(() => createSpreadsheetStore(), [blockId]);

  useEffect(() => {
    registerSpreadsheetStore(blockId, store);
    return () => {
      unregisterSpreadsheetStore(blockId);
    };
  }, [blockId, store]);

  useEffect(() => {
    store.getState().initFormulaEngine();
  }, [store]);

  return (
    <SpreadsheetStoreContext.Provider value={store}>
      {children}
    </SpreadsheetStoreContext.Provider>
  );
};

export const useIsolatedSpreadsheetStore = () => {
  const store = useContext(SpreadsheetStoreContext);
  if (!store) {
    throw new Error('useIsolatedSpreadsheetStore must be used within a SpreadsheetStoreProvider');
  }
  return store;
};
