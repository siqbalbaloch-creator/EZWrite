import { create } from 'zustand';

export interface Document {
  id: string;
  title: string;
  content: string;
  filePath?: string;
  lastModified: Date;
}

interface DocumentStore {
  documents: Document[];
  activeDocumentId: string | null;
  addDocument: (title?: string) => string;
  updateDocument: (id: string, updates: Partial<Document>) => void;
  deleteDocument: (id: string) => void;
  setActiveDocument: (id: string) => void;
  getActiveDocument: () => Document | undefined;
}

export const useDocumentStore = create<DocumentStore>((set, get) => ({
  documents: [],
  activeDocumentId: null,

  addDocument: (title = 'Untitled') => {
    const newDoc: Document = {
      id: Date.now().toString(),
      title,
      content: '',
      filePath: undefined,
      lastModified: new Date(),
    };
    
    set((state) => ({
      documents: [...state.documents, newDoc],
      activeDocumentId: newDoc.id,
    }));
    
    return newDoc.id;
  },

  updateDocument: (id, updates) => {
    set((state) => ({
      documents: state.documents.map((doc) =>
        doc.id === id
          ? { ...doc, ...updates, lastModified: new Date() }
          : doc
      ),
    }));
  },

  deleteDocument: (id) => {
    set((state) => {
      const newDocuments = state.documents.filter((doc) => doc.id !== id);
      const newActiveId =
        state.activeDocumentId === id
          ? newDocuments[0]?.id || null
          : state.activeDocumentId;

      return {
        documents: newDocuments,
        activeDocumentId: newActiveId,
      };
    });
  },

  setActiveDocument: (id) => {
    set({ activeDocumentId: id });
  },

  getActiveDocument: () => {
    const state = get();
    return state.documents.find((doc) => doc.id === state.activeDocumentId);
  },
}))