// Updated Header.tsx
import React from 'react';
import { Save, Printer, FileText, Share2, Settings, FolderOpen } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { htmlToDocx } from '../../utils/wordConverter';
import { convertAndOpenPdf } from '../../utils/fileActions';
//import { aiService } from '../../Services/aiProvider';
import { aiProvider } from '../../Services/aiProvider';
import { basename } from '@tauri-apps/api/path';



export const Header: React.FC = () => {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  const handleSave = async () => {
  if (!activeDoc) return;

  const aiSuggestedName = await aiService.getFilenameSuggestion(activeDoc.content);

  try {
    const path = await saveDialog({
      filters: [{ name: "Word Document", extensions: ["docx"] }],
      defaultPath: `${aiSuggestedName}.docx`,
    });

    if (path) {
      const blob = await htmlToDocx(activeDoc.content, activeDoc.title);
      const arrayBuffer = await blob.arrayBuffer();
      await writeFile(path, new Uint8Array(arrayBuffer));

      // ⭐ UPDATE FILENAME EVERYWHERE
      const fileName = await basename(path);
      const cleanName = fileName.replace(".docx", "");

      useEditorStore.getState().updateDocumentTitle(activeDoc.id, cleanName);
    }
  } catch (e) {
    alert("Error saving document");
  }
};

  const handleOpen = () => {
    alert("Open file dialog coming soon!");
  };

  const handlePrint = () => window.print();

  const handlePDF = async () => {
    if (!activeDoc) return alert('Nothing to export');
    try {
      await convertAndOpenPdf(activeDoc.content, activeDoc.title);
    } catch {
      alert('Error exporting PDF');
    }
  };

  const handleShare = async () => alert("Share feature coming soon!");

  return (
    <div className="h-14 border-b border-gray-200 bg-white flex items-center justify-between px-6">

      {/* LEFT ICONS */}
      <div className="flex items-center gap-1.5">
        <button className="toolbar-icon" title="Settings">
          <Settings size={18} strokeWidth={1.75} />
        </button>

        <button className="toolbar-icon" title="Open" onClick={handleOpen}>
          <FolderOpen size={18} strokeWidth={1.75} />
        </button>

        <button className="toolbar-icon" title="Save" onClick={handleSave}>
          <Save size={18} strokeWidth={1.75} />
        </button>
      </div>

      {/* CENTER LOGO */}
      <div className="flex items-center gap-2 select-none">
        <div className="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
          EZwrite
        </div>
        <div className="text-sm text-gray-600">
          {activeDoc?.title || "Untitled"}
        </div>
        {activeDoc?.isModified && <span className="text-xs text-gray-400">(unsaved)</span>}
      </div>

      {/* RIGHT SIDE BUTTONS */}
      <div className="flex items-center gap-2">
        <button onClick={handlePrint} className="toolbar-icon" title="Print">
          <Printer size={18} strokeWidth={1.75} />
        </button>

        <button onClick={handlePDF} className="toolbar-icon" title="PDF">
          <FileText size={18} strokeWidth={1.75} />
        </button>

        <button onClick={handleShare} className="toolbar-icon text-blue-600 hover:bg-blue-50" title="Share">
          <Share2 size={18} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};

