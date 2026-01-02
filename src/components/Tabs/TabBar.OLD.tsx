import React from 'react';
import { X, Plus, FileText } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { save } from '@tauri-apps/api/dialog';
import { writeTextFile, renameFile } from '@tauri-apps/api/fs';
import './TabBar.css';

export const TabBar: React.FC = () => {
  const { tabs, activeTabId, setActiveTab, closeDocument, createNewDocument, updateDocument } = useEditorStore();

  const handleTabClick = (id: string) => {
    setActiveTab(id);
  };

  const handleClose = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    closeDocument(id);
  };

  const handleDoubleClick = async (tab: any) => {
    const newName = prompt('Enter new file name:', tab.title);
    if (!newName || newName === tab.title) return;

    // If file is already saved
    if (tab.filePath) {
      try {
        // Get the directory and extension
        const pathParts = tab.filePath.split('/');
        const oldFileName = pathParts[pathParts.length - 1];
        const directory = pathParts.slice(0, -1).join('/');
        const extension = oldFileName.includes('.') ? '.' + oldFileName.split('.').pop() : '';
        
        // Build new path
        const newPath = `${directory}/${newName}${extension}`;
        
        // Rename the actual file
        await renameFile(tab.filePath, newPath);
        
        // Update store
        updateDocument(tab.id, undefined, newName, newPath);
        
        alert(`File renamed to: ${newName}${extension}`);
      } catch (error) {
        console.error('Failed to rename file:', error);
        alert('Failed to rename file. Make sure you have permission.');
      }
    } else {
      // File not saved yet - show save dialog
      try {
        const filePath = await save({
          defaultPath: newName + '.html',
          filters: [
            { name: 'HTML', extensions: ['html'] },
            { name: 'Text', extensions: ['txt'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });

        if (filePath) {
          // Save the file
          await writeTextFile(filePath, tab.content || '');
          
          // Extract filename from path
          const fileName = filePath.split('/').pop()?.replace(/\.[^.]+$/, '') || newName;
          
          // Update store with file path
          updateDocument(tab.id, undefined, fileName, filePath);
          
          alert(`File saved as: ${fileName}`);
        }
      } catch (error) {
        console.error('Failed to save file:', error);
        alert('Failed to save file.');
      }
    }
  };

  // Get display name for tab
  const getTabDisplayName = (tab: any) => {
    if (tab.filePath) {
      // Show filename without extension
      const fileName = tab.filePath.split('/').pop() || tab.title;
      return fileName.replace(/\.[^.]+$/, '');
    }
    return tab.title || 'Untitled';
  };

  return (
    <div className="tab-bar">
      <div className="tab-bar-content">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab ${tab.isActive ? 'tab-active' : ''}`}
            onClick={() => handleTabClick(tab.id)}
            onDoubleClick={() => handleDoubleClick(tab)}
            title={tab.filePath ? `${getTabDisplayName(tab)} (${tab.filePath})` : 'Untitled (not saved)'}
          >
            <FileText size={14} className="tab-icon" />
            <span className="tab-title">
              {getTabDisplayName(tab)}
              {!tab.filePath && <span className="tab-unsaved">*</span>}
            </span>

            <button
              className="tab-close"
              onClick={(e) => handleClose(e, tab.id)}
              title="Close (Ctrl+W)"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {/* Add New Tab Button - NO ANIMATION */}
        <button
          className="tab-new-btn"
          onClick={createNewDocument}
          title="New document (Ctrl+N)"
        >
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
};
