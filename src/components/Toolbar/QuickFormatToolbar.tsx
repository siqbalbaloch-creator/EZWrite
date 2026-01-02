import React, { useState, useRef, useEffect } from 'react';
import { Editor } from '@tiptap/react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Palette,
  Subscript,
  Superscript,
  Table,
  Image,
  RotateCcw,
  RotateCw,
  ChevronDown,
  Plus,
  Minus,
  Upload,
  Sparkles,
} from 'lucide-react';
import { aiProvider } from '../../Services/aiProvider';
import { aiService } from '../../Services/aiService';
import { useEditorStore } from '../../stores/editorStore';
import './QuickFormatToolbar.css';

interface QuickFormatToolbarProps {
  editor: Editor | null;
}

const QuickFormatToolbar: React.FC<QuickFormatToolbarProps> = ({ editor }) => {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showBulletMenu, setShowBulletMenu] = useState(false);
  const [showNumberMenu, setShowNumberMenu] = useState(false);
  const [showAlignMenu, setShowAlignMenu] = useState(false);
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [showImageMenu, setShowImageMenu] = useState(false);
  const [currentFontSize, setCurrentFontSize] = useState(16);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiPlaceholderIndex, setAiPlaceholderIndex] = useState(0);
  const [isAiRunning, setIsAiRunning] = useState(false);

  const colorPickerRef = useRef<HTMLDivElement>(null);
  const bulletMenuRef = useRef<HTMLDivElement>(null);
  const numberMenuRef = useRef<HTMLDivElement>(null);
  const alignMenuRef = useRef<HTMLDivElement>(null);
  const tableMenuRef = useRef<HTMLDivElement>(null);
  const imageMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const aiInputRef = useRef<HTMLInputElement>(null);
  const selectedAIProvider = useEditorStore((s) => s.selectedAIProvider);
  const aiPlaceholders = ['Summarize', 'Fix grammar', 'Rewrite shorter'];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (colorPickerRef.current && !colorPickerRef.current.contains(event.target as Node)) {
        setShowColorPicker(false);
      }
      if (bulletMenuRef.current && !bulletMenuRef.current.contains(event.target as Node)) {
        setShowBulletMenu(false);
      }
      if (numberMenuRef.current && !numberMenuRef.current.contains(event.target as Node)) {
        setShowNumberMenu(false);
      }
      if (alignMenuRef.current && !alignMenuRef.current.contains(event.target as Node)) {
        setShowAlignMenu(false);
      }
      if (tableMenuRef.current && !tableMenuRef.current.contains(event.target as Node)) {
        setShowTableMenu(false);
      }
      if (imageMenuRef.current && !imageMenuRef.current.contains(event.target as Node)) {
        setShowImageMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setAiPlaceholderIndex((prev) => (prev + 1) % aiPlaceholders.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [aiPlaceholders.length]);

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
      className={`quick-toolbar-btn ${active ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
      title={title}
      disabled={disabled}
    >
      {children}
    </button>
  );

  const ToolbarDivider = () => <div className="quick-toolbar-divider" />;

  const increaseFontSize = () => {
    const newSize = Math.min(currentFontSize + 2, 72);
    setCurrentFontSize(newSize);
  };

  const decreaseFontSize = () => {
    const newSize = Math.max(currentFontSize - 2, 8);
    setCurrentFontSize(newSize);
  };

  // Insert table with custom dimensions
  const insertTable = () => {
    editor.chain().focus().insertTable({
      rows: tableRows,
      cols: tableCols,
      withHeaderRow: true
    }).run();
    setShowTableMenu(false);
  };

  // Insert image from URL
  const insertImageFromURL = () => {
    const url = window.prompt('Enter image URL:');
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
      setShowImageMenu(false);
    }
  };

  // Handle file upload for image
  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        editor.chain().focus().setImage({ src: dataUrl }).run();
        setShowImageMenu(false);
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Get current alignment icon
  const getCurrentAlignIcon = () => {
    if (editor.isActive({ textAlign: 'center' })) return <AlignCenter size={16} />;
    if (editor.isActive({ textAlign: 'right' })) return <AlignRight size={16} />;
    if (editor.isActive({ textAlign: 'justify' })) return <AlignJustify size={16} />;
    return <AlignLeft size={16} />;
  };

  const colors = [
    { name: 'Black', value: '#000000' },
    { name: 'Gray', value: '#6B7280' },
    { name: 'Red', value: '#EF4444' },
    { name: 'Orange', value: '#F97316' },
    { name: 'Yellow', value: '#EAB308' },
    { name: 'Green', value: '#22C55E' },
    { name: 'Blue', value: '#3B82F6' },
    { name: 'Purple', value: '#A855F7' },
  ];

  const handleAiSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!aiPrompt.trim() || isAiRunning) return;
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, '\n');
    if (!selectedText.trim()) return;

    setIsAiRunning(true);
    try {
      const fullContent = editor.getHTML();
      const result =
        selectedAIProvider === 'openai'
          ? await aiService.executeCommand(aiPrompt.trim(), fullContent, selectedText)
          : await aiProvider.executeCommand(aiPrompt.trim(), fullContent, selectedText);
      if (result.success && result.newContent) {
        editor.commands.setContent(result.newContent);
        setAiPrompt('');
        aiInputRef.current?.blur();
      }
    } catch (error) {
      console.error('Quick format AI request failed:', error);
    } finally {
      setIsAiRunning(false);
    }
  };

  return (
    <div className="quick-format-toolbar">
      <div className="quick-toolbar-container">

        {/* Undo / Redo */}
        <ToolbarButton
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title="Undo (Ctrl+Z)"
        >
          <RotateCcw size={16} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title="Redo (Ctrl+Y)"
        >
          <RotateCw size={16} />
        </ToolbarButton>

        <ToolbarDivider />

        {/* Text Formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive('bold')}
          title="Bold (Ctrl+B)"
        >
          <Bold size={16} />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive('italic')}
          title="Italic (Ctrl+I)"
        >
          <Italic size={16} />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={editor.isActive('underline')}
          title="Underline (Ctrl+U)"
        >
          <Underline size={16} />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive('strike')}
          title="Strikethrough"
        >
          <Strikethrough size={16} />
        </ToolbarButton>

        <ToolbarDivider />

        {/* Text Style */}
        <select
          className="quick-toolbar-select"
          value={
            editor.isActive('heading', { level: 1 }) ? 'h1' :
            editor.isActive('heading', { level: 2 }) ? 'h2' :
            editor.isActive('heading', { level: 3 }) ? 'h3' :
            'normal'
          }
          onChange={(e) => {
            const value = e.target.value;
            if (value === 'normal') {
              editor.chain().focus().setParagraph().run();
            } else if (value === 'h1') {
              editor.chain().focus().setHeading({ level: 1 }).run();
            } else if (value === 'h2') {
              editor.chain().focus().setHeading({ level: 2 }).run();
            } else if (value === 'h3') {
              editor.chain().focus().setHeading({ level: 3 }).run();
            }
          }}
        >
          <option value="normal">Normal</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>

        <ToolbarDivider />

        {/* Font */}
        <select className="quick-toolbar-select">
          <option>Font</option>
          <option>Arial</option>
          <option>Calibri</option>
          <option>Times New Roman</option>
        </select>

        {/* Font Size */}
        <div className="font-size-controls">
          <ToolbarButton onClick={decreaseFontSize} title="Decrease font size">
            <Minus size={14} />
          </ToolbarButton>
          <ToolbarButton onClick={increaseFontSize} title="Increase font size">
            <Plus size={14} />
          </ToolbarButton>
        </div>

        <ToolbarDivider />

        {/* Color Picker */}
        <div className="quick-toolbar-dropdown-wrapper" ref={colorPickerRef}>
          <button
            onClick={() => setShowColorPicker(!showColorPicker)}
            className="quick-toolbar-btn-with-dropdown"
            title="Text color"
          >
            <Palette size={16} />
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>
          {showColorPicker && (
            <div className="quick-dropdown-menu color-picker-menu">
              <div className="color-grid">
                {colors.map((color) => (
                  <div
                    key={color.value}
                    className="color-swatch"
                    style={{ backgroundColor: color.value }}
                    title={color.name}
                    onClick={() => {
                      editor.chain().focus().setColor(color.value).run();
                      setShowColorPicker(false);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <ToolbarDivider />

        {/* ALIGNMENT MENU */}
        <div className="quick-toolbar-dropdown-wrapper" ref={alignMenuRef}>
          <button
            onClick={() => setShowAlignMenu(!showAlignMenu)}
            className="quick-toolbar-btn-with-dropdown"
            title="Text alignment"
          >
            {getCurrentAlignIcon()}
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>

          {showAlignMenu && (
            <div className="quick-dropdown-menu">

              {/* LEFT ALIGN */}
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().setTextAlign('left').run();
                  editor.chain().focus().updateAttributes('image', { align: 'left' }).run();
                  setShowAlignMenu(false);
                }}
              >
                <AlignLeft size={16} />
                Align Left
              </button>

              {/* CENTER ALIGN */}
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().setTextAlign('center').run();
                  editor.chain().focus().updateAttributes('image', { align: 'center' }).run();
                  setShowAlignMenu(false);
                }}
              >
                <AlignCenter size={16} />
                Align Center
              </button>

              {/* RIGHT ALIGN */}
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().setTextAlign('right').run();
                  editor.chain().focus().updateAttributes('image', { align: 'right' }).run();
                  setShowAlignMenu(false);
                }}
              >
                <AlignRight size={16} />
                Align Right
              </button>

              {/* JUSTIFY */}
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().setTextAlign('justify').run();
                  setShowAlignMenu(false);
                }}
              >
                <AlignJustify size={16} />
                Justify
              </button>
            </div>
          )}
        </div>

        <ToolbarDivider />

        {/* Lists */}
        <div className="quick-toolbar-dropdown-wrapper" ref={bulletMenuRef}>
          <button
            onClick={() => setShowBulletMenu(!showBulletMenu)}
            className={`quick-toolbar-btn-with-dropdown ${editor.isActive('bulletList') ? 'active' : ''}`}
            title="Bullet list"
          >
            <List size={16} />
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>

          {showBulletMenu && (
            <div className="quick-dropdown-menu">
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().toggleBulletList().run();
                  setShowBulletMenu(false);
                }}
              >
                • Bullet list
              </button>
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().toggleTaskList().run();
                  setShowBulletMenu(false);
                }}
              >
                ☑ Checklist
              </button>
            </div>
          )}
        </div>

        <div className="quick-toolbar-dropdown-wrapper" ref={numberMenuRef}>
          <button
            onClick={() => setShowNumberMenu(!showNumberMenu)}
            className={`quick-toolbar-btn-with-dropdown ${editor.isActive('orderedList') ? 'active' : ''}`}
            title="Numbered list"
          >
            <ListOrdered size={16} />
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>

          {showNumberMenu && (
            <div className="quick-dropdown-menu">
              <button
                className="quick-menu-item"
                onClick={() => {
                  editor.chain().focus().toggleOrderedList().run();
                  setShowNumberMenu(false);
                }}
              >
                1. Numbered list
              </button>
            </div>
          )}
        </div>

        <ToolbarDivider />

        {/* Subscript/Superscript */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleSubscript().run()}
          active={editor.isActive('subscript')}
          title="Subscript"
        >
          <Subscript size={16} />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
          active={editor.isActive('superscript')}
          title="Superscript"
        >
          <Superscript size={16} />
        </ToolbarButton>

        <ToolbarDivider />

        {/* TABLE MENU */}
        <div className="quick-toolbar-dropdown-wrapper" ref={tableMenuRef}>
          <button
            onClick={() => setShowTableMenu(!showTableMenu)}
            className="quick-toolbar-btn-with-dropdown"
            title="Insert table"
          >
            <Table size={16} />
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>

          {showTableMenu && (
            <div className="quick-dropdown-menu table-menu">
              <div className="table-dimensions">
                <div className="dimension-input-group">
                  <label>Rows:</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={tableRows}
                    onChange={(e) => setTableRows(parseInt(e.target.value) || 1)}
                    className="dimension-input"
                  />
                </div>

                <div className="dimension-input-group">
                  <label>Columns:</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={tableCols}
                    onChange={(e) => setTableCols(parseInt(e.target.value) || 1)}
                    className="dimension-input"
                  />
                </div>
              </div>

              <button
                className="quick-menu-item insert-btn"
                onClick={insertTable}
              >
                <Table size={16} />
                Insert {tableRows}×{tableCols} Table
              </button>
            </div>
          )}
        </div>

        {/* TABLE CONTROLS - Only show when inside a table */}
        {editor?.isActive('table') && (
          <>
            <ToolbarDivider />
            
            {/* Add Row */}
            <ToolbarButton
              onClick={() => editor.chain().focus().addRowAfter().run()}
              disabled={!editor.can().addRowAfter()}
              title="Add row below"
            >
              <Plus size={16} />
            </ToolbarButton>

            {/* Add Column */}
            <ToolbarButton
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              disabled={!editor.can().addColumnAfter()}
              title="Add column after"
            >
              <Plus size={16} />
            </ToolbarButton>

            <ToolbarDivider />

            {/* Delete Row */}
            <ToolbarButton
              onClick={() => editor.chain().focus().deleteRow().run()}
              disabled={!editor.can().deleteRow()}
              title="Delete row"
            >
              <Minus size={16} />
            </ToolbarButton>

            {/* Delete Column */}
            <ToolbarButton
              onClick={() => editor.chain().focus().deleteColumn().run()}
              disabled={!editor.can().deleteColumn()}
              title="Delete column"
            >
              <Minus size={16} />
            </ToolbarButton>

            <ToolbarDivider />

            {/* Delete Table */}
            <ToolbarButton
              onClick={() => editor.chain().focus().deleteTable().run()}
              disabled={!editor.can().deleteTable()}
              title="Delete entire table"
            >
              <Table size={16} className="text-red-600" />
            </ToolbarButton>
          </>
        )}

        {/* IMAGE MENU */}
        <div className="quick-toolbar-dropdown-wrapper" ref={imageMenuRef}>
          <button
            onClick={() => setShowImageMenu(!showImageMenu)}
            className="quick-toolbar-btn-with-dropdown"
            title="Insert image"
          >
            <Image size={16} />
            <ChevronDown size={10} className="dropdown-arrow" />
          </button>

          {showImageMenu && (
            <div className="quick-dropdown-menu image-menu">
              <button
                className="quick-menu-item"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                Upload Image
              </button>

              <button
                className="quick-menu-item"
                onClick={insertImageFromURL}
              >
                <Image size={16} />
                From URL
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </div>
          )}
        </div>

      </div>
      <form className="quick-toolbar-ai-row" onSubmit={handleAiSubmit}>
        <Sparkles size={14} className="quick-toolbar-ai-icon" />
        <input
          ref={aiInputRef}
          className="quick-toolbar-ai-input"
          type="text"
          placeholder={aiPlaceholders[aiPlaceholderIndex]}
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          disabled={isAiRunning}
        />
        <button
          className="quick-toolbar-ai-submit"
          type="submit"
          disabled={!aiPrompt.trim() || isAiRunning}
        >
          {isAiRunning ? 'Working...' : 'Apply'}
        </button>
      </form>
    </div>
  );
};

export default QuickFormatToolbar;
