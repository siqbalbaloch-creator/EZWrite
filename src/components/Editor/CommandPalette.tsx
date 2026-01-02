import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BulletList,
  Copy,
  CopyPlus,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  TextCursor,
  Trash2,
} from 'lucide-react';
import { applyTextFormattingAction, type TextFormattingAction } from './textFormattingActions';
import { useContextActionPaletteController } from '../../components/ContextActionPaletteController';
import { type ContextActionItem } from '../../components/ContextActionPalette';

interface CommandPaletteProps {
  editor: Editor | null;
  blockId?: string | null;
}

const buildSelectionRect = (): { left: number; right: number; top: number; bottom: number } | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    left: rect.left,
    right: rect.right,
    top: rect.top,
    bottom: rect.bottom,
  };
};

const CommandPalette: React.FC<CommandPaletteProps> = ({ editor }) => {
  const controller = useContextActionPaletteController();

  const selectionRangeRef = useRef<{ from: number; to: number } | null>(null);

  const runWithSelection = useCallback(
    (action: () => void) => {
      if (!editor) return;
      const chain = editor.chain().focus();
      const selection = selectionRangeRef.current;
      if (selection) {
        chain.setTextSelection(selection);
      }
      chain.run();
      action();
    },
    [editor],
  );

  const handleFormat = useCallback(
    (formatAction: TextFormattingAction) => {
      runWithSelection(() => {
        if (!editor) return;
        applyTextFormattingAction(editor, formatAction);
      });
    },
    [editor, runWithSelection],
  );

  const handleCopySelection = useCallback(() => {
    runWithSelection(() => {
      document.execCommand('copy');
    });
  }, [runWithSelection]);

  const handleDuplicateSelection = useCallback(() => {
    runWithSelection(() => {
      if (!editor) return;
      const { from, to } = editor.state.selection;
      const text = editor.state.doc.textBetween(from, to);
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.insertText(text, to);
          return true;
        })
        .run();
    });
  }, [editor, runWithSelection]);

  const handleDeleteSelection = useCallback(() => {
    runWithSelection(() => {
      if (!editor) return;
      editor.chain().focus().deleteSelection().run();
    });
  }, [editor, runWithSelection]);

  const textPaletteCoreActions = useMemo<ContextActionItem[]>(() => [
    {
      id: 'text-core-copy',
      label: 'Copy',
      icon: <Copy size={16} />,
      onClick: handleCopySelection,
    },
    {
      id: 'text-core-duplicate',
      label: 'Duplicate',
      icon: <CopyPlus size={16} />,
      onClick: handleDuplicateSelection,
    },
    {
      id: 'text-core-delete',
      label: 'Delete',
      icon: <Trash2 size={16} />,
      onClick: handleDeleteSelection,
    },
  ], [handleCopySelection, handleDeleteSelection, handleDuplicateSelection]);

  const textPaletteContextActions = useMemo<ContextActionItem[]>(() => [
    {
      id: 'text-ctx-bold',
      label: 'Bold',
      icon: <Bold size={16} />,
      onClick: () => handleFormat('bold'),
    },
    {
      id: 'text-ctx-italic',
      label: 'Italic',
      icon: <Italic size={16} />,
      onClick: () => handleFormat('italic'),
    },
    {
      id: 'text-ctx-bullet',
      label: 'Bullet list',
      icon: <List size={16} />,
      onClick: () => handleFormat('bullet'),
    },
    {
      id: 'text-ctx-numbered',
      label: 'Numbered list',
      icon: <ListOrdered size={16} />,
      onClick: () => handleFormat('numbered'),
    },
    {
      id: 'text-ctx-clear',
      label: 'Clear formatting',
      icon: <Eraser size={16} />,
      onClick: () => handleFormat('clearFormatting'),
    },
  ], [handleFormat]);

  const textPaletteOverflowActions = useMemo<ContextActionItem[]>(() => [
    {
      id: 'text-overflow-align-left',
      label: 'Align left',
      icon: <AlignLeft size={16} />,
      onClick: () => handleFormat('alignLeft'),
    },
    {
      id: 'text-overflow-align-center',
      label: 'Align center',
      icon: <AlignCenter size={16} />,
      onClick: () => handleFormat('alignCenter'),
    },
    {
      id: 'text-overflow-align-right',
      label: 'Align right',
      icon: <AlignRight size={16} />,
      onClick: () => handleFormat('alignRight'),
    },
    {
      id: 'text-overflow-heading-h1',
      label: 'Convert to heading H1',
      icon: <Heading1 size={16} />,
      onClick: () => handleFormat('heading1'),
    },
    {
      id: 'text-overflow-heading-h2',
      label: 'Convert to heading H2',
      icon: <Heading2 size={16} />,
      onClick: () => handleFormat('heading2'),
    },
    {
      id: 'text-overflow-heading-h3',
      label: 'Convert to heading H3',
      icon: <Heading3 size={16} />,
      onClick: () => handleFormat('heading3'),
    },
    {
      id: 'text-overflow-clear-paragraph',
      label: 'Clear paragraph formatting',
      icon: <TextCursor size={16} />,
      onClick: () => handleFormat('clearParagraphFormatting'),
    },
  ], [handleFormat]);

  useEffect(() => {
    if (!editor) return;
    const handleSelectionChange = () => {
      if (!editor.isFocused) {
        return;
      }
      const rect = buildSelectionRect();
      if (!rect) {
        controller.hideContextActionPalette();
        return;
      }
      selectionRangeRef.current = {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      };
      controller.showContextActionPalette({
        source: 'text',
        rect,
        coreActions: textPaletteCoreActions,
        contextActions: textPaletteContextActions,
        overflowActions: textPaletteOverflowActions,
      });
    };
    editor.on('selectionUpdate', handleSelectionChange);
    editor.on('focus', handleSelectionChange);
    return () => {
      editor.off('selectionUpdate', handleSelectionChange);
      editor.off('focus', handleSelectionChange);
    };
  }, [
    controller,
    editor,
    textPaletteCoreActions,
    textPaletteContextActions,
    textPaletteOverflowActions,
  ]);

  return null;
};

export default CommandPalette;
