// customTableExtension.ts - Custom table node for TipTap (no external packages needed)

import { Node } from '@tiptap/core';

export const CustomTable = Node.create({
  name: 'customTable',

  group: 'block',

  content: 'block*',

  parseHTML() {
    return [
      { tag: 'table' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['table', { class: 'embedded-table', ...HTMLAttributes }, 0];
  },

  addCommands() {
    return {
      insertCustomTable: (html: string) => ({ commands }) => {
        return commands.insertContent(html);
      },
    };
  },
});

export const CustomTableRow = Node.create({
  name: 'customTableRow',
  
  content: 'customTableCell*',
  
  tableRole: 'row',
  
  parseHTML() {
    return [{ tag: 'tr' }];
  },
  
  renderHTML({ HTMLAttributes }) {
    return ['tr', HTMLAttributes, 0];
  },
});

export const CustomTableCell = Node.create({
  name: 'customTableCell',
  
  content: 'block+',
  
  tableRole: 'cell',
  
  isolating: true,
  
  parseHTML() {
    return [
      { tag: 'td' },
      { tag: 'th' },
    ];
  },
  
  renderHTML({ HTMLAttributes, node }) {
    const tag = node.attrs.header ? 'th' : 'td';
    const className = node.attrs.header ? 'table-header-cell' : 'table-data-cell';
    return [tag, { class: className, ...HTMLAttributes }, 0];
  },
  
  addAttributes() {
    return {
      header: {
        default: false,
      },
    };
  },
});
