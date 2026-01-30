// EditorSurface.tsx - headless editor core for reuse

import React, { useCallback, useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { enableImageWrapper, enableImageResize } from '../utils/imageWrapper';
import { useEditorStore } from '../stores/editorStore';
import { editorExtensions, assertionDecorationPluginKey } from '../utils/editorExtensions';
import '../components/Editor/EditorComponent.css';
import '../utils/resizableStyles.css';
import { TextContext, AssertionSelectionPayload } from '../canvas/textContext';
import { TextActionHandler } from '../ai/previewTypes';
import CommandPalette from '../components/Editor/CommandPalette';
import {
  clearTextContent,
  registerTextContent,
} from '../Services/presentationContentRegistry';
import type { Assertion } from '../truth/assertions';
import { sanitizeUnsafeImages } from '../utils/unsafeImageSanitizer';
import { useAssertionStore } from '../stores/assertionStore';

interface EditorSurfaceProps {
  blockId?: string;
  content?: string;
  onContentChange?: (html: string) => void;
  onTextContextChange?: (context: TextContext | null) => void;
  onTextActionRegister?: (blockId: string, handler: TextActionHandler | null) => void;
  assertions?: Assertion[];
  onMarkAssertion?: (
    blockId: string,
    payload: AssertionSelectionPayload,
  ) => void;
  onInspectAssertion?: (
    blockId: string,
    assertionId: string,
    mode?: 'view' | 'edit',
  ) => void;
  isLocked?: boolean;
  pendingAssertionNodeId?: string | null;
}

export const EditorSurface: React.FC<EditorSurfaceProps> = ({
  blockId,
  content,
  onContentChange,
  onTextContextChange,
  onTextActionRegister,
  assertions = [],
  onMarkAssertion,
  onInspectAssertion,
  isLocked = false,
  pendingAssertionNodeId = null,
}) => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const isContentControlled = content !== undefined;
  const baseContent = isContentControlled ? content : activeDoc?.content || '';
  const resolvedContent = sanitizeUnsafeImages(baseContent);
  const evaluationResults = useAssertionStore((state) => state.evaluationResults);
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
    const statusPriority: Record<string, number> = {
      CONTRADICTED: 4,
      INSUFFICIENT_DATA: 3,
      UNBOUND: 2,
      BOUND: 1,
      OVERRIDDEN: 1,
    };
    const nodes = new Map<string, string>();
    assertions.forEach((assertion) => {
      const nodeId = assertion.anchor.nodeId;
      if (!nodeId) return;
      const evaluation = evaluationResults.get(assertion.id);
      const displayStatus =
        evaluation?.status === 'insufficient_data'
          ? 'INSUFFICIENT_DATA'
          : evaluation?.status === 'contradicted' || assertion.status === 'CONTRADICTED'
            ? 'CONTRADICTED'
            : assertion.status;
      const current = nodes.get(nodeId);
      if (!current) {
        nodes.set(nodeId, displayStatus);
        return;
      }
      const currentRank = statusPriority[current] ?? 0;
      const nextRank = statusPriority[displayStatus] ?? 0;
      if (nextRank > currentRank) {
        nodes.set(nodeId, displayStatus);
      }
    });
    if (pendingAssertionNodeId && !nodes.has(pendingAssertionNodeId)) {
      nodes.set(pendingAssertionNodeId, 'PENDING');
    }
    editor.view.dispatch(
      editor.state.tr.setMeta(assertionDecorationPluginKey, {
        nodes: Array.from(nodes.entries()).map(([nodeId, status]) => ({
          nodeId,
          status,
        })),
      }),
    );
  }, [assertions, editor, evaluationResults, pendingAssertionNodeId]);

  useEffect(() => {
    if (!editor || !blockId || !onInspectAssertion || assertions.length === 0) return undefined;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const paragraph = target.closest('.paragraph-has-assertion');
      if (!paragraph) return;
      const nodeId = paragraph.getAttribute('data-node-id');
      const matches = nodeId
        ? assertions.filter((assertion) => assertion.anchor.nodeId === nodeId)
        : assertions;
      if (matches.length === 0) return;
      const coords = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
      const cursorPos = coords?.pos ?? editor.state.selection.from;
      const resolved =
        matches.find(
          (assertion) =>
            Number.isFinite(assertion.selectionStart) &&
            Number.isFinite(assertion.selectionEnd) &&
            cursorPos >= assertion.selectionStart &&
            cursorPos <= assertion.selectionEnd,
        ) ?? matches[0];
      onInspectAssertion(blockId, resolved.id, 'view');
    };
    const dom = editor.view.dom;
    dom.addEventListener('click', handleClick);
    return () => {
      dom.removeEventListener('click', handleClick);
    };
  }, [assertions, blockId, editor, onInspectAssertion]);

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
        assertions={assertions}
        onInspectAssertion={onInspectAssertion}
      />
      <div className="editor-content-wrapper">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
};
