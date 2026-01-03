import type { Editor } from '@tiptap/react';

export type TextFormattingAction =
  | 'bold'
  | 'italic'
  | 'bullet'
  | 'numbered'
  | 'clearFormatting'
  | 'clearInlineFormatting'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'justify'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'underline'
  | 'strikethrough'
  | 'subscript'
  | 'superscript'
  | 'increaseFontSize'
  | 'decreaseFontSize'
  | 'clearParagraphFormatting';

export const applyTextFormattingAction = (editor: Editor, action: TextFormattingAction) => {
  switch (action) {
    case 'bold':
      editor.chain().focus().toggleBold().run();
      break;
    case 'italic':
      editor.chain().focus().toggleItalic().run();
      break;
    case 'underline':
      editor.chain().focus().toggleUnderline().run();
      break;
    case 'strikethrough':
      editor.chain().focus().toggleStrike().run();
      break;
    case 'bullet':
      editor.commands.toggleBulletList();
      break;
    case 'numbered':
      editor.commands.toggleOrderedList();
      break;
    case 'clearFormatting':
      editor.chain().focus().clearNodes().unsetAllMarks().run();
      break;
    case 'clearInlineFormatting':
      editor.chain().focus().unsetColor().unsetHighlight().unsetFontSize().run();
      break;
    case 'alignLeft':
      editor.chain().focus().setTextAlign('left').run();
      break;
    case 'alignCenter':
      editor.chain().focus().setTextAlign('center').run();
      break;
    case 'alignRight':
      editor.chain().focus().setTextAlign('right').run();
      break;
    case 'justify':
      editor.chain().focus().setTextAlign('justify').run();
      break;
    case 'heading1':
      editor.chain().focus().setNode('heading', { level: 1 }).run();
      break;
    case 'heading2':
      editor.chain().focus().setNode('heading', { level: 2 }).run();
      break;
    case 'heading3':
      editor.chain().focus().setNode('heading', { level: 3 }).run();
      break;
    case 'subscript':
      editor.chain().focus().toggleSubscript().run();
      break;
    case 'superscript':
      editor.chain().focus().toggleSuperscript().run();
      break;
    case 'increaseFontSize':
      adjustFontSize(editor, 2);
      break;
    case 'decreaseFontSize':
      adjustFontSize(editor, -2);
      break;
    case 'clearParagraphFormatting':
      editor
        .chain()
        .focus()
        .setNode('paragraph')
        .unsetAllMarks()
        .setTextAlign('left')
        .run();
      break;
    default:
      break;
  }
};

const clampFontSize = (value: number) => Math.min(72, Math.max(8, value));

const adjustFontSize = (editor: Editor, delta: number) => {
  const fontSizeAttr = editor.getAttributes('textStyle').fontSize;
  let current = fontSizeAttr ? parseFloat(fontSizeAttr) : 16;
  if (Number.isNaN(current)) current = 16;
  const next = clampFontSize(current + delta);
  editor.chain().focus().setFontSize(`${next}px`).run();
};
