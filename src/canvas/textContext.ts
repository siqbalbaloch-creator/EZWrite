export interface TextContext {
  kind: 'text';
  blockId: string;
  hasSelection: boolean;
  selectionLength: number;
  selectionStart: number;
  selectionEnd: number;
  selectedText?: string;
}
