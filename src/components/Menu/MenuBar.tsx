import React from 'react';
import { useEditorStore } from '../../stores/editorStore';

export const MenuBar: React.FC = () => {
  const { createNewDocument, saveDocument, saveAsDocument, openDocumentFromFile } = useEditorStore();

  const handleNew = () => {
  createNewDocument();
};

  const handleOpen = async () => {
  await openDocumentFromFile();
};

 const handleSave = async () => {
  await saveDocument();
};

  const handleSaveAs = async () => {
  await saveAsDocument();
};
  return (
    <div style={{
      backgroundColor: 'white',
      borderBottom: '1px solid #e5e7eb',
      height: '32px',
      display: 'flex',
      alignItems: 'center',
      paddingLeft: '8px',
      paddingRight: '8px'
    }}>
      <div style={{ position: 'relative' }} className="menu-dropdown-container">
        <button 
          style={{
            padding: '4px 12px',
            fontSize: '14px',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            borderRadius: '4px'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = '#f3f4f6';
            const dropdown = e.currentTarget.nextElementSibling as HTMLElement;
            if (dropdown) dropdown.style.display = 'block';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
        >
          File
        </button>
        <div 
          style={{
            display: 'none',
            position: 'absolute',
            top: '100%',
            left: 0,
            backgroundColor: 'white',
            border: '1px solid #e5e7eb',
            borderRadius: '6px',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
            minWidth: '180px',
            padding: '4px 0',
            zIndex: 1000
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.display = 'block';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.display = 'none';
          }}
        >
          <button
            onClick={handleNew}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 16px',
              fontSize: '14px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = '#eff6ff';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            }}
          >
            New
          </button>
          <button
            onClick={handleOpen}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 16px',
              fontSize: '14px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = '#eff6ff';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            }}
          >
            Open...
          </button>
          <div style={{ borderTop: '1px solid #e5e7eb', margin: '4px 0' }}></div>
          <button
            onClick={handleSave}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 16px',
              fontSize: '14px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = '#eff6ff';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            }}
          >
            Save
          </button>
          <button
            onClick={handleSaveAs}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 16px',
              fontSize: '14px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = '#eff6ff';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            }}
          >
            Save As...
          </button>
        </div>
      </div>
    </div>
  );
};