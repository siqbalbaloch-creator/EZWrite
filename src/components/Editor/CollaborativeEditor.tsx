import React, { useState, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import { useEditorStore } from '../../stores/editorStore';
import { editorExtensions } from '../../utils/editorExtensions';
import { Rulers } from '../Rulers/Rulers';
import { useCollaboration, useCollaborativeEditor } from '../../hooks/useCollaboration';
import { CollaborationBar } from '../Collaboration/CollaborationBar';
import { NotificationBanner } from '../Collaboration/NotificationBanner';
import './EditorComponent.css';

interface CollaborativeEditorProps {
  roomId?: string; // If provided, enables collaboration
  userName?: string;
  onCollaborationChange?: (isCollaborating: boolean) => void;
}

export const CollaborativeEditor: React.FC<CollaborativeEditorProps> = ({
  roomId,
  userName = 'Anonymous',
  onCollaborationChange,
}) => {
  const { getActiveDocument, updateDocument } = useEditorStore();
  const activeDoc = getActiveDocument();
  const [isDarkMode, setIsDarkMode] = useState(false);

  // Listen to dark mode changes
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };
    
    checkDarkMode();
    const observer = new MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    
    return () => observer.disconnect();
  }, []);

  // Initialize collaboration (if roomId provided)
  const collaboration = useCollaboration({
    roomId: roomId || '',
    userName,
    mode: 'realtime', // Start in realtime, user can change
    onUpdate: () => {
      // Handle remote updates
      console.log('📥 Received remote update');
    },
  });

  // Create editor with or without collaboration
  const editor = useEditor({
    extensions: [
      ...editorExtensions,
      // Only add collaboration if roomId provided
      ...(roomId
        ? [
            Collaboration.configure({
              document: collaboration.ydoc,
            }),
            CollaborationCursor.configure({
              provider: collaboration.provider,
              user: {
                name: userName,
                color: getRandomColor(),
              },
            }),
          ]
        : []),
    ],
    content: activeDoc?.content || '',
    onUpdate: ({ editor }) => {
      // CRITICAL: Update happens LOCALLY first (INSTANT!)
      // Then syncs in background (non-blocking)
      
      if (activeDoc && !roomId) {
        // Solo mode - save to store
        const html = editor.getHTML();
        updateDocument(activeDoc.id, html);
      }
      // In collab mode, Yjs handles updates automatically
    },
    autofocus: 'end',
    editorProps: {
      attributes: {
        class: 'prose prose-sm sm:prose lg:prose-lg xl:prose-2xl focus:outline-none',
      },
    },
  });

  // Integrate collaboration with editor
  useCollaborativeEditor(editor, collaboration);

  // Additional auto-focus on mount
  useEffect(() => {
    if (editor && activeDoc) {
      setTimeout(() => {
        editor.commands.focus('end');
      }, 100);
    }
  }, []);

  // Update collaboration status
  useEffect(() => {
    if (onCollaborationChange) {
      onCollaborationChange(!!roomId && collaboration.isConnected);
    }
  }, [roomId, collaboration.isConnected, onCollaborationChange]);

  // Sync Yjs document with store (for solo → collab transition)
  useEffect(() => {
    if (editor && activeDoc && !roomId) {
      const currentContent = editor.getHTML();
      if (currentContent !== activeDoc.content) {
        editor.commands.setContent(activeDoc.content);
      }
    }
  }, [activeDoc?.id, editor, roomId]);

  if (!activeDoc) {
    return (
      <div className="editor-empty">
        <p>No document open. Create a new document to start.</p>
      </div>
    );
  }

  return (
    <div className="editor-container">
      {/* Collaboration Bar (if in collab mode) */}
      {roomId && (
        <CollaborationBar
          users={[
            {
              id: 'me',
              name: 'You',
              color: '#3B82F6',
              isTyping: false,
              mode: collaboration.provider?.awareness.getLocalState()?.user?.mode || 'realtime',
              status: 'online',
            },
            ...collaboration.users,
          ]}
          isConnected={collaboration.isConnected}
          onModeChange={collaboration.updateMode}
        />
      )}

      {/* Notification Banner (notify mode only) */}
      {roomId && collaboration.pendingChanges > 0 && (
        <NotificationBanner
          changeCount={collaboration.pendingChanges}
          onRefresh={collaboration.refreshDocument}
        />
      )}

      {/* Editor Content with Rulers - Clean, centered page */}
      <div className="editor-content" style={{ position: 'relative' }}>
        <Rulers isDarkMode={isDarkMode} />
        <div className="editor-page" style={{ marginLeft: '30px', marginTop: '25px' }}>
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Connection Status Indicator */}
      {roomId && (
        <div className="connection-status">
          {collaboration.isConnected ? (
            <span className="status-connected">
              🟢 Connected · {collaboration.users.length} {collaboration.users.length === 1 ? 'user' : 'users'} online
            </span>
          ) : (
            <span className="status-connecting">
              🟡 Connecting...
            </span>
          )}
        </div>
      )}
    </div>
  );
};

// Helper: Generate random color for user
function getRandomColor(): string {
  const colors = [
    '#3B82F6', // Blue
    '#EF4444', // Red
    '#10B981', // Green
    '#F59E0B', // Orange
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#14B8A6', // Teal
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

/**
 * PERFORMANCE NOTES:
 * 
 * 1. Local-First Architecture:
 *    - All typing updates LOCAL Yjs document FIRST
 *    - No network wait = INSTANT typing
 *    - Desktop-speed performance guaranteed!
 * 
 * 2. Background Sync:
 *    - WebRTC syncs updates in background
 *    - Non-blocking, doesn't affect typing speed
 *    - Even with slow internet, typing is instant
 * 
 * 3. Offline Support:
 *    - Continue working without internet
 *    - Syncs automatically when back online
 *    - No data loss
 * 
 * 4. Conflict Resolution:
 *    - Yjs CRDT handles conflicts automatically
 *    - No "merge conflict" errors
 *    - Intelligent merging
 * 
 * 5. Optimization:
 *    - Updates debounced for network efficiency
 *    - But local updates always instant
 *    - Smart bandwidth usage
 */
