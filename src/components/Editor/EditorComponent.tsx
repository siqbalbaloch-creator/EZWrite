import React from 'react';
import { TableOfContents } from '../TOC/TableOfContents';
import { EditorSurface } from '../../editor/EditorSurface';
import './EditorComponent.css';
import '../../utils/resizableStyles.css';

export const EditorComponent: React.FC = () => {
  return (
    <div className="editor-container-with-ai">
      <TableOfContents />
      <div className="editor-main-area">
        <div className="editor-scroll-container">
          <div className="editor-pages-wrapper">
            <EditorSurface />
          </div>
        </div>
      </div>
    </div>
  );
};
