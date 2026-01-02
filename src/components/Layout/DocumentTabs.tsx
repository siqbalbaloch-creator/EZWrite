import React, { useState, useRef } from 'react';
import { useEditorStore, DocumentType } from '../../stores/editorStore';
import { X, Plus } from 'lucide-react';
import DocumentTypeDropdown from './DocumentTypeDropdown';
import './DocumentTypeDropdown.css';

export const DocumentTabs: React.FC = () => {
  const { 
    documents, 
    activeDocumentId, 
    setActiveDocument, 
    addDocument, 
    removeDocument 
  } = useEditorStore();
  const isDev = import.meta.env.DEV;

  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const plusButtonRef = useRef<HTMLButtonElement>(null);

  // ✅ Handle new document - show dropdown
  const handleNewDocument = () => {
    setShowTypeDropdown(!showTypeDropdown);
  };

  // ✅ Create document of selected type
  const handleTypeSelect = (type: DocumentType) => {
    addDocument(type);
    setShowTypeDropdown(false);
  };

  const handleCanvasDevTab = () => {
    const canvasDoc = documents.find((doc) => doc.type === 'canvas');
    if (canvasDoc) {
      setActiveDocument(canvasDoc.id);
      return;
    }
    addDocument('canvas');
  };

  if (!documents || documents.length === 0) {
    return (
      <div className="h-12 border-b border-gray-200 bg-white flex items-center px-4 gap-1 relative z-20">

        <div className="relative">
          <button
            ref={plusButtonRef}
            onClick={handleNewDocument}
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <Plus size={18} />
            <span>New Document</span>
          </button>

          {/* ✅ Compact Dropdown */}
          <DocumentTypeDropdown
            isOpen={showTypeDropdown}
            onSelect={handleTypeSelect}
            onClose={() => setShowTypeDropdown(false)}
            buttonRef={plusButtonRef}
          />
        </div>
        {isDev && (
          <button
            type="button"
            onClick={handleCanvasDevTab}
            className="ml-4 text-sm font-medium px-4 py-2 rounded-lg bg-white text-gray-800 transition-colors hover:bg-gray-100"
          >
            Canvas (Dev)
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="h-12 border-b border-gray-200 bg-gray-50 flex items-center px-4 gap-1 relative">
      {documents.map((doc) => (
        <div
          key={doc.id}
          className={`
            group relative flex items-center gap-2 px-4 py-2 rounded-t-lg transition-all cursor-pointer
            ${activeDocumentId === doc.id
              ? 'bg-white text-gray-800 shadow-sm'
              : 'text-gray-600 hover:bg-gray-100'
            }
          `}
          onClick={() => setActiveDocument(doc.id)}
        >
          {/* ✅ Show document type icon */}
          <span className="text-base" title={`${doc.type} document`}>
            {doc.icon}
          </span>

          <span className="text-sm font-medium max-w-[150px] truncate">
            {doc.title}
          </span>
          
          {doc.isModified && (
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
          )}
          
          <button
            onClick={(e) => {
              e.stopPropagation();
              removeDocument(doc.id);
            }}
            className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-gray-200 rounded transition-opacity"
            aria-label="Close tab"
          >
            <X size={14} />
          </button>
        </div>
      ))}

      {isDev && (
        <button
          type="button"
          onClick={handleCanvasDevTab}
          className="text-sm font-medium px-4 py-2 rounded-t-lg bg-white text-gray-800 transition-colors hover:bg-gray-100"
        >
          Canvas (Dev)
        </button>
      )}

      {/* ✅ New Document Button with Dropdown */}
      <div className="relative">
        <button
          ref={plusButtonRef}
          onClick={handleNewDocument}
          className="flex items-center justify-center w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-200 transition-colors"
          title="New document"
          aria-label="New document"
        >
          <Plus size={18} />
        </button>

        {/* ✅ Compact Dropdown */}
        <DocumentTypeDropdown
          isOpen={showTypeDropdown}
          onSelect={handleTypeSelect}
          onClose={() => setShowTypeDropdown(false)}
          buttonRef={plusButtonRef}
        />
      </div>
    </div>
  );
};
