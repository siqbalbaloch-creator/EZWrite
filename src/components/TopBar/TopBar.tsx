import React, { useState, useRef, useEffect } from 'react';
import { 
  Save, 
  Printer, 
  FileText, 
  Share2, 
  Settings, 
  FolderOpen, 
  ChevronDown,
  X,
  Sun,
  Moon, 
  Presentation
} from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import { save as saveDialog, open as openDialog } from '@tauri-apps/plugin-dialog';
import { writeFile, readTextFile, readFile } from '@tauri-apps/plugin-fs';
import { htmlToDocx } from '../../utils/wordConverter';
import { basename } from '@tauri-apps/api/path';
import './TopBar.css';
import mammoth from 'mammoth';
import { marked } from 'marked';

// ✅ Professional imports
import { generatePdfFromHtml } from '../../utils/pdfExporter';
import { generatePresentation } from '../../utils/presentationGenerator';
import { smartPrint } from '../../utils/printHelper';
// DOCX Preview imports (must be at top)
import { renderAsync } from "docx-preview";
import "docx-preview/dist/style.css";



export const TopBar: React.FC = () => {
  const { 
    getActiveDocument, 
    addDocument, 
    updateDocument,
    updateDocumentTitle,
    setActiveDocument
  } = useEditorStore();
  
  const activeDoc = getActiveDocument();
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [isGeneratingPresentation, setIsGeneratingPresentation] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const saveMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (saveMenuRef.current && !saveMenuRef.current.contains(event.target as Node)) {
        setShowSaveMenu(false);
      }
    };

    if (showSaveMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showSaveMenu]);

  useEffect(() => {
    const savedDarkMode = localStorage.getItem('ezwrite_dark_mode');
    if (savedDarkMode === 'true') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.add('dark');
    }
  }, []);

  const toggleDarkMode = () => {
    const newDarkMode = !darkMode;
    setDarkMode(newDarkMode);
    
    localStorage.setItem('ezwrite_dark_mode', String(newDarkMode));
    
    if (newDarkMode) {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark');
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.remove('dark');
    }
  };

  const getSmartFilename = (): string => {
    if (!activeDoc) return 'document';
    if (activeDoc.title && activeDoc.title !== 'Untitled') {
      return activeDoc.title;
    }
    return 'document';
  };

  const handleSave = async (format: 'docx' | 'txt' | 'html') => {
    if (!activeDoc) return alert('No document to save');

    try {
      const smartFilename = getSmartFilename();

      const filterMap = {
        docx: { name: "Word Document", extensions: ["docx"] },
        txt: { name: "Text File", extensions: ["txt"] },
        html: { name: "HTML File", extensions: ["html"] }
      };

      const path = await saveDialog({
        filters: [filterMap[format]],
        defaultPath: `${smartFilename}.${format}`,
      });

      if (path) {
        let data: Uint8Array;

        switch (format) {
          case 'docx':
            const docxBlob = await htmlToDocx(activeDoc.content, smartFilename);
            const docxBuffer = await docxBlob.arrayBuffer();
            data = new Uint8Array(docxBuffer);
            break;

          case 'txt':
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = activeDoc.content;
            const textContent = tempDiv.textContent || tempDiv.innerText || '';
            const encoder = new TextEncoder();
            data = encoder.encode(textContent);
            break;

          case 'html':
            const htmlEncoder = new TextEncoder();
            data = htmlEncoder.encode(activeDoc.content);
            break;

          default:
            return;
        }

        await writeFile(path, data);

        const fileName = await basename(path);
        const cleanName = fileName.replace(`.${format}`, "");
        updateDocumentTitle(activeDoc.id, cleanName);

        setShowSaveMenu(false);
        alert(`✅ Document saved as ${format.toUpperCase()}!`);
      }
    } catch (e) {
      console.error('Save error:', e);
      alert(`Error saving document: ${(e as Error).message}`);
    }
  };

  const handleOpen = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [
          { name: "Documents", extensions: ["docx", "txt", "html", "md"] }
        ]
      });

      if (selected && typeof selected === 'string') {
        let content = '';
        const fileName = await basename(selected);
        const ext = fileName.split('.').pop()?.toLowerCase();
if (ext === "docx") {
  const fileBuffer = await readFile(selected);

  const container = document.createElement("div");
  container.id = "docx-container";
  container.style.width = "100%";
  container.style.minHeight = "100vh";

  await renderAsync(fileBuffer, container, null, {
    className: "docx", 
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    ignoreLastRenderedPageBreak: false
  });

  content = container.innerHTML;
}


        
        else if (ext === 'md') {
          const mdContent = await readTextFile(selected);
          content = marked.parse(mdContent) as string;
        } else {
          content = await readTextFile(selected);
        }

        addDocument();
        const store = useEditorStore.getState();
        const newDoc = store.documents[store.documents.length - 1];
        
        if (newDoc) {
          const cleanName = fileName.replace(/\.(docx|txt|html|md)$/, "");
          updateDocumentTitle(newDoc.id, cleanName);
          updateDocument(newDoc.id, content);
          setActiveDocument(newDoc.id);
        }

        alert(`✅ Opened: ${fileName}`);
      }
    } catch (e) {
      console.error('Open error:', e);
      alert('Error opening document: ' + (e as Error).message);
    }
  };

  // ✅ PROFESSIONAL PDF with clear text
  const handleSaveAsPDF = async () => {
    if (!activeDoc) {
      alert('No document to save');
      return;
    }

    setIsGeneratingPDF(true);

    try {
      console.log('📄 Generating PDF...');

      const pdfBlob = await generatePdfFromHtml(activeDoc.content, {
        title: activeDoc.title || 'Document',
        author: 'EZWrite',
        addPageNumbers: true,
        fontSize: 11,
        lineHeight: 1.6
      });

      console.log('✅ PDF generated');

      const smartFilename = getSmartFilename();
      const path = await saveDialog({
        filters: [{ name: "PDF Document", extensions: ["pdf"] }],
        defaultPath: `${smartFilename}.pdf`,
      });

      if (path) {
        const pdfBuffer = await pdfBlob.arrayBuffer();
        await writeFile(path, new Uint8Array(pdfBuffer));
        alert('✅ PDF exported successfully!');
      }

    } catch (error) {
      console.error('❌ PDF failed:', error);
      alert('Failed to generate PDF: ' + (error as Error).message);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // ✅ PROFESSIONAL PRESENTATION with intelligent extraction
  const handleGeneratePresentation = async () => {
    if (!activeDoc?.content) {
      alert('No content to create presentation');
      return;
    }

    setIsGeneratingPresentation(true);

    try {
      console.log('🎨 Generating professional presentation...');

      const result = await generatePresentation(activeDoc.content, {
        title: activeDoc.title || 'Presentation',
        author: 'EZWrite',
        includeImages: true,
        includeTables: true
      });

      console.log(`✅ Created ${result.slideCount} slides`);
      console.log(`🤖 Method: ${result.extractionMethod}`);
      console.log(`🔧 AI: ${result.aiProvider}`);

      const smartFilename = getSmartFilename();
      const path = await saveDialog({
        filters: [{ name: "PowerPoint", extensions: ["pptx"] }],
        defaultPath: `${smartFilename}.pptx`,
      });

      if (path) {
        await result.pptx.writeFile({ fileName: path });
        
        alert(
          `✅ Presentation created!\n\n` +
          `📊 Slides: ${result.slideCount}\n` +
          `📝 Method: ${result.extractionMethod}\n` +
          `🤖 AI: ${result.aiProvider}\n\n` +
          `✨ Each heading = slide with content`
        );
      }

    } catch (error) {
      console.error('❌ Presentation failed:', error);
      alert(
        '❌ Failed to create presentation:\n\n' + 
        (error as Error).message +
        '\n\nTip: Add clear headings (H1, H2, H3) for best results'
      );
    } finally {
      setIsGeneratingPresentation(false);
    }
  };

  // ✅ SMART PRINT - Bypasses CSS loading issues
  const handlePrint = async () => {
    try {
      await smartPrint();
    } catch (error) {
      console.error('Print error:', error);
      // Fallback to regular print
      window.print();
    }
  };

  const handleShare = () => {
    alert(
      '🔗 Share & Collaborate (Coming Soon!)\n\n' +
      'Features:\n' +
      '• Generate shareable links\n' +
      '• Real-time collaboration\n' +
      '• Permission management\n' +
      '• Track changes'
    );
  };

  return (
    <>
      <div className="topbar-container">
        <div className="topbar-left">
          <button className="topbar-btn" title="Settings" onClick={() => setShowSettings(true)}>
            <Settings size={20} strokeWidth={1.8} />
          </button>
          
          <button className="topbar-btn" title="Open Document" onClick={handleOpen}>
            <FolderOpen size={20} strokeWidth={1.8} />
          </button>

          <div className="topbar-save-dropdown" ref={saveMenuRef}>
            <button className="topbar-btn" title="Save Document" onClick={() => setShowSaveMenu(!showSaveMenu)}>
              <Save size={20} strokeWidth={1.8} />
              <ChevronDown size={16} strokeWidth={2} />
            </button>
            {showSaveMenu && (
              <div className="topbar-dropdown-menu">
                <button onClick={() => handleSave('docx')} className="topbar-dropdown-item">
                  <FileText size={18} />
                  <span>Save as DOCX</span>
                </button>
                <button onClick={() => handleSave('txt')} className="topbar-dropdown-item">
                  <FileText size={18} />
                  <span>Save as TXT</span>
                </button>
                <button onClick={() => handleSave('html')} className="topbar-dropdown-item">
                  <FileText size={18} />
                  <span>Save as HTML</span>
                </button>
                <button onClick={handleSaveAsPDF} className="topbar-dropdown-item">
                  <FileText size={18} />
                  <span>Save as PDF</span>
                </button>
              </div>
            )}
          </div>

          <div className="topbar-document-info">
            <span className="topbar-document-name">{activeDoc?.title || "Untitled"}</span>
            {activeDoc?.isModified && <span className="topbar-unsaved-indicator">● Unsaved</span>}
          </div>
        </div>

        <div className="topbar-right">
          <button onClick={handlePrint} className="topbar-btn" title="Print (Ctrl+P)">
            <Printer size={20} strokeWidth={1.8} />
          </button>

          <button 
            onClick={handleSaveAsPDF} 
            disabled={isGeneratingPDF}
            className="topbar-btn topbar-btn-labeled" 
            title="Export to PDF"
          >
            {isGeneratingPDF ? (
              <div className="spinner-small"></div>
            ) : (
              <>
                <FileText size={18} />
                <span className="btn-label">PDF</span>
              </>
            )}
          </button>

          <button 
            onClick={handleGeneratePresentation}
            disabled={isGeneratingPresentation}
            className="topbar-btn topbar-btn-presentation" 
            title="Generate PowerPoint - Each heading becomes a slide"
          >
            {isGeneratingPresentation ? (
              <div className="spinner-small"></div>
            ) : (
              <Presentation size={20} strokeWidth={1.8} />
            )}
          </button>

          <button onClick={handleShare} className="topbar-btn" title="Share">
            <Share2 size={20} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="topbar-modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="topbar-modal" onClick={(e) => e.stopPropagation()}>
            <div className="topbar-modal-header">
              <h3>Settings</h3>
              <button onClick={() => setShowSettings(false)} className="topbar-modal-close">
                <X size={20} />
              </button>
            </div>
            <div className="topbar-modal-content">
              <div className="topbar-settings-section">
                <h4>Appearance</h4>
                <button onClick={toggleDarkMode} className="topbar-settings-btn">
                  {darkMode ? (
                    <>
                      <Sun size={18} />
                      <span>Switch to Light Mode</span>
                    </>
                  ) : (
                    <>
                      <Moon size={18} />
                      <span>Switch to Dark Mode</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
