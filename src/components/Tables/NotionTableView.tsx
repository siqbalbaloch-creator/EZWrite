// NotionTableView.tsx - Interactive Notion-style table component
import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  GripVertical,
  MoreHorizontal,
  Trash2,
  ChevronDown,
  Table2,
  Columns,
  Rows,
  Merge,
  Split,
} from 'lucide-react';
import './NotionTable.css';

interface Column {
  id: string;
  name: string;
  width: number;
  type: 'text' | 'number' | 'select' | 'date';
}

interface Cell {
  id: string;
  value: string;
  rowId: string;
  columnId: string;
}

interface Row {
  id: string;
  cells: Record<string, Cell>;
}

interface NotionTableViewProps {
  initialRows?: number;
  initialCols?: number;
  onUpdate?: (data: { rows: Row[]; columns: Column[] }) => void;
}

export const NotionTableView: React.FC<NotionTableViewProps> = ({
  initialRows = 3,
  initialCols = 3,
  onUpdate,
}) => {
  const [columns, setColumns] = useState<Column[]>(() =>
    Array.from({ length: initialCols }, (_, i) => ({
      id: `col-${i}`,
      name: `Column ${i + 1}`,
      width: 200,
      type: 'text' as const,
    }))
  );

  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: initialRows }, (_, i) => ({
      id: `row-${i}`,
      cells: columns.reduce((acc, col) => ({
        ...acc,
        [col.id]: {
          id: `cell-${i}-${col.id}`,
          value: '',
          rowId: `row-${i}`,
          columnId: col.id,
        },
      }), {}),
    }))
  );

  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);
  const [hoveredRow, setHoveredRow] = useState<string | null>(null);
  const [hoveredColumn, setHoveredColumn] = useState<string | null>(null);
  const [resizingColumn, setResizingColumn] = useState<{
    id: string;
    startX: number;
    startWidth: number;
  } | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [palettePosition, setPalettePosition] = useState({ x: 0, y: 0 });
  const [editingCell, setEditingCell] = useState<string | null>(null);

  const tableRef = useRef<HTMLDivElement>(null);

  // Notify parent of changes
  useEffect(() => {
    if (onUpdate) {
      onUpdate({ rows, columns });
    }
  }, [rows, columns]);

  // Column resizing
  const startResize = (columnId: string, e: React.MouseEvent) => {
    e.preventDefault();
    const column = columns.find((c) => c.id === columnId);
    if (!column) return;

    setResizingColumn({
      id: columnId,
      startX: e.clientX,
      startWidth: column.width,
    });
  };

  useEffect(() => {
    if (!resizingColumn) return;

    const handleMouseMove = (e: MouseEvent) => {
      const diff = e.clientX - resizingColumn.startX;
      const newWidth = Math.max(100, resizingColumn.startWidth + diff);

      setColumns((cols) =>
        cols.map((c) =>
          c.id === resizingColumn.id ? { ...c, width: newWidth } : c
        )
      );
    };

    const handleMouseUp = () => {
      setResizingColumn(null);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingColumn]);

  // Add column
  const addColumn = (position: 'before' | 'after', columnId?: string) => {
    const newColumn: Column = {
      id: `col-${Date.now()}`,
      name: 'New Column',
      width: 200,
      type: 'text',
    };

    if (columnId) {
      const index = columns.findIndex((c) => c.id === columnId);
      const insertIndex = position === 'after' ? index + 1 : index;
      setColumns([
        ...columns.slice(0, insertIndex),
        newColumn,
        ...columns.slice(insertIndex),
      ]);
    } else {
      setColumns([...columns, newColumn]);
    }

    // Add cells to all rows
    setRows((rows) =>
      rows.map((row) => ({
        ...row,
        cells: {
          ...row.cells,
          [newColumn.id]: {
            id: `cell-${row.id}-${newColumn.id}`,
            value: '',
            rowId: row.id,
            columnId: newColumn.id,
          },
        },
      }))
    );
  };

  // Delete column
  const deleteColumn = (columnId: string) => {
    if (columns.length <= 1) return;

    setColumns(columns.filter((c) => c.id !== columnId));
    setRows((rows) =>
      rows.map((row) => {
        const { [columnId]: removed, ...remainingCells } = row.cells;
        return { ...row, cells: remainingCells };
      })
    );
  };

  // Add row
  const addRow = (position: 'before' | 'after', rowId?: string) => {
    const newRow: Row = {
      id: `row-${Date.now()}`,
      cells: columns.reduce(
        (acc, col) => ({
          ...acc,
          [col.id]: {
            id: `cell-${Date.now()}-${col.id}`,
            value: '',
            rowId: `row-${Date.now()}`,
            columnId: col.id,
          },
        }),
        {}
      ),
    };

    if (rowId) {
      const index = rows.findIndex((r) => r.id === rowId);
      const insertIndex = position === 'after' ? index + 1 : index;
      setRows([...rows.slice(0, insertIndex), newRow, ...rows.slice(insertIndex)]);
    } else {
      setRows([...rows, newRow]);
    }
  };

  // Delete row
  const deleteRow = (rowId: string) => {
    if (rows.length <= 1) return;
    setRows(rows.filter((r) => r.id !== rowId));
  };

  // Cell selection
  const handleCellMouseDown = (cellId: string, e: React.MouseEvent) => {
    if (e.button !== 0) return; // Only left click
    
    if (e.shiftKey && selectedCells.size > 0) {
      // Range selection
      const lastSelected = Array.from(selectedCells).pop();
      if (lastSelected) {
        selectRange(lastSelected, cellId);
      }
    } else if (e.metaKey || e.ctrlKey) {
      // Multi-select
      const newSelection = new Set(selectedCells);
      if (newSelection.has(cellId)) {
        newSelection.delete(cellId);
      } else {
        newSelection.add(cellId);
      }
      setSelectedCells(newSelection);
    } else {
      // Single select
      setSelectedCells(new Set([cellId]));
      setIsSelecting(true);
    }
  };

  const handleCellMouseEnter = (cellId: string) => {
    if (isSelecting && !selectedCells.has(cellId)) {
      setSelectedCells((prev) => new Set([...prev, cellId]));
    }
  };

  const handleMouseUp = () => {
    setIsSelecting(false);
  };

  useEffect(() => {
    document.addEventListener('mouseup', handleMouseUp);
    return () => document.removeEventListener('mouseup', handleMouseUp);
  }, []);

  // Range selection
  const selectRange = (startCellId: string, endCellId: string) => {
    // Implementation for selecting rectangular range
    const newSelection = new Set<string>();
    // Add logic to select all cells between start and end
    setSelectedCells(newSelection);
  };

  // Command palette
  const openCommandPalette = (e: React.MouseEvent) => {
    if (selectedCells.size === 0) return;
    
    e.preventDefault();
    setPalettePosition({ x: e.clientX, y: e.clientY });
    setCommandPaletteOpen(true);
  };

  // Cell editing
  const handleCellDoubleClick = (cellId: string) => {
    setEditingCell(cellId);
  };

  const updateCellValue = (rowId: string, columnId: string, value: string) => {
    setRows((rows) =>
      rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              cells: {
                ...row.cells,
                [columnId]: { ...row.cells[columnId], value },
              },
            }
          : row
      )
    );
  };

  return (
    <div className="notion-table-wrapper" ref={tableRef}>
      <div className="notion-table-container">
        <table className="notion-table">
          {/* Header Row */}
          <thead>
            <tr>
              {/* Corner cell for row actions */}
              <th className="notion-table-corner">
                <button className="corner-menu-btn">
                  <GripVertical size={14} />
                </button>
              </th>

              {/* Column headers */}
              {columns.map((col, colIndex) => (
                <th
                  key={col.id}
                  className="notion-table-header"
                  style={{ width: col.width }}
                  onMouseEnter={() => setHoveredColumn(col.id)}
                  onMouseLeave={() => setHoveredColumn(null)}
                >
                  <div className="header-content">
                    <input
                      type="text"
                      value={col.name}
                      onChange={(e) =>
                        setColumns(
                          columns.map((c) =>
                            c.id === col.id ? { ...c, name: e.target.value } : c
                          )
                        )
                      }
                      className="header-input"
                    />
                    <button className="header-menu-btn">
                      <ChevronDown size={14} />
                    </button>
                  </div>

                  {/* Resize handle */}
                  <div
                    className="resize-handle"
                    onMouseDown={(e) => startResize(col.id, e)}
                  />

                  {/* Add column buttons */}
                  {hoveredColumn === col.id && (
                    <>
                      <button
                        className="add-column-btn add-column-left"
                        onClick={() => addColumn('before', col.id)}
                        title="Add column before"
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        className="add-column-btn add-column-right"
                        onClick={() => addColumn('after', col.id)}
                        title="Add column after"
                      >
                        <Plus size={12} />
                      </button>
                    </>
                  )}
                </th>
              ))}

              {/* Add column button at end */}
              <th className="add-column-end">
                <button
                  onClick={() => addColumn('after')}
                  className="add-column-end-btn"
                  title="Add column"
                >
                  <Plus size={16} />
                </button>
              </th>
            </tr>
          </thead>

          {/* Body rows */}
          <tbody>
            {rows.map((row, rowIndex) => (
              <React.Fragment key={row.id}>
                <tr
                  onMouseEnter={() => setHoveredRow(row.id)}
                  onMouseLeave={() => setHoveredRow(null)}
                >
                  {/* Row handle */}
                  <td className="notion-table-row-handle">
                    <button className="row-handle-btn">
                      <GripVertical size={14} />
                    </button>
                    {hoveredRow === row.id && (
                      <div className="row-actions">
                        <button
                          onClick={() => addRow('before', row.id)}
                          className="add-row-btn"
                          title="Add row above"
                        >
                          <Plus size={12} />
                        </button>
                        <button
                          onClick={() => addRow('after', row.id)}
                          className="add-row-btn"
                          title="Add row below"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    )}
                  </td>

                  {/* Data cells */}
                  {columns.map((col) => {
                    const cell = row.cells[col.id];
                    const isSelected = selectedCells.has(cell.id);
                    const isEditing = editingCell === cell.id;

                    return (
                      <td
                        key={cell.id}
                        className={`notion-table-cell ${isSelected ? 'selected' : ''}`}
                        onMouseDown={(e) => handleCellMouseDown(cell.id, e)}
                        onMouseEnter={() => handleCellMouseEnter(cell.id)}
                        onDoubleClick={() => handleCellDoubleClick(cell.id)}
                        onContextMenu={openCommandPalette}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            value={cell.value}
                            onChange={(e) =>
                              updateCellValue(row.id, col.id, e.target.value)
                            }
                            onBlur={() => setEditingCell(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') setEditingCell(null);
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            autoFocus
                            className="cell-input"
                          />
                        ) : (
                          <div className="cell-content">{cell.value || ''}</div>
                        )}
                      </td>
                    );
                  })}

                  <td className="cell-spacer" />
                </tr>

                {/* Add row between indicator */}
                {hoveredRow === row.id && (
                  <tr className="add-row-between">
                    <td colSpan={columns.length + 2}>
                      <button
                        onClick={() => addRow('after', row.id)}
                        className="add-row-between-btn"
                      >
                        <Plus size={12} />
                      </button>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {/* Add row at bottom */}
        <div className="add-row-bottom">
          <button onClick={() => addRow('after')} className="add-row-bottom-btn">
            <Plus size={14} />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Command Palette */}
      {commandPaletteOpen && (
        <div
          className="table-command-palette"
          style={{
            position: 'fixed',
            left: palettePosition.x,
            top: palettePosition.y,
          }}
        >
          <div className="palette-content">
            <button className="palette-item">
              <Columns size={16} />
              <span>Insert column</span>
            </button>
            <button className="palette-item">
              <Rows size={16} />
              <span>Insert row</span>
            </button>
            <div className="palette-divider" />
            <button className="palette-item">
              <Merge size={16} />
              <span>Merge cells</span>
            </button>
            <button className="palette-item">
              <Split size={16} />
              <span>Split cell</span>
            </button>
            <div className="palette-divider" />
            <button className="palette-item danger">
              <Trash2 size={16} />
              <span>Delete selected</span>
            </button>
          </div>
        </div>
      )}

      {/* Click outside to close palette */}
      {commandPaletteOpen && (
        <div
          className="palette-overlay"
          onClick={() => setCommandPaletteOpen(false)}
        />
      )}
    </div>
  );
};
