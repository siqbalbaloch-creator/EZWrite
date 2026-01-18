import type { CanvasSection } from '../canvas/blockTypes';
import type { TemplateDefinition, TemplateValidationResult } from './types';

const normalizeRole = (role: string) => role.trim().toLowerCase();

export const validateTemplate = (
  template: TemplateDefinition,
  canvasSections: CanvasSection[],
): TemplateValidationResult => {
  const normalizedSections = canvasSections.map((section) => ({
    section,
    normalizedRole: normalizeRole(section.title),
  }));

  const baseBlocks = canvasSections.flatMap((section) => section.blocks);
  const blockById = new Map(baseBlocks.map((block) => [block.id, block]));

  const missingSections: string[] = [];
  const missingBlocks: string[] = [];
  const missingBindings: string[] = [];

  template.requiredSections.forEach((requiredSection) => {
    const targetRole = normalizeRole(requiredSection.role);
    const existing = normalizedSections.find(
      (entry) => entry.normalizedRole === targetRole,
    );
    if (!existing) {
      missingSections.push(requiredSection.role);
      return;
    }
    requiredSection.requiredBlocks
      .filter((blockDef) => blockDef.required)
      .forEach((blockDef) => {
        const hasBlock = existing.section.blocks.some(
          (block) => block.type === blockDef.type,
        );
        if (!hasBlock) {
          missingBlocks.push(`${requiredSection.role} → ${blockDef.type}`);
        }
      });
  });

  const insights = baseBlocks.filter((block) => block.type === 'insight');
  const satisfiedBindings = new Set<string>();
  insights.forEach((insight) => {
    const sourceId = insight.sourceBlockId ?? '';
    const target = blockById.get(sourceId);
    if (target) {
      satisfiedBindings.add(
        `${insight.type}|${target.type}`,
      );
    }
  });

  const bindingGroups = new Map<string, Set<string>>();
  template.requiredBindings.forEach((binding) => {
    const key = binding.from;
    const targets = bindingGroups.get(key) ?? new Set<string>();
    targets.add(binding.to);
    bindingGroups.set(key, targets);
  });

  bindingGroups.forEach((targets, from) => {
    const satisfied = Array.from(targets).some((target) =>
      satisfiedBindings.has(`${from}|${target}`),
    );
    if (!satisfied) {
      missingBindings.push(
        `${template.name} requires ${from} to reference ${Array.from(targets).join(
          ' or ',
        )}.`,
      );
    }
  });

  if (template.id === 'accreditation-kpi-report-v1') {
    const hasTraceableDerived = baseBlocks.some(
      (block) =>
        block.type === 'derived_table' &&
        block.sourceBlockId &&
        blockById.get(block.sourceBlockId)?.type === 'spreadsheet',
    );
    if (!hasTraceableDerived) {
      missingBindings.push('Derived table must reference a spreadsheet.');
    }
  }

  const isComplete =
    missingSections.length === 0 &&
    missingBlocks.length === 0 &&
    missingBindings.length === 0;

  return {
    missingSections,
    missingBlocks,
    missingBindings,
    isComplete,
  };
};
