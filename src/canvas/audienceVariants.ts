export type AudienceVariant = 'executive' | 'board' | 'detailed';

export const AUDIENCE_VARIANTS: Array<{ id: AudienceVariant; label: string }> = [
  { id: 'executive', label: 'Executive' },
  { id: 'board', label: 'Board' },
  { id: 'detailed', label: 'Detailed' },
];

export const DEFAULT_AUDIENCE_VARIANT: AudienceVariant = 'detailed';
