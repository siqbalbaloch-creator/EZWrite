import React from 'react';
import { Save, Printer, FileText, Share2, Settings } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { htmlToDocx } from '../../utils/wordConverter';
import { convertAndOpenPdf } from '../../utils/fileActions';

export const Header: React.FC = () => {
  const { getActiveDocument } = useEditorStore();

  const handleSave = async () => {
    const activeDoc = getActiveDocument();
    if (!activeDoc) {
      alert('No document to save');
      return;
    }

    try {
      const path = await saveDialog({
        filters: [{
          name: 'Word Document',
          extensions: ['docx']
        }],
        defaultPath: `${activeDoc.title}.docx`
      });

      if (path) {
        const blob = await htmlToDocx(activeDoc.content, activeDoc.title);
        const arrayBuffer = await blob.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);
        await writeFile(path, uint8Array);
        alert('Document saved successfully!');
      }
    } catch (error) {
      console.error('Error saving:', error);
      alert('Error saving document');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handlePDF = async () => {
    const activeDoc = getActiveDocument();
    if (!activeDoc) {
      alert('No document to export');
      return;
    }

    try {
      await convertAndOpenPdf(activeDoc.content, activeDoc.title);
    } catch (error) {
      console.error('Error creating PDF:', error);
      alert('Error creating PDF');
    }
  };

  const handleShare = async () => {
    const activeDoc = getActiveDocument();
    if (!activeDoc) {
      alert('No document to share');
      return;
    }

    try {
      // Save document first
      const path = await saveDialog({
        filters: [{
          name: 'Word Document',
          extensions: ['docx']
        }],
        defaultPath: `${activeDoc.title}.docx`
      });

      if (path) {
        const blob = await htmlToDocx(activeDoc.content, activeDoc.title);
        const arrayBuffer = await blob.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);
        await writeFile(path, uint8Array);

        // Show share options
        alert(
          `Document saved!\n\n` +
          `Location: ${path}\n\n` +
          `You can now share this file via email, cloud storage, or any other method.`
        );
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Error preparing document for sharing');
    }
  };

  const activeDoc = getActiveDocument();

  return (
    <div className="h-14 border-b border-gray-200 bg-white flex items-center justify-between px-6">
      {/* Left: Logo + Document name */}
      <div className="flex items-center gap-4">
        <div className="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
          EZwrite
        </div>
        <div className="text-sm text-gray-600 font-medium">
          {activeDoc?.title || 'Untitled document'}
        </div>
        {activeDoc?.isModified && (
          <span className="text-xs text-gray-400">(unsaved)</span>
        )}
      </div>

      {/* Right: Action buttons */}
      <div className="flex items-center gap-2">
        <button
          onClick={handleSave}
          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          title="Save (Ctrl+S)"
        >
          <Save size={18} />
          <span className="hidden sm:inline">Save</span>
        </button>

        <button
          onClick={handlePrint}
          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          title="Print (Ctrl+P)"
        >
          <Printer size={18} />
          <span className="hidden sm:inline">Print</span>
        </button>

        <button
          onClick={handlePDF}
          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          title="Export as PDF"
        >
          <FileText size={18} />
          <span className="hidden sm:inline">PDF</span>
        </button>

        <button
          onClick={handleShare}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-500 text-white hover:bg-blue-600 rounded-lg transition-colors shadow-sm"
          title="Share document"
        >
          <Share2 size={18} />
          <span className="hidden sm:inline">Share</span>
        </button>

        <div className="w-px h-6 bg-gray-300 mx-2" />

        <button
          className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
          title="Settings"
        >
          <Settings size={18} />
        </button>
      </div>
    </div>
  );
};