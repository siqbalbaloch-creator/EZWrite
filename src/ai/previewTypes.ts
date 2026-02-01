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
  resolveTextRange?: (payload: {
    selectionStart: number;
    selectionEnd: number;
    originalText: string;
    anchorNodeId?: string | null;
    sentenceRange?: { start: number; end: number } | null;
    sentenceRangeMode?: 'doc' | 'paragraph';
    sentenceHash?: string;
    sentenceText?: string;
  }) => {
    from: number;
    to: number;
    text?: string;
    paragraphStart?: number;
    paragraphNodeId?: string | null;
    relativeStart?: number;
    relativeEnd?: number;
  } | null;
}
