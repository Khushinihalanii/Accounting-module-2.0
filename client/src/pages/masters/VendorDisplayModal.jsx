import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { formatLedger, getOwnPartyLedger } from '../../utils/partyLedger.js';
import { Eye, EyeOff } from 'lucide-react';

function maskTail(val, n = 4) {
  if (!val) return '—';
  const s = String(val);
  return s.length <= n ? s : `••••••••${s.slice(-n)}`;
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

export default function VendorDisplayModal({ isOpen, onClose, vendor }) {
  const [reveal, setReveal] = useState(false);
  if (!vendor) return null;

  const fmtDate = (v) => {
    if (!v) return '—';
    try { return new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch { return String(v); }
  };

  const ledgers = Array.isArray(vendor.mappedLedgerIds) ? vendor.mappedLedgerIds : [];
  const cats = Array.isArray(vendor.mappedStockCategoryIds) ? vendor.mappedStockCategoryIds : [];
  const items = Array.isArray(vendor.mappedStockItemIds) ? vendor.mappedStockItemIds : [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Supplier Profile Details — ${vendor.vendorName || ''}`} maxWidth="880px" style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(90vh, calc(100vh - 2rem))' }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{vendor.vendorName}</div>
            <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', gap: '0.8rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
              <span>AC Code: <strong style={{ fontFamily: 'monospace' }}>{vendor.accountingCode || '—'}</strong></span>
              <span>Category: <strong>{vendor.supplierCategory || '—'}</strong></span>
              <span>Status: <strong>{vendor.status || 'Active'}</strong></span>
            </div>
          </div>
          <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => setReveal((v) => !v)}>
            {reveal ? <><EyeOff size={13} /> Mask Sensitive</> : <><Eye size={13} /> Reveal Sensitive</>}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '0.9rem' }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Basic Information</strong>
            <Row label="Account Type" value={vendor.accountType || 'Supplier'} />
            <Row label="Supplier Category" value={vendor.supplierCategory} />
            <Row label="AC Code" value={vendor.accountingCode || vendor.vendorCode} mono />
            <Row label="Father's Name" value={vendor.fatherName} />
            <Row label="Husband's Name" value={vendor.husbandName} />
            <Row label="Date of Birth" value={fmtDate(vendor.dateOfBirth)} />
            <Row label="PAN" value={reveal ? vendor.pan : vendor.maskedPan || maskTail(vendor.pan, 2)} mono />
            <Row label="Aadhaar" value={reveal ? vendor.aadhaarNumber : vendor.maskedAadhaar || maskTail(vendor.aadhaarNumber)} mono />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Tax & MSME Registration</strong>
            <Row label="GST Type" value={vendor.gstRegistrationType} />
            <Row label="GST Number" value={vendor.gstin} mono />
            <Row label="MSME Registered" value={vendor.msmeRegistered ? 'Yes' : 'No'} />
            <Row label="MSME Status" value={vendor.msmeStatus} />
            <Row label="MSME Udyam Number" value={vendor.msmeUdyamNumber} mono />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Address & Contact</strong>
            <Row label="Address" value={vendor.address} />
            <Row label="Country" value={vendor.country || 'India'} />
            <Row label="State" value={vendor.state} />
            <Row label="District" value={vendor.district || vendor.city} />
            <Row label="PIN Code" value={vendor.pinCode} mono />
            <Row label="Contact Person" value={vendor.contactPerson} />
            <Row label="Mobile" value={vendor.mobile} />
            <Row label="Email" value={vendor.email} />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Bank & Accounting</strong>
            <Row label="Bank Account Name" value={vendor.accountHolderName} />
            <Row label="Account Number" value={reveal ? vendor.accountNumber : vendor.maskedAccountNumber || maskTail(vendor.accountNumber)} mono />
            <Row label="IFSC Code" value={vendor.ifscCode} mono />
            <Row label="Bank / Branch" value={[vendor.bankName, vendor.bankBranch].filter(Boolean).join(' — ')} />
            <Row label="TDS Applicable" value={vendor.tdsApplicable ? `Yes (${vendor.tdsSection || '—'})` : 'No'} />
            <Row label="Bill Allocation" value={billAllocationLabel(vendor.billAllocationMethod)} />
          </div>
        </div>

        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Profile Mappings</strong>
          <Row label="Linked Accounting Ledger" value={formatLedger(getOwnPartyLedger(vendor, 'Vendor')) || 'Not linked yet'} />
          <Row label="General Ledgers" value={ledgers.map((l) => (typeof l === 'object' ? l.name : l)).join(', ')} />
          <Row label="Stock Categories" value={cats.map((c) => (typeof c === 'object' ? c.name : c)).join(', ')} />
          <Row label="Stock Items" value={items.map((i) => (typeof i === 'object' ? i.name : i)).join(', ')} />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#fff' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
