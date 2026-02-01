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
  Eye,
  Pencil,
} from 'lucide-react';
import { applyTextFormattingAction, type TextFormattingAction } from './textFormattingActions';
import { useContextActionPaletteController } from '../../components/ContextActionPaletteController';
import {
  type ContextActionItem,
  type OverflowGroupConfig,
} from '../../components/ContextActionPalette';
import type { AssertionSelectionPayload } from '../../canvas/textContext';
import type { Assertion } from '../../truth/assertions';
import { pickSentenceByAnchor } from '../../utils/sentenceUtils';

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
  onMarkAssertion?: (blockId: string, payload: AssertionSelectionPayload) => void;
  assertions?: Assertion[];
  onInspectAssertion?: (
    blockId: string,
    assertionId: string,
    mode?: 'view' | 'edit',
  ) => void;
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
  assertions = [],
  onInspectAssertion,
}) => {
  const controller = useContextActionPaletteController();
  const selectionRangeRef = useRef<{ from: number; to: number } | null>(null);
  const selectionSnapshotRef = useRef<AssertionSelectionPayload | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [selectionAssertionId, setSelectionAssertionId] = useState<string | null>(null);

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

  const readParagraphNodeId = useCallback(() => {
    if (!editor) return null;
    const { $from } = editor.state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (node.type.name !== 'paragraph') continue;
      const nodeId = node.attrs?.nodeId;
      if (nodeId) return nodeId;
    }
    return null;
  }, [editor]);

  const resolveAssertionForSelection = useCallback(
    (range?: { from: number; to: number } | null) => {
      if (!editor || assertions.length === 0) return null;
      const selection = range ?? {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      };
      const nodeId = readParagraphNodeId();
      const matches = nodeId
        ? assertions.filter((assertion) => assertion.anchor.nodeId === nodeId)
        : assertions.slice();
      if (matches.length === 0) return null;
      const from = selection.from;
      const to = selection.to;
      if (from === to) {
        return (
          matches.find(
            (assertion) =>
              Number.isFinite(assertion.selectionStart) &&
              Number.isFinite(assertion.selectionEnd) &&
              from >= assertion.selectionStart &&
              from <= assertion.selectionEnd,
          ) ?? matches[0]
        );
      }
      return (
        matches.find(
          (assertion) =>
            Number.isFinite(assertion.selectionStart) &&
            Number.isFinite(assertion.selectionEnd) &&
            from <= assertion.selectionEnd &&
            to >= assertion.selectionStart,
        ) ?? matches[0]
      );
    },
    [assertions, editor, readParagraphNodeId],
  );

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

  const buildSelectionSnapshot = useCallback(() => {
    if (!editor || !blockId) return null;
    const selection = editor.state.selection;
    const length = Math.max(selection.to - selection.from, 0);
    console.info('buildSelectionSnapshot', { from: selection.from, to: selection.to, length });
    if (length === 0) return null;
    const { $from } = selection;
    let selectedText = '';
    let fromOffset = selection.from;
    let toOffset = selection.to;
    let paragraphDepth = $from.depth;
    while (paragraphDepth > 0 && $from.node(paragraphDepth).type.name !== 'paragraph') {
      paragraphDepth -= 1;
    }
    if (paragraphDepth > 0) {
      const paragraphNode = $from.node(paragraphDepth);
      const paragraphText = paragraphNode.textContent ?? '';
      const paragraphStart = $from.start(paragraphDepth);
      const anchorOffset =
        paragraphDepth === $from.depth
          ? $from.parentOffset
          : $from.pos - paragraphStart;
      const sentence = pickSentenceByAnchor(paragraphText, anchorOffset);
      if (sentence) {
        selectedText = sentence.text;
        fromOffset = paragraphStart + sentence.start;
        toOffset = paragraphStart + sentence.end;
      }
    }
    if (!selectedText) {
      selectedText = editor.state.doc.textBetween(selection.from, selection.to, '\n');
    }
    console.info('selectedText', { selectedText });
    if (!selectedText.trim()) return null;
    const snapshot = {
      textBlockId: blockId,
      fromOffset,
      toOffset,
      selectedText,
      anchorNodeId: readParagraphNodeId(),
    };
    console.info('snapshot', snapshot);
    return snapshot;
  }, [blockId, editor, readParagraphNodeId]);

  const handleMarkAssertion = useCallback(() => {
    if (!blockId || !onMarkAssertion) return;
    const snapshot =
      selectionSnapshotRef.current ?? buildSelectionSnapshot();
    if (!snapshot) {
      console.warn('Mark assertion skipped because snapshot is missing');
      return;
    }
    selectionSnapshotRef.current = null;
    onMarkAssertion(blockId, snapshot);
    controller.hideContextActionPalette();
  }, [blockId, controller, onMarkAssertion, buildSelectionSnapshot]);

  const handleViewAssertion = useCallback(() => {
    if (!blockId || !onInspectAssertion || !selectionAssertionId) return;
    onInspectAssertion(blockId, selectionAssertionId, 'view');
    controller.hideContextActionPalette();
  }, [blockId, controller, onInspectAssertion, selectionAssertionId]);

  const handleEditAssertion = useCallback(() => {
    if (!blockId || !onInspectAssertion || !selectionAssertionId) return;
    onInspectAssertion(blockId, selectionAssertionId, 'edit');
    controller.hideContextActionPalette();
  }, [blockId, controller, onInspectAssertion, selectionAssertionId]);

  const textPaletteContextActions = useMemo<ContextActionItem[]>(() => {
    const actions: ContextActionItem[] = [];
    if (selectionAssertionId && onInspectAssertion) {
      actions.push(
        {
          id: 'text-ctx-view-assertion',
          label: 'View Assertion',
          icon: <Eye size={16} />,
          onClick: handleViewAssertion,
        },
        {
          id: 'text-ctx-edit-assertion',
          label: 'Edit Assertion',
          icon: <Pencil size={16} />,
          onClick: handleEditAssertion,
        },
      );
    }
    actions.push(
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
        disabled: !hasSelection,
      },
    );
    return actions;
  }, [
    handleEditAssertion,
    handleFormat,
    handleMarkAssertion,
    handleViewAssertion,
    hasSelection,
    onInspectAssertion,
    selectionAssertionId,
  ]);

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
      const selection = editor.state.selection;
      const length = Math.max(selection.to - selection.from, 0);
      if (length === 0) {
        setHasSelection(false);
        const assertionMatch = resolveAssertionForSelection({
          from: selection.from,
          to: selection.to,
        });
        setSelectionAssertionId(assertionMatch?.id ?? null);
        return;
      }
      setHasSelection(true);
      selectionRangeRef.current = {
        from: selection.from,
        to: selection.to,
      };
      const assertionMatch = resolveAssertionForSelection(selectionRangeRef.current);
      setSelectionAssertionId(assertionMatch?.id ?? null);
      const buildFallbackRect = () => {
        const coords = editor.view.coordsAtPos(selection.from);
        const left = coords?.left ?? 0;
        const right = coords?.right ?? left + 1;
        const top = coords?.top ?? 0;
        const bottom = coords?.bottom ?? top + 1;
        return { left, right, top, bottom };
      };
      const snapshot = buildSelectionSnapshot();
      if (!snapshot) {
        console.warn('selection snapshot could not be built');
        selectionSnapshotRef.current = null;
        return;
      }
      selectionSnapshotRef.current = snapshot;
      const rect = buildSelectionRect() ?? buildFallbackRect();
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
    resolveAssertionForSelection,
    textPaletteCoreActions,
    textPaletteContextActions,
    textPaletteOverflowActions,
    TEXT_OVERFLOW_GROUPS,
  ]);

  useEffect(() => {
    if (!editor) return undefined;
    const handleContextMenu = (event: MouseEvent) => {
      const selection = selectionRangeRef.current ?? {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      };
      const assertionMatch = resolveAssertionForSelection(selection);
      const canMarkAssertion = hasSelection && selection.to > selection.from;
      if (!assertionMatch && !canMarkAssertion) return;
      const rect = buildSelectionRect() ?? {
        left: event.clientX,
        right: event.clientX,
        top: event.clientY,
        bottom: event.clientY + 1,
      };
      event.preventDefault();
      event.stopPropagation();
      const contextActions: ContextActionItem[] = [];
      if (assertionMatch && blockId && onInspectAssertion) {
        contextActions.push(
          {
            id: 'text-right-click-view-assertion',
            label: 'View Assertion',
            icon: <Eye size={16} />,
            onClick: () => {
              onInspectAssertion(blockId, assertionMatch.id, 'view');
              controller.hideContextActionPalette();
            },
          },
          {
            id: 'text-right-click-edit-assertion',
            label: 'Edit Assertion',
            icon: <Pencil size={16} />,
            onClick: () => {
              onInspectAssertion(blockId, assertionMatch.id, 'edit');
              controller.hideContextActionPalette();
            },
          },
        );
      }
      if (canMarkAssertion) {
        contextActions.push({
          id: 'text-right-click-mark-assertion',
          label: 'Mark as Assertion',
          icon: <Flag size={16} />,
          onClick: handleMarkAssertion,
          disabled: !hasSelection,
        });
      }
      controller.showContextActionPalette({
        source: 'text',
        rect,
        contextActions,
        coreActions: [],
        overflowActions: [],
      });
    };
    const editorDom = editor.view.dom;
    editorDom.addEventListener('contextmenu', handleContextMenu);
    return () => {
      editorDom.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [
    blockId,
    controller,
    editor,
    handleMarkAssertion,
    hasSelection,
    onInspectAssertion,
    resolveAssertionForSelection,
  ]);

  return null;
};

export default CommandPalette;
