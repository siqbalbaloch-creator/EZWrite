export interface TextPreviewPayload {
  blockId: string;
  suggestionId: string;
  suggestionLabel: string;
  reason: string;
  selectionStart: number;
  selectionEnd: number;
  originalText: string;
  proposedText: string;
}

export interface TextActionHandler {
  applyEdit: (payload: TextPreviewPayload) => void;
  restoreSelection?: (from: number, to: number) => void;
}
