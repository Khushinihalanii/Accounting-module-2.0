import React from 'react';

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

export function ErrorBanner({ error, onDismiss }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message || 'An unexpected error occurred.';

  return (
    <div
      style={{
        backgroundColor: '#fef2f2',
        border: '1px solid #fecaca',
        borderRadius: '8px',
        padding: '0.85rem 1rem',
        marginBottom: '1.25rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        color: '#b91c1c',
        fontSize: '0.875rem',
      }}
    >
      <div>
        <strong>Error: </strong> {message}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', fontWeight: 700, marginLeft: '1rem' }}
        >
          &times;
        </button>
      )}
    </div>
  );
}
