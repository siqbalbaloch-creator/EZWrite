import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

export const commandPaletteSelectionPluginKey = new PluginKey<{
  from: number;
  to: number;
} | null>('commandPaletteSelection');

export const CommandPaletteSelectionExtension = Extension.create({
  name: 'commandPaletteSelection',

  addCommands() {
    return {
      setCommandPaletteSelection:
        (range?: { from: number; to: number } | null) =>
        ({ tr, dispatch, state }) => {
          const next =
            range && range.from != null && range.to != null && range.from !== range.to
              ? {
                  from: Math.max(0, Math.min(range.from, state.doc.content.size)),
                  to: Math.max(0, Math.min(range.to, state.doc.content.size)),
                }
              : null;

          if (dispatch) {
            dispatch(tr.setMeta(commandPaletteSelectionPluginKey, next));
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: commandPaletteSelectionPluginKey,
        state: {
          init: () => null,
          apply(tr, value) {
            const next = tr.getMeta(commandPaletteSelectionPluginKey);
            if (next !== undefined) return next;
            if (!value) return value;
            if (!tr.docChanged) return value;
            const mappedFrom = tr.mapping.map(value.from);
            const mappedTo = tr.mapping.map(value.to);
            if (mappedFrom === mappedTo) return null;
            return { from: mappedFrom, to: mappedTo };
          },
        },
        props: {
          decorations(state) {
            const range = commandPaletteSelectionPluginKey.getState(state);
            if (!range) return null;
            if (range.from === range.to) return null;
            return DecorationSet.create(state.doc, [
              Decoration.inline(range.from, range.to, {
                class: 'cp-saved-selection',
              }),
            ]);
          },
        },
      }),
    ];
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commandPaletteSelection: {
      setCommandPaletteSelection: (range?: { from: number; to: number } | null) => ReturnType;
    };
  }
}

