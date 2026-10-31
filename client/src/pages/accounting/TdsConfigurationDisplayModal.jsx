import React from 'react';
import { X, ShieldCheck, BadgePercent, CheckCircle, Clock, FileText, Landmark } from 'lucide-react';

export default function TdsConfigurationDisplayModal({ isOpen, onClose, rule, onEdit }) {
  if (!isOpen || !rule) return null;

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(dateStr);
    }
  };

  const formatCurrency = (amt) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(amt || 0);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '850px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BadgePercent size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                  {rule.ruleName}
                </h3>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 9999,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    backgroundColor: rule.status === 'active' ? '#dcfce7' : '#fee2e2',
                    color: rule.status === 'active' ? '#166534' : '#991b1b',
                  }}
                >
                  {rule.status?.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                Doc No: <strong>{rule.documentNumber}</strong> &bull; Date: {formatDate(rule.documentDate)} &bull; Section: <strong>{rule.tdsNature}</strong>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: '#94a3b8',
              padding: 6,
              borderRadius: 6,
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body content */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Key Metric Highlights */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem' }}>
            <div style={{ padding: '0.85rem', backgroundColor: '#eff6ff', borderRadius: 8, border: '1px solid #bfdbfe' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#1e40af', textTransform: 'uppercase' }}>TDS Percentage</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1d4ed8', marginTop: 2 }}>
                {rule.tdsPercentage}%
              </div>
              <div style={{ fontSize: '0.72rem', color: '#60a5fa' }}>Sec {rule.tdsNature}</div>
            </div>

            <div style={{ padding: '0.85rem', backgroundColor: '#f0fdf4', borderRadius: 8, border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#166534', textTransform: 'uppercase' }}>Threshold Amount</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#15803d', marginTop: 2 }}>
                {formatCurrency(rule.thresholdAmount)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#4ade80' }}>{rule.thresholdType}</div>
            </div>

            <div style={{ padding: '0.85rem', backgroundColor: '#fdf4ff', borderRadius: 8, border: '1px solid #f5d0fe' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#86198f', textTransform: 'uppercase' }}>GST Treatment</div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#701a75', marginTop: 4 }}>
                {rule.gstTreatment}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#c084fc' }}>{rule.calculationBase}</div>
            </div>

            <div style={{ padding: '0.85rem', backgroundColor: '#faf5ff', borderRadius: 8, border: '1px solid #e9d5ff' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#6b21a8', textTransform: 'uppercase' }}>Effective Period</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#581c87', marginTop: 4 }}>
                {formatDate(rule.effectiveFrom)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#a855f7' }}>to {rule.effectiveTo ? formatDate(rule.effectiveTo) : 'Perpetual (Active)'}</div>
            </div>
          </div>

          {/* Section A & Section B details */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
            {/* General Info */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
              <h4 style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Section A &bull; General Information
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>TDS Account (Ledger):</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.tdsAccount?.name || 'TDS Payable'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Transaction Type:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.transactionType || 'Purchase'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Applicable To:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.applicableTo || 'Vendor'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Description:</span>
                  <span style={{ color: '#334155', maxWidth: '60%', textAlign: 'right' }}>{rule.description || '—'}</span>
                </div>
              </div>
            </div>

            {/* Threshold & Deduction Rules */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
              <h4 style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Section B &bull; Threshold & Deduction
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Calculation Basis:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.thresholdBasis}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Deduction Rule:</span>
                  <span style={{ fontWeight: 600, color: '#2563eb' }}>{rule.deductionRule}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Deduction Trigger:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.deductionTrigger}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Vendor Tracking:</span>
                  <span style={{ fontWeight: 600, color: '#16a34a' }}>
                    {rule.thresholdTracking?.vendorWise ? 'Vendor & Financial Year Active' : 'Single Transaction'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Section C & E: GST & Accounting Mapping */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
            {/* GST Treatment */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
              <h4 style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Section C &bull; GST Treatment
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>GST Applicable:</span>
                  <span style={{ fontWeight: 600, color: rule.gstApplicable ? '#16a34a' : '#64748b' }}>
                    {rule.gstApplicable ? 'Yes' : 'No'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>GST Components:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>
                    {Array.isArray(rule.gstComponents) ? rule.gstComponents.join(', ') : 'CGST, SGST, IGST'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Calculation Base:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.calculationBase}</span>
                </div>
              </div>
            </div>

            {/* Accounting Mapping */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
              <h4 style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Section E &bull; Ledger Mapping
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>TDS Payable Ledger:</span>
                  <span style={{ fontWeight: 600, color: '#2563eb' }}>{rule.tdsPayableLedger?.name || rule.tdsAccount?.name || 'TDS Payable'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Expense / Purchase Ledger:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.expenseLedger?.name || 'Default Voucher Purchase A/c'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Vendor Liability Ledger:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{rule.vendorLedger?.name || 'Assigned Vendor Ledger'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Tax Details Grid */}
          {Array.isArray(rule.taxDetails) && rule.taxDetails.length > 0 && (
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ padding: '0.75rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                TAX DETAILS GRID ({rule.taxDetails.length} Sub-Rules)
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '6px 12px', fontWeight: 600 }}>Tax ID</th>
                    <th style={{ padding: '6px 12px', fontWeight: 600 }}>Tax Description</th>
                    <th style={{ padding: '6px 12px', fontWeight: 600, textAlign: 'right' }}>TDS %</th>
                    <th style={{ padding: '6px 12px', fontWeight: 600, textAlign: 'right' }}>Threshold (₹)</th>
                    <th style={{ padding: '6px 12px', fontWeight: 600 }}>Account Code</th>
                    <th style={{ padding: '6px 12px', fontWeight: 600 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rule.taxDetails.map((t, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '6px 12px', fontWeight: 600, color: '#2563eb' }}>{t.taxId || `TAX-0${idx + 1}`}</td>
                      <td style={{ padding: '6px 12px' }}>{t.taxDescription}</td>
                      <td style={{ padding: '6px 12px', textAlign: 'right', fontWeight: 700 }}>{t.tdsPercentage}%</td>
                      <td style={{ padding: '6px 12px', textAlign: 'right' }}>{formatCurrency(t.thresholdAmount)}</td>
                      <td style={{ padding: '6px 12px', color: '#64748b' }}>{t.accountCode || '—'}</td>
                      <td style={{ padding: '6px 12px' }}>
                        <span style={{ fontSize: '0.72rem', padding: '1px 6px', borderRadius: 4, backgroundColor: t.status === 'active' ? '#dcfce7' : '#fee2e2', color: t.status === 'active' ? '#166534' : '#991b1b' }}>
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            style={{ padding: '6px 16px', fontSize: '0.85rem' }}
          >
            Close
          </button>
          {onEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onEdit(rule);
              }}
              style={{ padding: '6px 18px', fontSize: '0.85rem' }}
            >
              Edit Rule
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

