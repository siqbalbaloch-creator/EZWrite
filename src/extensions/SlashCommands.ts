// SlashCommands.ts - TipTap Extension for Slash Command Palette
// Type "/" to open command menu with AI actions

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { aiProvider } from '../Services/aiProvider';

export interface SlashCommand {
  id: string;
  label: string;
  description: string;
  icon: string;
  action: (editor: any, range: { from: number; to: number }) => Promise<void> | void;
  category: 'ai' | 'format' | 'insert';
}

// Define available slash commands
export const SLASH_COMMANDS: SlashCommand[] = [
  // AI Commands
  {
    id: 'continue',
    label: 'Continue writing',
    description: 'AI continues your thought',
    icon: '✨',
    category: 'ai',
    action: async (editor, range) => {
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        'Continue writing naturally from where the user left off',
        content
      );
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'improve',
    label: 'Improve writing',
    description: 'Make text more clear and professional',
    icon: '🎯',
    category: 'ai',
    action: async (editor, range) => {
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        'Improve the writing to be more clear, professional, and impactful',
        content
      );
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'expand',
    label: 'Expand',
    description: 'Add more details and examples',
    icon: '📝',
    category: 'ai',
    action: async (editor, range) => {
      const { from, to } = editor.state.selection;
      const selectedText = editor.state.doc.textBetween(from, to);
      const content = editor.getHTML();
      
      const result = await aiProvider.executeCommand(
        `Expand this section with more details, examples, and context: "${selectedText}"`,
        content,
        selectedText
      );
      
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'summarize',
    label: 'Summarize',
    description: 'Make text more concise',
    icon: '📋',
    category: 'ai',
    action: async (editor, range) => {
      const { from, to } = editor.state.selection;
      const selectedText = editor.state.doc.textBetween(from, to) || editor.getHTML();
      const content = editor.getHTML();
      
      const result = await aiProvider.executeCommand(
        'Summarize this content while preserving key information',
        content,
        selectedText
      );
      
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'fix-grammar',
    label: 'Fix grammar',
    description: 'Correct grammar and spelling',
    icon: '✅',
    category: 'ai',
    action: async (editor, range) => {
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        'Fix all grammar, spelling, and punctuation errors',
        content
      );
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'tone-formal',
    label: 'Make formal',
    description: 'Professional and formal tone',
    icon: '👔',
    category: 'ai',
    action: async (editor, range) => {
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        'Rewrite in a formal, professional tone',
        content
      );
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'tone-casual',
    label: 'Make casual',
    description: 'Friendly and conversational tone',
    icon: '💬',
    category: 'ai',
    action: async (editor, range) => {
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        'Rewrite in a casual, friendly, conversational tone',
        content
      );
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },
  {
    id: 'research',
    label: 'Research topic',
    description: 'Get information about a topic',
    icon: '🔍',
    category: 'ai',
    action: async (editor, range) => {
      const topic = prompt('What topic would you like to research?');
      if (!topic) return;
      
      const content = editor.getHTML();
      const result = await aiProvider.executeCommand(
        `Research and add relevant information about: ${topic}`,
        content
      );
      
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
      }
    },
  },

  // Formatting Commands
  {
    id: 'heading1',
    label: 'Heading 1',
    description: 'Large heading',
    icon: 'H1',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run();
    },
  },
  {
    id: 'heading2',
    label: 'Heading 2',
    description: 'Medium heading',
    icon: 'H2',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run();
    },
  },
  {
    id: 'heading3',
    label: 'Heading 3',
    description: 'Small heading',
    icon: 'H3',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run();
    },
  },
  {
    id: 'bullet-list',
    label: 'Bullet list',
    description: 'Create bullet list',
    icon: '•',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBulletList().run();
    },
  },
  {
    id: 'number-list',
    label: 'Numbered list',
    description: 'Create numbered list',
    icon: '1.',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleOrderedList().run();
    },
  },
  {
    id: 'task-list',
    label: 'Task list',
    description: 'Create checklist',
    icon: '☑',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleTaskList().run();
    },
  },
  {
    id: 'quote',
    label: 'Quote',
    description: 'Create blockquote',
    icon: '❝',
    category: 'format',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBlockquote().run();
    },
  },

  // Insert Commands
  {
    id: 'table',
    label: 'Table',
    description: 'Insert table',
    icon: '⊞',
    category: 'insert',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3 }).run();
    },
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Horizontal line',
    icon: '—',
    category: 'insert',
    action: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHorizontalRule().run();
    },
  },
  {
    id: 'image',
    label: 'Image',
    description: 'Insert image from URL',
    icon: '🖼',
    category: 'insert',
    action: (editor, range) => {
      const url = prompt('Enter image URL:');
      if (url) {
        editor.chain().focus().deleteRange(range).setImage({ src: url }).run();
      }
    },
  },
];

