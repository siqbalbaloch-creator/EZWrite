import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { TraceabilityHandle } from '../../canvas/blockTypes';
import { TraceabilitySurface } from './TraceabilitySurface';

export type LogicViewPayload =
  | {
      kind: 'insight';
      title: string;
      handle: TraceabilityHandle;
    }
  | {
      kind: 'derived_table';
      blockId: string;
    }
  | {
      kind: 'assertion';
      assertionId: string;
    };

interface LogicViewSurfaceControllerValue {
  openLogicView: (payload: LogicViewPayload) => void;
  closeLogicView: () => void;
  isOpen: boolean;
  activeModel: LogicViewPayload | null;
}

const TraceabilitySurfaceContext = createContext<LogicViewSurfaceControllerValue>({
  openLogicView: () => undefined,
  closeLogicView: () => undefined,
  isOpen: false,
  activeModel: null,
});

export const useLogicViewSurfaceController = (): LogicViewSurfaceControllerValue =>
  useContext(TraceabilitySurfaceContext);

type TraceabilitySurfaceModel = LogicViewPayload;

export const TraceabilitySurfaceController: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [model, setModel] = useState<TraceabilitySurfaceModel | null>(null);
  const [overlayLane, setOverlayLane] = useState<HTMLElement | null>(null);

  const closeLogicView = useCallback(() => {
    setModel(null);
  }, []);

  const openLogicView = useCallback((payload: LogicViewPayload) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('logic-view-open'));
    }
    setModel(payload);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const lane = document.getElementById('review-overlay-lane');
    setOverlayLane(lane);
  }, []);

  useEffect(() => {
    if (!overlayLane) return;
    if (model) {
      overlayLane.classList.add('review-overlay-lane--logic');
    } else {
      overlayLane.classList.remove('review-overlay-lane--logic');
    }
    return () => {
      overlayLane.classList.remove('review-overlay-lane--logic');
    };
  }, [overlayLane, model]);

  const value = useMemo(
    () => ({
      openLogicView,
      closeLogicView,
      isOpen: Boolean(model),
      activeModel: model,
    }),
    [closeLogicView, model, openLogicView],
  );

  const surface = <TraceabilitySurface model={model} onClose={closeLogicView} />;
  const surfaceNode = overlayLane ? createPortal(surface, overlayLane) : surface;

  return (
    <TraceabilitySurfaceContext.Provider value={value}>
      {children}
      {surfaceNode}
    </TraceabilitySurfaceContext.Provider>
  );
};
