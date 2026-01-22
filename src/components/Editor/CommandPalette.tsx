import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Clipboard,
  Copy,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  AlignJustify,
  ArrowDown,
  ArrowUp,
  List,
  ListOrdered,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  TextCursor,
  Trash2,
  Flag,
} from 'lucide-react';
import { applyTextFormattingAction, type TextFormattingAction } from './textFormattingActions';
import { useContextActionPaletteController } from '../../components/ContextActionPaletteController';
import {
  type ContextActionItem,
  type OverflowGroupConfig,
} from '../../components/ContextActionPalette';
import { generateParagraphNodeId } from '../../editor/paragraphNodeIds';

const ColorSwatchIcon: React.FC<{ color?: string | null }> = ({ color }) => (
  <span
    className="cap-color-swatch"
    aria-hidden="true"
    style={{
      backgroundColor: color ?? 'transparent',
      border:
        color && color !== 'transparent'
          ? '1px solid rgba(15, 23, 42, 0.2)'
          : '1px dashed rgba(15, 23, 42, 0.3)',
      boxShadow:
        color && color !== 'transparent'
          ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.4)'
          : 'none',
    }}
  />
);

const TEXT_COLOR_OPTIONS = [
  { id: 'text-color-white', label: 'Text color: White', value: '#FFFFFF' },
  { id: 'text-color-black', label: 'Text color: Black', value: '#111827' },
  { id: 'text-color-gray', label: 'Text color: Gray', value: '#6B7280' },
  { id: 'text-color-red', label: 'Text color: Red', value: '#EF4444' },
  { id: 'text-color-green', label: 'Text color: Green', value: '#10B981' },
  { id: 'text-color-blue', label: 'Text color: Blue', value: '#3B82F6' },
  { id: 'text-color-orange', label: 'Text color: Orange', value: '#F97316' },
];

const HIGHLIGHT_COLOR_OPTIONS = [
  { id: 'text-highlight-yellow', label: 'Highlight color: Yellow', value: '#fef9c3' },
  { id: 'text-highlight-orange', label: 'Highlight color: Orange', value: '#fed7aa' },
  { id: 'text-highlight-green', label: 'Highlight color: Green', value: '#bbf7d0' },
  { id: 'text-highlight-blue', label: 'Highlight color: Blue', value: '#bfdbfe' },
  { id: 'text-highlight-pink', label: 'Highlight color: Pink', value: '#fbcfe8' },
  { id: 'text-highlight-none', label: 'Highlight color: None', value: null },
];

const TEXT_OVERFLOW_GROUPS: OverflowGroupConfig[] = [
  { label: 'Font', count: 6 },
  { label: 'Alignment', count: 4 },
  { label: 'Headings', count: 4 },
  { label: 'Text color', count: TEXT_COLOR_OPTIONS.length },
  { label: 'Highlight color', count: HIGHLIGHT_COLOR_OPTIONS.length },
];

interface CommandPaletteProps {
  editor: Editor | null;
  blockId?: string | null;
  onMarkAssertion?: (blockId: string, payload: { nodeId: string }) => void;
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

const CommandPalette: React.FC<CommandPaletteProps> = ({
  editor,
  blockId,
  onMarkAssertion,
}) => {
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

  const handleSetTextColor = useCallback(
    (color: string) => {
      runWithSelection(() => {
        if (!editor) return;
        editor.chain().focus().setColor(color).run();
      });
    },
    [editor, runWithSelection],
  );

  const handleHighlightColor = useCallback(
    (color?: string | null) => {
      runWithSelection(() => {
        if (!editor) return;
        if (!color) {
          editor.chain().focus().unsetHighlight().run();
          return;
        }
        editor.chain().focus().setHighlight({ color }).run();
      });
    },
    [editor, runWithSelection],
  );

  const ensureParagraphNodeId = useCallback(() => {
    if (!editor) return null;
    const { $from } = editor.state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (node.type.name !== 'paragraph') continue;
      const existingNodeId = node.attrs.nodeId;
      if (existingNodeId) return existingNodeId;
      const nextNodeId = generateParagraphNodeId();
      const nodePos = $from.before(depth);
      const tr = editor.state.tr.setNodeMarkup(nodePos, undefined, {
        ...node.attrs,
        nodeId: nextNodeId,
      });
      editor.view.dispatch(tr);
      return nextNodeId;
    }
    return null;
  }, [editor]);

  const handleCopySelection = useCallback(() => {
    runWithSelection(() => {
      document.execCommand('copy');
    });
  }, [runWithSelection]);

