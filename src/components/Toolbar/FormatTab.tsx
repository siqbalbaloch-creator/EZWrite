import React from 'react';
import { Editor } from '@tiptap/react';
import {
  Undo,
  Redo,
  Printer,
  Paintbrush,
  Copy,
  Bold,
  Italic,
  Underline,
  Link as LinkIcon,
  Image,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ListOrdered,
  List,
  IndentDecrease,
  IndentIncrease,
  MoreHorizontal,
  ChevronDown,
  FileDown,
  FolderOpen,
  FileText,
  Split,
} from 'lucide-react';
import { saveAsDocx, openDocxFile, exportAsPdf } from '../../utils/fileOperations';
import { useEditorStore } from '../../stores/editorStore';

interface FormatTabProps {
  editor: Editor | null;
}

const FormatTab: React.FC<FormatTabProps> = ({ editor }) => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  if (!editor) {
    return null;
  }

  const ToolbarButton = ({ 
    onClick, 
    active = false, 
    children, 
    title,
    disabled = false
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

  const ToolbarDivider = () => (
    <div className="w-px h-6 bg-gray-300 mx-1" />
  );

  const handleSaveAsDocx = async () => {
    if (!activeDoc) return;
    
    try {
      await saveAsDocx({
        id: activeDoc.id,
        title: activeDoc.title,
        content: editor.getHTML(),
      });
    } catch (error) {
      alert('Error saving document: ' + (error as Error).message);
    }
  };

  const handleOpenFile = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.docx,.doc';
    
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      
      try {
        const html = await openDocxFile(file);
        editor.commands.setContent(html);
        
        if (activeDoc) {
          updateDocument(activeDoc.id, html);
        }
      } catch (error) {
        alert('Error opening document: ' + (error as Error).message);
      }
    };
    
    input.click();
  };

  const handleExportPdf = async () => {
    if (!activeDoc) return;
    
    try {
      await exportAsPdf({
        id: activeDoc.id,
        title: activeDoc.title,
        content: editor.getHTML(),
      });
    } catch (error) {
      alert('Error exporting PDF: ' + (error as Error).message);
    }
  };

  const setLink = () => {
    const previousUrl = editor.getAttributes('link').href;
    const url = window.prompt('Enter URL:', previousUrl);
    
    if (url === null) {
      return;
    }

    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }

    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  const addImage = () => {
    const url = window.prompt('Enter image URL:');
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  };

  const insertPageBreak = () => {
    editor.chain().focus().setPageBreak().run();
  };

  return (
    <div className="flex items-center px-2 gap-1 flex-wrap">
      {/* File Operations */}
      <ToolbarButton
        onClick={handleSaveAsDocx}
        title="Save as .docx (Ctrl+S)"
      >
        <FileDown size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={handleOpenFile}
        title="Open .docx/.doc file"
      >
        <FolderOpen size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={handleExportPdf}
        title="Export as PDF"
      >
        <FileText size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Undo/Redo */}
      <ToolbarButton
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
        title="Undo (Ctrl+Z)"
      >
        <Undo size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
        title="Redo (Ctrl+Y)"
      >
        <Redo size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Print */}
      <ToolbarButton
        onClick={() => window.print()}
        title="Print (Ctrl+P)"
      >
        <Printer size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Format Painter - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Format painter coming soon!')}
        title="Paint format"
      >
        <Paintbrush size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Zoom */}
      <select
        className="text-sm border border-gray-300 rounded px-2 py-1 hover:bg-gray-50 cursor-pointer"
        defaultValue="100"
        onChange={(e) => {
          const zoom = parseInt(e.target.value) / 100;
          const editorElement = document.querySelector('.ProseMirror') as HTMLElement;
          if (editorElement) {
            editorElement.style.transform = `scale(${zoom})`;
            editorElement.style.transformOrigin = 'top center';
          }
        }}
      >
        <option value="50">50%</option>
        <option value="75">75%</option>
        <option value="90">90%</option>
        <option value="100">100%</option>
        <option value="125">125%</option>
        <option value="150">150%</option>
        <option value="200">200%</option>
      </select>

      <ToolbarDivider />

      {/* Text Style */}
      <select
        className="text-sm border border-gray-300 rounded px-2 py-1 hover:bg-gray-50 min-w-[120px] cursor-pointer"
        value={
          editor.isActive('heading', { level: 1 }) ? 'heading1' :
          editor.isActive('heading', { level: 2 }) ? 'heading2' :
          editor.isActive('heading', { level: 3 }) ? 'heading3' :
          'normal'
        }
        onChange={(e) => {
          const value = e.target.value;
          if (value === 'normal') {
            editor.chain().focus().setParagraph().run();
          } else if (value === 'heading1') {
            editor.chain().focus().setHeading({ level: 1 }).run();
          } else if (value === 'heading2') {
            editor.chain().focus().setHeading({ level: 2 }).run();
          } else if (value === 'heading3') {
            editor.chain().focus().setHeading({ level: 3 }).run();
          }
        }}
      >
        <option value="normal">Normal text</option>
        <option value="heading1">Heading 1</option>
        <option value="heading2">Heading 2</option>
        <option value="heading3">Heading 3</option>
      </select>

      <ToolbarDivider />

      {/* Font Family */}
      <select
        className="text-sm border border-gray-300 rounded px-2 py-1 hover:bg-gray-50 min-w-[100px] cursor-pointer"
        onChange={(e) => {
          editor.chain().focus().setFontFamily(e.target.value).run();
        }}
      >
        <option value="Arial">Arial</option>
        <option value="Times New Roman">Times New Roman</option>
        <option value="Courier New">Courier New</option>
        <option value="Georgia">Georgia</option>
        <option value="Verdana">Verdana</option>
        <option value="Comic Sans MS">Comic Sans MS</option>
        <option value="Trebuchet MS">Trebuchet MS</option>
      </select>

      <ToolbarDivider />

      {/* Font Size */}
      <div className="flex items-center border border-gray-300 rounded">
        <button
          onClick={() => {
            alert('Font size decrease coming soon!');
          }}
          className="px-2 py-1 hover:bg-gray-50 text-lg"
          title="Decrease font size"
        >
          −
        </button>
        <input
          type="number"
          defaultValue="11"
          className="w-12 text-sm text-center border-x border-gray-300 py-1"
          min="8"
          max="96"
          onChange={(e) => {
            console.log('Font size:', e.target.value);
          }}
        />
        <button
          onClick={() => {
            alert('Font size increase coming soon!');
          }}
          className="px-2 py-1 hover:bg-gray-50 text-lg"
          title="Increase font size"
        >
          +
        </button>
      </div>

      <ToolbarDivider />

      {/* Text Formatting */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        active={editor.isActive('bold')}
        title="Bold (Ctrl+B)"
      >
        <Bold size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        active={editor.isActive('italic')}
        title="Italic (Ctrl+I)"
      >
        <Italic size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        active={editor.isActive('underline')}
        title="Underline (Ctrl+U)"
      >
        <Underline size={18} />
      </ToolbarButton>

      {/* Text Color */}
      <div className="relative">
        <input
          type="color"
          onChange={(e) => {
            editor.chain().focus().setColor(e.target.value).run();
          }}
          className="w-8 h-8 cursor-pointer rounded hover:bg-gray-200"
          title="Text color"
        />
      </div>

      {/* Highlight Color */}
      <div className="relative">
        <input
          type="color"
          onChange={(e) => {
            editor.chain().focus().setHighlight({ color: e.target.value }).run();
          }}
          className="w-8 h-8 cursor-pointer rounded hover:bg-gray-200"
          title="Highlight color"
        />
      </div>

      <ToolbarDivider />

      {/* Link */}
      <ToolbarButton
        onClick={setLink}
        active={editor.isActive('link')}
        title="Insert link (Ctrl+K)"
      >
        <LinkIcon size={18} />
      </ToolbarButton>

      {/* Comment - Placeholder */}
      <ToolbarButton
        onClick={() => alert('Comments coming soon!')}
        title="Add comment"
      >
        <Copy size={18} />
      </ToolbarButton>

      {/* Image */}
      <ToolbarButton
        onClick={addImage}
        title="Insert image"
      >
        <Image size={18} />
      </ToolbarButton>

      {/* Page Break */}
      <ToolbarButton
        onClick={insertPageBreak}
        title="Insert page break (Ctrl+Enter)"
      >
        <Split size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Alignment */}
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('left').run()}
        active={editor.isActive({ textAlign: 'left' })}
        title="Align left (Ctrl+Shift+L)"
      >
        <AlignLeft size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('center').run()}
        active={editor.isActive({ textAlign: 'center' })}
        title="Align center (Ctrl+Shift+E)"
      >
        <AlignCenter size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('right').run()}
        active={editor.isActive({ textAlign: 'right' })}
        title="Align right (Ctrl+Shift+R)"
      >
        <AlignRight size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('justify').run()}
        active={editor.isActive({ textAlign: 'justify' })}
        title="Justify (Ctrl+Shift+J)"
      >
        <AlignJustify size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Line Spacing - Placeholder */}
      <button
        className="p-2 rounded hover:bg-gray-200 transition-colors flex items-center gap-1"
        title="Line spacing"
        onClick={() => alert('Line spacing menu coming soon!')}
      >
        <div className="flex flex-col gap-0.5">
          <div className="w-4 h-0.5 bg-gray-700"></div>
          <div className="w-4 h-0.5 bg-gray-700"></div>
          <div className="w-4 h-0.5 bg-gray-700"></div>
        </div>
        <ChevronDown size={14} />
      </button>

      <ToolbarDivider />

      {/* Lists */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        active={editor.isActive('bulletList')}
        title="Bulleted list (Ctrl+Shift+8)"
      >
        <List size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        active={editor.isActive('orderedList')}
        title="Numbered list (Ctrl+Shift+7)"
      >
        <ListOrdered size={18} />
      </ToolbarButton>

      {/* Checklist - Placeholder */}
      <button
        className="p-2 rounded hover:bg-gray-200 transition-colors flex items-center gap-1"
        title="Checklist"
        onClick={() => alert('Checklist coming soon!')}
      >
        <div className="w-4 h-4 border border-gray-700 rounded"></div>
        <ChevronDown size={14} />
      </button>

      <ToolbarDivider />

      {/* Indent */}
      <ToolbarButton
        onClick={() => {
          if (editor.isActive('listItem')) {
            editor.chain().focus().liftListItem('listItem').run();
          }
        }}
        title="Decrease indent (Ctrl+[)"
      >
        <IndentDecrease size={18} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => {
          if (editor.isActive('listItem')) {
            editor.chain().focus().sinkListItem('listItem').run();
          }
        }}
        title="Increase indent (Ctrl+])"
      >
        <IndentIncrease size={18} />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Clear Formatting */}
      <ToolbarButton
        onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
        title="Clear formatting (Ctrl+\)"
      >
        <span className="text-base font-semibold">Tx</span>
      </ToolbarButton>

      {/* More Options - Placeholder */}
      <ToolbarButton
        onClick={() => alert('More options coming soon!')}
        title="More options"
      >
        <MoreHorizontal size={18} />
      </ToolbarButton>
    </div>
  );
};

export default FormatTab;
