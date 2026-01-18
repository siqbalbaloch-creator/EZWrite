import React from 'react';
import type { LogicView } from './types';

interface LogicViewModalProps {
  open: boolean;
  logic?: LogicView;
  onClose: () => void;
}

export const LogicViewModal: React.FC<LogicViewModalProps> = ({ open, logic, onClose }) => {
  if (!open || !logic) return null;
  return (
    <div className="review-modal-backdrop" onClick={onClose}>
      <div className="review-modal" onClick={(event) => event.stopPropagation()}>
        <header className="review-modal-header">
          <h3>Logic View</h3>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="review-modal-body">
          <p>
            <strong>Predicate:</strong> {logic.predicate}
          </p>
          <p>
            <strong>Metric:</strong> {logic.metric}
          </p>
          <p>
            <strong>Last value:</strong> {logic.computed.lastValue ?? 'N/A'}
          </p>
          <p>
            <strong>Prior value:</strong> {logic.computed.priorValue ?? 'N/A'}
          </p>
          <div>
            <strong>Explanation:</strong>
            <ul>
              {logic.explanation.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
