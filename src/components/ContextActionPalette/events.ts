export type ContextActionPaletteSource = 'text' | 'spreadsheet';

export const CONTEXT_ACTION_PALETTE_OPEN_EVENT = 'context-action-palette-open';

export interface ContextActionPaletteOpenEventDetail {
  source: ContextActionPaletteSource;
}
