// editorStore.ts - UPDATED with document types + workspace linkage

import { create } from 'zustand';
import { useWorkspaceStore, WorkspaceType } from './workspaceStore';

export type DocumentType = 'report' | 'spreadsheet' | 'presentation' | 'canvas';

export interface Document {
  id: string;
  title: string;
  type: DocumentType;
  content: string; // HTML for documents, JSON for spreadsheets
  createdAt: Date;
  updatedAt: Date;
  isModified: boolean;
  icon: string; // Emoji icon for tab

  // 🔗 Link each document to a workspace
  workspaceId?: string;
}

interface EditorState {
  documents: Document[];
  activeDocumentId: string | null;
  
  // AI Provider Selection (shared between AIAssistantPanel and CommandPalette)
  selectedAIProvider: 'openai' | 'claude';
  setSelectedAIProvider: (provider: 'openai' | 'claude') => void;
  
  addDocument: (type: DocumentType) => void;
  removeDocument: (id: string) => void;
  updateDocument: (id: string, content: string) => void;
  setActiveDocument: (id: string) => void;
  getActiveDocument: () => Document | null;
  updateDocumentTitle: (id: string, title: string) => void;
  duplicateDocument: () => string | null;
}

// Generate unique ID
const generateId = () =>
  `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

// Get icon for document type
const getIconForType = (type: DocumentType): string => {
  switch (type) {
    case 'report':
      return '📄';
    case 'spreadsheet':
      return '📊';
    case 'presentation':
      return '📽️';
    case 'canvas':
      return '🖼️';
    default:
      return '📄';
  }
};

// Get default title for type
const getDefaultTitle = (type: DocumentType): string => {
  switch (type) {
    case 'report':
      return 'Untitled Document';
    case 'spreadsheet':
      return 'Untitled Spreadsheet';
    case 'presentation':
      return 'Untitled Presentation';
    case 'canvas':
      return 'Untitled Canvas';
    default:
      return 'Untitled';
  }
};

// Get default content for type
const getDefaultContent = (type: DocumentType): string => {
  switch (type) {
    case 'report':
      return '<p></p>';
    case 'spreadsheet':
      return '{}'; // Empty spreadsheet data
    case 'presentation':
      return '{}'; // Empty presentation data
    case 'canvas':
      return '<p></p>';
    default:
      return '<p></p>';
  }
};

// Map our document types to workspace types
const mapDocumentTypeToWorkspaceType = (type: DocumentType): WorkspaceType => {
  switch (type) {
    case 'report':
      return 'document';
    case 'spreadsheet':
      return 'spreadsheet';
    case 'presentation':
      return 'presentation';
    case 'canvas':
      return 'document';
    default:
      return 'general';
  }
};

export const useEditorStore = create<EditorState>((set, get) => ({
  documents: [],
  activeDocumentId: null,
  
  // AI Provider Selection - defaults to OpenAI
  selectedAIProvider: 'openai',
  setSelectedAIProvider: (provider) => set({ selectedAIProvider: provider }),

  addDocument: (type: DocumentType) => {
    const title = getDefaultTitle(type);

    // 🧠 Create a workspace for this document (unified architecture)
    const workspaceType = mapDocumentTypeToWorkspaceType(type);
    const workspaceId = useWorkspaceStore
      .getState()
      .createWorkspace(workspaceType, title);

    const newDoc: Document = {
      id: generateId(),
      title,
      type,
      content: getDefaultContent(type),
      createdAt: new Date(),
      updatedAt: new Date(),
      isModified: false,
      icon: getIconForType(type),

      // 🔗 Link to workspace
      workspaceId,
    };

    set((state) => ({
      documents: [...state.documents, newDoc],
      activeDocumentId: newDoc.id,
    }));
  },

  removeDocument: (id: string) => {
    set((state) => {
      const newDocs = state.documents.filter((doc) => doc.id !== id);
      let newActiveId = state.activeDocumentId;

      // If removing active document, switch to another
      if (id === state.activeDocumentId) {
        if (newDocs.length > 0) {
          const index = state.documents.findIndex((doc) => doc.id === id);
          newActiveId =
            newDocs[Math.max(0, index - 1)]?.id || newDocs[0]?.id || null;
        } else {
          newActiveId = null;
        }
      }

      return {
        documents: newDocs,
        activeDocumentId: newActiveId,
      };
    });
  },

  updateDocument: (id: string, content: string) => {
    set((state) => {
      const wsStore = useWorkspaceStore.getState();

      const updatedDocs = state.documents.map((doc) => {
        if (doc.id !== id) return doc;

        const updated: Document = {
          ...doc,
          content,
          updatedAt: new Date(),
          isModified: true,
        };

        // 🔁 Mirror into workspaceStore (safe dual-write)
        if (updated.workspaceId) {
          try {
            // content is HTML string now; cast to any until we fully migrate
            wsStore.updateContent(updated.workspaceId, content as any);
          } catch (err) {
            console.warn(
              '[editorStore] Failed to sync content to workspaceStore',
              err,
            );
          }
        }

        return updated;
      });

      return { documents: updatedDocs };
    });
  },

  setActiveDocument: (id: string) => {
    set({ activeDocumentId: id });

    // Optional: also mark this workspace as active (if linked)
    const doc = get().documents.find((d) => d.id === id);
    if (doc?.workspaceId) {
      const wsStore = useWorkspaceStore.getState();
      wsStore.setActiveWorkspace(doc.workspaceId);
    }
  },

  getActiveDocument: () => {
    const state = get();
    return (
      state.documents.find((doc) => doc.id === state.activeDocumentId) || null
    );
  },

  duplicateDocument: () => {
    const state = get();
    const active = state.documents.find((doc) => doc.id === state.activeDocumentId);
    if (!active) return null;

    const workspaceType = mapDocumentTypeToWorkspaceType(active.type);
    const workspaceId = useWorkspaceStore
      .getState()
      .createWorkspace(workspaceType, `${active.title} (Copy)`);

    const duplicate: Document = {
      ...active,
      id: generateId(),
      title: `${active.title} (Copy)`,
      createdAt: new Date(),
      updatedAt: new Date(),
      isModified: false,
      workspaceId,
    };

    set((state) => ({
      documents: [...state.documents, duplicate],
      activeDocumentId: duplicate.id,
    }));

    return duplicate.id;
  },

  updateDocumentTitle: (id: string, title: string) => {
    set((state) => {
      const wsStore = useWorkspaceStore.getState();

      const updatedDocs = state.documents.map((doc) => {
        if (doc.id !== id) return doc;

        const updated: Document = {
          ...doc,
          title,
          updatedAt: new Date(),
        };

        // Keep workspace name in sync
        if (updated.workspaceId) {
          try {
            const { workspaces } = wsStore;
            const ws = workspaces[updated.workspaceId];
            if (ws) {
              wsStore.updateContent(updated.workspaceId, ws.content); // noop placeholder if you later store title separately
            }
          } catch (err) {
            console.warn(
              '[editorStore] Failed to sync title to workspaceStore',
              err,
            );
          }
        }

        return updated;
      });

      return { documents: updatedDocs };
    });
  },
}));
