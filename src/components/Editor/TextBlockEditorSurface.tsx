import React, { useEffect } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { editorExtensions } from '../../utils/editorExtensions';
import './TextBlockEditorSurface.css';

interface TextBlockEditorSurfaceProps {
  content?: string;
  onContentChange?: (html: string) => void;
}

export const TextBlockEditorSurface: React.FC<TextBlockEditorSurfaceProps> = ({
  content = '',
  onContentChange,
}) => {
  const editor = useEditor({
    extensions: editorExtensions,
    content,
    onUpdate: ({ editor }) => {
      onContentChange?.(editor.getHTML());
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content || '', false);
    }
  }, [content, editor]);

  if (!editor) return null;

  return (
    <div className="text-block-editor">
      <EditorContent editor={editor} />
    </div>
  );
};
