import React from 'react';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { X, Lock, Landmark, MapPin, User, Receipt, FileCheck2 } from 'lucide-react';

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN');
}

function Row({ label, value }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
        {label}
      </span>
      <span style={{ fontSize: '0.88rem', color: '#0f172a', fontWeight: 500, wordBreak: 'break-word' }}>
        {value !== undefined && value !== null && String(value).trim() !== '' ? value : '—'}
      </span>
    </div>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.84rem', fontWeight: 700, color: '#1e293b', marginBottom: '12px' }}>
        <Icon size={15} color="#2563eb" />
        <span>{title}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px 16px' }}>
        {children}
      </div>
    </div>
  );
}

export default function SundryCreditorDisplayModal({ isOpen, onClose, data }) {
  if (!isOpen || !data) return null;

  const glLabel = data.generalLedgerId && typeof data.generalLedgerId === 'object'
    ? `${data.generalLedgerId.name}${data.generalLedgerId.code ? ` (${data.generalLedgerId.code})` : ''}`
    : data.generalLedgerId || '—';

  const statusColor = data.status === 'Active' ? { bg: '#dcfce7', fg: '#166534' } : { bg: '#fee2e2', fg: '#991b1b' };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '780px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '18px 22px', borderBottom: '1px solid #e2e8f0' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                {data.accountName || 'Sundry Creditor Profile'}
              </h3>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: statusColor.bg, color: statusColor.fg }}>
                {data.status || 'Active'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '14px', fontSize: '0.8rem', color: '#64748b', marginTop: '4px', flexWrap: 'wrap' }}>
              <span>Type: <strong>{data.accountType || 'Creditor'}</strong></span>
              <span>Account Code: <strong>{data.accountCode || '—'}</strong></span>
              <span>Party: <strong>{data.partyType || '—'}</strong></span>
            </div>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <Section title="Account & Statutory Details" icon={User}>
            <Row label="Account Type" value={data.accountType || 'Creditor'} />
            <Row label="Party Type" value={data.partyType} />
            <Row label="Account Sub Type" value={data.accountSubType} />
            <Row label="Account Code" value={data.accountCode} />
            <Row label="Account Name" value={data.accountName} />
            <Row label="Father Name" value={data.fatherName} />
            <Row label="Husband Name" value={data.husbandName} />
            <Row label="Date of Birth" value={fmtDate(data.dateOfBirth)} />
            <Row label="PAN Number" value={data.maskedPan || (data.pan ? 'XXXXXX' + data.pan.slice(-4) : '')} />
            <Row label="Aadhaar Number" value={data.maskedAadhaar || (data.aadhaarNumber ? 'XXXXXXXX' + data.aadhaarNumber.slice(-4) : '')} />
          </Section>

          <Section title="Tax & MSME Details" icon={FileCheck2}>
            <Row label="GST Type" value={data.gstType} />
            <Row label="GST Number" value={data.gstin || 'Not Applicable'} />
            <Row label="MSME Registered" value={data.msmeRegistered ? 'Yes' : 'No'} />
            <Row label="MSME Status" value={data.msmeRegistered ? data.msmeStatus : 'Not Applicable'} />
            <Row label="MSME Udyam Number" value={data.msmeRegistered ? data.msmeUdyamNumber : 'Not Applicable'} />
          </Section>

          <Section title="Address & Contact Details" icon={MapPin}>
            <Row label="Address" value={data.address} />
            <Row label="Country" value={data.country} />
            <Row label="State Name" value={data.state} />
            <Row label="District Name" value={data.district} />
            <Row label="PIN Code" value={data.pinCode} />
            <Row label="Contact Person Name" value={data.contactPerson} />
            <Row label="Mobile Number" value={data.mobile} />
            <Row label="Email ID" value={data.email} />
          </Section>

          <Section title="Bank Details" icon={Landmark}>
            <Row label="Bank Account Name" value={data.bankAccountName} />
            <Row label="Bank Account Number" value={data.maskedBankAccountNumber || (data.bankAccountNumber ? 'XXXX' + data.bankAccountNumber.slice(-4) : '')} />
            <Row label="Bank IFSC Code" value={data.bankIfscCode} />
            <Row label="Bank Branch" value={data.bankBranch} />
          </Section>

          <Section title="Accounting & Tax Details" icon={Receipt}>
            <Row label="TDS Applicable" value={data.tdsApplicable ? 'Yes' : 'No'} />
            <Row label="TDS Under Section" value={data.tdsApplicable ? data.tdsSection : 'Not Applicable'} />
            <Row label="Profile Mapping" value={data.profileMapping} />
            <Row label="General Ledger" value={glLabel} />
            <Row label="Bill Allocation Method" value={billAllocationLabel(data.billAllocationMethod)} />
          </Section>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: '#64748b' }}>
            <Lock size={12} />
            <span>Sensitive fields (PAN, Aadhaar, Bank Account Number) are masked for display security.</span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 22px', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
