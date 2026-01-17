import { Plugin, PluginKey } from 'prosemirror-state';
import Paragraph from '@tiptap/extension-paragraph';

export const PARAGRAPH_NODE_ID_PREFIX = 'paragraph';

export const generateParagraphNodeId = () =>
  `${PARAGRAPH_NODE_ID_PREFIX}-${Math.random().toString(36).slice(2, 10)}`;

const paragraphNodeIdPluginKey = new PluginKey('paragraph-node-id');

const paragraphNodeIdPlugin = new Plugin({
  key: paragraphNodeIdPluginKey,
  appendTransaction(transactions, oldState, newState) {
    const tr = newState.tr;
    let changed = false;

    newState.doc.descendants((node, pos) => {
      if (node.type.name !== 'paragraph') {
        return;
      }
      if (node.attrs.nodeId) {
        return;
      }
      const nodeId = generateParagraphNodeId();
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, nodeId });
      changed = true;
    });

    return changed ? tr : null;
  },
});

export const ParagraphWithNodeId = Paragraph.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      nodeId: {
        default: null,
        parseHTML: (element) => (element as HTMLElement).getAttribute('data-node-id'),
        renderHTML: (attributes) =>
          attributes.nodeId ? { 'data-node-id': attributes.nodeId } : {},
      },
    };
  },
  addProseMirrorPlugins() {
    return [paragraphNodeIdPlugin];
  },
});
