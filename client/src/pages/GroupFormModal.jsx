import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import { groupsApi } from '../api/groups.js';
import { companiesApi } from '../api/companies.js';

export default function GroupFormModal({ isOpen, onClose, group, onSuccess }) {
  const isEditing = !!group;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [availableCompanies, setAvailableCompanies] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      companiesApi.list({ limit: 100 }).then((res) => {
        setAvailableCompanies(res.companies || []);
      }).catch(() => {});

      if (group) {
        setName(group.name || '');
        setDescription(group.description || '');
        setSelectedMembers((group.members || []).map((m) => m._id || m));
      } else {
        setName('');
        setDescription('');
        setSelectedMembers([]);
      }
      setError('');
    }
  }, [isOpen, group]);

  const toggleMember = (companyId) => {
    setSelectedMembers((prev) =>
      prev.includes(companyId) ? prev.filter((id) => id !== companyId) : [...prev, companyId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEditing) {
        await groupsApi.update(group._id, { name, description });
      } else {
        await groupsApi.create({ name, description, members: selectedMembers });
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save group company.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Group — ${group.name}` : 'Create Group Company'}
      maxWidth="600px"
    >
      <form onSubmit={handleSubmit}>
        <div className="modal-body">
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.75rem',
                borderRadius: '6px',
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
            >
              {error}
            </div>
          )}

          <div className="form-group">
            <label className="form-label required">Group Name</label>
            <input
              type="text"
              required
              className="form-input"
              placeholder="e.g. FIDS Conglomerate Group"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea
              rows="3"
              className="form-textarea"
              placeholder="Organizational container for group-level operations..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {!isEditing && (
            <div className="form-group">
              <label className="form-label">Initial Member Companies</label>
              <div
                style={{
                  maxHeight: '180px',
                  overflowY: 'auto',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  padding: '0.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                }}
              >
                {availableCompanies.length === 0 ? (
                  <span style={{ fontSize: '0.85rem', color: '#94a3b8', padding: '0.5rem' }}>
                    No companies available. You can add member companies later.
                  </span>
                ) : (
                  availableCompanies.map((c) => (
                    <label
                      key={c._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        fontSize: '0.875rem',
                        cursor: 'pointer',
                        padding: '0.25rem',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(c._id)}
                        onChange={() => toggleMember(c._id)}
                      />
                      <span>{c.name}</span>
                      {c.group && <span style={{ fontSize: '0.75rem', color: '#64748b' }}>(in {c.group.name})</span>}
                    </label>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="loading-spinner" /> : isEditing ? 'Save Changes' : 'Create Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
