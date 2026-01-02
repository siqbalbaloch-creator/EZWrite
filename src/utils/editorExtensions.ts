// editorExtensions.ts - USING OFFICIAL TIPTAP TABLE PACKAGES

import StarterKit from '@tiptap/starter-kit'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import Image from '@tiptap/extension-image'
import { TextStyle } from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'

// ✅ MISSING IMPORTS (required by existing code)
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { CommandPaletteSelectionExtension } from './commandPaletteSelectionExtension'
import { FontSize } from './fontSizeExtension'
import { ChartNode } from '../extensions/ChartNode'

const ColoredTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      textColor: {
        default: null,
        parseHTML: (element) =>
          (element as HTMLElement).getAttribute('data-text-color'),
        renderHTML: (attributes) =>
          attributes.textColor ? { 'data-text-color': attributes.textColor } : {},
      },
      backgroundColor: {
        default: null,
        parseHTML: (element) => (element as HTMLElement).getAttribute('data-bg-color'),
        renderHTML: (attributes) =>
          attributes.backgroundColor ? { 'data-bg-color': attributes.backgroundColor } : {},
      },
    }
  },
  renderHTML({ node, HTMLAttributes }) {
    const styleParts: string[] = []
    if (node.attrs.backgroundColor) {
      styleParts.push(`background-color: ${node.attrs.backgroundColor}`)
    }
    if (node.attrs.textColor) {
      styleParts.push(`color: ${node.attrs.textColor}`)
    }
    const style = styleParts.length ? `${styleParts.join('; ')};` : undefined
    return ['td', { ...HTMLAttributes, ...(style ? { style } : {}) }, 0]
  },
})

const ColoredTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      textColor: {
        default: null,
        parseHTML: (element) =>
          (element as HTMLElement).getAttribute('data-text-color'),
        renderHTML: (attributes) =>
          attributes.textColor ? { 'data-text-color': attributes.textColor } : {},
      },
      backgroundColor: {
        default: null,
        parseHTML: (element) => (element as HTMLElement).getAttribute('data-bg-color'),
        renderHTML: (attributes) =>
          attributes.backgroundColor ? { 'data-bg-color': attributes.backgroundColor } : {},
      },
    }
  },
  renderHTML({ node, HTMLAttributes }) {
    const styleParts: string[] = []
    if (node.attrs.backgroundColor) {
      styleParts.push(`background-color: ${node.attrs.backgroundColor}`)
    }
    if (node.attrs.textColor) {
      styleParts.push(`color: ${node.attrs.textColor}`)
    }
    const style = styleParts.length ? `${styleParts.join('; ')};` : undefined
    return ['th', { ...HTMLAttributes, ...(style ? { style } : {}) }, 0]
  },
})

const EmbeddedTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tableId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-table-id'),
        renderHTML: (attributes) =>
          attributes.tableId ? { 'data-table-id': attributes.tableId } : {},
      },
      embedId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-embed-id'),
        renderHTML: (attributes) =>
          attributes.embedId ? { 'data-embed-id': attributes.embedId } : {},
      },
      embedVersion: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-embed-version'),
        renderHTML: (attributes) =>
          attributes.embedVersion
            ? { 'data-embed-version': attributes.embedVersion }
            : {},
      },
    }
  },
})

export const editorExtensions = [
  StarterKit.configure({
    heading: {
      levels: [1, 2, 3],
    },
  }),
  
  TextStyle,
  Color.configure({ types: ['textStyle'] }),
  Highlight.configure({ multicolor: true }),
  FontFamily.configure({ types: ['textStyle'] }),
  FontSize,
  CommandPaletteSelectionExtension,
  ChartNode,

  Underline,
  
  TextAlign.configure({
    types: ['heading', 'paragraph'],
  }),
  
  Link.configure({
    openOnClick: false,
    HTMLAttributes: {
      class: 'text-blue-600 underline cursor-pointer',
    },
  }),
  
  Image.configure({
    inline: true,
    HTMLAttributes: {
      class: 'max-w-full h-auto',
    },
  }),
  
  Placeholder.configure({
    placeholder: 'Start typing...',
  }),
  
  // Official TipTap table extensions
  EmbeddedTable.configure({
    resizable: true,
    HTMLAttributes: {
      class: 'embedded-table',
    },
  }),
  TableRow,
  ColoredTableHeader,
  ColoredTableCell,
];
