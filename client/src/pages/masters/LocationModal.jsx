import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { locationsApi } from '../../api/locations.js';
import { GST_STATE_MAP } from '../../utils/gstUtils.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { MapPin, Building, AlertCircle } from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const LOCATION_STEPS = [
  { id: 'basic', title: 'Basic Details', subtitle: 'Name, type and branch' },
  { id: 'address', title: 'Address', subtitle: 'Place and state' },
  { id: 'contact', title: 'Contact & GSTIN', subtitle: 'Person, phone, notes' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const LOCATION_TYPES = ['Warehouse', 'Factory', 'Branch Office', 'Head Office', 'Depot', 'Retail Store', 'Other'];

export default function LocationModal({
  isOpen,
  onClose,
  companyId,
  branches = [],
  location = null,
  onSuccess,
}) {
  const isEditing = Boolean(location?._id);

  const [formData, setFormData] = useState({
    locationCode: '',
    locationName: '',
    locationType: 'Warehouse',
    address: '',
    city: '',
    district: '',
    state: '',
    pincode: '',
    contactPerson: '',
    mobile: '',
    email: '',
    gstin: '',
    branchId: '',
    status: 'Active',
    description: '',
  });

  const [suggestedCode, setSuggestedCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Location Validation');

  useEffect(() => {
    if (location) {
      setFormData({
        locationCode: location.locationCode || '',
        locationName: location.locationName || '',
        locationType: location.locationType || 'Warehouse',
        address: location.address || '',
        city: location.city || '',
        district: location.district || '',
        state: location.state || '',
        pincode: location.pincode || '',
        contactPerson: location.contactPerson || '',
        mobile: location.mobile || '',
        email: location.email || '',
        gstin: location.gstin || '',
        branchId: location.branchId?._id || location.branchId || '',
        status: location.status || 'Active',
        description: location.description || '',
      });
    } else if (isOpen && companyId) {
      locationsApi.getNextCode(companyId)
        .then((res) => {
          if (res?.nextCode) {
            setSuggestedCode(res.nextCode);
            setFormData((prev) => ({ ...prev, locationCode: prev.locationCode || res.nextCode }));
          }
        })
        .catch((err) => console.warn('Could not allocate next location code:', err));
    }
  }, [location, isOpen, companyId]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.locationName.trim()) {
      setError('Location name is required.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        locationCode: !isEditing && formData.locationCode === suggestedCode ? '' : formData.locationCode,
        branchId: formData.branchId || null,
      };

      const saved = isEditing
        ? await locationsApi.update(companyId, location._id, payload)
        : await locationsApi.create(companyId, payload);
      onSuccess(saved);
    } catch (err) {
      setError(err?.message || 'Network error saving location.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Location: ${location.locationCode}` : 'Create Location'}
      maxWidth="700px"
    >
      <StepperForm steps={LOCATION_STEPS} getErrors={() => (formData.locationName.trim() ? {} : { locationName: 'Location name is required.' })} onSubmit={handleSubmit}>
        <div className="modal-body">
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              borderRadius: 8,
              marginBottom: '1rem',
              fontSize: '0.875rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <FormStep id="basic">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Location Code
            </label>
            <input
              type="text"
              name="locationCode"
              value={formData.locationCode}
              onChange={handleChange}
              readOnly={isEditing}
              placeholder="e.g. LOC-0001"
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: isEditing ? '#f8fafc' : '#fff',
                fontFamily: 'monospace',
                fontWeight: 600,
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Location Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              name="locationName"
              value={formData.locationName}
              onChange={handleChange}
              placeholder="e.g. Central Warehouse, Plant 1 - Pithampur, South Hub"
              required
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Location Type
            </label>
            <select
              name="locationType"
              value={formData.locationType}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              {LOCATION_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Associated Branch
            </label>
            <select
              name="branchId"
              value={formData.branchId}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="">General / All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Status
            </label>
            <select
              name="status"
              value={formData.status}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>
        </FormStep>

        <FormStep id="address">
        {/* Address & Jurisdiction */}
        <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <MapPin size={15} color="#2563eb" />
            <span>Physical Address & Tax Jurisdiction</span>
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
              Street Address
            </label>
            <input
              type="text"
              name="address"
              value={formData.address}
              onChange={handleChange}
              placeholder="Plot No, Industrial Area, Landmark..."
              style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                City
              </label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g. Indore"
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                District
              </label>
              <input
                type="text"
                name="district"
                value={formData.district}
                onChange={handleChange}
                placeholder="e.g. Dhar"
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                State
              </label>
              <select
                name="state"
                value={formData.state}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
              >
                <option value="">Select State</option>
                {GST_STATE_MAP.map((st) => (
                  <option key={st.code} value={st.name}>{st.name} ({st.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                PIN Code
              </label>
              <input
                type="text"
                name="pincode"
                maxLength="6"
                value={formData.pincode}
                onChange={handleChange}
                placeholder="454774"
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
          </div>
        </div>
        </FormStep>

        <FormStep id="contact">
        {/* Contact & GSTIN */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Contact Person
            </label>
            <input
              type="text"
              name="contactPerson"
              value={formData.contactPerson}
              onChange={handleChange}
              placeholder="Site / Warehouse Manager"
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Mobile Number
            </label>
            <input
              type="text"
              name="mobile"
              value={formData.mobile}
              onChange={handleChange}
              placeholder="9876543210"
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              GSTIN (if separate)
            </label>
            <input
              type="text"
              name="gstin"
              maxLength="15"
              value={formData.gstin}
              onChange={handleChange}
              placeholder="23AAAAA0000A1Z5"
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', textTransform: 'uppercase' }}
            />
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
            Description / Operational Remarks
          </label>
          <textarea
            name="description"
            rows="2"
            value={formData.description}
            onChange={handleChange}
            placeholder="Operational capacity, dispatch notes, storage facility notes..."
            style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
          />
        </div>
        </FormStep>

        <FormStep id="review">
          <FormReview />
        </FormStep>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="btn btn-secondary"
          >
            Cancel
          </button>
          <StepperActions disabled={loading}>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
            >
              {loading ? 'Saving...' : isEditing ? 'Update Location' : 'Save Location'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
