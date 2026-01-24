import React, {
  createContext,
  type CSSProperties,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ContextActionPalette, type ContextActionItem, type OverflowGroupConfig } from './ContextActionPalette';
import { type ContextActionPaletteSource } from './events';

type PaletteRect = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export interface ContextActionPaletteRequest {
  source: ContextActionPaletteSource;
  rect: PaletteRect;
  coreActions?: ContextActionItem[];
  contextActions?: ContextActionItem[];
  overflowActions?: ContextActionItem[];
  overflowGroups?: OverflowGroupConfig[];
  portalRoot?: HTMLElement | null;
  renderInBlock?: boolean;
  anchorAbove?: boolean;
}

interface ContextActionPaletteControllerValue {
  showContextActionPalette: (request: ContextActionPaletteRequest) => void;
  hideContextActionPalette: () => void;
  registerPaletteInteraction: () => void;
  isPaletteVisible: boolean;
  activeSource: ContextActionPaletteSource | null;
}

const ContextActionPaletteControllerContext =
  createContext<ContextActionPaletteControllerValue>({
    showContextActionPalette: () => undefined,
    hideContextActionPalette: () => undefined,
    registerPaletteInteraction: () => undefined,
    isPaletteVisible: false,
    activeSource: null,
  });

export const useContextActionPaletteController = (): ContextActionPaletteControllerValue =>
  useContext(ContextActionPaletteControllerContext);

const TEXT_PALETTE_OFFSET = 10;
const TEXT_PALETTE_EDGE_PADDING = 10;
const SPREADSHEET_PALETTE_OFFSET = 16;
const HORIZONTAL_CLAMP_PADDING = 12;
const CANVAS_CLAMP_PADDING = 12;

const clampPosition = (
  x: number,
  y: number,
  paletteWidth: number,
  paletteHeight: number,
): { left: number; top: number } => {
  const padding = TEXT_PALETTE_EDGE_PADDING;
  const screenW = window.innerWidth;
  const screenH = window.innerHeight;
  let newX = x;
  let newY = y;

  if (newX + paletteWidth > screenW - padding) {
    newX = screenW - paletteWidth - padding;
  }
  if (newX < padding) {
    newX = padding;
  }

  if (newY + paletteHeight > screenH - padding) {
    newY = y - paletteHeight - 12;
  }
  if (newY < padding) {
    newY = padding;
  }

  return { left: newX, top: newY };
};

const getCanvasContentRect = (): DOMRect | null => {
  if (typeof document === 'undefined') return null;
  const container = document.querySelector<HTMLElement>('.editor-mode-shell');
  if (!container) return null;
  return container.getBoundingClientRect();
};

const computeTextPalettePosition = (
  rect: PaletteRect,
  paletteRect: DOMRect,
): { left: number; top: number } => {
  const paletteWidth = paletteRect.width;
  const paletteHeight = paletteRect.height;
  const desiredY = rect.top - paletteHeight - TEXT_PALETTE_OFFSET;
  return clampPosition(rect.left, desiredY, paletteWidth, paletteHeight);
};

