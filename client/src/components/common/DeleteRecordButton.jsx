import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import Modal from './Modal.jsx';
import { AlertBanner } from './Feedback.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';

/** Row action that asks first, deletes, and shows in the same dialog why a record in use cannot be deleted. */
export default function DeleteRecordButton({ label, name, onDelete, onDeleted, className = 'btn btn-secondary', style, iconSize = 14 }) {
  const { notify } = useNotification();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (!deleting) setOpen(false);
  };

  const confirm = async () => {
    if (deleting) return;
    setDeleting(true);
    setError('');
    try {
      await onDelete();
      notify.success(`${label} ${name} deleted successfully.`);
      setOpen(false);
      await onDeleted();
    } catch (err) {
      setError(err?.message || `Failed to delete ${label}.`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        style={{ ...style, color: '#dc2626' }}
        title={`Delete ${label}`}
        aria-label={`Delete ${label} ${name}`}
        onClick={() => { setError(''); setOpen(true); }}
      >
        <Trash2 size={iconSize} />
      </button>
      {open && createPortal(
        <Modal isOpen onClose={close} title={`Delete ${label}`} maxWidth="460px">
          <div style={{ padding: '1.25rem 1.5rem' }}>
            {error && <div style={{ marginBottom: '0.9rem' }}><AlertBanner message={error} showToast={false} /></div>}
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{name}</strong>? This cannot be undone.
            </p>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
            <button type="button" className="btn btn-secondary" disabled={deleting} onClick={close}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={deleting} style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }} onClick={confirm}>
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </Modal>,
        document.body
      )}
    </>
  );
}
