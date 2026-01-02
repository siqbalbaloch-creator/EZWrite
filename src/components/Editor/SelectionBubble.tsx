import React, { useEffect, useState } from 'react';
import { Editor } from '@tiptap/react';
import { Bold, Italic, List, Heading2, Sparkles } from 'lucide-react';

interface SelectionBubbleProps {
  editor: Editor | null;
}

export const SelectionBubble: React.FC<SelectionBubbleProps> = ({ editor }) => {
  const [show, setShow] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!editor) return;

    const updateBubble = () => {
      const { from, to, empty } = editor.state.selection;
      
      if (empty) {
        setShow(false);
        return;
      }

      // Get the selection coordinates
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to);
      
      setPosition({
        top: start.top - 50,
        left: (start.left + end.right) / 2,
      });
      setShow(true);
    };

    editor.on('selectionUpdate', updateBubble);
    editor.on('transaction', updateBubble);

    return () => {
      editor.off('selectionUpdate', updateBubble);
      editor.off('transaction', updateBubble);
    };
  }, [editor]);

  if (!show || !editor) return null;

  return (
    <div
      className="fixed z-50 flex items-center gap-1 bg-gray-900 text-white rounded-lg shadow-xl p-1"
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateX(-50%)',
      }}
    >
      <button
        onClick={() => editor.chain().focus().toggleBold().run()}
        className={`p-2 rounded hover:bg-gray-700 transition-colors ${
          editor.isActive('bold') ? 'bg-gray-700' : ''
        }`}
        title="Bold"
      >
        <Bold size={16} />
      </button>

      <button
        onClick={() => editor.chain().focus().toggleItalic().run()}
        className={`p-2 rounded hover:bg-gray-700 transition-colors ${
          editor.isActive('italic') ? 'bg-gray-700' : ''
        }`}
        title="Italic"
      >
        <Italic size={16} />
      </button>

      <button
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        className={`p-2 rounded hover:bg-gray-700 transition-colors ${
          editor.isActive('bulletList') ? 'bg-gray-700' : ''
        }`}
        title="Bullet List"
      >
        <List size={16} />
      </button>

      <button
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        className={`p-2 rounded hover:bg-gray-700 transition-colors ${
          editor.isActive('heading', { level: 2 }) ? 'bg-gray-700' : ''
        }`}
        title="Heading"
      >
        <Heading2 size={16} />
      </button>

      <div className="w-px h-6 bg-gray-600 mx-1" />

      <button
        onClick={() => {
          // Open AI prompt for selected text
          console.log('AI action for selected text');
        }}
        className="p-2 rounded hover:bg-blue-600 transition-colors bg-blue-500"
        title="AI Actions"
      >
        <Sparkles size={16} />
      </button>
    </div>
  );
};