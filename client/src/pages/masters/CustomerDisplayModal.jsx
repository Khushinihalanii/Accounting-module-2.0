import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { formatLedger, getOwnPartyLedger } from '../../utils/partyLedger.js';
import { Eye, EyeOff, CheckCircle2, XCircle } from 'lucide-react';

function maskTail(val, visible = 4) {
  if (!val) return '—';
  const s = String(val);
  return s.length <= visible ? s : `••••••••${s.slice(-visible)}`;
}

function Row({ label, value, mono = false }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.82rem' }}>
      <span style={{ color: '#64748b' }}>{label}:</span>
      <span style={{ fontWeight: 500, color: '#0f172a', textAlign: 'right', fontFamily: mono ? 'monospace' : 'inherit' }}>
        {value !== null && value !== undefined && value !== '' ? value : '—'}
      </span>
    </div>
  );
}

export default function CustomerDisplayModal({
  isOpen,
  onClose,
  customer,
  canApproveCredit = false,
  onCreditDecision,
}) {
  const [reveal, setReveal] = useState(false);

  if (!customer) return null;

  const formatDate = (v) => {
    if (!v) return '—';
    try {
      return new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return String(v);
    }
  };

  const fpos = Array.isArray(customer.mappedFpoIds) ? customer.mappedFpoIds : [];
  const ledgers = Array.isArray(customer.mappedLedgerIds) ? customer.mappedLedgerIds : [];
  const cats = Array.isArray(customer.mappedStockCategoryIds) ? customer.mappedStockCategoryIds : [];
  const items = Array.isArray(customer.mappedStockItemIds) ? customer.mappedStockItemIds : [];
  const cheques = Array.isArray(customer.securityCheques) ? customer.securityCheques : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Buyer Profile Details — ${customer.customerName || ''}`}
      maxWidth="920px"
      style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(90vh, calc(100vh - 2rem))' }}
    >
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>{customer.customerName}</div>
            <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', gap: '0.8rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
              <span>AC Code: <strong style={{ fontFamily: 'monospace' }}>{customer.accountingCode || '—'}</strong></span>
              <span>Code: <strong style={{ fontFamily: 'monospace' }}>{customer.customerCode || '—'}</strong></span>
              <span>Status: <strong>{customer.status || 'Active'}</strong></span>
            </div>
          </div>
          <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => setReveal((v) => !v)}>
              {reveal ? <><EyeOff size={13} /> Mask Sensitive</> : <><Eye size={13} /> Reveal Sensitive</>}
            </button>
            {canApproveCredit && customer.creditLimitProvided && customer.creditLimitApprovalStatus === 'Pending' && onCreditDecision && (
              <>
                <button type="button" className="btn btn-primary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', backgroundColor: '#16a34a', borderColor: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} onClick={() => onCreditDecision(customer, 'Approved')}>
                  <CheckCircle2 size={13} /> Approve
                </button>
                <button type="button" className="btn btn-primary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', backgroundColor: '#dc2626', borderColor: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} onClick={() => onCreditDecision(customer, 'Rejected')}>
                  <XCircle size={13} /> Reject
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '0.9rem' }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Account & Personal</strong>
            <Row label="Account Type" value={customer.accountType || 'Buyer'} />
            <Row label="Account Sub Type" value={customer.accountSubType || customer.customerType} />
            <Row label="Mapping Type" value={customer.mappingType || '—'} />
            <Row label="Mapped FPOs" value={fpos.map((f) => (typeof f === 'object' ? `${f.fpoCode} (${f.fpoName})` : f)).join(', ')} />
            <Row label="Father's Name" value={customer.fatherName} />
            <Row label="Husband's Name" value={customer.husbandName} />
            <Row label="Date of Birth" value={formatDate(customer.dateOfBirth)} />
            <Row label="PAN" value={reveal ? customer.pan : customer.maskedPan || maskTail(customer.pan, 2)} mono />
            <Row label="Aadhaar" value={reveal ? customer.aadhaarNumber : customer.maskedAadhaar || maskTail(customer.aadhaarNumber)} mono />
            <Row label="GSTIN" value={customer.gstin} mono />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Address & Contact</strong>
            <Row label="Address" value={customer.address} />
            <Row label="Country" value={customer.country || 'India'} />
            <Row label="State" value={customer.state} />
            <Row label="District" value={customer.district || customer.city} />
            <Row label="PIN Code" value={customer.pinCode} mono />
            <Row label="Contact Person" value={customer.contactPerson} />
            <Row label="Mobile" value={customer.mobile} />
            <Row label="Email" value={customer.email} />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Bank & Credit Limit</strong>
            <Row label="Account Holder" value={customer.accountHolderName} />
            <Row label="Account Number" value={reveal ? customer.accountNumber : customer.maskedAccountNumber || maskTail(customer.accountNumber)} mono />
            <Row label="IFSC Code" value={customer.ifscCode} mono />
            <Row label="Bank / Branch" value={[customer.bankName, customer.bankBranch].filter(Boolean).join(' — ')} />
            <Row label="Credit Limit Provided" value={customer.creditLimitProvided ? 'Yes' : 'No'} />
            <Row label="Current Limit" value={customer.creditLimitProvided ? `₹${Number(customer.creditLimit || 0).toLocaleString('en-IN')}` : '—'} />
            <Row label="Approval Status" value={customer.creditLimitApprovalStatus || 'Not Required'} />
            <Row label="Approved By" value={customer.creditLimitApprovedBy?.name} />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Business, Agreement & Tax</strong>
            <Row label="Avg Daily Listing (KG)" value={customer.avgDailyListingKg ?? 0} />
            <Row label="Avg Daily Turnover" value={`₹${Number(customer.avgDailyTurnover || 0).toLocaleString('en-IN')}`} />
            <Row label="Agreement Signed" value={customer.agreementSigned ? 'Yes' : 'No'} />
            <Row label="Agreement Date" value={formatDate(customer.agreementDate)} />
            <Row label="Period (Months)" value={customer.agreementPeriodMonths} />
            <Row label="TDS Applicable" value={customer.tdsApplicable ? `Yes (${customer.tdsSection || '—'})` : 'No'} />
            <Row label="TCS Applicable" value={customer.tcsApplicable ? `Yes (${customer.tcsSection || '—'})` : 'No'} />
            <Row label="Bill Allocation" value={billAllocationLabel(customer.billAllocationMethod)} />
          </div>
        </div>

        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Profile Mappings</strong>
          <Row label="Linked Accounting Ledger" value={formatLedger(getOwnPartyLedger(customer, 'Customer')) || 'Not linked yet'} />
          <Row label="Ledgers" value={ledgers.map((l) => (typeof l === 'object' ? l.name : l)).join(', ')} />
          <Row label="Stock Categories" value={cats.map((c) => (typeof c === 'object' ? c.name : c)).join(', ')} />
          <Row label="Stock Items" value={items.map((i) => (typeof i === 'object' ? i.name : i)).join(', ')} />
        </div>

        {cheques.length > 0 && (
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '0.55rem 0.9rem', fontWeight: 700, fontSize: '0.85rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              Security Cheque Details ({cheques.length})
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '0.45rem', textAlign: 'left' }}>Cheque No.</th>
                  <th style={{ padding: '0.45rem', textAlign: 'left' }}>Bank</th>
                  <th style={{ padding: '0.45rem', textAlign: 'left' }}>Branch</th>
                  <th style={{ padding: '0.45rem', textAlign: 'left' }}>Date</th>
                  <th style={{ padding: '0.45rem', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '0.45rem', textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {cheques.map((ch, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.45rem', fontFamily: 'monospace' }}>{ch.chequeNumber}</td>
                    <td style={{ padding: '0.45rem' }}>{ch.bankName}</td>
                    <td style={{ padding: '0.45rem' }}>{ch.branch || '—'}</td>
                    <td style={{ padding: '0.45rem' }}>{formatDate(ch.chequeDate)}</td>
                    <td style={{ padding: '0.45rem', textAlign: 'right' }}>₹{Number(ch.amount || 0).toLocaleString('en-IN')}</td>
                    <td style={{ padding: '0.45rem', textAlign: 'center' }}>{ch.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#fff' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
