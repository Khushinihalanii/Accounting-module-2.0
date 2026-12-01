import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  Briefcase,
  Building,
  Phone,
  Mail,
  Globe,
  MapPin,
  FileText,
  CreditCard,
  Landmark,
  Clock,
  ShieldCheck,
  Calendar,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Layers,
  User,
  Eye,
  EyeOff,
  Percent,
} from 'lucide-react';

export default function ContractorDisplayModal({ isOpen, onClose, contractor }) {
  const [showFullAccount, setShowFullAccount] = useState(false);

  if (!contractor) return null;

  const displayAccount = () => {
    if (!contractor.accountNumber) return '-';
    if (showFullAccount) return contractor.accountNumber;
    if (contractor.accountNumber.length <= 4) return '••••';
    return `••••••••${contractor.accountNumber.slice(-4)}`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Contractor Profile: ${contractor.contractorName} (${contractor.contractorCode})`}
      maxWidth="860px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(88vh, calc(100vh - 2rem))',
      }}
    >
      <div
        className="modal-body"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '1.25rem 1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* Top Header Card */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                flexShrink: 0,
              }}
            >
              <Briefcase size={26} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
                  {contractor.contractorName}
                </h3>
                <span
                  style={{
                    backgroundColor: '#e2e8f0',
                    color: '#334155',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontFamily: 'monospace',
                  }}
                >
                  {contractor.contractorCode}
                </span>
                <span
                  style={{
                    backgroundColor: contractor.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                    color: contractor.status === 'Active' ? '#059669' : '#dc2626',
                    border: `1px solid ${contractor.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  {contractor.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {contractor.status}
                </span>
              </div>
              {contractor.legalName && contractor.legalName !== contractor.contractorName && (
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 2 }}>
                  Legal: {contractor.legalName}
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>
                Entity Type: <strong style={{ color: '#334155' }}>{contractor.contractorType || 'Individual'}</strong>
                {contractor.contactPerson && (
                  <>
                    {' '}• Contact: <strong style={{ color: '#334155' }}>{contractor.contactPerson}</strong>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Quick Balance / TDS Pill */}
          <div
            style={{
              textAlign: 'right',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
              padding: '0.5rem 0.85rem',
            }}
          >
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>OPENING BALANCE</div>
            <div
              style={{
                fontSize: '1.1rem',
                fontWeight: 700,
                color: contractor.openingBalanceType === 'Cr' ? '#059669' : '#2563eb',
              }}
            >
              ₹{Number(contractor.openingBalance || 0).toLocaleString('en-IN')} {contractor.openingBalanceType || 'Cr'}
            </div>
            {contractor.tdsApplicable && (
              <div style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 600, marginTop: 2 }}>
                TDS: Sec {contractor.tdsSection || '194C'} @ {contractor.tdsRate || 1}%
              </div>
            )}
          </div>
        </div>

        {/* Details Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Tax & TDS Compliance */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: '0.5rem',
                marginBottom: '0.75rem',
                fontWeight: 600,
                fontSize: '0.88rem',
                color: '#1e293b',
              }}
            >
              <FileText size={16} color="#2563eb" />
              <span>Tax & TDS Compliance (Sec 194C)</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GST Registration:</span>
                <span style={{ fontWeight: 600 }}>{contractor.gstRegistrationType || 'Unregistered'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GSTIN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{contractor.gstin || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{contractor.pan || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>TDS Applicability:</span>
                <span
                  style={{
                    fontWeight: 600,
                    color: contractor.tdsApplicable ? '#059669' : '#64748b',
                  }}
                >
                  {contractor.tdsApplicable ? `Yes (Section ${contractor.tdsSection || '194C'})` : 'No'}
                </span>
              </div>
              {contractor.tdsApplicable && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>TDS Classification:</span>
                    <span>{contractor.contractorClassification || 'Individual_HUF'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>TDS Rate:</span>
                    <strong style={{ color: '#059669' }}>{contractor.tdsRate || 1}%</strong>
                  </div>
                </>
              )}
              {contractor.lowerDeductionCertificate && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Lower Deduction Cert:</span>
                  <span>{contractor.lowerDeductionCertificate}</span>
                </div>
              )}
              {contractor.labourLicenseNo && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Labour License:</span>
                  <span>{contractor.labourLicenseNo}</span>
                </div>
              )}
              {contractor.pfEsicRegistration && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>PF / ESIC Reg:</span>
                  <span>{contractor.pfEsicRegistration}</span>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Contact & Address */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: '0.5rem',
                marginBottom: '0.75rem',
                fontWeight: 600,
                fontSize: '0.88rem',
                color: '#1e293b',
              }}
            >
              <MapPin size={16} color="#059669" />
              <span>Contact & Address</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Mobile:</span>
                <span>{contractor.mobile || '-'}</span>
              </div>
              {contractor.alternateMobile && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Alternate Phone:</span>
                  <span>{contractor.alternateMobile}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span>{contractor.email || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>City / State:</span>
                <span>
                  {contractor.city || '-'}, {contractor.state || '-'} ({contractor.stateCode || '-'})
                </span>
              </div>
              {contractor.district && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>District:</span>
                  <span>{contractor.district}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PIN / Country:</span>
                <span>
                  {contractor.pinCode || '-'}, {contractor.country || 'India'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ color: '#64748b' }}>Full Address:</span>
                <span style={{ textAlign: 'right', maxWidth: '65%' }}>
                  {[contractor.addressLine1 || contractor.address, contractor.addressLine2]
                    .filter(Boolean)
                    .join(', ') || '-'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Accounting & Commercial Linkage */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: '0.5rem',
                marginBottom: '0.75rem',
                fontWeight: 600,
                fontSize: '0.88rem',
                color: '#1e293b',
              }}
            >
              <Landmark size={16} color="#7c3aed" />
              <span>Accounting & Ledger Linkage</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Linked Ledger:</span>
                <span style={{ fontWeight: 600 }}>
                  {contractor.linkedLedgerId?.name
                    ? `${contractor.linkedLedgerId.name} (${contractor.linkedLedgerId.code || 'Ledger'})`
                    : 'Not Linked'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Opening Balance:</span>
                <span style={{ fontWeight: 600 }}>
                  ₹{Number(contractor.openingBalance || 0).toLocaleString('en-IN')}{' '}
                  {contractor.openingBalanceType || 'Cr'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Period:</span>
                <span>{contractor.creditPeriod !== undefined ? `${contractor.creditPeriod} Days` : '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Limit:</span>
                <span>₹{Number(contractor.creditLimit || 0).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Payment Terms:</span>
                <span>{contractor.paymentTerms || '-'}</span>
              </div>
              {contractor.remarks && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Remarks:</span>
                  <span>{contractor.remarks}</span>
                </div>
              )}
            </div>
          </div>

          {/* Card 4: Banking & Payout Details */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: '0.5rem',
                marginBottom: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>
                <CreditCard size={16} color="#d97706" />
                <span>Banking Details</span>
              </div>
              {contractor.accountNumber && (
                <button
                  type="button"
                  onClick={() => setShowFullAccount((p) => !p)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.72rem',
                  }}
                >
                  {showFullAccount ? <EyeOff size={13} /> : <Eye size={13} />}
                  {showFullAccount ? 'Hide' : 'Show Account'}
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Bank Name:</span>
                <span style={{ fontWeight: 600 }}>{contractor.bankName || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Account Holder:</span>
                <span>{contractor.accountHolderName || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Account Number:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{displayAccount()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>IFSC Code:</span>
                <span style={{ fontFamily: 'monospace' }}>{contractor.ifscCode || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Branch Name:</span>
                <span>{contractor.branchName || contractor.bankBranch || '-'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Audit Details Footer */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 6,
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.75rem',
            color: '#64748b',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div>
            Created:{' '}
            <strong>
              {contractor.createdAt ? new Date(contractor.createdAt).toLocaleDateString('en-IN') : '-'}
            </strong>{' '}
            {contractor.createdBy?.name && `by ${contractor.createdBy.name}`}
          </div>
          <div>
            Last Modified:{' '}
            <strong>
              {contractor.updatedAt ? new Date(contractor.updatedAt).toLocaleDateString('en-IN') : '-'}
            </strong>{' '}
            {contractor.updatedBy?.name && `by ${contractor.updatedBy.name}`}
          </div>
        </div>
      </div>

      <div
        style={{
          borderTop: '1px solid #e2e8f0',
          padding: '0.75rem 1.5rem',
          backgroundColor: '#f8fafc',
          display: 'flex',
          justifyContent: 'flex-end',
        }}
      >
        <button type="button" onClick={onClose} className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
          Close
        </button>
      </div>
    </Modal>
  );
}
