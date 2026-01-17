import { create } from 'zustand';

export type SourceColumnType = 'number' | 'text' | 'date' | 'currency' | 'percent';

export type SourceColumnMapping = {
  id: string;
  index: number;
  sourceName: string;
  mappedName: string;
  type: SourceColumnType;
  unit: string;
};

export type SourceSnapshot = {
  fileName: string;
  fileType: 'csv' | 'tsv' | 'xlsx';
  fileHash: string;
  fileSize: number;
  lastModified: number;
  sheetName: string;
  importedAt: string;
};

export type SourceSchemaVersion = {
  versionId: string;
  createdAt: string;
  fileHash: string;
  sheetName: string;
  columnCount: number;
  rowCount: number;
  columns: SourceColumnMapping[];
};

export type SourceRecord = {
  id: string;
  sourceKey: string;
  name: string;
  snapshot: SourceSnapshot;
  columns: string[];
  rows: string[][];
  mapping: SourceColumnMapping[];
  schemaVersionId: string;
};

export type SourceSchemaMemory = {
  sourceKey: string;
  versions: SourceSchemaVersion[];
};

interface SourceRegistryState {
  sources: Record<string, SourceRecord>;
  schemaMemory: Record<string, SourceSchemaMemory>;
  addSource: (source: SourceRecord) => void;
  listSources: () => SourceRecord[];
  getSource: (id: string) => SourceRecord | null;
  getSchemaMemory: (sourceKey: string) => SourceSchemaMemory | null;
  addSchemaVersion: (sourceKey: string, version: SourceSchemaVersion) => void;
}

const SCHEMA_MEMORY_KEY = 'ezwrite:schemaMemory';

const loadSchemaMemory = (): Record<string, SourceSchemaMemory> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SCHEMA_MEMORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SourceSchemaMemory>;
    return parsed || {};
  } catch {
    return {};
  }
};

const persistSchemaMemory = (memory: Record<string, SourceSchemaMemory>) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SCHEMA_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // ignore persistence errors
  }
};

export const useSourceRegistryStore = create<SourceRegistryState>((set, get) => ({
  sources: {},
  schemaMemory: loadSchemaMemory(),
  addSource: (source) => {
    set((state) => ({
      sources: {
        ...state.sources,
        [source.id]: source,
      },
    }));
  },
  listSources: () => Object.values(get().sources),
  getSource: (id) => get().sources[id] || null,
  getSchemaMemory: (sourceKey) => get().schemaMemory[sourceKey] || null,
  addSchemaVersion: (sourceKey, version) => {
    set((state) => {
      const existing = state.schemaMemory[sourceKey];
      const nextVersions = existing ? [...existing.versions, version] : [version];
      const nextMemory = {
        ...state.schemaMemory,
        [sourceKey]: { sourceKey, versions: nextVersions },
      };
      persistSchemaMemory(nextMemory);
      return { schemaMemory: nextMemory };
    });
  },
}));
