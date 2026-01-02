import { useEffect, useState, useCallback, useRef } from 'react';
import * as Y from 'yjs';
import { WebrtcProvider } from 'y-webrtc';
import { Editor } from '@tiptap/react';

export interface CollaborationUser {
  id: string;
  name: string;
  color: string;
  isTyping: boolean;
  mode: 'realtime' | 'notify';
  status: 'online' | 'idle' | 'offline';
  lastSeen?: number;
}

export interface UseCollaborationOptions {
  roomId: string;
  userName: string;
  userColor?: string;
  mode?: 'realtime' | 'notify';
  onUserJoin?: (user: CollaborationUser) => void;
  onUserLeave?: (user: CollaborationUser) => void;
  onUpdate?: (update: Uint8Array) => void;
}

export interface UseCollaborationReturn {
  ydoc: Y.Doc;
  provider: WebrtcProvider | null;
  users: CollaborationUser[];
  isConnected: boolean;
  pendingChanges: number;
  updateMode: (mode: 'realtime' | 'notify') => void;
  refreshDocument: () => void;
  disconnect: () => void;
}

/**
 * Main collaboration hook with LOCAL-FIRST architecture
 * 
 * Key features:
 * - INSTANT local updates (no network wait)
 * - Background sync (non-blocking)
 * - Offline support
 * - Conflict-free merging
 * - Desktop-speed performance
 */
