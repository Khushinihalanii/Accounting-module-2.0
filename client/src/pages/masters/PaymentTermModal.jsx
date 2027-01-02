import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { paymentTermsApi } from '../../api/paymentTerms.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { Clock, ShieldCheck, AlertCircle, Building, Percent } from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const PAYMENT_TERM_STEPS = [
  { id: 'basic', title: 'Term & Credit Days', subtitle: 'Name and due days' },
  { id: 'rates', title: 'Discount & Interest', subtitle: 'Early, late payment' },
  { id: 'scope', title: 'Applicability', subtitle: 'Parties, branch, status' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function PaymentTermModal({
  isOpen,
  onClose,
  companyId,
  branches = [],
  term = null,
  onSuccess,
}) {
  const isEditing = Boolean(term?._id);

  const [formData, setFormData] = useState({
    termCode: '',
    termName: '',
    creditPeriodDays: 30,
    paymentDueDays: 30,
    cashDiscountPercentage: 0,
    discountEligibilityDays: 0,
    gracePeriodDays: 0,
    overdueInterestPercentage: 0,
    overdueInterestType: 'None',
    applicableFor: 'Both',
    isDefault: false,
    status: 'Active',
    branchId: '',
    description: '',
  });

  const [suggestedCode, setSuggestedCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Payment Term Validation');

  // Initialize or fetch next code
  useEffect(() => {
    if (term) {
      setFormData({
        termCode: term.termCode || '',
        termName: term.termName || '',
        creditPeriodDays: term.creditPeriodDays ?? 30,
        paymentDueDays: term.paymentDueDays ?? 30,
        cashDiscountPercentage: term.cashDiscountPercentage ?? 0,
        discountEligibilityDays: term.discountEligibilityDays ?? 0,
        gracePeriodDays: term.gracePeriodDays ?? 0,
        overdueInterestPercentage: term.overdueInterestPercentage ?? 0,
        overdueInterestType: term.overdueInterestType || 'None',
        applicableFor: term.applicableFor || 'Both',
        isDefault: Boolean(term.isDefault),
        status: term.status || 'Active',
        branchId: term.branchId?._id || term.branchId || '',
        description: term.description || '',
      });
    } else if (isOpen && companyId) {
      paymentTermsApi.getNextCode(companyId)
        .then((res) => {
          if (res?.nextCode) {
            setSuggestedCode(res.nextCode);
            setFormData((prev) => ({ ...prev, termCode: prev.termCode || res.nextCode }));
          }
        })
        .catch((err) => console.warn('Could not allocate next term code:', err));
    }
  }, [term, isOpen, companyId]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.termName.trim()) {
      setError('Payment term name is required.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        termCode: !isEditing && formData.termCode === suggestedCode ? '' : formData.termCode,
        creditPeriodDays: Number(formData.creditPeriodDays) || 0,
        paymentDueDays: Number(formData.paymentDueDays) || 0,
        cashDiscountPercentage: Number(formData.cashDiscountPercentage) || 0,
        discountEligibilityDays: Number(formData.discountEligibilityDays) || 0,
        gracePeriodDays: Number(formData.gracePeriodDays) || 0,
        overdueInterestPercentage: Number(formData.overdueInterestPercentage) || 0,
        branchId: formData.branchId || null,
      };

      const saved = isEditing
        ? await paymentTermsApi.update(companyId, term._id, payload)
        : await paymentTermsApi.create(companyId, payload);
      onSuccess(saved);
    } catch (err) {
      setError(err?.message || 'Network error saving payment term.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Payment Term: ${term.termCode}` : 'Create Payment Term'}
      maxWidth="680px"
    >
      <StepperForm steps={PAYMENT_TERM_STEPS} getErrors={() => (formData.termName.trim() ? {} : { termName: 'Payment term name is required.' })} onSubmit={handleSubmit}>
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
              Term Code
            </label>
            <input
              type="text"
              name="termCode"
              value={formData.termCode}
              onChange={handleChange}
              readOnly={isEditing}
              placeholder="e.g. TERM-0001"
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
              Term Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              name="termName"
              value={formData.termName}
              onChange={handleChange}
              placeholder="e.g. Net 30 Days, 2/10 Net 30, Immediate"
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

        {/* Days & Credit Period */}
        <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Clock size={15} color="#2563eb" />
            <span>Credit Days & Settlement Windows</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Credit Period (Days)
              </label>
              <input
                type="number"
                name="creditPeriodDays"
                min="0"
                value={formData.creditPeriodDays}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Payment Due (Days)
              </label>
              <input
                type="number"
                name="paymentDueDays"
                min="0"
                value={formData.paymentDueDays}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Grace Period (Days)
              </label>
              <input
                type="number"
                name="gracePeriodDays"
                min="0"
                value={formData.gracePeriodDays}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
          </div>
        </div>
        </FormStep>

        <FormStep id="rates">
        {/* Discounts & Overdue Interest */}
        <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Percent size={15} color="#16a34a" />
            <span>Discounts & Overdue Penalties</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Cash Discount (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="cashDiscountPercentage"
                value={formData.cashDiscountPercentage}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Discount Eligibility (Days)
              </label>
              <input
                type="number"
                min="0"
                name="discountEligibilityDays"
                value={formData.discountEligibilityDays}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Overdue Interest (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="overdueInterestPercentage"
                value={formData.overdueInterestPercentage}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: 3 }}>
                Interest Type
              </label>
              <select
                name="overdueInterestType"
                value={formData.overdueInterestType}
                onChange={handleChange}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
              >
                <option value="None">None</option>
                <option value="Simple">Simple Interest</option>
                <option value="Compound">Compound Interest</option>
              </select>
            </div>
          </div>
        </div>
        </FormStep>

        <FormStep id="scope">
        {/* Applicability & Status */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Applicable For
            </label>
            <select
              name="applicableFor"
              value={formData.applicableFor}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="Both">Both (Debtors & Creditors)</option>
              <option value="Customer">Customers Only</option>
              <option value="Vendor">Vendors Only</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Branch Mapping
            </label>
            <select
              name="branchId"
              value={formData.branchId}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="">All Branches (Corporate-wide)</option>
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

        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem', color: '#1e293b' }}>
            <input
              type="checkbox"
              name="isDefault"
              checked={formData.isDefault}
              onChange={handleChange}
              style={{ width: 16, height: 16 }}
            />
            <span>Set as Default Payment Term for new parties and vouchers</span>
          </label>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
            Description / Commercial Policy Notes
          </label>
          <textarea
            name="description"
            rows="2"
            value={formData.description}
            onChange={handleChange}
            placeholder="Add any specific credit notes, grace policies or terms description..."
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
              {loading ? 'Saving...' : isEditing ? 'Update Term' : 'Save Payment Term'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