const computeSpreadsheetPalettePosition = (
  rect: PaletteRect,
  paletteRect: DOMRect,
  request: ContextActionPaletteRequest,
): { left: number; top: number } => {
  const selectionWidth = rect.right - rect.left;
  const centeredLeft = rect.left + (selectionWidth - paletteRect.width) / 2;
  let left = centeredLeft;
  if (typeof window !== 'undefined') {
    const scrollX = window.scrollX ?? window.pageXOffset ?? 0;
    const minLeft = scrollX + HORIZONTAL_CLAMP_PADDING;
    const maxLeft = scrollX + window.innerWidth - paletteRect.width - HORIZONTAL_CLAMP_PADDING;
    left = Math.min(Math.max(left, minLeft), Math.max(minLeft, maxLeft));
  }
  const canvasRect = getCanvasContentRect();
  if (canvasRect) {
    const minCanvasLeft = canvasRect.left + CANVAS_CLAMP_PADDING;
    const maxCanvasLeft = canvasRect.right - paletteRect.width - CANVAS_CLAMP_PADDING;
    if (!Number.isNaN(minCanvasLeft) && !Number.isNaN(maxCanvasLeft)) {
      left = Math.min(Math.max(left, minCanvasLeft), Math.max(minCanvasLeft, maxCanvasLeft));
    }
  }
  const viewportTop =
    typeof window !== 'undefined' ? window.scrollY ?? window.pageYOffset ?? 0 : 0;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const viewportBottom = viewportTop + viewportHeight;

  const minTop = viewportTop + TEXT_PALETTE_EDGE_PADDING;
  const maxTop = viewportBottom - TEXT_PALETTE_EDGE_PADDING - paletteRect.height;
  const clampTop = (value: number) => {
    if (maxTop < minTop) {
      return minTop;
    }
    if (value < minTop) return minTop;
    if (value > maxTop) return maxTop;
    return value;
  };

  let top: number;
  if (request.anchorAbove) {
    const desiredTop = rect.top - paletteRect.height - SPREADSHEET_PALETTE_OFFSET;
    top = clampTop(desiredTop);
  } else {
    const belowCandidate = rect.bottom + SPREADSHEET_PALETTE_OFFSET;
    const fitsBelow =
      viewportHeight === 0 || belowCandidate + paletteRect.height <= viewportBottom - TEXT_PALETTE_EDGE_PADDING;
    top = fitsBelow ? belowCandidate : rect.top - paletteRect.height - SPREADSHEET_PALETTE_OFFSET;
    top = clampTop(top);
  }

  return { left, top };
};

const computePaletteStyle = (
  request: ContextActionPaletteRequest,
  paletteRect: DOMRect,
  portalRect: DOMRect | null,
): CSSProperties => {
  if (portalRect && request.renderInBlock) {
    const maxLeft = Math.max(0, portalRect.width - paletteRect.width);
    const centeredLeft = (portalRect.width - paletteRect.width) / 2;
    const left = Math.min(Math.max(centeredLeft, 0), maxLeft);
    return {
      left,
      top: 0,
      position: 'absolute',
      visibility: 'visible',
      zIndex: 5,
      ['--cap-translate-y' as any]: '-50%',
    };
  }
  const position =
    request.source === 'spreadsheet'
      ? computeSpreadsheetPalettePosition(request.rect, paletteRect, request)
      : computeTextPalettePosition(request.rect, paletteRect);
  if (portalRect) {
    return {
      left: position.left - portalRect.left,
      top: position.top - portalRect.top,
      position: 'absolute',
      visibility: 'visible',
    };
  }
  return {
    left: position.left,
    top: position.top,
    visibility: 'visible',
  };
};

const isInsideFocusedCanvasBlock = (node: Node | null): boolean => {
  if (!node || !(node instanceof Element)) return false;
  return Boolean(node.closest('.canvas-block.is-focused'));
};

const createPortalRoot = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('context-action-palette-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'context-action-palette-root';
    root.style.position = 'absolute';
    root.style.top = '0';
    root.style.left = '0';
    root.style.width = '100%';
    root.style.height = '0';
    root.style.pointerEvents = 'none';
    document.body.appendChild(root);
  }
  return root;
};

