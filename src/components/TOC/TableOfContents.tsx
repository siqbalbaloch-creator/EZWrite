import React, { useState, useEffect } from 'react';
import { List, ChevronRight } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import './TableOfContents.css';

interface TOCItem {
  id: string;
  level: number;
  text: string;
  position: number;
}

export const TableOfContents: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [tocItems, setTocItems] = useState<TOCItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  useEffect(() => {
    if (!activeDoc?.content) {
      setTocItems([]);
      return;
    }

    // Parse HTML to extract headings
    const parser = new DOMParser();
    const doc = parser.parseFromString(activeDoc.content, 'text/html');
    const headings = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');

    const items: TOCItem[] = Array.from(headings).map((heading, index) => {
      const level = parseInt(heading.tagName.charAt(1));
      const text = heading.textContent || '';
      
      return {
        id: `heading-${index}`,
        level,
        text,
        position: index,
      };
    });

    setTocItems(items);
  }, [activeDoc?.content]);

  const scrollToHeading = (text: string, itemId: string) => {
    setActiveId(itemId);
    
    // Find heading in the actual editor
    const editorContent = document.querySelector('.ProseMirror');
    if (!editorContent) return;

    const headings = editorContent.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const targetHeading = Array.from(headings).find(
      (h) => h.textContent?.trim() === text.trim()
    );

    if (targetHeading) {
      targetHeading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      
      // Focus the editor at this position
      setTimeout(() => {
        const range = document.createRange();
        range.selectNodeContents(targetHeading);
        const selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }, 300);
    }
  };

  // Track scroll position to highlight active section
  useEffect(() => {
    const handleScroll = () => {
      const editorContent = document.querySelector('.ProseMirror');
      if (!editorContent) return;

      const headings = editorContent.querySelectorAll('h1, h2, h3, h4, h5, h6');
      let currentId = '';

      headings.forEach((heading, index) => {
        const rect = heading.getBoundingClientRect();
        if (rect.top <= 200 && rect.top >= -200) {
          currentId = `heading-${index}`;
        }
      });

      if (currentId) {
        setActiveId(currentId);
      }
    };

    const wrapper = document.querySelector('.editor-content-wrapper');
    if (wrapper) {
      wrapper.addEventListener('scroll', handleScroll);
      return () => wrapper.removeEventListener('scroll', handleScroll);
    }
  }, [tocItems]);

  const toggleTOC = () => {
    setIsOpen(!isOpen);
  };

  if (tocItems.length === 0) {
    return null;
  }

  return (
    <>
      {/* Sidebar - Opens on click, not hover */}
      <div className={`toc-sidebar-modern ${isOpen ? 'expanded' : ''}`}>
        {/* Toggle button */}
        <button
          className="toc-toggle-modern"
          onClick={toggleTOC}
          title="Table of Contents"
        >
          <List size={18} />
        </button>

        {/* Content - shows when clicked open */}
        {isOpen && (
          <div className="toc-content-modern">
            <div className="toc-header-modern">
              <h3>CONTENTS</h3>
            </div>
            
            <nav className="toc-list-modern">
              {tocItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => scrollToHeading(item.text, item.id)}
                  className={`toc-item-modern toc-level-${item.level} ${
                    activeId === item.id ? 'active' : ''
                  }`}
                  style={{
                    paddingLeft: `${(item.level - 1) * 12 + 16}px`,
                  }}
                >
                  <span className="toc-item-text-modern">{item.text}</span>
                </button>
              ))}
            </nav>
          </div>
        )}
      </div>

      {/* Overlay - Click to close */}
      {isOpen && (
        <div 
          className="toc-overlay-modern"
          onClick={() => setIsOpen(false)}
        />
      )}
    </>
  );
};

