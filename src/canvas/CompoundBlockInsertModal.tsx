import React, { useMemo, useState } from 'react';
import type {
  BaseBlock,
  BlockType,
  CompoundLayoutType,
} from './blockTypes';
import './CompoundBlockInsertModal.css';

export type CompoundSlotSelection =
  | { kind: 'existing'; blockId: string }
  | { kind: 'new'; blockType: BlockType };

export type CompoundInsertPayload = {
  layout: CompoundLayoutType;
  left: CompoundSlotSelection;
  right: CompoundSlotSelection;
};

interface CompoundBlockInsertModalProps {
  open: boolean;
  sectionTitle: string;
  blocks: BaseBlock[];
  hasDataStore: boolean;
  onCancel: () => void;
  onConfirm: (payload: CompoundInsertPayload) => void;
}

type SlotConfig = {
  label: string;
  allowedTypes: BlockType[];
  newTypes: BlockType[];
};

const LAYOUT_CONFIG: Record<
  CompoundLayoutType,
  { title: string; left: SlotConfig; right: SlotConfig }
> = {
  two_chart: {
    title: 'Two-Chart Comparison',
    left: {
      label: 'Left chart',
      allowedTypes: ['chart'],
      newTypes: ['chart'],
    },
    right: {
      label: 'Right chart',
      allowedTypes: ['chart'],
      newTypes: ['chart'],
    },
  },
  table_chart: {
    title: 'Table + Chart',
    left: {
      label: 'Table',
      allowedTypes: ['derived_table', 'spreadsheet'],
      newTypes: ['derived_table', 'spreadsheet'],
    },
    right: {
      label: 'Chart',
      allowedTypes: ['chart'],
      newTypes: ['chart'],
    },
  },
  kpi_pair: {
    title: 'KPI Pair',
    left: {
      label: 'KPI (left)',
      allowedTypes: ['insight'],
      newTypes: ['insight'],
    },
    right: {
      label: 'KPI (right)',
      allowedTypes: ['insight'],
      newTypes: ['insight'],
    },
  },
};

const stripHtml = (value: string) => value.replace(/<[^>]+>/g, '').trim();

const formatBlockLabel = (block: BaseBlock) => {
  const suffix = block.id.slice(-6);
  switch (block.type) {
    case 'text': {
      const text = stripHtml((block as { content?: string }).content ?? '');
      return `${text.slice(0, 48) || 'Text'} - ${suffix}`;
    }
    case 'derived_table': {
      const title = (block as { title?: string }).title ?? '';
      return `${title.trim() || 'Derived table'} - ${suffix}`;
    }
    case 'spreadsheet':
      return `Spreadsheet - ${suffix}`;
    case 'chart':
      return `Chart - ${suffix}`;
    case 'insight': {
      const title = (block as { manualTitle?: string }).manualTitle ?? '';
      return `${title.trim() || 'Insight'} - ${suffix}`;
    }
    default:
      return `Block - ${suffix}`;
  }
};

const createDefaultSelection = (
  layout: CompoundLayoutType,
  slot: 'left' | 'right',
  hasDataStore: boolean,
) => {
  const config = LAYOUT_CONFIG[layout][slot];
  const primaryNewType = config.newTypes.find(
    (type) => type !== 'spreadsheet' || hasDataStore,
  );
  return primaryNewType ? `new:${primaryNewType}` : '';
};

const parseSelection = (value: string): CompoundSlotSelection | null => {
  if (!value) return null;
  if (value.startsWith('existing:')) {
    const blockId = value.replace('existing:', '').trim();
    return blockId ? { kind: 'existing', blockId } : null;
  }
  if (value.startsWith('new:')) {
    const blockType = value.replace('new:', '').trim() as BlockType;
    return blockType ? { kind: 'new', blockType } : null;
  }
  return null;
};

