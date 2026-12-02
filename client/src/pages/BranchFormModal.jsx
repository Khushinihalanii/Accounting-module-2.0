import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import AutoCodeField from '../components/common/AutoCodeField.jsx';
import { branchesApi } from '../api/branches.js';
import { GST_STATE_MAP, normalizeIndianState } from '../utils/gstUtils.js';
import { INDIAN_STATES } from '../data/indiaLocations.js';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

const GST_REGISTRATION_TYPES = [
  { value: 'Unregistered', label: 'Unregistered (Not registered under GST)' },
  { value: 'Regular', label: 'Regular (Taxable Person)' },
  { value: 'Composition', label: 'Composition Scheme' },
  { value: 'Consumer', label: 'Consumer / End User' },
  { value: 'SEZ', label: 'Special Economic Zone (SEZ)' },
];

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
    gstRegistrationType: 'Unregistered',
    gstin: '',
    stateCode: '',
    pan: '',
    gstRegistrationDate: '',
  };

  const [form, setForm] = useState(initialForm);
  const [codeLoading, setCodeLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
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
          gstRegistrationType: branch.gstRegistrationType || 'Unregistered',
          gstin: branch.gstin || '',
          stateCode: branch.stateCode || '',
          pan: branch.pan || '',
          gstRegistrationDate: branch.gstRegistrationDate
            ? new Date(branch.gstRegistrationDate).toISOString().slice(0, 10)
            : '',
        });
        setCodeLoading(false);
      } else {
        setForm(initialForm);
      }
      setError('');
      setFieldErrors({});
    }
  }, [isOpen, branch]);

  // Fetch auto-generated Branch Code preview when creating a new branch or updating its name
  useEffect(() => {
    if (!isOpen || isEditing || !companyId) return;
    let active = true;
    const trimmedName = form.name.trim();
    const timer = setTimeout(() => {
      setCodeLoading(true);
      branchesApi
        .getNextCode(companyId, trimmedName)
        .then((res) => {
          if (active && res?.nextCode) {
            setForm((prev) => ({ ...prev, code: res.nextCode }));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCodeLoading(false);
        });
    }, trimmedName ? 200 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, isEditing, companyId, form.name]);

  // Synchronize state and stateCode
  const handleStateChange = (selectedState) => {
    const norm = normalizeIndianState(selectedState);
    setForm((prev) => {
      const next = { ...prev, state: selectedState };
      // If no GSTIN is set or GSTIN is partial, update stateCode from state
      if (!prev.gstin && norm.code) {
        next.stateCode = norm.code;
      }
      return next;
    });

    // Validate consistency if GSTIN is present
    if (form.gstin && form.gstin.length >= 2) {
      const gstinState = form.gstin.slice(0, 2);
      if (norm.code && norm.code !== gstinState) {
        setFieldErrors((prev) => ({
          ...prev,
          state: `State code for ${norm.name} (${norm.code}) does not match GSTIN prefix (${gstinState}).`,
        }));
      } else {
        setFieldErrors((prev) => ({ ...prev, state: undefined }));
      }
    }
  };

  // Synchronize GSTIN with stateCode, state, and PAN
  const handleGstinChange = (value) => {
    const upper = value.trim().toUpperCase();
    const errors = { ...fieldErrors };

    let derivedStateCode = form.stateCode;
    let derivedPan = form.pan;
    let derivedState = form.state;

    if (upper.length >= 2) {
      const prefix = upper.slice(0, 2);
      if (/^\d{2}$/.test(prefix)) {
        derivedStateCode = prefix;
        const matchedState = GST_STATE_MAP.find((s) => s.code === prefix);
        if (matchedState && !form.state) {
          derivedState = matchedState.name;
        }
        // Verify against existing state if present
        if (form.state) {
          const norm = normalizeIndianState(form.state);
          if (norm.code && norm.code !== prefix) {
            errors.gstin = `GSTIN state code (${prefix}) does not match selected state '${form.state}' (${norm.code}).`;
          } else {
            delete errors.gstin;
          }
        } else {
          delete errors.gstin;
        }
      }
    }

    if (upper.length >= 12) {
      derivedPan = upper.slice(2, 12);
      delete errors.pan;
    }

    if (upper.length === 15) {
      if (!GSTIN_REGEX.test(upper)) {
        errors.gstin = 'Invalid GSTIN format (e.g. 23AAAAA0000A1Z5).';
      } else {
        delete errors.gstin;
      }
    } else if (upper.length > 0 && upper.length < 15) {
      // In progress
    } else if (upper.length === 0) {
      delete errors.gstin;
    }

    setFieldErrors(errors);
    setForm((prev) => ({
      ...prev,
      gstin: upper,
      stateCode: derivedStateCode,
      pan: derivedPan,
      state: derivedState,
      gstRegistrationType: upper.length > 0 && prev.gstRegistrationType === 'Unregistered'
        ? 'Regular'
        : prev.gstRegistrationType,
    }));
  };

  const handlePanChange = (value) => {
    const upper = value.trim().toUpperCase();
    const errors = { ...fieldErrors };

    if (upper.length === 10) {
      if (!PAN_REGEX.test(upper)) {
        errors.pan = 'Invalid PAN format. 10 alphanumeric characters required (e.g. ABCDE1234F).';
      } else if (form.gstin && form.gstin.length >= 12 && form.gstin.slice(2, 12) !== upper) {
        errors.pan = `PAN does not match the PAN in GSTIN (${form.gstin.slice(2, 12)}).`;
      } else {
        delete errors.pan;
      }
    } else if (upper.length > 0 && upper.length !== 10) {
      // In progress or invalid length
    } else {
      delete errors.pan;
    }

    setFieldErrors(errors);
    setForm((prev) => ({ ...prev, pan: upper }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'code') {
      setForm((prev) => ({ ...prev, code: value.toUpperCase() }));
    } else if (name === 'state') {
      handleStateChange(value);
    } else if (name === 'gstin') {
      handleGstinChange(value);
    } else if (name === 'pan') {
      handlePanChange(value);
    } else if (name === 'gstRegistrationType') {
      setForm((prev) => {
        const next = { ...prev, gstRegistrationType: value };
        if (value === 'Unregistered' && !isEditing) {
          // Keep optional
        }
        return next;
      });
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Branch name is required.';

    if (form.gstin) {
      if (!GSTIN_REGEX.test(form.gstin)) {
        errors.gstin = 'Invalid GSTIN format (15 characters alphanumeric, e.g. 23AAAAA0000A1Z5).';
      }
      const gstinState = form.gstin.slice(0, 2);
      if (form.state) {
        const norm = normalizeIndianState(form.state);
        if (norm.code && norm.code !== gstinState) {
          errors.gstin = `GSTIN state code (${gstinState}) does not match branch state '${form.state}' (${norm.code}).`;
        }
      }
    }

    if (form.pan && !PAN_REGEX.test(form.pan)) {
      errors.pan = 'Invalid PAN format (e.g. ABCDE1234F).';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      const { code: _omitCode, ...restForm } = form;
      const payload = {
        ...restForm,
        gstRegistrationDate: form.gstRegistrationDate ? form.gstRegistrationDate : null,
        ...(isEditing ? {} : { autoGenerateCode: true }),
      };

      if (isEditing) {
        await branchesApi.update(branch._id, payload);
      } else {
        await branchesApi.createForCompany(companyId, payload);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save branch profile.');
    } finally {
      setLoading(false);
    }
  };

  const isGstRegistered = form.gstRegistrationType !== 'Unregistered';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Branch — ${branch.name}` : 'Create New Branch'}
      maxWidth="720px"
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto', paddingRight: '0.4rem' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.75rem 1rem',
                borderRadius: '6px',
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
            >
              <strong>Error: </strong> {error}
            </div>
          )}

          {/* SECTION 1: BASIC DETAILS */}
          <div
            style={{
              marginBottom: '1.25rem',
              paddingBottom: '1rem',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.75rem',
                fontSize: '0.9rem',
                fontWeight: 700,
                color: '#1e293b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              <span>1. Basic Details</span>
            </div>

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
                {fieldErrors.name && (
                  <span style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem', display: 'block' }}>
                    {fieldErrors.name}
                  </span>
                )}
              </div>

              <AutoCodeField
                label="Branch Code"
                value={form.code}
                loading={codeLoading}
                isEditing={isEditing}
                required={!isEditing}
                hint={
                  isEditing
                    ? 'Permanently locked; editing branch name will not regenerate code.'
                    : 'Auto-generated from branch name (e.g. JAM-001)'
                }
              />
            </div>

            <div className="form-group" style={{ marginTop: '0.5rem' }}>
              <label className="form-label">Physical Address</label>
              <textarea
                name="address"
                rows="2"
                className="form-textarea"
                placeholder="Plot/Door No, Street, Industrial Area..."
                value={form.address}
                onChange={handleChange}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.5fr 1fr 1fr', gap: '0.75rem', marginTop: '0.5rem' }}>
              <div className="form-group">
                <label className="form-label">City</label>
                <input
                  type="text"
                  name="city"
                  className="form-input"
                  placeholder="e.g. Indore"
                  value={form.city}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label">State</label>
                  {form.stateCode && (
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        color: '#2563eb',
                        backgroundColor: '#eff6ff',
                        padding: '0.1rem 0.35rem',
                        borderRadius: '3px',
                      }}
                    >
                      Code: {form.stateCode}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  name="state"
                  list="states-list"
                  className="form-input"
                  placeholder="e.g. Madhya Pradesh"
                  value={form.state}
                  onChange={handleChange}
                />
                <datalist id="states-list">
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st} />
                  ))}
                </datalist>
                {fieldErrors.state && (
                  <span style={{ color: '#dc2626', fontSize: '0.72rem', marginTop: '0.2rem', display: 'block' }}>
                    {fieldErrors.state}
                  </span>
                )}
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
                  placeholder="452001"
                  value={form.pinCode}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: CONTACT DETAILS */}
          <div
            style={{
              marginBottom: '1.25rem',
              paddingBottom: '1rem',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.75rem',
                fontSize: '0.9rem',
                fontWeight: 700,
                color: '#1e293b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              <span>2. Contact Details</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label">Phone / Mobile</label>
                <input
                  type="text"
                  name="phone"
                  className="form-input"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Official Email</label>
                <input
                  type="email"
                  name="email"
                  className="form-input"
                  placeholder="indore.branch@company.com"
                  value={form.email}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          {/* SECTION 3: STATUTORY & GST DETAILS */}
          <div style={{ marginBottom: '0.5rem' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.75rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <span>3. Statutory & GST Details</span>
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Optional for unregistered branches
              </span>
            </div>

            <div className="form-group" style={{ marginBottom: '0.85rem' }}>
              <label className="form-label">GST Registration Type</label>
              <select
                name="gstRegistrationType"
                className="form-select"
                value={form.gstRegistrationType}
                onChange={handleChange}
              >
                {GST_REGISTRATION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Conditionally visible or styled GST Details */}
            {isGstRegistered ? (
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  padding: '0.85rem',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.85rem' }}>
                  <div className="form-group">
                    <label className="form-label">
                      GSTIN (Goods and Services Tax Identification Number)
                    </label>
                    <input
                      type="text"
                      name="gstin"
                      className="form-input"
                      placeholder="e.g. 23AAAAA0000A1Z5"
                      maxLength={15}
                      value={form.gstin}
                      onChange={handleChange}
                      style={{
                        fontFamily: 'monospace',
                        fontWeight: 600,
                        letterSpacing: '0.05em',
                      }}
                    />
                    {fieldErrors.gstin ? (
                      <span style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem', display: 'block' }}>
                        {fieldErrors.gstin}
                      </span>
                    ) : form.gstin && GSTIN_REGEX.test(form.gstin) ? (
                      <span style={{ color: '#16a34a', fontSize: '0.75rem', marginTop: '0.2rem', display: 'block' }}>
                        ✓ Valid 15-character GSTIN format
                      </span>
                    ) : (
                      <span className="form-hint">
                        Format: 2-digit State Code + 10-char PAN + 1-char Entity + 'Z' + 1 Checksum
                      </span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">GST State Code</label>
                    <input
                      type="text"
                      name="stateCode"
                      className="form-input"
                      placeholder="e.g. 23"
                      maxLength={2}
                      value={form.stateCode}
                      onChange={handleChange}
                      style={{ fontFamily: 'monospace', fontWeight: 600 }}
                    />
                    <span className="form-hint">e.g. MP: 23, KA: 29, MH: 27</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginTop: '0.65rem' }}>
                  <div className="form-group">
                    <label className="form-label">Permanent Account Number (PAN)</label>
                    <input
                      type="text"
                      name="pan"
                      className="form-input"
                      placeholder="e.g. AAAAA0000A"
                      maxLength={10}
                      value={form.pan}
                      onChange={handleChange}
                      style={{ fontFamily: 'monospace', fontWeight: 600 }}
                    />
                    {fieldErrors.pan ? (
                      <span style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem', display: 'block' }}>
                        {fieldErrors.pan}
                      </span>
                    ) : (
                      <span className="form-hint">10-character alphanumeric PAN</span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">GST Registration Date</label>
                    <input
                      type="date"
                      name="gstRegistrationDate"
                      className="form-input"
                      value={form.gstRegistrationDate}
                      onChange={handleChange}
                    />
                    <span className="form-hint">Date of registration under GST Council</span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '6px',
                  padding: '0.85rem',
                  color: '#64748b',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ marginBottom: '0.4rem', fontWeight: 500, color: '#475569' }}>
                  Branch is currently marked as <strong>Unregistered</strong> under GST.
                </div>
                <div>
                  No GSTIN or statutory tax registration is required for this branch. If this branch subsequently obtains a GST registration or belongs to a composition scheme, select <em>Regular</em> or <em>Composition</em> above to enter GSTIN and state details.
                </div>
              </div>
            )}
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
