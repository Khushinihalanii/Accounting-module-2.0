import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import { usersApi } from '../api/users.js';
import { rolesApi } from '../api/roles.js';
import { companiesApi } from '../api/companies.js';

export default function UserFormModal({ isOpen, onClose, user, onSuccess }) {
  const isEditing = !!user;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [selectedCompanies, setSelectedCompanies] = useState([]);

  const [availableRoles, setAvailableRoles] = useState([]);
  const [availableCompanies, setAvailableCompanies] = useState([]);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        rolesApi.list().catch(() => ({ roles: [] })),
        companiesApi.list({ limit: 100 }).catch(() => ({ companies: [] })),
      ]).then(([rolesRes, compRes]) => {
        setAvailableRoles(rolesRes.roles || []);
        setAvailableCompanies(compRes.companies || []);
      });

      if (user) {
        setName(user.name || '');
        setEmail(user.email || '');
        setPassword('');
        setSelectedRoles((user.roles || []).map((r) => r._id || r));
        setSelectedCompanies((user.assignedCompanies || []).map((c) => c._id || c));
      } else {
        setName('');
        setEmail('');
        setPassword('');
        setSelectedRoles([]);
        setSelectedCompanies([]);
      }
      setError('');
    }
  }, [isOpen, user]);

  const toggleRole = (roleId) => {
    setSelectedRoles((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  };

  const toggleCompany = (companyId) => {
    setSelectedCompanies((prev) =>
      prev.includes(companyId) ? prev.filter((id) => id !== companyId) : [...prev, companyId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isEditing && password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (isEditing && password && password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    setLoading(true);

    try {
      if (isEditing) {
        const payload = {
          name,
          roles: selectedRoles,
          assignedCompanies: selectedCompanies,
        };
        if (password) payload.password = password;
        await usersApi.update(user._id, payload);
      } else {
        await usersApi.create({
          name,
          email,
          password,
          roles: selectedRoles,
          assignedCompanies: selectedCompanies,
        });
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save user.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit User — ${user.name}` : 'Create New User'}
      maxWidth="650px"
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label required">Full Name</label>
              <input
                type="text"
                required
                className="form-input"
                placeholder="e.g. Rahul Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label required">Email Address</label>
              <input
                type="email"
                required
                disabled={isEditing}
                className="form-input"
                placeholder="user@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {isEditing && <span className="form-hint">Email address cannot be changed</span>}
            </div>
          </div>

          <div className="form-group">
            <label className={`form-label ${isEditing ? '' : 'required'}`}>
              {isEditing ? 'New Password (leave blank to keep unchanged)' : 'Password'}
            </label>
            <input
              type="password"
              required={!isEditing}
              className="form-input"
              placeholder={isEditing ? '••••••••' : 'Minimum 8 characters'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {/* Role Selection */}
          <div className="form-group">
            <label className="form-label required">Assigned Roles</label>
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              {availableRoles.map((role) => (
                <label
                  key={role._id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    fontSize: '0.875rem',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedRoles.includes(role._id)}
                    onChange={() => toggleRole(role._id)}
                  />
                  <span style={{ fontWeight: 600 }}>{role.name}</span>
                  <span style={{ color: '#64748b', fontSize: '0.78rem' }}>({role.description})</span>
                </label>
              ))}
            </div>
          </div>

          {/* Company Assignment */}
          <div className="form-group">
            <label className="form-label">Authorized Companies</label>
            <span className="form-hint" style={{ display: 'block', marginBottom: '0.4rem' }}>
              Select which companies this user is permitted to view and manage:
            </span>
            <div
              style={{
                maxHeight: '160px',
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              {availableCompanies.length === 0 ? (
                <span style={{ fontSize: '0.825rem', color: '#94a3b8' }}>No companies created yet.</span>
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
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedCompanies.includes(c._id)}
                      onChange={() => toggleCompany(c._id)}
                    />
                    <span>{c.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="loading-spinner" /> : isEditing ? 'Save Changes' : 'Create User'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
