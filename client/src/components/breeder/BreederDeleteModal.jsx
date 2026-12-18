import React from 'react';
import { Trash2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';

export default function BreederDeleteModal({
  isOpen,
  title = 'Delete Record',
  recordLabel = '',
  deleting = false,
  error = '',
  onClose,
  onConfirm,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!deleting && onClose) onClose();
      }}
      title={title}
      maxWidth="460px"
      className="breeder-modal"
    >
      <div className="modal-body">
        {error && (
          <div role="alert" className="breeder-error-banner" style={{ marginBottom: '0.85rem' }}>
            {error}
          </div>
        )}
        <p style={{ margin: 0, color: '#0f172a', fontSize: '0.95rem', fontWeight: 500 }}>
          Are you sure you want to delete this record? This action cannot be undone.
        </p>
        {recordLabel && (
          <div
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: 6,
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '0.84rem',
              fontWeight: 600,
              color: '#334155',
              wordBreak: 'break-word',
            }}
          >
            {recordLabel}
          </div>
        )}
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className="btn btn-secondary breeder-modal-btn"
          onClick={onClose}
          disabled={deleting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn breeder-modal-btn"
          onClick={onConfirm}
          disabled={deleting}
          style={{
            backgroundColor: '#dc2626',
            color: '#ffffff',
            border: '1px solid #dc2626',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>{deleting ? 'Deleting...' : 'Delete'}</span>
        </button>
      </div>
    </Modal>
  );
}
