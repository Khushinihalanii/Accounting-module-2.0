import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import { companiesApi } from '../api/companies.js';
import { groupsApi } from '../api/groups.js';

export default function CompanyFormModal({ isOpen, onClose, company, onSuccess }) {
  const isEditing = !!company;

  const initialForm = {
    name: '',
    mailingName: '',
    address: '',
    country: 'India',
    state: '',
    city: '',
    pinCode: '',
    phone: '',
    mobile: '',
    fax: '',
    email: '',
    website: '',
    whatsapp: '',
    financialYearFrom: '2026-04-01',
    booksBeginningFrom: '2026-04-01',
    currencyCode: 'INR',
    currencySymbol: '₹',
    group: '',
  };

  const [form, setForm] = useState(initialForm);
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Load groups for selection
      groupsApi.list().then((res) => setGroups(res.groups || [])).catch(() => {});

      if (company) {
        setForm({
          name: company.name || '',
          mailingName: company.mailingName || company.name || '',
          address: company.address || '',
          country: company.country || 'India',
          state: company.state || '',
          city: company.city || '',
          pinCode: company.pinCode || '',
          phone: company.phone || '',
          mobile: company.mobile || '',
          fax: company.fax || '',
          email: company.email || '',
          website: company.website || '',
          whatsapp: company.whatsapp || '',
          financialYearFrom: company.financialYearFrom
            ? new Date(company.financialYearFrom).toISOString().split('T')[0]
            : '2026-04-01',
          booksBeginningFrom: company.booksBeginningFrom
            ? new Date(company.booksBeginningFrom).toISOString().split('T')[0]
            : '2026-04-01',
          currencyCode: company.currencyCode || 'INR',
          currencySymbol: company.currencySymbol || '₹',
          group: company.group?._id || company.group || '',
        });
      } else {
        setForm(initialForm);
      }
      setError('');
    }
  }, [isOpen, company]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const updated = { ...prev, [name]: value };
      // Auto-mirror mailing name if user hasn't diverged it yet
      if (name === 'name' && (!prev.mailingName || prev.mailingName === prev.name)) {
        updated.mailingName = value;
      }
      return updated;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Client-side date check
    if (new Date(form.booksBeginningFrom) < new Date(form.financialYearFrom)) {
      setError('Books beginning date cannot precede the financial year start date.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        ...form,
        group: form.group || null,
      };

      let result;
      if (isEditing) {
        result = await companiesApi.update(company._id, payload);
      } else {
        result = await companiesApi.create(payload);
      }

      onSuccess(result.company);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save company record.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Company — ${company.name}` : 'Create New Company'}
      maxWidth="720px"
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

          {/* Section 1: Company Details */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h4
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: '#2563eb',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '0.35rem',
              }}
            >
              1. Company Identification & Address
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label required">Company Name</label>
                <input
                  type="text"
                  required
                  name="name"
                  className="form-input"
                  placeholder="e.g. FIDS Technologies Pvt Ltd"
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
                  placeholder="Defaults to company name"
                  value={form.mailingName}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Registered Address</label>
              <textarea
                name="address"
                rows="2"
                className="form-textarea"
                placeholder="Building, street, district..."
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
                <label className="form-label">State / Region</label>
                <input
                  type="text"
                  name="state"
                  className="form-input"
                  placeholder="e.g. Maharashtra"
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
                  placeholder="e.g. Mumbai"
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
                  placeholder="e.g. 400001"
                  value={form.pinCode}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Financial & Currency Settings */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h4
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: '#2563eb',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '0.35rem',
              }}
            >
              2. Financial Settings & Currency
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label required">Financial Year From</label>
                <input
                  type="date"
                  required
                  name="financialYearFrom"
                  className="form-input"
                  value={form.financialYearFrom}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label required">Books Beginning From</label>
                <input
                  type="date"
                  required
                  name="booksBeginningFrom"
                  className="form-input"
                  value={form.booksBeginningFrom}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label required">Currency Code</label>
                <input
                  type="text"
                  required
                  name="currencyCode"
                  className="form-input"
                  value={form.currencyCode}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label required">Currency Symbol</label>
                <input
                  type="text"
                  required
                  name="currencySymbol"
                  className="form-input"
                  value={form.currencySymbol}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          {/* Section 3: Contact Details & Group */}
          <div>
            <h4
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: '#2563eb',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '0.35rem',
              }}
            >
              3. Contact Information & Organization
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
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
                <label className="form-label">Mobile</label>
                <input
                  type="text"
                  name="mobile"
                  className="form-input"
                  placeholder="+91..."
                  value={form.mobile}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email</label>
                <input
                  type="email"
                  name="email"
                  className="form-input"
                  placeholder="info@company.com"
                  value={form.email}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Website</label>
                <input
                  type="text"
                  name="website"
                  className="form-input"
                  placeholder="https://..."
                  value={form.website}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">WhatsApp Number</label>
                <input
                  type="text"
                  name="whatsapp"
                  className="form-input"
                  placeholder="+91..."
                  value={form.whatsapp}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Group Company</label>
                <select
                  name="group"
                  className="form-select"
                  value={form.group}
                  onChange={handleChange}
                >
                  <option value="">(None - Independent)</option>
                  {groups.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setForm(initialForm)}
            disabled={loading}
          >
            Reset Form
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="loading-spinner" /> : isEditing ? 'Save Changes' : 'Create Company'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
