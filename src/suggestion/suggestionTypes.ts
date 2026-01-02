import type { ContextAnalyzerResult } from '../context/contextTypes';

export type SuggestionReasonCode =
  | 'DOCUMENT_HAS_OUTDATED_BLOCKS'
  | 'NO_FOCUS'
  | 'FOCUSED_TEXT'
  | 'SPREADSHEET_HAS_SELECTION'
  | 'SPREADSHEET_EMPTY'
  | 'INSUFFICIENT_SIGNAL';

export interface SuggestionEligibility {
  isEligible: boolean;
  reasonCode: SuggestionReasonCode;
  confidence: number;
  derivedFrom: ContextAnalyzerResult;
}
