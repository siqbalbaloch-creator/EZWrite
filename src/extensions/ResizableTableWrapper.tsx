import React from "react";
import ResizableTable from "./ResizableTable";

const ResizableTableWrapper = (props: any) => {
  const node = props.node;              // TipTap table node
  const rows = node.content?.content || [];  // Safe extraction

  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    props.editor.commands.setCellAttribute({
      row: rowIdx,
      col: colIdx,
      attribute: "text",
      value,
    });
  };

  return (
    <ResizableTable
      tableNode={node}
      updateCell={updateCell}
    />
  );
};

export default ResizableTableWrapper;
