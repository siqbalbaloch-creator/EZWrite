export interface Document {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  wordCount: number;
}

export interface Tab {
  id: string;
  documentId: string;
  title: string;
  isDirty: boolean;
  isActive: boolean;
}

export interface EditorState {
  activeTabId: string | null;
  tabs: Tab[];
  documents: Map<string, Document>;
}