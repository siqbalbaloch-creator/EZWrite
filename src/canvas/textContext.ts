export interface TextContext {
  kind: 'text';
  blockId: string;
  hasSelection: boolean;
  selectionLength: number;
  selectionStart: number;
  selectionEnd: number;
  selectedText?: string;
}

export interface AssertionSelectionPayload {
  textBlockId: string;
  fromOffset: number;
  toOffset: number;
  selectedText: string;
  anchorNodeId?: string | null;
}

export type AssertionDraftStatus = 'draft';

export interface AssertionDraft {
  textBlockId: string;
  fromOffset: number;
  toOffset: number;
  selectedText: string;
  anchorNodeId?: string | null;
  status: AssertionDraftStatus;
}
