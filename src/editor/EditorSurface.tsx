// EditorSurface.tsx - headless editor core for reuse

import React, { useCallback, useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { enableImageWrapper, enableImageResize } from '../utils/imageWrapper';
import { useEditorStore } from '../stores/editorStore';
import { editorExtensions, assertionDecorationPluginKey } from '../utils/editorExtensions';
import '../components/Editor/EditorComponent.css';
import '../utils/resizableStyles.css';
import { TextContext } from '../canvas/textContext';
import { TextActionHandler } from '../ai/previewTypes';
import CommandPalette from '../components/Editor/CommandPalette';
import {
  clearTextContent,
  registerTextContent,
} from '../Services/presentationContentRegistry';
import type { Assertion } from '../truth/assertions';
import { sanitizeUnsafeImages } from '../utils/unsafeImageSanitizer';

interface EditorSurfaceProps {
  blockId?: string;
  content?: string;
  onContentChange?: (html: string) => void;
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  assertions?: Assertion[];
  onMarkAssertion?: (
    blockId: string,
    payload: { nodeId: string },
  ) => void;
  isLocked?: boolean;
}

export const EditorSurface: React.FC<EditorSurfaceProps> = ({
  blockId,
  content,
  onContentChange,
  onTextContextChange,
  onTextActionRegister,
  assertions = [],
  onMarkAssertion,
  isLocked = false,
}) => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const isContentControlled = content !== undefined;
  const baseContent = isContentControlled ? content : activeDoc?.content || '';
  const resolvedContent = sanitizeUnsafeImages(baseContent);
  const editor = useEditor({
    extensions: editorExtensions,
    content: resolvedContent,
    editable: !isLocked,
    onUpdate: ({ editor }) => {
      if (isLocked) return;
      const html = editor.getHTML();
      if (blockId) {
        const plainText = editor.getText({ blockSeparator: '\n' });
        registerTextContent(blockId, { title: '', paragraphs: [plainText] });
      }
      if (onContentChange) {
        onContentChange(html);
        return;
      }
      if (activeDoc) {
        updateDocument(activeDoc.id, html);
      }
    },
  });
  const registerPlainText = useCallback(() => {
    if (!blockId || !editor) return;
    const plainText = editor.getText({ blockSeparator: '\n' });
    registerTextContent(blockId, { title: '', paragraphs: [plainText] });
  }, [blockId, editor]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!isLocked);
    if (isLocked) {
      editor.chain().blur().run();
    }
    enableImageWrapper();
    enableImageResize();
  }, [editor, isLocked]);

  useEffect(() => {
    if (!editor) return;
    if (isContentControlled) {
      if (content !== editor.getHTML()) {
        editor.commands.setContent(sanitizeUnsafeImages(content || ''), false);
      }
      registerPlainText();
      return;
    }
    if (activeDoc && activeDoc.content !== editor.getHTML()) {
      editor.commands.setContent(
        sanitizeUnsafeImages(activeDoc.content || ''),
        false,
      );
    }
  }, [activeDoc?.content, content, editor, isContentControlled, registerPlainText]);

  useEffect(() => {
    if (!blockId) return undefined;
    registerPlainText();
    return () => {
      clearTextContent(blockId);
    };
  }, [blockId, registerPlainText]);

  useEffect(() => {
    if (!editor) return;
    const nodeIds = Array.from(
      new Set(
        assertions
          .map((assertion) => assertion.anchor.nodeId)
          .filter(Boolean),
      ),
    );
    editor.view.dispatch(
      editor.state.tr.setMeta(assertionDecorationPluginKey, { nodeIds }),
    );
  }, [assertions, editor]);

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

  if (!editor || (!activeDoc && !isContentControlled)) {
    return null;
  }

  return (
    <div className="editor-page">
      <CommandPalette
        editor={editor}
        blockId={blockId ?? null}
        onMarkAssertion={onMarkAssertion}
      />
      <div className="editor-content-wrapper">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
};
