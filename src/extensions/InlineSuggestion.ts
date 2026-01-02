// InlineSuggestion.ts - TipTap Extension for Ghost Text AI Completions
// Shows AI-suggested completions in gray text that users can accept with Tab

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { aiProvider } from '../Services/aiProvider';

export interface InlineSuggestionOptions {
  debounceMs: number;
  minCharsBeforeSuggestion: number;
  enabled: boolean;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineSuggestion: {
      acceptSuggestion: () => ReturnType;
      rejectSuggestion: () => ReturnType;
      toggleInlineSuggestions: () => ReturnType;
    };
  }
}

// Store for suggestion state
let currentSuggestion: string = '';
let suggestionDebounceTimer: NodeJS.Timeout | null = null;
let isEnabled = true;
let lastSuggestionTime = 0; // Track when last suggestion was made
const SUGGESTION_RATE_LIMIT = 5000; // Minimum 5 seconds between suggestions

// Check if inline suggestions are enabled in settings
const checkIfEnabled = (): boolean => {
  try {
    const settings = localStorage.getItem('ezwrite_ai_settings');
    if (settings) {
      const parsed = JSON.parse(settings);
      return parsed.aiEnabled !== false && parsed.inlineSuggestionsEnabled !== false;
    }
  } catch (e) {
    console.error('Error reading AI settings:', e);
  }
  return true; // Default to enabled
};

