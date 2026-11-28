import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  Truck,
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
} from 'lucide-react';

export default function VendorDisplayModal({ isOpen, onClose, vendor }) {
  if (!vendor) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Vendor Profile: ${vendor.vendorName} (${vendor.vendorCode})`}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 10,
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <Truck size={24} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                  {vendor.vendorName}
                </h2>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 12,
                    backgroundColor: vendor.status === 'Active' ? '#dcfce7' : '#fee2e2',
                    color: vendor.status === 'Active' ? '#15803d' : '#b91c1c',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  {vendor.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  <span>{vendor.status}</span>
                </span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    backgroundColor: '#f1f5f9',
                    color: '#475569',
                  }}
                >
                  {vendor.vendorType}
                </span>
              </div>
              {vendor.legalName && vendor.legalName !== vendor.vendorName && (
                <div style={{ fontSize: '0.825rem', color: '#64748b', marginTop: 2 }}>
                  Legal Name: <span style={{ fontWeight: 600, color: '#334155' }}>{vendor.legalName}</span>
                </div>
              )}
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2, fontFamily: 'monospace' }}>
                Code: <strong style={{ color: '#2563eb' }}>{vendor.vendorCode}</strong>
              </div>
            </div>
          </div>

          {/* Opening Balance Badge */}
          <div
            style={{
              textAlign: 'right',
              backgroundColor: '#ffffff',
              padding: '0.5rem 0.85rem',
              borderRadius: 6,
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Opening Balance
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1e40af', fontFamily: 'monospace' }}>
              ₹{Number(vendor.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              <span style={{ fontSize: '0.75rem', marginLeft: 4, color: '#475569' }}>
                {vendor.openingBalanceType || 'Cr'}
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Details Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Statutory & Tax Profile */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <FileText size={15} color="#2563eb" />
              <span>Tax & Statutory Compliance</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.825rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GST Registration:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{vendor.gstRegistrationType || 'Unregistered'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GSTIN:</span>
                <span style={{ fontWeight: 700, fontFamily: 'monospace', color: vendor.gstin ? '#1e40af' : '#94a3b8' }}>
                  {vendor.gstin || 'Not Provided'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontWeight: 700, fontFamily: 'monospace', color: vendor.pan ? '#0f172a' : '#94a3b8' }}>
                  {vendor.pan || 'Not Provided'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>TDS Applicable:</span>
                <span style={{ fontWeight: 600, color: vendor.tdsApplicable ? '#d97706' : '#64748b' }}>
                  {vendor.tdsApplicable ? `Yes (${vendor.tdsSection || 'N/A'} @ ${vendor.tdsRate || 0}%)` : 'No'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>MSME Classification:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>
                  {vendor.msmeType && vendor.msmeType !== 'Not Applicable' ? `${vendor.msmeType} (${vendor.msmeUdyamNumber || 'No Udyam'})` : 'Not Applicable'}
                </span>
              </div>
            </div>
          </div>

          {/* Contact & Communication */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <User size={15} color="#2563eb" />
              <span>Contact & Communication</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.825rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Contact Person:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{vendor.contactPerson || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Mobile:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{vendor.mobile || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span style={{ fontWeight: 600, color: '#2563eb' }}>{vendor.email || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Website:</span>
                <span style={{ fontWeight: 500, color: '#64748b' }}>{vendor.website || '—'}</span>
              </div>
            </div>
          </div>

          {/* Address Information */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <MapPin size={15} color="#2563eb" />
              <span>Registered & Operating Address</span>
            </div>
            <div style={{ fontSize: '0.825rem', color: '#334155', lineHeight: 1.5 }}>
              <div>{vendor.address || 'Address not specified'}</div>
              {vendor.addressLine2 && <div>{vendor.addressLine2}</div>}
              <div style={{ fontWeight: 600, marginTop: 4, color: '#0f172a' }}>
                {[vendor.city, vendor.state, vendor.pinCode].filter(Boolean).join(', ')}
              </div>
              <div style={{ color: '#64748b', fontSize: '0.78rem' }}>
                Country: {vendor.country || 'India'} {vendor.stateCode ? `(State Code: ${vendor.stateCode})` : ''}
              </div>
            </div>
          </div>

          {/* Accounting & Credit Controls */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <CreditCard size={15} color="#2563eb" />
              <span>Accounting & Commercial Terms</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.825rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Linked Control Ledger:</span>
                <span style={{ fontWeight: 600, color: vendor.linkedLedgerId ? '#1e40af' : '#64748b' }}>
                  {vendor.linkedLedgerId?.name ? `${vendor.linkedLedgerId.name} (${vendor.linkedLedgerId.code || 'GL'})` : 'Auto-resolve (Sundry Creditors)'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Period:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{vendor.creditPeriod ? `${vendor.creditPeriod} Days` : 'Immediate / Cash'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Limit:</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>
                  {vendor.creditLimit ? `₹${Number(vendor.creditLimit).toLocaleString('en-IN')}` : 'No Limit / Unrestricted'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Payment Terms:</span>
                <span style={{ fontWeight: 500, color: '#334155' }}>{vendor.paymentTerms || 'Standard Terms'}</span>
              </div>
            </div>
          </div>

          {/* Banking Credentials */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#ffffff', gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <Landmark size={15} color="#2563eb" />
              <span>Settlement Bank Account Details</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.825rem' }}>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Bank Name:</span>
                <strong style={{ color: '#0f172a' }}>{vendor.bankName || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Account Holder:</span>
                <strong style={{ color: '#0f172a' }}>{vendor.accountHolderName || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Account Number:</span>
                <strong style={{ color: '#0f172a', fontFamily: 'monospace' }}>{vendor.accountNumber || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>IFSC Code:</span>
                <strong style={{ color: '#1e40af', fontFamily: 'monospace' }}>{vendor.ifscCode || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Branch:</span>
                <strong style={{ color: '#0f172a' }}>{vendor.bankBranch || '—'}</strong>
              </div>
            </div>
          </div>
        </div>

        {vendor.remarks && (
          <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#475569' }}>
            <strong>Operational Remarks:</strong> {vendor.remarks}
          </div>
        )}
      </div>

      {/* Modal Footer */}
      <div
        className="modal-footer"
        style={{
          flexShrink: 0,
          padding: '0.75rem 1.25rem',
          borderTop: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <button type="button" onClick={onClose} className="btn btn-secondary" style={{ padding: '0.5rem 1.25rem' }}>
          Close
        </button>
      </div>
    </Modal>
  );
}
