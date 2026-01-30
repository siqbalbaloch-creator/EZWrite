import React from 'react';
import type { BaseBlock, CompoundBlock, CompoundLayoutType } from './blockTypes';

type CompoundSlot = {
  slot: 'left' | 'right';
  label: string;
};

const SLOT_LABELS: Record<CompoundLayoutType, CompoundSlot[]> = {
  two_chart: [
    { slot: 'left', label: 'Left chart' },
    { slot: 'right', label: 'Right chart' },
  ],
  table_chart: [
    { slot: 'left', label: 'Table' },
    { slot: 'right', label: 'Chart' },
  ],
  kpi_pair: [
    { slot: 'left', label: 'KPI' },
    { slot: 'right', label: 'KPI' },
  ],
};

interface CompoundBlockViewProps {
  block: CompoundBlock;
  resolveBlockById?: (blockId: string) => BaseBlock | null;
  renderEmbeddedBlock?: (
    block: BaseBlock,
    options?: { slot?: 'left' | 'right' },
  ) => JSX.Element;
}

export const CompoundBlockView: React.FC<CompoundBlockViewProps> = ({
  block,
  resolveBlockById,
  renderEmbeddedBlock,
}) => {
  const slots = SLOT_LABELS[block.layout] ?? SLOT_LABELS.two_chart;
  return (
    <div className={`compound-block compound-block--${block.layout}`}>
      {slots.map((slot, index) => {
        const childId = block.childBlockIds[index];
        const childBlock = childId && resolveBlockById ? resolveBlockById(childId) : null;
        if (childBlock && renderEmbeddedBlock) {
          return (
            <div
              key={childBlock.id}
              className="compound-block-slot"
              data-slot={slot.slot}
            >
              <div className="compound-block-slot-heading">{slot.label}</div>
              {renderEmbeddedBlock(childBlock, { slot: slot.slot })}
            </div>
          );
        }
        return (
          <div
            key={`${block.id}-${slot.slot}`}
            className="compound-block-slot compound-block-slot--placeholder"
            data-slot={slot.slot}
          >
            <div className="compound-block-slot-label">{slot.label}</div>
            <div className="compound-block-slot-body">
              Select a block for this slot.
            </div>
          </div>
        );
      })}
    </div>
  );
};
