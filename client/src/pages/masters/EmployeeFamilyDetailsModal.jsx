import React, { useEffect, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';

const MOBILE_REGEX = /^[6-9]\d{9}$/;

const EMPTY_FAMILY = {
  child1Name: '',
  child2Name: '',
  motherName: '',
  fatherName: '',
  familyContactNumber: '',
};

export default function EmployeeFamilyDetailsModal({ isOpen, onClose, initialValue = null, onSave }) {
  const [draft, setDraft] = useState(EMPTY_FAMILY);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setDraft({
      child1Name: initialValue?.child1Name || '',
      child2Name: initialValue?.child2Name || '',
      motherName: initialValue?.motherName || '',
      fatherName: initialValue?.fatherName || '',
      familyContactNumber: initialValue?.familyContactNumber || '',
    });
  }, [isOpen, initialValue]);

  const handleSave = () => {
    const contact = draft.familyContactNumber.trim();
    if (contact && !MOBILE_REGEX.test(contact)) {
      setError('Family Contact Number must be a valid 10-digit Indian mobile number starting with 6-9.');
      return;
    }
    setError('');
    onSave?.({
      child1Name: draft.child1Name.trim(),
      child2Name: draft.child2Name.trim(),
      motherName: draft.motherName.trim(),
      fatherName: draft.fatherName.trim(),
      familyContactNumber: contact,
    });
    onClose?.();
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Family Details"
      maxWidth="540px"
    >
      <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {error && (
          <div
            style={{
              padding: '0.6rem 0.85rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              color: '#b91c1c',
              fontSize: '0.82rem',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
          <div>
            <label className="form-label">Child 1 Name</label>
            <input
              type="text"
              className="form-input"
              value={draft.child1Name}
              onChange={(e) => setDraft((prev) => ({ ...prev, child1Name: e.target.value }))}
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="form-label">Child 2 Name</label>
            <input
              type="text"
              className="form-input"
              value={draft.child2Name}
              onChange={(e) => setDraft((prev) => ({ ...prev, child2Name: e.target.value }))}
              placeholder="Optional"
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
          <div>
            <label className="form-label">Mother&apos;s Name</label>
            <input
              type="text"
              className="form-input"
              value={draft.motherName}
              onChange={(e) => setDraft((prev) => ({ ...prev, motherName: e.target.value }))}
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="form-label">Father&apos;s Name</label>
            <input
              type="text"
              className="form-input"
              value={draft.fatherName}
              onChange={(e) => setDraft((prev) => ({ ...prev, fatherName: e.target.value }))}
              placeholder="Optional"
            />
          </div>
        </div>

        <div>
          <label className="form-label">Family Contact Number</label>
          <input
            type="text"
            inputMode="numeric"
            className="form-input"
            value={draft.familyContactNumber}
            onChange={(e) => {
              setError('');
              setDraft((prev) => ({
                ...prev,
                familyContactNumber: e.target.value.replace(/\D/g, '').slice(0, 10),
              }));
            }}
            placeholder="10-digit mobile number (optional)"
          />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '0.6rem',
          padding: '0.85rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
        }}
      >
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSave}>
          Save Family Details
        </button>
      </div>
    </Modal>
  );
}