export const useCollaboration = (
  options: UseCollaborationOptions
): UseCollaborationReturn => {
  const {
    roomId,
    userName,
    userColor = '#3B82F6',
    mode: initialMode = 'realtime',
    onUserJoin,
    onUserLeave,
    onUpdate,
  } = options;

  // Create Yjs document (LOCAL-FIRST!)
  // This updates INSTANTLY without network
  const ydocRef = useRef<Y.Doc>(new Y.Doc());
  const ydoc = ydocRef.current;

  // WebRTC provider for P2P sync
  const [provider, setProvider] = useState<WebrtcProvider | null>(null);
  const [users, setUsers] = useState<CollaborationUser[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [pendingChanges, setPendingChanges] = useState(0);
  const [currentMode, setCurrentMode] = useState(initialMode);

  // Track typing timeout
  const typingTimeoutRef = useRef<NodeJS.Timeout>();

  // Initialize provider
  useEffect(() => {
    if (!roomId) return;

    console.log('🚀 Starting collaboration...', { roomId, mode: currentMode });

    // Create WebRTC provider
    // Uses FREE signaling server from Yjs
    const newProvider = new WebrtcProvider(roomId, ydoc, {
      signaling: ['wss://signaling.yjs.dev'],
      // Performance optimizations
      maxConns: 20, // Max peer connections
      filterBcConns: true, // Filter broadcast connections
      peerOpts: {}, // WebRTC peer options
    });

    // Connection status
    newProvider.on('status', (event: { status: string }) => {
      console.log('📡 Connection status:', event.status);
      setIsConnected(event.status === 'connected');
    });

    // Synced status (document fully synced)
    newProvider.on('synced', (synced: boolean) => {
      console.log('✅ Document synced:', synced);
    });

    // Set local user info
    newProvider.awareness.setLocalStateField('user', {
      name: userName,
      color: userColor,
      mode: currentMode,
    });

    setProvider(newProvider);

    return () => {
      console.log('🔌 Disconnecting collaboration...');
      newProvider.destroy();
    };
  }, [roomId, userName, userColor, currentMode, ydoc]);

  // Track users (awareness)
  useEffect(() => {
    if (!provider) return;

    const updateUsers = () => {
      const states = Array.from(provider.awareness.getStates().entries());
      
      const collaborators: CollaborationUser[] = states
        .filter(([clientId]) => clientId !== provider.awareness.clientID)
        .map(([clientId, state]: [number, any]) => ({
          id: String(clientId),
          name: state.user?.name || 'Anonymous',
          color: state.user?.color || '#gray',
          isTyping: state.isTyping || false,
          mode: state.user?.mode || 'realtime',
          status: state.status || 'online',
          lastSeen: state.lastSeen,
        }));

      setUsers(collaborators);
    };

    // Listen for awareness changes
    provider.awareness.on('change', updateUsers);
    
    // Update immediately
    updateUsers();

    return () => {
      provider.awareness.off('change', updateUsers);
    };
  }, [provider]);

  // Track document updates (for notify mode)
  useEffect(() => {
    if (!provider || currentMode !== 'notify') {
      setPendingChanges(0);
      return;
    }

    let changeCount = 0;

    const handleUpdate = (update: Uint8Array, origin: any) => {
      // Only count remote updates (not our own)
      if (origin !== provider) {
        changeCount++;
        setPendingChanges(changeCount);
        
        // Call callback if provided
        if (onUpdate) {
          onUpdate(update);
        }

        // Show notification
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('EZWrite - New Changes', {
            body: `${changeCount} change(s) from collaborators`,
            icon: '/ezwrite-icon.png',
          });
        }
      }
    };

    ydoc.on('update', handleUpdate);

    return () => {
      ydoc.off('update', handleUpdate);
    };
  }, [provider, currentMode, ydoc, onUpdate]);

  // Update mode
  const updateMode = useCallback((newMode: 'realtime' | 'notify') => {
    console.log('🔄 Switching mode:', currentMode, '→', newMode);
    
    setCurrentMode(newMode);
    
    // Update awareness
    if (provider) {
      provider.awareness.setLocalStateField('user', {
        name: userName,
        color: userColor,
        mode: newMode,
      });
    }

    // Reset pending changes when switching to realtime
    if (newMode === 'realtime') {
      setPendingChanges(0);
    }

    // Save preference
    localStorage.setItem('collaboration-mode', newMode);
  }, [currentMode, provider, userName, userColor]);

  // Refresh document (for notify mode)
  const refreshDocument = useCallback(() => {
    console.log('🔄 Refreshing document...');
    
    // In Yjs, document is always up-to-date locally
    // Just need to clear pending changes counter
    setPendingChanges(0);
    
    // Force re-render (if needed)
    window.dispatchEvent(new Event('collaboration-refresh'));
  }, []);

  // Disconnect
  const disconnect = useCallback(() => {
    if (provider) {
      provider.destroy();
      setProvider(null);
      setIsConnected(false);
    }
  }, [provider]);

  // Update typing status
  const updateTypingStatus = useCallback((isTyping: boolean) => {
    if (!provider) return;

    provider.awareness.setLocalStateField('isTyping', isTyping);

    // Clear after 2 seconds
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    if (isTyping) {
      typingTimeoutRef.current = setTimeout(() => {
        provider.awareness.setLocalStateField('isTyping', false);
      }, 2000);
    }
  }, [provider]);

  // Expose typing status updater
  useEffect(() => {
    const handleTyping = () => updateTypingStatus(true);
    window.addEventListener('editor-typing', handleTyping);
    
    return () => {
      window.removeEventListener('editor-typing', handleTyping);
    };
  }, [updateTypingStatus]);

  return {
    ydoc,
    provider,
    users,
    isConnected,
    pendingChanges,
    updateMode,
    refreshDocument,
    disconnect,
  };
};

/**
 * Hook to integrate with TipTap editor
 */
export const useCollaborativeEditor = (
  editor: Editor | null,
  collaboration: UseCollaborationReturn
) => {
  useEffect(() => {
    if (!editor) return;

    // Emit typing event on editor update
    const handleUpdate = () => {
      window.dispatchEvent(new Event('editor-typing'));
    };

    editor.on('update', handleUpdate);

    return () => {
      editor.off('update', handleUpdate);
    };
  }, [editor]);

  // Handle notify mode refresh
  useEffect(() => {
    const handleRefresh = () => {
      if (editor && collaboration.pendingChanges > 0) {
        // Document already updated by Yjs
        // Just need to clear the notification
        collaboration.refreshDocument();
      }
    };

    window.addEventListener('collaboration-refresh', handleRefresh);

    return () => {
      window.removeEventListener('collaboration-refresh', handleRefresh);
    };
  }, [editor, collaboration]);
};