export const CompoundBlockInsertModal: React.FC<CompoundBlockInsertModalProps> = ({
  open,
  sectionTitle,
  blocks,
  hasDataStore,
  onCancel,
  onConfirm,
}) => {
  const [layout, setLayout] = useState<CompoundLayoutType>('two_chart');
  const [leftSelection, setLeftSelection] = useState(() =>
    createDefaultSelection('two_chart', 'left', hasDataStore),
  );
  const [rightSelection, setRightSelection] = useState(() =>
    createDefaultSelection('two_chart', 'right', hasDataStore),
  );
  const [error, setError] = useState<string | null>(null);

  const compoundChildIds = useMemo(() => {
    const ids = new Set<string>();
    blocks.forEach((block) => {
      if (block.type === 'compound') {
        (block as { childBlockIds?: string[] }).childBlockIds?.forEach((id) =>
          ids.add(id),
        );
      }
    });
    return ids;
  }, [blocks]);

  const selectableBlocks = useMemo(() => {
    return blocks.filter(
      (block) =>
        block.type !== 'compound' && !compoundChildIds.has(block.id),
    );
  }, [blocks, compoundChildIds]);

  const handleLayoutChange = (nextLayout: CompoundLayoutType) => {
    setLayout(nextLayout);
    setLeftSelection(createDefaultSelection(nextLayout, 'left', hasDataStore));
    setRightSelection(createDefaultSelection(nextLayout, 'right', hasDataStore));
    setError(null);
  };

  const buildOptions = (config: SlotConfig) => {
    const existing = selectableBlocks.filter((block) =>
      config.allowedTypes.includes(block.type),
    );
    const existingOptions = existing.map((block) => ({
      value: `existing:${block.id}`,
      label: formatBlockLabel(block),
    }));
    const newOptions = config.newTypes
      .filter((type) => type !== 'spreadsheet' || hasDataStore)
      .map((type) => ({
        value: `new:${type}`,
        label:
          type === 'derived_table'
            ? 'Create derived table placeholder'
            : type === 'spreadsheet'
              ? 'Create spreadsheet placeholder'
              : type === 'chart'
                ? 'Create chart placeholder'
                : 'Create KPI placeholder',
      }));
    return { existingOptions, newOptions };
  };

  const handleConfirm = () => {
    const left = parseSelection(leftSelection);
    const right = parseSelection(rightSelection);
    if (!left || !right) {
      setError('Select blocks or placeholders for both slots.');
      return;
    }
    if (
      left.kind === 'existing' &&
      right.kind === 'existing' &&
      left.blockId === right.blockId
    ) {
      setError('Choose two different blocks.');
      return;
    }
    setError(null);
    onConfirm({
      layout,
      left,
      right,
    });
  };

  if (!open) return null;
  const config = LAYOUT_CONFIG[layout];
  const leftOptions = buildOptions(config.left);
  const rightOptions = buildOptions(config.right);

  return (
    <div className="compound-insert-overlay" role="dialog" aria-modal="true">
      <div className="compound-insert-modal">
        <div className="compound-insert-header">
          <div>
            <h2>Insert comparison layout</h2>
            <p>{sectionTitle}</p>
          </div>
          <button
            type="button"
            className="compound-insert-close"
            onClick={onCancel}
            aria-label="Close"
          >
            x
          </button>
        </div>

        <div className="compound-insert-layouts">
          {(
            Object.keys(LAYOUT_CONFIG) as Array<CompoundLayoutType>
          ).map((key) => (
            <button
              key={key}
              type="button"
              className={`compound-insert-layout-btn${
                layout === key ? ' is-active' : ''
              }`}
              onClick={() => handleLayoutChange(key)}
            >
              {LAYOUT_CONFIG[key].title}
            </button>
          ))}
        </div>

        <div className="compound-insert-slots">
          <label className="compound-insert-slot">
            <span>{config.left.label}</span>
            <select
              value={leftSelection}
              onChange={(event) => setLeftSelection(event.target.value)}
            >
              {leftOptions.newOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {leftOptions.existingOptions.length > 0 && (
                <optgroup label="Existing blocks">
                  {leftOptions.existingOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>

          <label className="compound-insert-slot">
            <span>{config.right.label}</span>
            <select
              value={rightSelection}
              onChange={(event) => setRightSelection(event.target.value)}
            >
              {rightOptions.newOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {rightOptions.existingOptions.length > 0 && (
                <optgroup label="Existing blocks">
                  {rightOptions.existingOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        </div>

        {error ? <div className="compound-insert-error">{error}</div> : null}

        <div className="compound-insert-footer">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" onClick={handleConfirm}>
            Insert layout
          </button>
        </div>
      </div>
    </div>
  );
};
