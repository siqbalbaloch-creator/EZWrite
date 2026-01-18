import type { CanvasSection } from '../../canvas/blockTypes';
import type { GuidanceHint } from './types';
import { ACTIVE_TEMPLATE_ID, getTemplateById } from '../../../templates/TemplateRegistry';
import { validateTemplate } from '../../../templates/TemplateValidator';

const TEMPLATE_POINTER_PREFIX = 'Template requirements →';

export const getTemplateGuidance = (sections: CanvasSection[]): GuidanceHint[] => {
  const template = getTemplateById(ACTIVE_TEMPLATE_ID);
  if (!template) {
    return [];
  }
  const result = validateTemplate(template, sections);
  if (result.isComplete) {
    return [];
  }
  const pointer = `${TEMPLATE_POINTER_PREFIX} ${template.name}`;
  const hints: GuidanceHint[] = [];

  result.missingSections.forEach((role) => {
    hints.push({
      id: `${template.id}-missing-section-${role}`,
      title: 'Missing template section',
      message: `The template requires a ${role} section.`,
      target: pointer,
    });
  });

  result.missingBlocks.forEach((description, index) => {
    const [role, blockType] = description.split('→').map((item) => item.trim());
    const typeLabel = (blockType || 'block').replace('_', ' ');
    hints.push({
      id: `${template.id}-missing-block-${index}`,
      title: 'Missing template block',
      message: `The ${role} section lacks a ${typeLabel} block.`,
      target: pointer,
    });
  });

  result.missingBindings.forEach((binding, index) => {
    hints.push({
      id: `${template.id}-missing-binding-${index}`,
      title: 'Missing template binding',
      message: binding,
      target: pointer,
    });
  });

  return hints;
};
