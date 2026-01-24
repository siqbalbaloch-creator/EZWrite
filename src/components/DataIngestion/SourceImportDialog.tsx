import React, { useEffect, useMemo, useState } from 'react';
import {
  SourceColumnMapping,
  SourceColumnType,
  SourceSchemaVersion,
  useSourceRegistryStore,
} from '../../stores/sourceRegistryStore';
import { normalizeSourceKey, parseSourceFile } from '../../utils/dataIngestion';
import './DataIngestion.css';

type SchemaDiff = {
  added: SourceColumnMapping[];
  removed: SourceColumnMapping[];
  typeChanges: Array<{ name: string; from: SourceColumnType; to: SourceColumnType }>;
};

const COLUMN_TYPES: Array<{ id: SourceColumnType; label: string }> = [
  { id: 'number', label: 'Number' },
  { id: 'text', label: 'Text' },
  { id: 'date', label: 'Date' },
  { id: 'currency', label: 'Currency' },
  { id: 'percent', label: 'Percent' },
];

const buildSchemaDiff = (
  previous: SourceSchemaVersion | null,
  current: SourceColumnMapping[],
): SchemaDiff => {
  if (!previous) {
    return { added: [], removed: [], typeChanges: [] };
  }
  const prevByName = new Map(previous.columns.map((col) => [col.sourceName, col]));
  const nextByName = new Map(current.map((col) => [col.sourceName, col]));
  const added: SourceColumnMapping[] = [];
  const removed: SourceColumnMapping[] = [];
  const typeChanges: Array<{ name: string; from: SourceColumnType; to: SourceColumnType }> = [];

  current.forEach((col) => {
    if (!prevByName.has(col.sourceName)) {
      added.push(col);
      return;
    }
    const prev = prevByName.get(col.sourceName);
    if (prev && prev.type !== col.type) {
      typeChanges.push({ name: col.sourceName, from: prev.type, to: col.type });
    }
  });

  previous.columns.forEach((col) => {
    if (!nextByName.has(col.sourceName)) {
      removed.push(col);
    }
  });

  return { added, removed, typeChanges };
};

const getDefaultMappedName = (name: string, index: number) => {
  const trimmed = name.trim();
  return trimmed ? trimmed : `Column ${index + 1}`;
};

type FileState = Awaited<ReturnType<typeof parseSourceFile>>;

interface SourceImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertSource?: (sourceId: string) => string | null;
}

