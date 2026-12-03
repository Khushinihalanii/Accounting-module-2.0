import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import {
  getNotificationsSnapshot,
  subscribeNotifications,
  dismissNotification,
  pauseNotification,
  resumeNotification,
} from '../../utils/notificationStore.js';

const TYPE_STYLES = {
  success: {
    bg: '#ecfdf5',
    border: '#6ee7b7',
    accent: '#059669',
    text: '#065f46',
    title: 'Success',
    Icon: CheckCircle2,
  },
  error: {
    bg: '#fef2f2',
    border: '#fca5a5',
    accent: '#dc2626',
    text: '#991b1b',
    title: 'Error',
    Icon: AlertCircle,
  },
  warning: {
    bg: '#fffbeb',
    border: '#fcd34d',
    accent: '#d97706',
    text: '#92400e',
    title: 'Warning',
    Icon: AlertTriangle,
  },
  info: {
    bg: '#eff6ff',
    border: '#93c5fd',
    accent: '#2563eb',
    text: '#1e40af',
    title: 'Information',
    Icon: Info,
  },
};

export default function NotificationViewport() {
  const items = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsSnapshot,
    getNotificationsSnapshot
  );

  if (typeof document === 'undefined' || !items || items.length === 0) {
    return null;
  }

  return createPortal(
    <div
      data-testid="global-notification-viewport"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '18px',
        right: '18px',
        zIndex: 30000,
        width: 'min(410px, calc(100vw - 32px))',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        pointerEvents: 'none',
      }}
    >
      {items.map((item) => {
        const theme = TYPE_STYLES[item.type] || TYPE_STYLES.info;
        const { Icon } = theme;
        const isAssertive = item.type === 'error' || item.type === 'warning';

        return (
          <div
            key={item.id}
            role={isAssertive ? 'alert' : 'status'}
            aria-live={isAssertive ? 'assertive' : 'polite'}
            onMouseEnter={() => pauseNotification(item.id)}
            onMouseLeave={() => resumeNotification(item.id)}
            style={{
              pointerEvents: 'auto',
              backgroundColor: theme.bg,
              border: `1px solid ${theme.border}`,
              borderLeft: `4px solid ${theme.accent}`,
              borderRadius: '10px',
              padding: '0.75rem 0.9rem',
              boxShadow: '0 12px 28px -6px rgba(15, 23, 42, 0.2), 0 4px 10px -2px rgba(15, 23, 42, 0.08)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.65rem',
              color: theme.text,
              animation: 'notifSlideIn 0.2s ease-out',
            }}
          >
            <Icon
              size={18}
              style={{ color: theme.accent, flexShrink: 0, marginTop: '2px' }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  color: theme.accent,
                  marginBottom: '2px',
                }}
              >
                {item.title || theme.title}
              </div>
              <div
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  lineHeight: 1.4,
                  color: theme.text,
                  wordBreak: 'break-word',
                }}
              >
                {item.message}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissNotification(item.id)}
              style={{
                background: 'transparent',
                border: 'none',
                color: theme.text,
                opacity: 0.7,
                cursor: 'pointer',
                padding: '2px',
                borderRadius: '4px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
}
