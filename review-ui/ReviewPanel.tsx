import React, { useMemo, useState } from 'react';
import { LogicViewModal } from './LogicViewModal';
import type { ReviewPanelProps, AssertionSummary } from './types';

const statusColors: Record<string, string> = {
  TRUE: '#10b981',
  FALSE: '#ef4444',
  UNBOUND: '#f59e0b',
  STALE: '#6366f1',
};

const badgeStyle = (status: string) => ({
  padding: '2px 8px',
  borderRadius: '12px',
  background: statusColors[status] ?? '#94a3b8',
  color: 'white',
  fontSize: '0.75rem',
  fontWeight: 600,
});

export const ReviewPanel: React.FC<ReviewPanelProps> = ({ integrity, assertions, template }) => {
  const [selectedLogic, setSelectedLogic] = useState<AssertionSummary['logic']>();
  const [open, setOpen] = useState(false);

  const blockingReasonCount = integrity.blockingReasons.length;
  const handleViewLogic = (logic: AssertionSummary['logic']) => {
    setSelectedLogic(logic);
    setOpen(true);
  };

  const integritySummary = useMemo(() => (
    <section>
      <h4>Integrity Summary</h4>
      <p>
        Lock eligible: <strong>{integrity.lockEligible ? 'YES' : 'NO'}</strong>
      </p>
      <p>Blocking reasons: {blockingReasonCount}</p>
      <ul>
        {integrity.blockingReasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </section>
  ), [integrity, blockingReasonCount]);

  return (
    <div className="review-panel">
      {integritySummary}
      <section>
        <h4>Assertion Review</h4>
        {assertions.map((assertion) => (
          <article key={assertion.id} className="review-assertion">
            <div>
              <p>{assertion.text}</p>
              <span style={badgeStyle(assertion.status)}>{assertion.status}</span>
              {assertion.classification === 'CONTRADICTED' && (
                <span style={{ ...badgeStyle('FALSE'), marginLeft: '8px' }}>
                  CONTRADICTED
                </span>
              )}
            </div>
            <button type="button" onClick={() => handleViewLogic(assertion.logic)}>
              View logic
            </button>
          </article>
        ))}
      </section>
      <section>
        <h4>Template Status</h4>
        <p>
          Complete: <strong>{template.complete ? 'YES' : 'NO'}</strong>
        </p>
        <div>
          <strong>Missing sections</strong>
          <ul>
            {template.missingSections.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <strong>Missing blocks</strong>
          <ul>
            {template.missingBlocks.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <strong>Missing bindings</strong>
          <ul>
            {template.missingBindings.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
      <LogicViewModal open={open} logic={selectedLogic} onClose={() => setOpen(false)} />
    </div>
  );
};