export const SourceImportDialog: React.FC<SourceImportDialogProps> = ({
  isOpen,
  onClose,
  onInsertSource,
}) => {
  const addSource = useSourceRegistryStore((s) => s.addSource);
  const addSchemaVersion = useSourceRegistryStore((s) => s.addSchemaVersion);
  const getSchemaMemory = useSourceRegistryStore((s) => s.getSchemaMemory);

  const [fileState, setFileState] = useState<FileState | null>(null);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [useHeaderRow, setUseHeaderRow] = useState(true);
  const [mapping, setMapping] = useState<SourceColumnMapping[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [diffConfirmed, setDiffConfirmed] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const selectedSheet = fileState?.sheets[selectedSheetIndex] ?? null;
  const rawRows = selectedSheet?.rows ?? [];
  const headerRow = useHeaderRow ? rawRows[0] ?? [] : [];
  const dataRows = useHeaderRow ? rawRows.slice(1) : rawRows;
  const columnCount = Math.max(
    0,
    ...rawRows.map((row) => row.length),
  );
  const sourceNames = Array.from({ length: columnCount }).map((_, index) =>
    headerRow[index] ? headerRow[index] : `Column ${index + 1}`,
  );

  const sourceKey = fileState ? normalizeSourceKey(fileState.fileName) : '';
  const schemaMemory = sourceKey ? getSchemaMemory(sourceKey) : null;
  const previousSchema = schemaMemory?.versions[schemaMemory.versions.length - 1] ?? null;
  const previousBySourceName = new Map(
    previousSchema?.columns.map((col) => [col.sourceName, col]) ?? [],
  );

  const schemaDiff = useMemo(() => {
    if (!previousSchema) return { added: [], removed: [], typeChanges: [] };
    return buildSchemaDiff(previousSchema, mapping);
  }, [mapping, previousSchema]);

  const mappingIsComplete =
    mapping.length > 0 &&
    mapping.every((col) => col.mappedName.trim() !== '' && col.type);
  const requiresDiffConfirmation =
    schemaDiff.added.length > 0 ||
    schemaDiff.removed.length > 0 ||
    schemaDiff.typeChanges.length > 0;

  const initializeMapping = () => {
    const nextMapping = sourceNames.map((name, index) => {
      const previous = previousBySourceName.get(name);
      return {
        id: `col_${index}`,
        index,
        sourceName: name,
        mappedName: getDefaultMappedName(previous?.mappedName || name, index),
        type: previous?.type || ('' as SourceColumnType),
        unit: previous?.unit || '',
      };
    });
    setMapping(nextMapping);
    setDiffConfirmed(false);
  };

  useEffect(() => {
    if (!fileState || !selectedSheet) return;
    if (mapping.length === 0) {
      initializeMapping();
    }
  }, [fileState, selectedSheet, mapping.length, useHeaderRow]);

  if (!isOpen) return null;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMessage('');
    setIsLoading(true);
    try {
      const parsed = await parseSourceFile(file);
      setFileState(parsed);
      setSelectedSheetIndex(0);
      setUseHeaderRow(true);
      setMapping([]);
      setDiffConfirmed(false);
    } catch (error) {
      setErrorMessage((error as Error).message || 'Failed to read file.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSheetChange = (index: number) => {
    setSelectedSheetIndex(index);
    setMapping([]);
    setDiffConfirmed(false);
  };

  const handleToggleHeaderRow = (checked: boolean) => {
    setUseHeaderRow(checked);
    setMapping([]);
    setDiffConfirmed(false);
  };

  const handleMappingChange = (index: number, patch: Partial<SourceColumnMapping>) => {
    setMapping((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
    setDiffConfirmed(false);
  };

  const handleImport = () => {
    if (!fileState || !selectedSheet) return;
    if (!mappingIsComplete) return;
    if (requiresDiffConfirmation && !diffConfirmed) return;

    const now = new Date().toISOString();
    const sourceId = `source_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const schemaVersionId = `schema_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    addSchemaVersion(sourceKey, {
      versionId: schemaVersionId,
      createdAt: now,
      fileHash: fileState.hash,
      sheetName: selectedSheet.name,
      columnCount: mapping.length,
      rowCount: dataRows.length,
      columns: mapping,
    });

    addSource({
      id: sourceId,
      sourceKey,
      name: fileState.fileName.replace(/\.[^/.]+$/, ''),
      snapshot: {
        fileName: fileState.fileName,
        fileType: fileState.fileType,
        fileHash: fileState.hash,
        fileSize: fileState.fileSize,
        lastModified: fileState.lastModified,
        sheetName: selectedSheet.name,
        importedAt: now,
      },
      columns: sourceNames,
      rows: dataRows,
      mapping,
      schemaVersionId,
    });

    setErrorMessage('');
    const insertError = onInsertSource?.(sourceId);
    if (insertError) {
      setErrorMessage(insertError);
      return;
    }

    onClose();
    setFileState(null);
    setMapping([]);
    setErrorMessage('');
    setDiffConfirmed(false);
  };

  return (
    <div className="data-import-overlay" role="dialog" aria-modal="true">
      <div className="data-import-panel">
        <header className="data-import-header">
          <div>
            <h2>Import source</h2>
            <p>Import CSV, TSV, or XLSX as a read-only source.</p>
          </div>
          <button type="button" className="data-import-close" onClick={onClose}>
            Close
          </button>
        </header>

        <section className="data-import-section">
          <label className="data-import-label">Source file</label>
          <input
            type="file"
            accept=".csv,.tsv,.xlsx"
            onChange={handleFileChange}
          />
          {isLoading ? <div className="data-import-hint">Reading file...</div> : null}
          {errorMessage ? <div className="data-import-error">{errorMessage}</div> : null}
          {fileState ? (
            <div className="data-import-meta">
              <span>File: {fileState.fileName}</span>
              <span>Hash: {fileState.hash.slice(0, 12)}...</span>
            </div>
          ) : null}
        </section>

        {fileState ? (
          <section className="data-import-section">
            <label className="data-import-label">Sheet</label>
            <select
              value={selectedSheetIndex}
              onChange={(event) => handleSheetChange(Number(event.target.value))}
            >
              {fileState.sheets.map((sheet, idx) => (
                <option key={sheet.name} value={idx}>
                  {sheet.name}
                </option>
              ))}
            </select>
            <label className="data-import-checkbox">
              <input
                type="checkbox"
                checked={useHeaderRow}
                onChange={(event) => handleToggleHeaderRow(event.target.checked)}
              />
              First row contains headers
            </label>
          </section>
        ) : null}

        {fileState && selectedSheet ? (
          <section className="data-import-section">
            <div className="data-import-section-header">
              <label className="data-import-label">Column mapping</label>
              <button
                type="button"
                className="data-import-secondary"
                onClick={initializeMapping}
              >
                Initialize mapping
              </button>
            </div>
            <p className="data-import-hint">
              Each column requires a name, type, and optional unit. Unmapped columns are blocked.
            </p>
            <div className="data-import-table">
              <div className="data-import-row data-import-row-header">
                <span>Source column</span>
                <span>Mapped name</span>
                <span>Type</span>
                <span>Unit</span>
              </div>
              {mapping.length === 0 ? (
                <div className="data-import-row data-import-empty">
                  Click "Initialize mapping" to begin.
                </div>
              ) : (
                mapping.map((col, index) => (
                  <div key={col.id} className="data-import-row">
                    <span>{col.sourceName}</span>
                    <input
                      value={col.mappedName}
                      onChange={(event) =>
                        handleMappingChange(index, { mappedName: event.target.value })
                      }
                    />
                    <select
                      value={col.type}
                      onChange={(event) =>
                        handleMappingChange(index, { type: event.target.value as SourceColumnType })
                      }
                    >
                      <option value="">Select</option>
                      {COLUMN_TYPES.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={col.unit}
                      placeholder="-"
                      onChange={(event) =>
                        handleMappingChange(index, { unit: event.target.value })
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {previousSchema && mapping.length > 0 ? (
          <section className="data-import-section">
            <label className="data-import-label">Schema diff</label>
            <div className="data-import-diff">
              <div>
                <strong>Added columns:</strong>{' '}
                {schemaDiff.added.length ? schemaDiff.added.map((col) => col.sourceName).join(', ') : 'None'}
              </div>
              <div>
                <strong>Removed columns:</strong>{' '}
                {schemaDiff.removed.length ? schemaDiff.removed.map((col) => col.sourceName).join(', ') : 'None'}
              </div>
              <div>
                <strong>Type changes:</strong>{' '}
                {schemaDiff.typeChanges.length
                  ? schemaDiff.typeChanges
                      .map((change) => `${change.name} (${change.from} -> ${change.to})`)
                      .join(', ')
                  : 'None'}
              </div>
            </div>
            {requiresDiffConfirmation ? (
              <label className="data-import-checkbox">
                <input
                  type="checkbox"
                  checked={diffConfirmed}
                  onChange={(event) => setDiffConfirmed(event.target.checked)}
                />
                I confirm the schema changes above.
              </label>
            ) : null}
          </section>
        ) : null}

        {fileState && selectedSheet ? (
          <section className="data-import-section">
            <label className="data-import-label">Preview (first 5 rows)</label>
            <div className="data-import-preview">
              {(useHeaderRow ? dataRows : rawRows).slice(0, 5).map((row, idx) => (
                <div key={`preview-${idx}`} className="data-import-preview-row">
                  {row.map((cell, cellIdx) => (
                    <span key={`cell-${idx}-${cellIdx}`} className="data-import-preview-cell">
                      {cell || '-'}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <footer className="data-import-footer">
          <button type="button" className="data-import-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="data-import-primary"
            onClick={handleImport}
            disabled={!fileState || mapping.length === 0 || !mappingIsComplete || (requiresDiffConfirmation && !diffConfirmed)}
          >
            Insert Source
          </button>
        </footer>
      </div>
    </div>
  );
};