export interface SlashCommandsOptions {
  commands: SlashCommand[];
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    slashCommands: {
      openCommandMenu: () => ReturnType;
      closeCommandMenu: () => ReturnType;
    };
  }
}

// Slash command state
let isMenuOpen = false;
let filteredCommands: SlashCommand[] = [];
let selectedIndex = 0;
let slashCommandRange: { from: number; to: number } | null = null;

export const SlashCommands = Extension.create<SlashCommandsOptions>({
  name: 'slashCommands',

  addOptions() {
    return {
      commands: SLASH_COMMANDS,
    };
  },

  addCommands() {
    return {
      openCommandMenu: () => () => {
        isMenuOpen = true;
        return true;
      },

      closeCommandMenu: () => () => {
        isMenuOpen = false;
        filteredCommands = [];
        selectedIndex = 0;
        slashCommandRange = null;
        return true;
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Arrow keys to navigate
      ArrowDown: () => {
        if (isMenuOpen) {
          selectedIndex = Math.min(selectedIndex + 1, filteredCommands.length - 1);
          return true;
        }
        return false;
      },

      ArrowUp: () => {
        if (isMenuOpen) {
          selectedIndex = Math.max(selectedIndex - 1, 0);
          return true;
        }
        return false;
      },

      // Enter to execute command
      Enter: ({ editor }) => {
        if (isMenuOpen && filteredCommands[selectedIndex] && slashCommandRange) {
          const command = filteredCommands[selectedIndex];
          command.action(editor, slashCommandRange);
          editor.commands.closeCommandMenu();
          return true;
        }
        return false;
      },

      // Escape to close
      Escape: ({ editor }) => {
        if (isMenuOpen) {
          editor.commands.closeCommandMenu();
          return true;
        }
        return false;
      },
    };
  },

  addProseMirrorPlugins() {
    const commands = this.options.commands;

    return [
      new Plugin({
        key: new PluginKey('slashCommands'),

        state: {
          init: () => DecorationSet.empty,
          apply: () => DecorationSet.empty,
        },

        props: {
          handleKeyDown: (view, event) => {
            // Detect "/" key
            if (event.key === '/' && !isMenuOpen) {
              const { from } = view.state.selection;
              slashCommandRange = { from, to: from + 1 };
              isMenuOpen = true;
              filteredCommands = [...commands];
              selectedIndex = 0;
              
              // Trigger menu render
              setTimeout(() => {
                renderCommandMenu(view, commands);
              }, 0);
              
              return false;
            }

            return false;
          },

          handleTextInput: (view, from, to, text) => {
            if (isMenuOpen && slashCommandRange) {
              // Update filter based on typed text
              const query = view.state.doc.textBetween(
                slashCommandRange.from,
                view.state.selection.from
              ).replace('/', '').toLowerCase();

              filteredCommands = commands.filter((cmd) =>
                cmd.label.toLowerCase().includes(query) ||
                cmd.description.toLowerCase().includes(query)
              );

              selectedIndex = Math.min(selectedIndex, Math.max(0, filteredCommands.length - 1));

              // Update menu
              renderCommandMenu(view, filteredCommands);
            }

            return false;
          },
        },
      }),
    ];
  },
});

// Render command menu (you'll need to create the UI component)
function renderCommandMenu(view: any, commands: SlashCommand[]) {
  // This will be rendered by a React component
  // We'll create a custom event that the React component listens to
  const event = new CustomEvent('slash-command-menu-update', {
    detail: {
      commands: filteredCommands,
      selectedIndex,
      position: view.coordsAtPos(view.state.selection.from),
    },
  });
  window.dispatchEvent(event);
}

export default SlashCommands;
