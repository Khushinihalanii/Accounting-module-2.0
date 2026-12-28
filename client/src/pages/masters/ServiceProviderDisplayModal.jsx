import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { PARENT_NAME_LABEL, PROVIDER_NAME_LABEL, parentName, providerName, providerNameDetail } from '../../utils/serviceProviderNames.js';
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

export default function ServiceProviderDisplayModal({ isOpen, onClose, data }) {
  const [reveal, setReveal] = useState(false);
  if (!data) return null;
  const nom = data.nomineeDetails || {};
  const fmt = (v) => { try { return v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; } catch { return String(v); } };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Service Provider Profile Details — ${providerName(data)}`} maxWidth="900px" style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(90vh, calc(100vh - 2rem))' }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{providerName(data)}</div>
            <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', gap: '0.8rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
              <span>Code: <strong style={{ fontFamily: 'monospace' }}>{data.accountCode}</strong></span>
              <span>SPO: <strong style={{ fontFamily: 'monospace' }}>{data.spoCode}</strong></span>
              <span>Type: <strong>{data.accountType || 'Service Provider'}</strong></span>
              <span>Status: <strong>{data.status || 'Active'}</strong></span>
            </div>
          </div>
          <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => setReveal((v) => !v)}>
            {reveal ? <><EyeOff size={13} /> Mask Sensitive</> : <><Eye size={13} /> Reveal Sensitive</>}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '0.9rem' }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Account & Basic Information</strong>
            <Row label="Account Type" value={data.accountType || 'Service Provider'} />
            <Row label="Account Sub-Type" value={data.accountSubType} />
            <Row label="Account Code" value={data.accountCode} mono />
            <Row label={PROVIDER_NAME_LABEL} value={providerNameDetail(data)} />
            <Row label={PARENT_NAME_LABEL} value={parentName(data)} />
            <Row label="Date of Birth" value={fmt(data.dateOfBirth)} />
            <Row label="Date of Joining" value={fmt(data.dateOfJoining)} />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>FPO & Village Details</strong>
            <Row label="FPO Name" value={data.fpoName} />
            <Row label="Village Code" value={data.villageCode} mono />
            <Row label="Village Name" value={data.villageName} />
            <Row label="Address" value={data.address} />
            <Row label="Country" value={data.country || 'India'} />
            <Row label="State" value={data.state} />
            <Row label="District" value={data.district} />
            <Row label="PIN Code" value={data.pinCode} mono />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Contact, Identity & Bank</strong>
            <Row label="Mobile" value={data.mobile} />
            <Row label="Official Email" value={data.officialEmail} />
            <Row label="Personal Email" value={data.personalEmail} />
            <Row label="PAN" value={reveal ? data.pan : data.maskedPan || maskTail(data.pan, 2)} mono />
            <Row label="Aadhaar" value={reveal ? data.aadhaarNumber : data.maskedAadhaar || maskTail(data.aadhaarNumber)} mono />
            <Row label="Bank / Branch" value={[data.bankName, data.bankBranch].filter(Boolean).join(' — ')} />
            <Row label="Bank A/C No." value={reveal ? data.bankAccountNumber : data.maskedBankAccountNumber || maskTail(data.bankAccountNumber)} mono />
            <Row label="IFSC Code" value={data.bankIfscCode} mono />
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.86rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>Nominee & Placement / TDS</strong>
            <Row label="Nominee Name" value={nom.name} />
            <Row label="Relation" value={nom.relationship} />
            <Row label="Nominee Aadhaar" value={reveal ? nom.aadhaarNumber : data.maskedNomineeAadhaar || maskTail(nom.aadhaarNumber)} mono />
            <Row label="Nominee Mobile" value={nom.mobile} />
            <Row label="Nominee Bank A/C" value={reveal ? nom.bankAccountNumber : data.maskedNomineeBankAccountNumber || maskTail(nom.bankAccountNumber)} mono />
            <Row label="Members Assigned" value={data.membersAssigned ?? 0} />
            <Row label="Placement Capacity" value={data.totalPlacementCapacity ?? 0} />
            <Row label="TDS Applicable" value={data.tdsApplicable ? `Yes (${data.tdsSection || '—'})` : 'No'} />
            <Row label="Bill Allocation" value={billAllocationLabel(data.billAllocationMethod)} />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#fff' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