export const ContextActionPaletteController: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [request, setRequest] = useState<ContextActionPaletteRequest | null>(null);
  const [paletteStyle, setPaletteStyle] = useState<CSSProperties>({
    left: -9999,
    top: -9999,
    visibility: 'hidden',
  });
  const paletteRef = useRef<HTMLDivElement | null>(null);
  const layoutTickRef = useRef(0);
  const controllerRequestId = useRef(0);
  const paletteInteractionRef = useRef(false);
  const paletteInteractionResetRef = useRef<number | null>(null);

  const portalRoot = useMemo(createPortalRoot, []);

  const showContextActionPalette = useCallback(
    (payload: ContextActionPaletteRequest) => {
      controllerRequestId.current += 1;
      setRequest({ ...payload });
    },
    [],
  );

  const hideContextActionPalette = useCallback(() => {
    setRequest(null);
  }, []);

  const registerPaletteInteraction = useCallback(() => {
    paletteInteractionRef.current = true;
    if (paletteInteractionResetRef.current && typeof window !== 'undefined') {
      window.clearTimeout(paletteInteractionResetRef.current);
    }
    if (typeof window !== 'undefined') {
      paletteInteractionResetRef.current = window.setTimeout(() => {
        paletteInteractionRef.current = false;
        paletteInteractionResetRef.current = null;
      }, 0);
    }
  }, []);

  const isPaletteVisible = Boolean(request);
  const activeSource = request?.source ?? null;

  const [ignoreLayoutTick, setIgnoreLayoutTick] = useState(0);

  useEffect(() => {
    if (!request) {
      setPaletteStyle({
        left: -9999,
        top: -9999,
        visibility: 'hidden',
      });
      return;
    }

    let rafId: number | null = null;
    const ensurePosition = () => {
      const palette = paletteRef.current;
      if (!palette) {
        rafId = window.requestAnimationFrame(ensurePosition);
        return;
      }
      const paletteRect = palette.getBoundingClientRect();
      if (!paletteRect.width || !paletteRect.height) {
        rafId = window.requestAnimationFrame(ensurePosition);
        return;
      }
      const portalRect = request.portalRoot?.getBoundingClientRect() ?? null;
      const nextStyle = computePaletteStyle(request, paletteRect, portalRect);
      setPaletteStyle(nextStyle);
    };

    ensurePosition();
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [request, ignoreLayoutTick]);

  useEffect(() => {
    const triggerLayout = () => {
      layoutTickRef.current += 1;
      setIgnoreLayoutTick(layoutTickRef.current);
    };
    window.addEventListener('scroll', triggerLayout, true);
    window.addEventListener('resize', triggerLayout);
    return () => {
      window.removeEventListener('scroll', triggerLayout, true);
      window.removeEventListener('resize', triggerLayout);
    };
  }, []);

  useEffect(() => {
    if (!isPaletteVisible) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const maybeDismiss = () => {
        // Overflow menus can be portaled, so rely on logical palette interaction flags.
        if (paletteInteractionRef.current) {
          paletteInteractionRef.current = false;
          return;
        }
        if (isInsideFocusedCanvasBlock(target)) return;
        hideContextActionPalette();
      };
      if (typeof window !== 'undefined') {
        window.setTimeout(maybeDismiss, 0);
      } else {
        maybeDismiss();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hideContextActionPalette();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPaletteVisible, hideContextActionPalette]);

  const paletteElement = isPaletteVisible ? (
    <ContextActionPalette
      ref={paletteRef}
      coreActions={request?.coreActions}
      contextActions={request?.contextActions}
      overflowActions={request?.overflowActions}
      overflowGroups={request?.overflowGroups}
      onPaletteInteract={registerPaletteInteraction}
      style={paletteStyle}
    />
  ) : null;

  const value = useMemo(
    () => ({
      showContextActionPalette,
      hideContextActionPalette,
      registerPaletteInteraction,
      isPaletteVisible,
      activeSource,
    }),
    [
      showContextActionPalette,
      hideContextActionPalette,
      registerPaletteInteraction,
      isPaletteVisible,
      activeSource,
    ],
  );

  return (
    <ContextActionPaletteControllerContext.Provider value={value}>
      {children}
      {(request?.portalRoot ?? portalRoot) && paletteElement
        ? createPortal(paletteElement, request?.portalRoot ?? portalRoot)
        : paletteElement}
    </ContextActionPaletteControllerContext.Provider>
  );
};
