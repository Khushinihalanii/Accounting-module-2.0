import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import { branchesApi } from '../api/branches.js';

export default function BranchFormModal({ isOpen, onClose, companyId, branch, onSuccess }) {
  const isEditing = !!branch;

  const initialForm = {
    name: '',
    code: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    pinCode: '',
    phone: '',
    email: '',
  };

  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (branch) {
        setForm({
          name: branch.name || '',
          code: branch.code || '',
          address: branch.address || '',
          city: branch.city || '',
          state: branch.state || '',
          country: branch.country || 'India',
          pinCode: branch.pinCode || '',
          phone: branch.phone || '',
          email: branch.email || '',
        });
      } else {
        setForm(initialForm);
      }
      setError('');
    }
  }, [isOpen, branch]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: name === 'code' ? value.toUpperCase() : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEditing) {
        await branchesApi.update(branch._id, form);
      } else {
        await branchesApi.createForCompany(companyId, form);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save branch.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Branch — ${branch.name}` : 'Create New Branch'}
      maxWidth="620px"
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

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label required">Branch Name</label>
              <input
                type="text"
                required
                name="name"
                className="form-input"
                placeholder="e.g. Bangalore Tech Park Branch"
                value={form.name}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label required">Branch Code</label>
              <input
                type="text"
                required
                name="code"
                className="form-input"
                placeholder="e.g. BLR01"
                value={form.code}
                onChange={handleChange}
              />
              <span className="form-hint">Unique within company</span>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Branch Address</label>
            <textarea
              name="address"
              rows="2"
              className="form-textarea"
              placeholder="Physical branch address..."
              value={form.address}
              onChange={handleChange}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">City</label>
              <input
                type="text"
                name="city"
                className="form-input"
                value={form.city}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">State</label>
              <input
                type="text"
                name="state"
                className="form-input"
                value={form.state}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Country</label>
              <input
                type="text"
                name="country"
                className="form-input"
                value={form.country}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">PIN Code</label>
              <input
                type="text"
                name="pinCode"
                className="form-input"
                value={form.pinCode}
                onChange={handleChange}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input
                type="text"
                name="phone"
                className="form-input"
                placeholder="+91..."
                value={form.phone}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                name="email"
                className="form-input"
                placeholder="branch@company.com"
                value={form.email}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="loading-spinner" /> : isEditing ? 'Save Changes' : 'Create Branch'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
