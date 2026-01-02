import React, { useState, useRef } from "react";
import "./ResizableTable.css";

interface ResizableTableProps {
  tableNode?: any; // make optional
  updateCell?: (rowIndex: number, colIndex: number, content: string) => void;
  onSelectRow?: (rowIndex: number, rowCells: string[]) => void;
}

const ResizableTable: React.FC<ResizableTableProps> = ({
  tableNode,
  updateCell,
  onSelectRow,
}) => {
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);

  // 🔒 If tableNode is missing or has no content, render nothing (no crash)
  const rows = tableNode?.content ?? [];

  const handleCellFocus = (rowIndex: number) => {
    setActiveRowIndex(rowIndex);
  };

  const handleRowSelect = (rowIndex: number) => {
    setSelectedRowIndex(rowIndex);

    const row = rows[rowIndex];
    if (!row) return;

    const rowCells = (row.content || []).map((cell: any) => cell.text || "");

    if (onSelectRow) onSelectRow(rowIndex, rowCells);
  };

  return (
    <div className="resizable-table-wrapper">
      <table ref={tableRef} className="resizable-table">
        <tbody>
          {rows.map((row: any, rowIndex: number) => {
            const isActive = activeRowIndex === rowIndex;
            const isSelected = selectedRowIndex === rowIndex;

            return (
              <tr key={rowIndex} className={isSelected ? "row-selected" : ""}>
                <td className="row-select-cell">
                  {isActive && (
                    <div
                      className="row-select-handle"
                      onClick={() => handleRowSelect(rowIndex)}
                    >
                      ▣
                    </div>
                  )}
                </td>

                {(row.content || []).map((cell: any, colIndex: number) => (
                  <td
                    key={colIndex}
                    contentEditable
                    suppressContentEditableWarning
                    className="table-cell"
                    onFocus={() => handleCellFocus(rowIndex)}
                    onBlur={(e) =>
                      updateCell &&
                      updateCell(rowIndex, colIndex, e.currentTarget.innerText)
                    }
                  >
                    {cell.text}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default ResizableTable;