export const InlineSuggestion = Extension.create<InlineSuggestionOptions>({
  name: 'inlineSuggestion',

  addOptions() {
    return {
      debounceMs: 2000, // Wait 2 seconds after user stops typing
      minCharsBeforeSuggestion: 10, // Need at least 10 chars to suggest
      enabled: true,
    };
  },

  addCommands() {
    return {
      acceptSuggestion: () => ({ commands, state }) => {
        if (!currentSuggestion) return false;
        
        // Insert the suggestion at cursor position
        const { from, to } = state.selection;
        commands.insertContentAt({ from, to }, currentSuggestion);
        
        // Clear suggestion
        currentSuggestion = '';
        return true;
      },

      rejectSuggestion: () => ({ state, dispatch }) => {
        currentSuggestion = '';
        // Force a transaction to update decorations
        if (dispatch) {
          const tr = state.tr.setMeta('clearSuggestion', true);
          dispatch(tr);
        }
        return true;
      },

      toggleInlineSuggestions: () => ({ state, dispatch }) => {
        isEnabled = !isEnabled;
        if (!isEnabled) {
          currentSuggestion = '';
          // Force view update
          if (dispatch) {
            const tr = state.tr.setMeta('clearSuggestion', true);
            dispatch(tr);
          }
        }
        console.log(`💡 Inline suggestions ${isEnabled ? 'enabled' : 'disabled'}`);
        return true;
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Tab - Accept suggestion
      Tab: ({ editor }) => {
        if (currentSuggestion) {
          editor.commands.acceptSuggestion();
          return true;
        }
        return false;
      },

      // Escape - Reject suggestion
      Escape: ({ editor }) => {
        if (currentSuggestion) {
          editor.commands.rejectSuggestion();
          return true;
        }
        return false;
      },

      // Right Arrow - Accept word by word
      ArrowRight: ({ editor }) => {
        if (currentSuggestion) {
          const words = currentSuggestion.split(' ');
          if (words.length > 0) {
            const firstWord = words[0] + ' ';
            editor.commands.insertContent(firstWord);
            currentSuggestion = words.slice(1).join(' ');
            return true;
          }
        }
        return false;
      },
    };
  },

  addProseMirrorPlugins() {
    const { debounceMs, minCharsBeforeSuggestion } = this.options;
    const editor = this.editor;

    return [
      new Plugin({
        key: new PluginKey('inlineSuggestion'),

        state: {
          init: () => DecorationSet.empty,

          apply: (tr, oldState, oldEditorState, newEditorState) => {
            // Clear decorations and timer if document changed (user is typing)
            if (tr.docChanged) {
              currentSuggestion = '';
              
              // Clear existing timer
              if (suggestionDebounceTimer) {
                clearTimeout(suggestionDebounceTimer);
                suggestionDebounceTimer = null;
              }
              
              // Start new debounce timer to fetch suggestion
              if (isEnabled && checkIfEnabled()) {
                const docText = newEditorState.doc.textContent;
                
                // Only suggest if document is long enough
                if (docText.length >= minCharsBeforeSuggestion) {
                  const { from } = newEditorState.selection;
                  const textBeforeCursor = newEditorState.doc.textBetween(0, from);
                  
                  // Check if cursor is at end and last char is space or letter
                  const lastChar = textBeforeCursor.slice(-1);
                  const isAtEnd = from === newEditorState.doc.content.size - 1;
                  
                  if (isAtEnd && (lastChar === ' ' || lastChar === '\n' || /[a-zA-Z]/.test(lastChar))) {
                    suggestionDebounceTimer = setTimeout(async () => {
                      try {
                        // ✅ RATE LIMIT: Only make request if 5 seconds have passed since last one
                        const now = Date.now();
                        if (now - lastSuggestionTime < SUGGESTION_RATE_LIMIT) {
                          console.log('⏱️ Inline suggestion rate limited (too soon)');
                          return;
                        }
                        
                        console.log('💡 Inline completion requested');
                        lastSuggestionTime = now;
                        
                        // Only send last 200 chars (even more aggressive!)
                        const recentContext = textBeforeCursor.slice(-200);
                        
                        const suggestion = await aiProvider.getInlineCompletion(
                          recentContext,
                          '' // No document context needed
                        );
                        
                        if (suggestion) {
                          currentSuggestion = suggestion;
                          // Trigger view update by dispatching an empty transaction
                          const tr = editor.state.tr.setMeta('showSuggestion', true);
                          editor.view.dispatch(tr);
                        }
                      } catch (error) {
                        console.error('❌ Inline suggestion error:', error);
                      }
                    }, debounceMs);
                  }
                }
              }
              
              return DecorationSet.empty;
            }

            // Clear decorations if selection changed (user moved cursor/clicked)
            if (tr.selectionSet) {
              currentSuggestion = '';
              if (suggestionDebounceTimer) {
                clearTimeout(suggestionDebounceTimer);
                suggestionDebounceTimer = null;
              }
              return DecorationSet.empty;
            }

            // If we have a suggestion, show it
            if (currentSuggestion && isEnabled) {
              const { from } = tr.selection;
              const decoration = Decoration.widget(
                from,
                () => {
                  const span = document.createElement('span');
                  span.textContent = currentSuggestion;
                  span.style.color = '#94a3b8';
                  span.style.opacity = '0.6';
                  span.style.pointerEvents = 'none';
                  span.className = 'inline-suggestion';
                  return span;
                },
                { side: 1 }
              );
              return DecorationSet.create(tr.doc, [decoration]);
            }

            return oldState;
          },
        },

        props: {
          decorations(state) {
            return this.getState(state);
          },

          // Handle transactions to fetch suggestions
          handleTextInput: (view, from, to, text) => {
            if (!isEnabled) return false;

            // Clear existing timer
            if (suggestionDebounceTimer) {
              clearTimeout(suggestionDebounceTimer);
            }

            // Get current text content
            const docText = view.state.doc.textContent;
            
            // Don't suggest if document is too short
            if (docText.length < minCharsBeforeSuggestion) {
              return false;
            }

            // Get text before cursor
            const textBeforeCursor = view.state.doc.textBetween(0, from + text.length);
            
            // Don't suggest if last char is not a space or we're in the middle of a word
            if (text !== ' ' && text !== '\n') {
              return false;
            }

            // Debounced suggestion fetch
            suggestionDebounceTimer = setTimeout(async () => {
              try {
                const suggestion = await aiProvider.getInlineCompletion(
                  textBeforeCursor,
                  docText
                );

                if (suggestion && suggestion.trim()) {
                  currentSuggestion = suggestion;
                  
                  // Trigger view update
                  const tr = view.state.tr.setMeta('suggestionsUpdated', true);
                  view.dispatch(tr);
                }
              } catch (error) {
                console.error('Failed to get inline suggestion:', error);
              }
            }, debounceMs);

            return false;
          },
        },
      }),
    ];
  },
});

export default InlineSuggestion;
