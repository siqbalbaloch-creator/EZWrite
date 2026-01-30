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
import { ParagraphWithNodeId } from '../editor/paragraphNodeIds'
import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Node as ProseMirrorNode } from 'prosemirror-model'
import { Plugin, PluginKey } from 'prosemirror-state'

// ✅ MISSING IMPORTS (required by existing code)
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { CommandPaletteSelectionExtension } from './commandPaletteSelectionExtension'
import { FontSize } from './fontSizeExtension'
import { ChartNode } from '../extensions/ChartNode'

export const assertionDecorationPluginKey = new PluginKey('assertion-decoration')

type AssertionDecorationNode = { nodeId: string; status: string }

const buildAssertionDecorations = (doc: ProseMirrorNode, nodes: AssertionDecorationNode[]) => {
  if (!nodes.length) return DecorationSet.empty
  const statusByNode = new Map(nodes.map((node) => [node.nodeId, node.status]))
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'paragraph') return
    const nodeId = node.attrs?.nodeId
    if (!nodeId || !statusByNode.has(nodeId)) return
    const status = statusByNode.get(nodeId) ?? 'UNBOUND'
    const attributes: Record<string, string> = {
      class: 'paragraph-has-assertion',
      'data-assertion-status': status,
    }
    if (status === 'CONTRADICTED') {
      attributes.title = 'This statement contradicts the underlying data.'
    } else if (status === 'INSUFFICIENT_DATA') {
      attributes.title =
        'Insufficient data to evaluate directional change (requires at least two time-ordered values).'
    } else if (status === 'BOUND' || status === 'OVERRIDDEN') {
      attributes.title = 'This sentence is governed by data.'
    }
    const deco = Decoration.node(pos, pos + node.nodeSize, attributes)
    decorations.push(deco)
  })
  return DecorationSet.create(doc, decorations)
}

interface AssertionDecorationState {
  nodes: AssertionDecorationNode[]
  decorations: DecorationSet
}

const assertionDecorationPlugin = new Plugin<AssertionDecorationState>({
  key: assertionDecorationPluginKey,
  state: {
    init() {
        return {
          nodes: [],
          decorations: DecorationSet.empty,
        }
      },
    apply(tr, value, _oldState, newState) {
      const meta = tr.getMeta(assertionDecorationPluginKey)
      if (meta && Array.isArray(meta.nodes)) {
        return {
          nodes: meta.nodes,
          decorations: buildAssertionDecorations(newState.doc, meta.nodes),
        }
      }
      if (tr.docChanged && value.nodes.length) {
        return {
          nodes: value.nodes,
          decorations: buildAssertionDecorations(newState.doc, value.nodes),
        }
      }
      return value
    },
  },
  props: {
    decorations(state) {
      const pluginState = assertionDecorationPluginKey.getState(state)
      return pluginState?.decorations ?? DecorationSet.empty
    },
  },
})

export const AssertionDecorationExtension = Extension.create({
  name: 'assertionDecoration',
  addProseMirrorPlugins() {
    return [assertionDecorationPlugin]
  },
})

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
    paragraph: false,
    link: false,
    underline: false,
  }),
  ParagraphWithNodeId,
  AssertionDecorationExtension,
  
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
