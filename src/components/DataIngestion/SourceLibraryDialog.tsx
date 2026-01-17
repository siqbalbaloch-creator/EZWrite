import React, { useMemo } from 'react';
import { useSourceRegistryStore } from '../../stores/sourceRegistryStore';
import './DataIngestion.css';

interface SourceLibraryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertSource: (sourceId: string) => void;
}

export const SourceLibraryDialog: React.FC<SourceLibraryDialogProps> = ({
  isOpen,
  onClose,
  onInsertSource,
}) => {
  const sourcesById = useSourceRegistryStore((s) => s.sources);
  const sources = useMemo(() => Object.values(sourcesById), [sourcesById]);

  if (!isOpen) return null;

  return (
    <div className="data-import-overlay" role="dialog" aria-modal="true">
      <div className="data-import-panel">
        <header className="data-import-header">
          <div>
            <h2>Source library</h2>
            <p>Select a source to insert as a new spreadsheet block.</p>
          </div>
          <button type="button" className="data-import-close" onClick={onClose}>
            Close
          </button>
        </header>

        <section className="data-import-section">
          {sources.length === 0 ? (
            <div className="data-import-empty">
              No sources imported yet. Import a source first.
            </div>
          ) : (
            <div className="data-import-source-list">
              {sources.map((source) => (
                <div key={source.id} className="data-import-source-card">
                  <div className="data-import-source-meta">
                    <strong>{source.name}</strong>
                    <span>{source.snapshot.fileName}</span>
                    <span>{source.snapshot.sheetName}</span>
                    <span>
                      {source.rows.length} rows, {source.mapping.length} columns
                    </span>
                  </div>
                  <div className="data-import-source-actions">
                    <button
                      type="button"
                      className="data-import-primary"
                      onClick={() => {
                        onInsertSource(source.id);
                        onClose();
                      }}
                    >
                      Insert as New Spreadsheet Block
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="data-import-footer">
          <button type="button" className="data-import-secondary" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
};
