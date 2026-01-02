// DocumentTypeSelector.tsx
// Modal that appears when user clicks '+' to create new document

import React from 'react';
import { FileText, Table, Presentation, X } from 'lucide-react';
import { DocumentType } from '../../stores/editorStore';
import './DocumentTypeSelector.css';

interface DocumentTypeSelectorProps {
  isOpen: boolean;
  onSelect: (type: DocumentType) => void;
  onClose: () => void;
}

const DocumentTypeSelector: React.FC<DocumentTypeSelectorProps> = ({
  isOpen,
  onSelect,
  onClose,
}) => {
  if (!isOpen) return null;

  const documentTypes = [
    {
      type: 'report' as DocumentType,
      icon: FileText,
      title: 'Report',
      description: 'Write documents with AI assistance',
      gradient: 'from-blue-500 to-blue-600',
      hoverGradient: 'hover:from-blue-600 hover:to-blue-700',
    },
    {
      type: 'spreadsheet' as DocumentType,
      icon: Table,
      title: 'Spreadsheet',
      description: 'Tables with formulas & data analysis',
      gradient: 'from-green-500 to-green-600',
      hoverGradient: 'hover:from-green-600 hover:to-green-700',
    },
    {
      type: 'presentation' as DocumentType,
      icon: Presentation,
      title: 'Presentation',
      description: 'Create slides for presenting',
      gradient: 'from-orange-500 to-orange-600',
      hoverGradient: 'hover:from-orange-600 hover:to-orange-700',
    },
  ];

  const handleSelect = (type: DocumentType) => {
    onSelect(type);
    onClose();
  };

  return (
    <div className="doc-type-selector-overlay" onClick={onClose}>
      <div 
        className="doc-type-selector-modal" 
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="doc-type-header">
          <h2>Create New Document</h2>
          <button 
            className="doc-type-close-btn" 
            onClick={onClose}
            title="Close (Esc)"
          >
            <X size={20} />
          </button>
        </div>

        {/* Document Type Cards */}
        <div className="doc-type-grid">
          {documentTypes.map((docType) => {
            const Icon = docType.icon;
            return (
              <button
                key={docType.type}
                className="doc-type-card"
                onClick={() => handleSelect(docType.type)}
              >
                <div className={`doc-type-icon-wrapper bg-gradient-to-br ${docType.gradient}`}>
                  <Icon size={32} className="doc-type-icon" />
                </div>
                <h3 className="doc-type-title">{docType.title}</h3>
                <p className="doc-type-description">{docType.description}</p>
              </button>
            );
          })}
        </div>

        {/* Footer hint */}
        <div className="doc-type-footer">
          <p className="doc-type-hint">
            💡 Tip: AI can convert documents between types later
          </p>
        </div>
      </div>
    </div>
  );
};

export default DocumentTypeSelector;
