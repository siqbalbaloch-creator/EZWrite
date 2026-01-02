import React, { useState } from 'react';
import { CollaborationUser } from '../../hooks/useCollaboration';
import { CollaborationSettings } from './CollaborationSettings';
import { Settings } from 'lucide-react';
import './CollaborationBar.css';

interface CollaborationBarProps {
  users: CollaborationUser[];
  isConnected: boolean;
  onModeChange: (mode: 'realtime' | 'notify') => void;
}

export const CollaborationBar: React.FC<CollaborationBarProps> = ({
  users,
  isConnected,
  onModeChange,
}) => {
  const [showSettings, setShowSettings] = useState(false);

  const getModeIcon = (mode: 'realtime' | 'notify') => {
    return mode === 'realtime' ? '⚡' : '📬';
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'online':
        return '🟢';
      case 'idle':
        return '🟡';
      default:
        return '⚫';
    }
  };

  return (
    <>
      <div className="collaboration-bar">
        <div className="collaboration-users">
          {users.map((user) => (
            <div
              key={user.id}
              className="collaboration-user"
              title={`${user.name} (${user.mode === 'realtime' ? 'Real-time' : 'Notify mode'})`}
            >
              <div
                className="user-avatar"
                style={{ backgroundColor: user.color }}
              >
                {user.name.charAt(0).toUpperCase()}
              </div>
              <span className="user-name">{user.name}</span>
              <span className="user-status">{getStatusIcon(user.status)}</span>
              <span className="user-mode">{getModeIcon(user.mode)}</span>
              {user.isTyping && (
                <span className="user-typing">typing...</span>
              )}
            </div>
          ))}
        </div>

        <div className="collaboration-actions">
          <button
            className="settings-button"
            onClick={() => setShowSettings(true)}
            title="Collaboration Settings"
          >
            <Settings size={18} />
          </button>
        </div>
      </div>

      {showSettings && (
        <CollaborationSettings
          currentMode={users[0]?.mode || 'realtime'}
          onModeChange={onModeChange}
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
};
