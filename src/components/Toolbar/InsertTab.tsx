// InsertTab.tsx - Insert tab for toolbar with Notion-style table
import React, { useState } from 'react';
import { Editor } from '@tiptap/react';
import {
  Table2,
  Image,
  Link as LinkIcon,
  FileText,
  Calendar,
  Map,
  Video,
  Music,
  Code,
  ChevronDown,
} from 'lucide-react';

interface InsertTabProps {
  editor: Editor | null;
}

const InsertTab: React.FC<InsertTabProps> = ({ editor }) => {
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });

  if (!editor) {
    return null;
  }

  const ToolbarButton = ({
    onClick,
    active = false,
    children,
    title,
    disabled = false,
  }: {
    onClick: () => void;
    active?: boolean;
    children: React.ReactNode;
    title: string;
    disabled?: boolean;
  }) => (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`p-2 rounded hover:bg-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        active ? 'bg-blue-100 text-blue-600' : ''
      }`}
    >
      {children}
    </button>
  );

  const ToolbarDivider = () => <div className="w-px h-6 bg-gray-300 mx-1" />;

  const insertTable = (rows: number, cols: number) => {
    // Insert Notion-style table
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'notionTable',
        attrs: { rows, cols },
      })
      .run();
    setShowTablePicker(false);
  };

  const insertImage = () => {
    const url = window.prompt('Enter image URL:');
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  };

  const insertLink = () => {
    const url = window.prompt('Enter URL:');
    if (url) {
      editor.chain().focus().setLink({ href: url }).run();
    }
  };

  // Table size picker grid
  const TableSizePicker = () => {
    const maxRows = 10;
    const maxCols = 10;

    return (
      <div
        className="absolute top-full left-0 mt-2 bg-white border border-gray-300 rounded-lg shadow-lg p-3 z-50"
        onMouseLeave={() => setShowTablePicker(false)}
      >
        <div className="text-xs text-gray-500 mb-2 text-center">
          {tableSize.rows} × {tableSize.cols}
        </div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${maxCols}, 1fr)` }}>
          {Array.from({ length: maxRows * maxCols }).map((_, idx) => {
            const row = Math.floor(idx / maxCols) + 1;
            const col = (idx % maxCols) + 1;
            const isHighlighted = row <= tableSize.rows && col <= tableSize.cols;

            return (
              <div
                key={idx}
                className={`w-6 h-6 border border-gray-300 rounded cursor-pointer transition-colors ${
                  isHighlighted ? 'bg-blue-500 border-blue-600' : 'bg-white hover:bg-blue-100'
                }`}
                onMouseEnter={() => setTableSize({ rows: row, cols: col })}
                onClick={() => insertTable(row, col)}
              />
            );
          })}
        </div>
        <div className="mt-3 pt-3 border-t border-gray-200">
          <button
            onClick={() => {
              const rows = parseInt(prompt('Number of rows:', '3') || '3');
              const cols = parseInt(prompt('Number of columns:', '3') || '3');
              if (rows > 0 && cols > 0) {
                insertTable(rows, cols);
              }
            }}
            className="w-full text-xs text-blue-600 hover:text-blue-700 font-medium"
          >
            Custom size...
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex items-center px-2 gap-1 flex-wrap">
      {/* Table */}
      <div className="relative">
        <ToolbarButton
          onClick={() => setShowTablePicker(!showTablePicker)}
          active={showTablePicker}
          title="Insert table"
        >
          <div className="flex items-center gap-1">
            <Table2 size={18} />
            <ChevronDown size={14} />
          </div>
        </ToolbarButton>
        {showTablePicker && <TableSizePicker />}
      </div>

      <ToolbarDivider />

      {/* Image */}
      <ToolbarButton onClick={insertImage} title="Insert image">
        <Image size={18} />
      </ToolbarButton>

      {/* Link */}
      <ToolbarButton
        onClick={insertLink}
        active={editor.isActive('link')}
        title="Insert link"
      >
        <LinkIcon size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* File Upload - Placeholder */}
      <ToolbarButton
        onClick={() => alert('File upload coming soon!')}
        title="Upload file"
      >
        <FileText size={18} />
      </ToolbarButton>

      {/* Date - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Date picker coming soon!')}
        title="Insert date"
      >
        <Calendar size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Video - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Video embed coming soon!')}
        title="Embed video"
      >
        <Video size={18} />
      </ToolbarButton>

      {/* Audio - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Audio embed coming soon!')}
        title="Embed audio"
      >
        <Music size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Code Block - Placeholder */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        active={editor.isActive('codeBlock')}
        title="Insert code block"
      >
        <Code size={18} />
      </ToolbarButton>

      {/* Map - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Map embed coming soon!')}
        title="Embed map"
      >
        <Map size={18} />
      </ToolbarButton>
    </div>
  );
};

export default InsertTab;
