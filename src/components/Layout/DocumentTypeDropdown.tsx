// DocumentTypeDropdown.tsx
// Small dropdown that appears below '+' button

import React, { useRef, useEffect } from 'react';
import { FileText, Table, Presentation } from 'lucide-react';
import { DocumentType } from '../../stores/editorStore';
import './DocumentTypeDropdown.css';

interface DocumentTypeDropdownProps {
  isOpen: boolean;
  onSelect: (type: DocumentType) => void;
  onClose: () => void;
  buttonRef?: React.RefObject<HTMLButtonElement>;
}

const DocumentTypeDropdown: React.FC<DocumentTypeDropdownProps> = ({
  isOpen,
  onSelect,
  onClose,
  buttonRef,
}) => {
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef?.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose, buttonRef]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const documentTypes = [
    {
      type: 'report' as DocumentType,
      icon: FileText,
      title: 'Report',
      description: 'Write documents',
      color: '#3b82f6',
    },
    {
      type: 'spreadsheet' as DocumentType,
      icon: Table,
      title: 'Spreadsheet',
      description: 'Tables & formulas',
      color: '#10b981',
    },
    {
      type: 'presentation' as DocumentType,
      icon: Presentation,
      title: 'Presentation',
      description: 'Create slides',
      color: '#f59e0b',
    },
  ];

  const handleSelect = (type: DocumentType) => {
    onSelect(type);
    onClose();
  };

  return (
    <div ref={dropdownRef} className="doc-type-dropdown">
      {documentTypes.map((docType) => {
        const Icon = docType.icon;
        return (
          <button
            key={docType.type}
            className="doc-type-dropdown-item"
            onClick={() => handleSelect(docType.type)}
          >
            <div
              className="doc-type-dropdown-icon"
              style={{ backgroundColor: docType.color }}
            >
              <Icon size={16} />
            </div>
            <div className="doc-type-dropdown-text">
              <div className="doc-type-dropdown-title">{docType.title}</div>
              <div className="doc-type-dropdown-desc">{docType.description}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default DocumentTypeDropdown;
