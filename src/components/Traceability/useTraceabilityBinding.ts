import { useEffect, useMemo, useState } from 'react';
import {
  getUniqueAssertionBindingForBlock,
  subscribeAssertionBindings,
  type AssertionBindingMetadata,
} from '../../Services/traceabilityRegistry';

export const useTraceabilityBindingForBlock = (
  blockId?: string | null,
): AssertionBindingMetadata | null => {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    return subscribeAssertionBindings(() => {
      setVersion((prev) => prev + 1);
    });
  }, []);

  return useMemo(() => {
    if (!blockId) return null;
    return getUniqueAssertionBindingForBlock(blockId);
  }, [blockId, version]);
};
