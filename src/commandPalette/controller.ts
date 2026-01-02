export type PaletteOpenReason = 'range' | 'context';
export interface PaletteOpenMeta {
  cellId?: string | null;
  selectionSize?: number;
}

export interface CommandPaletteOpenArgs {
  rect:
    | {
        left: number;
        right: number;
        top: number;
        bottom: number;
      }
    | null;
  reason: PaletteOpenReason;
  meta?: PaletteOpenMeta;
}

export interface CommandPaletteController {
  open(args: CommandPaletteOpenArgs): void;
  close(): void;
}

let controller: CommandPaletteController = {
  open: () => undefined,
  close: () => undefined,
};

export const registerCommandPaletteController = (
  next: CommandPaletteController,
): void => {
  controller = next;
};

export const getCommandPaletteController = (): CommandPaletteController =>
  controller;
