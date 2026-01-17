import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { TraceabilityHandle } from '../../canvas/blockTypes';
import { TraceabilitySurface } from './TraceabilitySurface';

interface TraceabilitySurfaceControllerValue {
  openTraceability: (payload: TraceabilityHandlePayload) => void;
  closeTraceability: () => void;
  isOpen: boolean;
}

const TraceabilitySurfaceContext = createContext<TraceabilitySurfaceControllerValue>({
  openTraceability: () => undefined,
  closeTraceability: () => undefined,
  isOpen: false,
});

export const useTraceabilitySurfaceController = (): TraceabilitySurfaceControllerValue =>
  useContext(TraceabilitySurfaceContext);

export type TraceabilityHandlePayload = {
  title: string;
  handle: TraceabilityHandle;
};

type TraceabilitySurfaceModel = TraceabilityHandlePayload;

export const TraceabilitySurfaceController: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [model, setModel] = useState<TraceabilitySurfaceModel | null>(null);

  const closeTraceability = useCallback(() => {
    setModel(null);
  }, []);

  const openTraceability = useCallback((payload: TraceabilityHandlePayload) => {
    setModel(payload);
  }, []);

  const value = useMemo(
    () => ({
      openTraceability,
      closeTraceability,
      isOpen: Boolean(model),
    }),
    [closeTraceability, model, openTraceability],
  );

  return (
    <TraceabilitySurfaceContext.Provider value={value}>
      {children}
      <TraceabilitySurface model={model} onClose={closeTraceability} />
    </TraceabilitySurfaceContext.Provider>
  );
};