  const handlePasteSelection = useCallback(async () => {
    if (!editor || typeof navigator === 'undefined' || !navigator.clipboard?.readText) return;
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText) return;
      runWithSelection(() => {
        if (!editor) return;
        editor.chain().focus().insertContent(clipboardText).run();
      });
    } catch {
      // ignore failures
    }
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
      id: 'text-core-paste',
      label: 'Paste',
      icon: <Clipboard size={16} />,
      onClick: handlePasteSelection,
    },
    {
      id: 'text-core-delete',
      label: 'Delete',
      icon: <Trash2 size={16} />,
      onClick: handleDeleteSelection,
    },
    {
      id: 'text-core-bold',
      label: 'Bold',
      icon: <Bold size={16} />,
      onClick: () => handleFormat('bold'),
    },
    {
      id: 'text-core-italic',
      label: 'Italic',
      icon: <Italic size={16} />,
      onClick: () => handleFormat('italic'),
    },
    {
      id: 'text-core-underline',
      label: 'Underline',
      icon: <Underline size={16} />,
      onClick: () => handleFormat('underline'),
    },
    {
      id: 'text-core-bullet',
      label: 'Bulleted list',
      icon: <List size={16} />,
      onClick: () => handleFormat('bullet'),
    },
    {
      id: 'text-core-numbered',
      label: 'Numbered list',
      icon: <ListOrdered size={16} />,
      onClick: () => handleFormat('numbered'),
    },
  ], [handleCopySelection, handleDeleteSelection, handleFormat, handlePasteSelection]);

  const handleMarkAssertion = useCallback(() => {
    if (!blockId || !onMarkAssertion) return;
    const nodeId = ensureParagraphNodeId();
    if (!nodeId) return;
    onMarkAssertion(blockId, { nodeId });
    controller.hideContextActionPalette();
  }, [blockId, controller, ensureParagraphNodeId, onMarkAssertion]);

  const textPaletteContextActions = useMemo<ContextActionItem[]>(() => [
    {
      id: 'text-ctx-clear',
      label: 'Clear formatting',
      icon: <Eraser size={16} />,
      onClick: () => handleFormat('clearFormatting'),
    },
    {
      id: 'text-ctx-mark-assertion',
      label: 'Mark as Assertion',
      icon: <Flag size={16} />,
      onClick: handleMarkAssertion,
    },
  ], [controller, handleFormat, handleMarkAssertion]);

  const textPaletteOverflowActions = useMemo<ContextActionItem[]>(() => {
    const fontActions: ContextActionItem[] = [
      {
        id: 'text-overflow-increase-font-size',
        label: 'Increase font size',
        icon: <ArrowUp size={16} />,
        onClick: () => handleFormat('increaseFontSize'),
      },
      {
        id: 'text-overflow-decrease-font-size',
        label: 'Decrease font size',
        icon: <ArrowDown size={16} />,
        onClick: () => handleFormat('decreaseFontSize'),
      },
      {
        id: 'text-overflow-strikethrough',
        label: 'Strikethrough',
        icon: <Strikethrough size={16} />,
        onClick: () => handleFormat('strikethrough'),
      },
      {
        id: 'text-overflow-subscript',
        label: 'Subscript',
        icon: <Subscript size={16} />,
        onClick: () => handleFormat('subscript'),
      },
      {
        id: 'text-overflow-superscript',
        label: 'Superscript',
        icon: <Superscript size={16} />,
        onClick: () => handleFormat('superscript'),
      },
      {
        id: 'text-overflow-clear-inline-formatting',
        label: 'Clear inline formatting',
        icon: <Eraser size={16} />,
        onClick: () => handleFormat('clearInlineFormatting'),
      },
    ];

    const alignmentActions: ContextActionItem[] = [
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
        id: 'text-overflow-justify',
        label: 'Justify',
        icon: <AlignJustify size={16} />,
        onClick: () => handleFormat('justify'),
      },
    ];

    const headingActions: ContextActionItem[] = [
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
        id: 'text-overflow-heading-paragraph',
        label: 'Convert to paragraph (Normal text)',
        icon: <TextCursor size={16} />,
        onClick: () => handleFormat('clearParagraphFormatting'),
      },
    ];

    const textColorActions = TEXT_COLOR_OPTIONS.map((option) => ({
      id: `text-overflow-${option.id}`,
      label: option.label,
      icon: <ColorSwatchIcon color={option.value} />,
      onClick: () => handleSetTextColor(option.value),
    }));

    const highlightActions = HIGHLIGHT_COLOR_OPTIONS.map((option) => ({
      id: `text-overflow-${option.id}`,
      label: option.label,
      icon: <ColorSwatchIcon color={option.value} />,
      onClick: () => handleHighlightColor(option.value),
    }));

    return [
      ...fontActions,
      ...alignmentActions,
      ...headingActions,
      ...textColorActions,
      ...highlightActions,
    ];
  }, [handleFormat, handleHighlightColor, handleSetTextColor]);

  useEffect(() => {
    if (!editor) return;
    const handleSelectionChange = () => {
      if (!editor.isFocused) {
        return;
      }
      const rect = buildSelectionRect();
      if (!rect) {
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
        overflowGroups: TEXT_OVERFLOW_GROUPS,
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
    TEXT_OVERFLOW_GROUPS,
  ]);

  return null;
};

export default CommandPalette;
