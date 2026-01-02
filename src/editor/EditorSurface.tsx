// EditorSurface.tsx - headless editor core for reuse

import React, { useCallback, useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { enableImageWrapper, enableImageResize } from '../utils/imageWrapper';
import { useEditorStore } from '../stores/editorStore';
import { editorExtensions } from '../utils/editorExtensions';
import '../components/Editor/EditorComponent.css';
import '../utils/resizableStyles.css';
import { TextContext } from '../canvas/textContext';
import { TextActionHandler } from '../ai/previewTypes';
import CommandPalette from '../components/Editor/CommandPalette';

interface EditorSurfaceProps {
  blockId?: string;
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
}

export const EditorSurface: React.FC<EditorSurfaceProps> = ({
  blockId,
  onTextContextChange,
  onTextActionRegister,
}) => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const editor = useEditor({
    extensions: editorExtensions,
    content: activeDoc?.content || '',
    onUpdate: ({ editor }) => {
      if (activeDoc) {
        const html = editor.getHTML();
        updateDocument(activeDoc.id, html);
      }
    },
  });

  useEffect(() => {
    if (!editor || !activeDoc) return;
    enableImageWrapper();
    enableImageResize();
  }, [editor, activeDoc]);

  const buildContext = useCallback((): TextContext => {
    const selection = editor.state.selection;
    const hasSelection = !selection.empty;
    const selectionLength = Math.max(selection.to - selection.from, 0);
    const selectedText = hasSelection
      ? editor.state.doc.textBetween(selection.from, selection.to, '\n')
      : undefined;
    return {
      kind: 'text',
      blockId: blockId ?? 'text',
      hasSelection,
      selectionLength,
      selectionStart: selection.from,
      selectionEnd: selection.to,
      selectedText,
    };
  }, [blockId, editor]);

  const lastContextKeyRef = useRef<string>('');

  useEffect(() => {
    if (!editor) return undefined;

    const emitContext = (context: TextContext | null) => {
      const key = context
        ? `${context.blockId}-${context.hasSelection}-${context.selectionLength}-${context.selectedText ?? ''}`
        : 'null';
      if (lastContextKeyRef.current === key) return;
      lastContextKeyRef.current = key;
      onTextContextChange?.(context);
    };

    const update = () => {
      const context = buildContext();
      emitContext(context);
    };

    const handleBlur = () => {
      emitContext(null);
    };

    editor.on('selectionUpdate', update);
    editor.on('focus', update);
    editor.on('blur', handleBlur);

    return () => {
      editor.off('selectionUpdate', update);
      editor.off('focus', update);
      editor.off('blur', handleBlur);
      emitContext(null);
    };
  }, [buildContext, editor, onTextContextChange]);

  useEffect(() => {
    if (!editor || !blockId) return undefined;
    const handler: TextActionHandler = {
      applyEdit: (payload) => {
        editor
          .chain()
          .focus()
          .insertContentAt(
            { from: payload.selectionStart, to: payload.selectionEnd },
            payload.proposedText,
          )
          .run();
      },
      restoreSelection: (from, to) => {
        editor.chain().focus().setTextSelection({ from, to }).run();
      },
    };
    onTextActionRegister?.(blockId, handler);
    return () => {
      onTextActionRegister?.(blockId, null);
    };
  }, [blockId, editor, onTextActionRegister]);

  if (!editor || !activeDoc) {
    return null;
  }

  return (
    <div className="editor-page">
      <CommandPalette editor={editor} blockId={blockId ?? null} />
      <EditorContent editor={editor} />
    </div>
  );
};
