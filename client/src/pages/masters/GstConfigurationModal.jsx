import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { gstConfigurationsApi } from '../../api/gstConfigurations.js';
import { listLedgers } from '../../api/ledgers.js';
import { BadgePercent, Layers, AlertCircle, Calendar } from 'lucide-react';

const COMMON_SLABS = [
  { label: '0% (Nil / Exempt)', rate: 0 },
  { label: '5% (Concessional)', rate: 5 },
  { label: '12% (Standard 1)', rate: 12 },
  { label: '18% (Standard 2)', rate: 18 },
  { label: '28% (Luxury / De-merit)', rate: 28 },
];

export default function GstConfigurationModal({
  isOpen,
  onClose,
  companyId,
  config = null,
  onSuccess,
}) {
  const isEditing = Boolean(config?._id);

  const [formData, setFormData] = useState({
    taxCode: '',
    taxName: '',
    taxType: 'GST',
    gstRate: 18,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    cessRate: 0,
    applicableFor: 'Both',
    hsnSacCode: '',
    isRcmApplicable: false,
    outputCgstLedgerId: '',
    outputSgstLedgerId: '',
    outputIgstLedgerId: '',
    inputCgstLedgerId: '',
    inputSgstLedgerId: '',
    inputIgstLedgerId: '',
    effectiveDate: new Date().toISOString().slice(0, 10),
    status: 'Active',
    description: '',
  });

  const [ledgers, setLedgers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Fetch Ledgers for Statutory Mapping
  useEffect(() => {
    if (!companyId) return;
    listLedgers(companyId, { limit: 500 })
      .then((res) => {
        const list = res?.data || res || [];
        setLedgers(Array.isArray(list) ? list : []);
      })
      .catch((err) => console.warn('Could not load ledgers:', err));
  }, [companyId]);

  useEffect(() => {
    if (config) {
      setFormData({
        taxCode: config.taxCode || '',
        taxName: config.taxName || '',
        taxType: config.taxType || 'GST',
        gstRate: config.gstRate ?? 18,
        cgstRate: config.cgstRate ?? 9,
        sgstRate: config.sgstRate ?? 9,
        igstRate: config.igstRate ?? 18,
        cessRate: config.cessRate ?? 0,
        applicableFor: config.applicableFor || 'Both',
        hsnSacCode: config.hsnSacCode || '',
        isRcmApplicable: Boolean(config.isRcmApplicable),
        outputCgstLedgerId: config.outputCgstLedgerId?._id || config.outputCgstLedgerId || '',
        outputSgstLedgerId: config.outputSgstLedgerId?._id || config.outputSgstLedgerId || '',
        outputIgstLedgerId: config.outputIgstLedgerId?._id || config.outputIgstLedgerId || '',
        inputCgstLedgerId: config.inputCgstLedgerId?._id || config.inputCgstLedgerId || '',
        inputSgstLedgerId: config.inputSgstLedgerId?._id || config.inputSgstLedgerId || '',
        inputIgstLedgerId: config.inputIgstLedgerId?._id || config.inputIgstLedgerId || '',
        effectiveDate: config.effectiveDate
          ? new Date(config.effectiveDate).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        status: config.status || 'Active',
        description: config.description || '',
      });
    } else if (isOpen && companyId) {
      gstConfigurationsApi.getNextCode(companyId)
        .then((res) => {
          if (res?.success && res.data?.nextCode) {
            setFormData((prev) => ({ ...prev, taxCode: res.data.nextCode }));
          }
        })
        .catch((err) => console.warn('Could not allocate next tax code:', err));
    }
  }, [config, isOpen, companyId]);

  const handleRateChange = (rateVal) => {
    const rate = Number(rateVal) || 0;
    setFormData((prev) => ({
      ...prev,
      gstRate: rate,
      cgstRate: rate / 2,
      sgstRate: rate / 2,
      igstRate: rate,
      taxName: prev.taxName && !prev.taxName.startsWith('GST ') ? prev.taxName : `GST ${rate}%`,
    }));
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.taxName.trim()) {
      setError('Tax name is required.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        gstRate: Number(formData.gstRate) || 0,
        cgstRate: Number(formData.cgstRate) || 0,
        sgstRate: Number(formData.sgstRate) || 0,
        igstRate: Number(formData.igstRate) || 0,
        cessRate: Number(formData.cessRate) || 0,
        outputCgstLedgerId: formData.outputCgstLedgerId || null,
        outputSgstLedgerId: formData.outputSgstLedgerId || null,
        outputIgstLedgerId: formData.outputIgstLedgerId || null,
        inputCgstLedgerId: formData.inputCgstLedgerId || null,
        inputSgstLedgerId: formData.inputSgstLedgerId || null,
        inputIgstLedgerId: formData.inputIgstLedgerId || null,
      };

      let res;
      if (isEditing) {
        res = await gstConfigurationsApi.update(companyId, config._id, payload);
      } else {
        res = await gstConfigurationsApi.create(companyId, payload);
      }

      if (res?.success) {
        onSuccess(res.data);
      } else {
        setError(res?.error?.message || 'Failed to save GST configuration.');
      }
    } catch (err) {
      setError(err?.message || 'Network error saving GST configuration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit GST Configuration: ${config.taxCode}` : 'Create GST / Tax Configuration'}
      maxWidth="720px"
    >
      <form onSubmit={handleSubmit} style={{ padding: '0.5rem 0' }}>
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

        {/* Quick Slabs Selector */}
        {!isEditing && (
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: 6 }}>
              Quick Select Standard GST Slabs:
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {COMMON_SLABS.map((slab) => (
                <button
                  key={slab.rate}
                  type="button"
                  onClick={() => handleRateChange(slab.rate)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: 6,
                    border: formData.gstRate === slab.rate ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    backgroundColor: formData.gstRate === slab.rate ? '#eff6ff' : '#fff',
                    color: formData.gstRate === slab.rate ? '#2563eb' : '#475569',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {slab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Config Code
            </label>
            <input
              type="text"
              name="taxCode"
              value={formData.taxCode}
              onChange={handleChange}
              readOnly={isEditing}
              placeholder="e.g. GST-0001"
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
              Tax Configuration Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              name="taxName"
              value={formData.taxName}
              onChange={handleChange}
              placeholder="e.g. GST 18%, GST 12%, GST 5% Goods, GST 28% Luxury"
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

        {/* Rates Breakdown */}
        <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <BadgePercent size={15} color="#2563eb" />
            <span>Statutory Tax Breakdown (% Slabs)</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: 3 }}>
                GST Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="gstRate"
                value={formData.gstRate}
                onChange={(e) => handleRateChange(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #94a3b8', fontWeight: 700 }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                CGST (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="cgstRate"
                value={formData.cgstRate}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                SGST (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="sgstRate"
                value={formData.sgstRate}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                IGST (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="igstRate"
                value={formData.igstRate}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Cess (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="cessRate"
                value={formData.cessRate}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
          </div>
        </div>

        {/* Applicability & HSN */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Applicable Territory
            </label>
            <select
              name="applicableFor"
              value={formData.applicableFor}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="Both">Both (Intrastate & Interstate)</option>
              <option value="Intrastate">Intrastate Only (CGST+SGST)</option>
              <option value="Interstate">Interstate Only (IGST)</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              HSN / SAC Code
            </label>
            <input
              type="text"
              name="hsnSacCode"
              value={formData.hsnSacCode}
              onChange={handleChange}
              placeholder="e.g. 998311, 8708"
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Effective Date
            </label>
            <input
              type="date"
              name="effectiveDate"
              value={formData.effectiveDate}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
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

        {/* Reverse Charge (RCM) */}
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem', color: '#1e293b' }}>
            <input
              type="checkbox"
              name="isRcmApplicable"
              checked={formData.isRcmApplicable}
              onChange={handleChange}
              style={{ width: 16, height: 16 }}
            />
            <span>Reverse Charge Mechanism (RCM) Applicable by Default</span>
          </label>
        </div>

        {/* Accounting Ledger Mappings (Output & Input ITC) */}
        <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Layers size={15} color="#2563eb" />
            <span>Accounting Ledger Mappings (Duties & Taxes)</span>
          </div>

          {/* Output GST Ledgers */}
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2563eb', marginBottom: '0.35rem' }}>Output Tax Ledgers (Sales / Payable)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Output CGST</label>
              <select
                name="outputCgstLedgerId"
                value={formData.outputCgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Output SGST</label>
              <select
                name="outputSgstLedgerId"
                value={formData.outputSgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Output IGST</label>
              <select
                name="outputIgstLedgerId"
                value={formData.outputIgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
          </div>

          {/* Input ITC Ledgers */}
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#16a34a', marginBottom: '0.35rem' }}>Input Tax Credit (ITC) Ledgers (Purchase)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Input CGST</label>
              <select
                name="inputCgstLedgerId"
                value={formData.inputCgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Input SGST</label>
              <select
                name="inputSgstLedgerId"
                value={formData.inputSgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: 2 }}>Input IGST</label>
              <select
                name="inputIgstLedgerId"
                value={formData.inputIgstLedgerId}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8125rem' }}
              >
                <option value="">Select Ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name} ({l.code || 'LED'})</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
            Description
          </label>
          <textarea
            name="description"
            rows="2"
            value={formData.description}
            onChange={handleChange}
            placeholder="Statutory notes, circular reference, exemption rules..."
            style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              backgroundColor: '#fff',
              color: '#475569',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '0.5rem 1.25rem',
              borderRadius: 6,
              border: 'none',
              backgroundColor: '#2563eb',
              color: '#fff',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Saving...' : isEditing ? 'Update Configuration' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
