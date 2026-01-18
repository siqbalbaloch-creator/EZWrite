export type BlockType = 'text' | 'spreadsheet' | 'derived_table' | 'insight';

export interface TemplateSectionDefinition {
  role: string;
  requiredBlocks: Array<{
    type: BlockType;
    required: boolean;
  }>;
}

export interface TemplateBindingDefinition {
  from: 'insight';
  to: 'spreadsheet' | 'derived_table';
}

export interface TemplateDefinition {
  id: string;
  version: string;
  name: string;
  requiredSections: TemplateSectionDefinition[];
  requiredBindings: TemplateBindingDefinition[];
}

export interface TemplateValidationResult {
  missingSections: string[];
  missingBlocks: string[];
  missingBindings: string[];
  isComplete: boolean;
}
