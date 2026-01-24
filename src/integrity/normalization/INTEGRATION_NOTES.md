# Normalize Structure Integration Notes

## Apply Path
- Target: `src/components/Editor/TextStructureNormalizationModal.tsx`
- Ideal hook: the `handleApply` callback inside the modal.
- Required data: `originalText`, `normalizedResult.normalizedText`, `blockId`.

## Suggested actions (to implement elsewhere, no UI edits here)
- Call `assertNoSemanticMutation(originalText, normalizedResult.normalizedText)` before applying.
- Build a `NormalizationContract` instance and attach it + `normalizationApplied = true` to the document/block metadata/state layer.
- Ensure downstream flows (Review/Lock/Export) call `requireNormalizationResolvedOrThrow` with the augmented metadata before proceeding.
