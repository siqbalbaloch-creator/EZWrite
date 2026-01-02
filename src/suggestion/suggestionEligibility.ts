import type { ContextAnalyzerResult } from '../context/contextTypes';
import {
  type SuggestionEligibility,
  type SuggestionReasonCode,
} from './suggestionTypes';

export const evaluateSuggestionEligibility = (
  context: ContextAnalyzerResult,
): SuggestionEligibility => {
  const { activeBlockId, activeBlockType, spreadsheetContext, documentContext } =
    context;

  if (documentContext.outdatedBlockCount > 0) {
    return buildResult(
      context,
      true,
      'DOCUMENT_HAS_OUTDATED_BLOCKS',
      0.75,
    );
  }

  if (!activeBlockId || !activeBlockType) {
    return buildResult(context, false, 'NO_FOCUS', 0.0);
  }

  if (activeBlockType === 'text') {
    return buildResult(context, false, 'FOCUSED_TEXT', 0.1);
  }

  if (activeBlockType === 'spreadsheet' && spreadsheetContext) {
    if (spreadsheetContext.hasSelection) {
      return buildResult(
        context,
        true,
        'SPREADSHEET_HAS_SELECTION',
        0.85,
      );
    }
    return buildResult(context, false, 'SPREADSHEET_EMPTY', 0.2);
  }

  return buildResult(context, false, 'INSUFFICIENT_SIGNAL', 0.0);
};

const buildResult = (
  context: ContextAnalyzerResult,
  isEligible: boolean,
  reasonCode: SuggestionReasonCode,
  confidence: number,
): SuggestionEligibility => ({
  isEligible,
  reasonCode,
  confidence,
  derivedFrom: context,
});
