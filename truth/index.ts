import type { CanvasSection } from '../canvas/blockTypes';
import type { TableData } from '../models/dataStore';
import { parseAssertions } from './assertionParser';
import { resolveBindings } from './bindingResolver';
import { evaluateTruth } from './truthEvaluator';

export { TruthReport } from './types';

export const analyzeTruth = (
  canvasSections: CanvasSection[],
  tableDataMap: Record<string, TableData> = {},
) => {
  const textBlocks = canvasSections.flatMap((section) =>
    section.blocks.filter((block) => block.type === 'text'),
  );
  const assertions = textBlocks.flatMap((block) =>
    parseAssertions((block as { content: string }).content ?? ''),
  );
  const bindingResults = resolveBindings(assertions, canvasSections, tableDataMap);
  return evaluateTruth({ bindings: bindingResults });
};
