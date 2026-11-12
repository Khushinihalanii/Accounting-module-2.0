import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import { getLedger } from '../../api/ledgers.js';
import {
  Shield,
  BookOpen,
  Edit2,
  Building,
  CreditCard,
  FileText,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function LedgerDisplayModal({ isOpen, onClose, ledger, companyId, onSwitchToAlter }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !ledger || !companyId) {
      setDetails(null);
      return;
    }

    setLoading(true);
    getLedger(companyId, ledger._id)
      .then((res) => {
        setDetails(res.data?.ledger || ledger);
      })
      .catch(() => {
        setDetails(ledger);
      })
      .finally(() => setLoading(false));
  }, [isOpen, ledger, companyId]);

  if (!isOpen || !ledger) return null;

  const activeLedger = details || ledger;
  const group = activeLedger.group || {};
  const groupNature = group.nature || 'Assets';
  const color = NATURE_COLORS[groupNature] || NATURE_COLORS.Assets;

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Display Ledger — ${activeLedger.name}`} maxWidth="720px">
      <div className="modal-body" style={{ padding: '1.25rem', maxHeight: '80vh', overflowY: 'auto' }}>
        {/* Header Summary Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem',
            backgroundColor: '#f8fafc',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
            marginBottom: '1.25rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#0f172a', fontWeight: 700 }}>
                {activeLedger.name}
              </h3>
              {activeLedger.isSystem && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.72rem',
                    backgroundColor: '#dbeafe',
                    color: '#1e40af',
                    padding: '2px 8px',
                    borderRadius: 12,
                    fontWeight: 600,
                  }}
                >
                  <Shield size={12} /> Standard Predefined
                </span>
              )}
              <span
                style={{
                  fontSize: '0.72rem',
                  backgroundColor: activeLedger.isActive ? '#ecfdf5' : '#fef2f2',
                  color: activeLedger.isActive ? '#047857' : '#b91c1c',
                  border: `1px solid ${activeLedger.isActive ? '#a7f3d0' : '#fecaca'}`,
                  padding: '2px 8px',
                  borderRadius: 12,
                  fontWeight: 600,
                }}
              >
                {activeLedger.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '1rem', marginTop: 4, fontSize: '0.8rem', color: '#64748b' }}>
              {activeLedger.alias && <span>Alias: <strong>{activeLedger.alias}</strong></span>}
              {activeLedger.code && <span>Code: <strong>{activeLedger.code}</strong></span>}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1.25rem', textAlign: 'right', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Opening Balance</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: activeLedger.openingBalanceType === 'Dr' ? '#1d4ed8' : '#047857' }}>
                {formatCurrency(activeLedger.openingBalance)}{' '}
                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{activeLedger.openingBalanceType}</span>
              </div>
            </div>

            <div style={{ borderLeft: '1px solid #cbd5e1', paddingLeft: '1.25rem' }}>
              <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Closing Balance</div>
              <div
                style={{
                  fontSize: '1.1rem',
                  fontWeight: 700,
                  color: (activeLedger.closingBalanceType || activeLedger.openingBalanceType) === 'Dr' ? '#1d4ed8' : '#047857',
                }}
              >
                {formatCurrency(activeLedger.closingBalance !== undefined ? activeLedger.closingBalance : activeLedger.openingBalance)}{' '}
                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                  {activeLedger.closingBalanceType || activeLedger.openingBalanceType}
                </span>
              </div>
              {(Number(activeLedger.totalDebit || 0) > 0 || Number(activeLedger.totalCredit || 0) > 0) && (
                <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 1 }}>
                  {Number(activeLedger.totalDebit || 0) > 0 && (
                    <span style={{ color: '#1d4ed8', marginRight: 4 }}>+Dr {formatCurrency(activeLedger.totalDebit)}</span>
                  )}
                  {Number(activeLedger.totalCredit || 0) > 0 && (
                    <span style={{ color: '#047857' }}>-Cr {formatCurrency(activeLedger.totalCredit)}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Group & Classification Section */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
            Accounting Group Hierarchy
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.75rem 1rem',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={16} style={{ color: '#2563eb' }} />
              <span style={{ fontWeight: 600, color: '#0f172a' }}>{group.name || 'Primary'}</span>
              {group.parent && (
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  (Under <strong>{group.parent.name}</strong>)
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: color.bg,
                  color: color.text,
                  border: `1px solid ${color.border}`,
                }}
              >
                {groupNature}
              </span>
              {group.affectsGrossProfit && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    backgroundColor: '#fef2f2',
                    color: '#b91c1c',
                    border: '1px solid #fecaca',
                  }}
                >
                  Affects Gross Profit
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Two Column Grid for Details */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
          {/* Mailing & Address */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.85rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontWeight: 600, fontSize: '0.825rem', color: '#1e293b' }}>
              <MapPin size={15} style={{ color: '#0284c7' }} /> Mailing & Address
            </div>
            <div style={{ fontSize: '0.825rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div><strong>Name:</strong> {activeLedger.mailingDetails?.name || activeLedger.name}</div>
              <div><strong>Address:</strong> {activeLedger.mailingDetails?.address || '—'}</div>
              <div>
                <strong>Location:</strong> {[activeLedger.mailingDetails?.city, activeLedger.mailingDetails?.state, activeLedger.mailingDetails?.country].filter(Boolean).join(', ') || '—'}
              </div>
              <div><strong>Pincode:</strong> {activeLedger.mailingDetails?.pincode || '—'}</div>
            </div>
          </div>

          {/* Tax & GST Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.85rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontWeight: 600, fontSize: '0.825rem', color: '#1e293b' }}>
              <FileText size={15} style={{ color: '#d97706' }} /> Statutory & Tax Details
            </div>
            <div style={{ fontSize: '0.825rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div><strong>PAN / IT No:</strong> {activeLedger.taxDetails?.panNumber || '—'}</div>
              <div><strong>GSTIN / UIN:</strong> {activeLedger.taxDetails?.gstin || '—'}</div>
              <div><strong>GST Type:</strong> {activeLedger.taxDetails?.gstRegistrationType || 'Unregistered'}</div>
              {activeLedger.hsnSacCode && (
                <div><strong>HSN / SAC:</strong> {activeLedger.hsnSacCode}</div>
              )}
              {Boolean(activeLedger.taxDetails?.taxRate) && (
                <div>
                  <strong>GST Rate:</strong> {activeLedger.taxDetails.taxRate}%{' '}
                  {activeLedger.taxDetails?.taxSubtype ? `(${activeLedger.taxDetails.taxSubtype})` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Banking Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.85rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontWeight: 600, fontSize: '0.825rem', color: '#1e293b' }}>
              <CreditCard size={15} style={{ color: '#4f46e5' }} /> Banking Details
            </div>
            <div style={{ fontSize: '0.825rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div><strong>Bank Name:</strong> {activeLedger.bankingDetails?.bankName || '—'}</div>
              <div><strong>A/c Number:</strong> {activeLedger.bankingDetails?.accountNumber || '—'}</div>
              <div><strong>IFSC Code:</strong> {activeLedger.bankingDetails?.ifscCode || '—'}</div>
              <div><strong>Branch:</strong> {activeLedger.bankingDetails?.branchName || '—'}</div>
            </div>
          </div>

          {/* Accounting Controls */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.85rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontWeight: 600, fontSize: '0.825rem', color: '#1e293b' }}>
              <Clock size={15} style={{ color: '#059669' }} /> Accounting Controls
            </div>
            <div style={{ fontSize: '0.825rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong>Bill-by-Bill:</strong>
                {activeLedger.maintainBalancesBillByBill ? (
                  <span style={{ color: '#047857', display: 'flex', alignItems: 'center', gap: 3 }}><CheckCircle2 size={13} /> Yes</span>
                ) : (
                  <span style={{ color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 3 }}><XCircle size={13} /> No</span>
                )}
              </div>
              <div><strong>Credit Period:</strong> {activeLedger.defaultCreditPeriod ? `${activeLedger.defaultCreditPeriod} Days` : '0 (None)'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong>Cost Centres:</strong>
                {activeLedger.costCentresApplicable ? (
                  <span style={{ color: '#047857', display: 'flex', alignItems: 'center', gap: 3 }}><CheckCircle2 size={13} /> Applicable</span>
                ) : (
                  <span style={{ color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 3 }}><XCircle size={13} /> No</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {activeLedger.description && (
          <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: '0.825rem', color: '#475569' }}>
            <strong>Notes / Narration:</strong> {activeLedger.description}
          </div>
        )}
      </div>

      <div className="modal-footer" style={{ padding: '0.75rem 1.25rem', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
        {onSwitchToAlter && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose();
              onSwitchToAlter(activeLedger);
            }}
          >
            <Edit2 size={14} /> Alter Ledger
          </button>
        )}
      </div>
    </Modal>
  );
}
