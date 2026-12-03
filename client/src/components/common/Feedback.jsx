import React, { useEffect, useRef } from 'react';
import { notify } from '../../utils/notificationStore.js';

export function LoadingState({ message = 'Loading data...' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 1rem', color: '#64748b' }}>
      <div className="loading-spinner" style={{ width: '32px', height: '32px', borderColor: '#cbd5e1', borderTopColor: '#2563eb', marginBottom: '1rem' }} />
      <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>{message}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <div style={{ display: 'inline-flex', padding: '0.75rem', borderRadius: '50%', background: '#f1f5f9', color: '#64748b', marginBottom: '0.5rem' }}>
          <Icon size={32} />
        </div>
      )}
      <h4 className="empty-state-title">{title}</h4>
      <p className="empty-state-desc">{description}</p>
      {action}
    </div>
  );
}

const BANNER_THEME = {
  error: { bg: '#fef2f2', border: '#fecaca', color: '#b91c1c', label: 'Error' },
  warning: { bg: '#fffbeb', border: '#fde68a', color: '#92400e', label: 'Warning' },
  success: { bg: '#ecfdf5', border: '#a7f3d0', color: '#065f46', label: 'Success' },
  info: { bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af', label: 'Info' },
};

export function AlertBanner({
  error,
  message: messageProp,
  variant = 'error',
  title,
  onDismiss,
  showToast = true,
  scrollIntoViewOnShow = true,
}) {
  const raw = error || messageProp;
  const resolvedMessage =
    typeof raw === 'string' ? raw.trim() : raw ? raw.message || 'An unexpected error occurred.' : '';

  const bannerRef = useRef(null);
  const lastEmittedRef = useRef('');

  useEffect(() => {
    if (!resolvedMessage) {
      lastEmittedRef.current = '';
      return;
    }

    if (showToast && lastEmittedRef.current !== `${variant}:${resolvedMessage}`) {
      lastEmittedRef.current = `${variant}:${resolvedMessage}`;
      if (variant === 'success') notify.success(resolvedMessage, title ? { title } : {});
      else if (variant === 'warning') notify.warning(resolvedMessage, title ? { title } : {});
      else if (variant === 'info') notify.info(resolvedMessage, title ? { title } : {});
      else notify.error(resolvedMessage, title ? { title } : {});
    }

    if (scrollIntoViewOnShow && bannerRef.current && typeof bannerRef.current.scrollIntoView === 'function') {
      bannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [resolvedMessage, variant, title, showToast, scrollIntoViewOnShow]);

  if (!resolvedMessage) return null;

  const palette = BANNER_THEME[variant] || BANNER_THEME.error;

  return (
    <div
      ref={bannerRef}
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
      style={{
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        borderRadius: '8px',
        padding: '0.85rem 1rem',
        marginBottom: '1.25rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        color: palette.color,
        fontSize: '0.875rem',
      }}
    >
      <div>
        <strong>{title || palette.label}: </strong> {resolvedMessage}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          style={{ background: 'none', border: 'none', color: palette.color, cursor: 'pointer', fontWeight: 700, marginLeft: '1rem' }}
          aria-label="Dismiss alert"
        >
          &times;
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({ error, message, onDismiss, ...rest }) {
  return <AlertBanner error={error} message={message} variant="error" onDismiss={onDismiss} {...rest} />;
}

export function WarningBanner({ message, error, onDismiss, ...rest }) {
  return <AlertBanner error={error} message={message} variant="warning" onDismiss={onDismiss} {...rest} />;
}

export function SuccessBanner({ message, onDismiss, ...rest }) {
  return <AlertBanner message={message} variant="success" onDismiss={onDismiss} {...rest} />;
}
