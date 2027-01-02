import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import { groupsApi } from '../api/groups.js';
import { companiesApi } from '../api/companies.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../components/common/StepperForm.jsx';

const GROUP_STEPS = [
  { id: 'details', title: 'Group Details', subtitle: 'Name and address' },
  { id: 'members', title: 'Member Companies', subtitle: 'Companies in this group' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function GroupFormModal({ isOpen, onClose, group, onSuccess }) {
  const isEditing = !!group;

  const initialForm = {
    name: '',
    mailingName: '',
    address: '',
    country: 'India',
    state: '',
    city: '',
    pinCode: '',
    phone: '',
    email: '',
    description: '',
  };

  const [form, setForm] = useState(initialForm);
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [availableCompanies, setAvailableCompanies] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    if (isOpen) {
      companiesApi
        .list({ limit: 100 })
        .then((res) => {
          setAvailableCompanies(res.companies || []);
        })
        .catch(() => {});

      if (group) {
        setForm({
          name: group.name || '',
          mailingName: group.mailingName || group.name || '',
          address: group.address || '',
          country: group.country || 'India',
          state: group.state || '',
          city: group.city || '',
          pinCode: group.pinCode || '',
          phone: group.phone || '',
          email: group.email || '',
          description: group.description || '',
        });
        setSelectedMembers((group.members || []).map((m) => m._id || m));
      } else {
        setForm(initialForm);
        setSelectedMembers([]);
      }
      setShowConfirm(false);
      setError('');
    }
  }, [isOpen, group]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === 'name' && (!prev.mailingName || prev.mailingName === prev.name)) {
        updated.mailingName = value;
      }
      return updated;
    });
  };

  const toggleMember = (companyId) => {
    setSelectedMembers((prev) =>
      prev.includes(companyId) ? prev.filter((id) => id !== companyId) : [...prev, companyId]
    );
  };

  const handleInitialSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Group name is required.');
      return;
    }
    setError('');
    setShowConfirm(true);
  };

  const handleFinalSave = async () => {
    setLoading(true);
    setError('');

    try {
      const payload = {
        ...form,
        members: selectedMembers,
      };

      if (isEditing) {
        await groupsApi.update(group._id, payload);
      } else {
        await groupsApi.create(payload);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save group company.');
      setShowConfirm(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Group Company Alteration — ${group.name}` : 'Group Company Creation'}
      maxWidth="700px"
    >
      <StepperForm steps={GROUP_STEPS} getErrors={() => (form.name.trim() ? {} : { name: 'Group name is required.' })} onSubmit={handleInitialSubmit}>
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

          <FormStep id="details">
          {/* Identification Details */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h4
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: '#15803d',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '0.35rem',
              }}
            >
              Group Company Details
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label required">Name</label>
                <input
                  type="text"
                  required
                  name="name"
                  className="form-input"
                  placeholder="e.g. National Enterprises Northeast"
                  value={form.name}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Mailing Name</label>
                <input
                  type="text"
                  name="mailingName"
                  className="form-input"
                  placeholder="Defaults to Group Name"
                  value={form.mailingName}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Address</label>
              <textarea
                name="address"
                rows="2"
                className="form-textarea"
                placeholder="214, Talukdar Path, Lankeswar, Guwahati..."
                value={form.address}
                onChange={handleChange}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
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
                <label className="form-label">State</label>
                <input
                  type="text"
                  name="state"
                  className="form-input"
                  placeholder="e.g. Assam"
                  value={form.state}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">City</label>
                <input
                  type="text"
                  name="city"
                  className="form-input"
                  placeholder="e.g. Guwahati"
                  value={form.city}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">PIN / Postal Code</label>
                <input
                  type="text"
                  name="pinCode"
                  className="form-input"
                  placeholder="e.g. 781014"
                  value={form.pinCode}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label">Phone / Mobile</label>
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
                  placeholder="group@enterprises.com"
                  value={form.email}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="members">
          {/* Member Companies Selection */}
          <div data-review-checked>
            <h4
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: '#15803d',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.5rem',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '0.35rem',
              }}
            >
              Member Companies
            </h4>
            <p style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '0.65rem' }}>
              Select which individual companies belong to this umbrella group:
            </p>

            <div
              style={{
                maxHeight: '300px',
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                backgroundColor: '#f8fafc',
              }}
            >
              {availableCompanies.length === 0 ? (
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic', padding: '0.5rem' }}>
                  No companies available yet. Create individual companies first or attach them later.
                </span>
              ) : (
                availableCompanies.map((c) => {
                  const isChecked = selectedMembers.includes(c._id);
                  const isOtherGroup = c.group && c.group._id !== group?._id && c.group !== group?._id;

                  return (
                    <label
                      key={c._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.4rem 0.65rem',
                        borderRadius: '4px',
                        backgroundColor: isChecked ? '#eff6ff' : '#ffffff',
                        border: `1px solid ${isChecked ? '#93c5fd' : '#e2e8f0'}`,
                        cursor: 'pointer',
                        fontSize: '0.875rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleMember(c._id)}
                        />
                        <span style={{ fontWeight: isChecked ? 600 : 500, color: '#0f172a' }}>
                          {c.name}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {c.city ? `${c.city}, ` : ''}{c.state || c.country}
                        {isOtherGroup && (
                          <span style={{ color: '#d97706', marginLeft: '0.5rem' }}>
                            (currently in {c.group.name || 'another group'})
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div className="modal-footer" style={{ position: 'relative' }}>
          {/* Confirmation Accept Dialog Box */}
          {showConfirm && (
            <div
              role="alertdialog"
              aria-label="Accept ?"
              style={{
                position: 'absolute',
                right: '1.5rem',
                bottom: '4.5rem',
                backgroundColor: '#ffffff',
                border: '2px solid #0f172a',
                borderRadius: '8px',
                boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                padding: '1rem 1.5rem',
                textAlign: 'center',
                zIndex: 20,
                minWidth: '180px',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '1rem', color: '#0f172a', marginBottom: '0.75rem' }}>
                Accept ?
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '0.35rem 0.85rem', backgroundColor: '#15803d' }}
                  onClick={handleFinalSave}
                  disabled={loading}
                >
                  {loading ? <span className="loading-spinner" /> : 'Yes'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.35rem 0.85rem' }}
                  onClick={() => setShowConfirm(false)}
                >
                  No
                </button>
              </div>
            </div>
          )}

          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <StepperActions disabled={loading || showConfirm}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {isEditing ? 'Save Changes' : 'Accept & Create Group'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
