import type { Editor } from '@tiptap/react';

export type TextFormattingAction =
  | 'bold'
  | 'italic'
  | 'bullet'
  | 'numbered'
  | 'clearFormatting'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'clearParagraphFormatting';

export const applyTextFormattingAction = (editor: Editor, action: TextFormattingAction) => {
  switch (action) {
    case 'bold':
      editor.chain().focus().toggleBold().run();
      break;
    case 'italic':
      editor.chain().focus().toggleItalic().run();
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
    case 'alignLeft':
      editor.chain().focus().setTextAlign('left').run();
      break;
    case 'alignCenter':
      editor.chain().focus().setTextAlign('center').run();
      break;
    case 'alignRight':
      editor.chain().focus().setTextAlign('right').run();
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
