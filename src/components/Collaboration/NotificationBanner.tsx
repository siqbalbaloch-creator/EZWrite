import React from 'react';
import { RefreshCw, Eye, X } from 'lucide-react';
import './NotificationBanner.css';

interface NotificationBannerProps {
  changeCount: number;
  onRefresh: () => void;
  onDismiss?: () => void;
}

export const NotificationBanner: React.FC<NotificationBannerProps> = ({
  changeCount,
  onRefresh,
  onDismiss,
}) => {
  return (
    <div className="notification-banner">
      <div className="notification-content">
        <span className="notification-icon">🔔</span>
        <span className="notification-text">
          <strong>{changeCount}</strong> {changeCount === 1 ? 'change' : 'changes'} from collaborators
        </span>
      </div>

      <div className="notification-actions">
        <button
          className="notification-button primary"
          onClick={onRefresh}
          title="Refresh to see changes"
        >
          <RefreshCw size={16} />
          <span>Refresh Now</span>
        </button>

        {onDismiss && (
          <button
            className="notification-button secondary"
            onClick={onDismiss}
            title="Dismiss"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
};
