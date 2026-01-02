import { create } from "zustand";

/* -----------------------------
   Unified Workspace Data Model
-------------------------------- */

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;

  // WRITE MODE
  content: any[]; // TipTap JSON blocks

  // DATA MODE
  tables: Record<string, Table>;

  // PRESENT MODE
  slides: Record<string, Slide>;

  // INSIGHT MODE
  insights: Insight[];

  // META
  metadata: WorkspaceMetadata;
}

export type WorkspaceType =
  | "document"
  | "spreadsheet"
  | "presentation"
  | "exam"
  | "finance"
  | "marketing"
  | "research"
  | "general";

export interface Table {
  id: string;
  name: string;
  rows: number;
  cols: number;
  cells: Record<string, Cell>;
}

export interface Cell {
  id: string;      // "A1"
  value: string | number;
  formula?: string;
  computedValue?: string | number;
}

export interface Slide {
  id: string;
  title: string;
  content: string[]; // will expand later
}

export interface Insight {
  id: string;
  type: "risk" | "trend" | "summary" | "warning";
  message: string;
  severity?: "low" | "medium" | "high";
  affectedBlocks?: string[];
  affectedTables?: string[];
}

export interface WorkspaceMetadata {
  workspaceType: WorkspaceType;
  exportOptions: string[];
  lastInsightUpdate?: string;
}

/* -----------------------------
   Store
-------------------------------- */

interface WorkspaceStore {
  workspaces: Record<string, Workspace>;
  activeWorkspaceId: string | null;

  createWorkspace: (type: WorkspaceType, name?: string) => string;
  setActiveWorkspace: (id: string) => void;
  updateContent: (id: string, content: any[]) => void;
  updateTable: (id: string, tableId: string, table: Table) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  workspaces: {},
  activeWorkspaceId: null,

  createWorkspace: (type, name = "Untitled Workspace") => {
    const id = crypto.randomUUID();

    const newWorkspace: Workspace = {
      id,
      name,
      type,
      content: [],
      tables: {},
      slides: {},
      insights: [],
      metadata: {
        workspaceType: type,
        exportOptions: []
      }
    };

    set((state) => ({
      workspaces: { ...state.workspaces, [id]: newWorkspace },
      activeWorkspaceId: id
    }));

    return id;
  },

  setActiveWorkspace: (id) => set({ activeWorkspaceId: id }),

  updateContent: (workspaceId, content) => {
    set((state) => {
      const ws = state.workspaces[workspaceId];
      if (!ws) return state;
      return {
        workspaces: {
          ...state.workspaces,
          [workspaceId]: { ...ws, content }
        }
      };
    });
  },

  updateTable: (workspaceId, tableId, table) => {
    set((state) => {
      const ws = state.workspaces[workspaceId];
      if (!ws) return state;
      return {
        workspaces: {
          ...state.workspaces,
          [workspaceId]: {
            ...ws,
            tables: {
              ...ws.tables,
              [tableId]: table
            }
          }
        }
      };
    });
  }
}));
