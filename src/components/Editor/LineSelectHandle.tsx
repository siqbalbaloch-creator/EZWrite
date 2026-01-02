// LineSelectHandle.tsx - Works with your EditorComponent structure
// Place in src/components/Editor/LineSelectHandle.tsx

import React, { useState, useEffect } from 'react';
import { Editor } from '@tiptap/react';

interface LineSelectHandleProps {
  editor: Editor | null;
}

export const LineSelectHandle: React.FC<LineSelectHandleProps> = ({ editor }) => {
  const [position, setPosition] = useState<{ top: number; show: boolean }>({ 
    top: 0, 
    show: false 
  });
  const [currentElement, setCurrentElement] = useState<Element | null>(null);

  useEffect(() => {
    if (!editor) return;

    const handleMouseMove = (e: MouseEvent) => {
      // Find the editor page element
      const editorPage = document.querySelector('.editor-page');
      if (!editorPage) return;

      const rect = editorPage.getBoundingClientRect();
      const relativeX = e.clientX - rect.left;

      // Show handle if mouse is near left edge of page (0-80px from edge)
      if (relativeX >= 0 && relativeX <= 80) {
        // Find which line/element the mouse is over
        const elements = document.elementsFromPoint(e.clientX, e.clientY);
        const lineElement = elements.find(el => 
          el.tagName === 'P' || 
          el.tagName === 'H1' || 
          el.tagName === 'H2' || 
          el.tagName === 'H3' ||
          el.tagName === 'LI' ||
          el.tagName === 'TR' // Table row
        );

        if (lineElement && lineElement.closest('.ProseMirror')) {
          const lineRect = lineElement.getBoundingClientRect();
          const scrollContainer = document.querySelector('.editor-scroll-container');
          const scrollTop = scrollContainer?.scrollTop || 0;
          
          setPosition({
            top: lineRect.top + lineRect.height / 2,
            show: true
          });
          setCurrentElement(lineElement);
        } else {
          setPosition(prev => ({ ...prev, show: false }));
          setCurrentElement(null);
        }
      } else {
        setPosition(prev => ({ ...prev, show: false }));
        setCurrentElement(null);
      }
    };

    const editorPage = document.querySelector('.editor-page');
    if (editorPage) {
      editorPage.addEventListener('mousemove', handleMouseMove);
      return () => editorPage.removeEventListener('mousemove', handleMouseMove);
    }
  }, [editor]);

  const handleClick = () => {
    if (!editor || !currentElement) return;
    
    // If it's a table row, select all cells
    if (currentElement.tagName === 'TR') {
      const cells = currentElement.querySelectorAll('td, th');
      if (cells.length > 0) {
        const firstCell = cells[0] as HTMLElement;
        firstCell.focus();
        
        // Try to select the row using TipTap commands
        editor.chain().focus().run();
      }
      return;
    }
    
    // For text elements, select the entire block
    try {
      const pos = editor.view.posAtDOM(currentElement, 0);
      
      if (pos !== null && pos !== undefined) {
        const $pos = editor.state.doc.resolve(pos);
        const start = $pos.start($pos.depth);
        const end = $pos.end($pos.depth);
        
        editor.chain()
          .focus()
          .setTextSelection({ from: start, to: end })
          .run();
      }
    } catch (e) {
      console.log('Could not select line:', e);
    }
  };

  if (!position.show) return null;

  return (
    <div
      style={{
        position: 'fixed',
        left: '20px', // Adjust based on your layout
        top: `${position.top}px`,
        transform: 'translateY(-50%)',
        width: '16px',
        height: '16px',
        cursor: 'pointer',
        zIndex: 100,
        opacity: 0.6,
        transition: 'opacity 0.15s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.opacity = '1';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.opacity = '0.6';
      }}
      onClick={handleClick}
    >
      {/* 6-dot grid (3×2) like Notion */}
      <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
        <circle cx="4" cy="3" r="1.5" fill="#9ca3af" />
        <circle cx="12" cy="3" r="1.5" fill="#9ca3af" />
        <circle cx="4" cy="6" r="1.5" fill="#9ca3af" />
        <circle cx="12" cy="6" r="1.5" fill="#9ca3af" />
        <circle cx="4" cy="9" r="1.5" fill="#9ca3af" />
        <circle cx="12" cy="9" r="1.5" fill="#9ca3af" />
      </svg>
    </div>
  );
};

export default LineSelectHandle;
