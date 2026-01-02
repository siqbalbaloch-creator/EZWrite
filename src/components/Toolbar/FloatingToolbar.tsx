import React, { useState, useEffect, useRef } from 'react';
import { Editor } from '@tiptap/react';
import { 
  Bold, 
  Italic, 
  Underline, 
  Sparkles, 
  MoreHorizontal,
  List,
  ListOrdered,
  CheckSquare,
  Type,
  Minus,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Baseline,
  Loader2
} from 'lucide-react';
//import { aiService } from '../../Services/aiService';
import { aiProvider } from '../../Services/aiProvider';
import './FloatingToolbar.css';

interface FloatingToolbarProps {
  editor: Editor | null;
}

const FloatingToolbar: React.FC<FloatingToolbarProps> = ({ editor }) => {
  const [show, setShow] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [showAiMenu, setShowAiMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editor) return;

    const updateToolbar = () => {
      const { from, to } = editor.state.selection;
      const hasSelection = from !== to;

      if (!hasSelection) {
        setShow(false);
        setShowAiMenu(false);
        setShowMoreMenu(false);
        return;
      }

      // Get coordinates of the selection
      const startCoords = editor.view.coordsAtPos(from);
      const endCoords = editor.view.coordsAtPos(to);
      
      // Calculate toolbar dimensions
      const toolbarWidth = 200;
      const toolbarHeight = 46;
      const offset = 10;
      
      // Calculate center of selection
      const selectionCenterX = (startCoords.left + endCoords.left) / 2;
      const selectionTop = Math.min(startCoords.top, endCoords.top);
      const selectionBottom = Math.max(startCoords.bottom, endCoords.bottom);
      
      // Get viewport dimensions
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      
      // Calculate initial position (centered above selection)
      let left = selectionCenterX;
      let top = selectionTop - toolbarHeight - offset;
      
      // Adjust horizontal position if toolbar would overflow viewport
      const toolbarLeft = left - (toolbarWidth / 2);
      const toolbarRight = left + (toolbarWidth / 2);
      
      if (toolbarLeft < 10) {
        // Too close to left edge
        left = (toolbarWidth / 2) + 10;
      } else if (toolbarRight > viewportWidth - 10) {
        // Too close to right edge
        left = viewportWidth - (toolbarWidth / 2) - 10;
      }
      
      // Adjust vertical position if toolbar would overflow top
      if (top < 10) {
        // Show below selection if not enough space above
        top = selectionBottom + offset;
      }
      
      // If still not enough space below, show at top with small margin
      if (top + toolbarHeight > viewportHeight - 10) {
        top = 10;
      }

      setPosition({ top, left });
      setShow(true);
    };

    editor.on('selectionUpdate', updateToolbar);
    editor.on('transaction', updateToolbar);

    return () => {
      editor.off('selectionUpdate', updateToolbar);
      editor.off('transaction', updateToolbar);
    };
  }, [editor]);

  const handleAIAction = async (command: string) => {
    if (!editor || isProcessing) return;

    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to);

    if (!selectedText.trim()) {
      alert('Please select some text first');
      return;
    }

    setIsProcessing(true);
    setShowAiMenu(false);

    try {
      // Get the full document content for context
      const fullContent = editor.getHTML();
      
      // Execute AI command using your existing service
      const result = await aiProvider.executeCommand(command, fullContent);

      if (result.success && result.newContent) {
        // Replace the entire document content with AI result
        editor.commands.setContent(result.newContent);
        
        // Show success message
        setTimeout(() => {
          alert(`✅ ${result.message || 'Changes applied successfully'}`);
        }, 100);
      } else if (result.success) {
        alert(result.message || 'AI processed your request but no changes were needed.');
      } else {
        alert(`❌ ${result.message || 'Failed to apply AI action'}`);
      }
    } catch (error) {
      console.error('AI Error:', error);
      alert(error instanceof Error ? error.message : 'Failed to process with AI');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!editor || !show) return null;

  return (
    <div
      ref={toolbarRef}
      className="sleek-floating-toolbar"
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
    >
      <div className="sleek-toolbar-bubble">
        <button
          className={`sleek-btn ${editor.isActive('bold') ? 'sleek-btn-active' : ''}`}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold (Ctrl+B)"
          disabled={isProcessing}
        >
          <Bold size={16} />
        </button>

        <button
          className={`sleek-btn ${editor.isActive('italic') ? 'sleek-btn-active' : ''}`}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic (Ctrl+I)"
          disabled={isProcessing}
        >
          <Italic size={16} />
        </button>

        <button
          className={`sleek-btn ${editor.isActive('underline') ? 'sleek-btn-active' : ''}`}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline (Ctrl+U)"
          disabled={isProcessing}
        >
          <Underline size={16} />
        </button>

        <button
          className={`sleek-btn sleek-btn-ai ${isProcessing ? 'sleek-btn-processing' : ''}`}
          onClick={() => {
            if (!isProcessing) {
              setShowAiMenu(!showAiMenu);
              setShowMoreMenu(false);
            }
          }}
          title={isProcessing ? "Processing..." : "AI Actions"}
          disabled={isProcessing}
        >
          {isProcessing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
        </button>

        <button
          className="sleek-btn"
          onClick={() => {
            setShowMoreMenu(!showMoreMenu);
            setShowAiMenu(false);
          }}
          title="More Options"
          disabled={isProcessing}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>

      {showAiMenu && !isProcessing && (
        <div className="sleek-menu sleek-menu-ai">
          <button
            className="sleek-menu-item"
            onClick={() => handleAIAction('Improve the selected text to make it more clear, professional, and impactful')}
          >
            ✨ Improve writing
          </button>
          <button
            className="sleek-menu-item"
            onClick={() => handleAIAction('Make the selected text more concise while preserving all key information')}
          >
            🎯 Make shorter
          </button>
          <button
            className="sleek-menu-item"
            onClick={() => handleAIAction('Expand the selected text with more details, examples, and context')}
          >
            📝 Expand
          </button>
          <button
            className="sleek-menu-item"
            onClick={() => handleAIAction('Fix any grammar, spelling, and punctuation errors in the selected text')}
          >
            ✅ Fix grammar
          </button>
        </div>
      )}

      {showMoreMenu && (
        <div className="sleek-menu sleek-menu-more">
          <div className="sleek-menu-grid">
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().toggleBulletList().run();
                setShowMoreMenu(false);
              }}
              title="Bullet list"
            >
              <List size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().toggleOrderedList().run();
                setShowMoreMenu(false);
              }}
              title="Numbered list"
            >
              <ListOrdered size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().toggleTaskList().run();
                setShowMoreMenu(false);
              }}
              title="Checklist"
            >
              <CheckSquare size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                const color = window.prompt('Enter text color (hex):');
                if (color) {
                  editor.chain().focus().setColor(color).run();
                }
                setShowMoreMenu(false);
              }}
              title="Text color"
            >
              <Type size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setHorizontalRule().run();
                setShowMoreMenu(false);
              }}
              title="Horizontal line"
            >
              <Minus size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setTextAlign('left').run();
                setShowMoreMenu(false);
              }}
              title="Align left"
            >
              <AlignLeft size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setTextAlign('center').run();
                setShowMoreMenu(false);
              }}
              title="Align center"
            >
              <AlignCenter size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setTextAlign('right').run();
                setShowMoreMenu(false);
              }}
              title="Align right"
            >
              <AlignRight size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setHeading({ level: 1 }).run();
                setShowMoreMenu(false);
              }}
              title="Heading 1"
            >
              <Heading1 size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setHeading({ level: 2 }).run();
                setShowMoreMenu(false);
              }}
              title="Heading 2"
            >
              <Heading2 size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setHeading({ level: 3 }).run();
                setShowMoreMenu(false);
              }}
              title="Heading 3"
            >
              <Heading3 size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().setParagraph().run();
                setShowMoreMenu(false);
              }}
              title="Paragraph"
            >
              <Baseline size={18} />
            </button>
            
            <button
              className="sleek-menu-icon-btn"
              onClick={() => {
                editor.chain().focus().toggleBlockquote().run();
                setShowMoreMenu(false);
              }}
              title="Quote"
            >
              <Quote size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FloatingToolbar;
