import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import { safeExternalHref } from '../../utils/urlSanitizer.js';
import {
  Users,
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

export default function CustomerDisplayModal({ isOpen, onClose, customer }) {
  if (!customer) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Customer Profile: ${customer.customerName} (${customer.customerCode})`}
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
              <Users size={26} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                  {customer.customerName}
                </h3>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 4,
                    backgroundColor: '#e2e8f0',
                    color: '#334155',
                  }}
                >
                  {customer.customerCode}
                </span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 9999,
                    backgroundColor: customer.status === 'Active' ? '#dcfce7' : '#fee2e2',
                    color: customer.status === 'Active' ? '#166534' : '#991b1b',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  {customer.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {customer.status}
                </span>
              </div>
              {customer.legalName && (
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 2 }}>
                  Legal / Trade Name: <strong>{customer.legalName}</strong>
                </div>
              )}
              <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: '0.78rem', color: '#64748b', flexWrap: 'wrap' }}>
                <span>Type: <strong style={{ color: '#2563eb' }}>{customer.customerType || 'Regular'}</strong></span>
                {customer.contactPerson && (
                  <span>Contact: <strong>{customer.contactPerson}</strong></span>
                )}
                {customer.branchId && (
                  <span>Branch: <strong>{customer.branchId.name} ({customer.branchId.code})</strong></span>
                )}
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Opening Balance</span>
            <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
              ₹{Number(customer.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: customer.openingBalanceType === 'Dr' ? '#2563eb' : '#059669', marginLeft: 4 }}>
                {customer.openingBalanceType || 'Dr'}
              </span>
            </span>
          </div>
        </div>

        {/* 4 Details Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Statutory & Tax Profile */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <FileText size={16} color="#2563eb" />
              <span>Tax & GST Registration</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GST Registration Type:</span>
                <span style={{ fontWeight: 600 }}>{customer.gstRegistrationType || 'Unregistered'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GSTIN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: customer.gstin ? '#0f172a' : '#94a3b8' }}>
                  {customer.gstin || 'N/A (Unregistered)'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: customer.pan ? '#0f172a' : '#94a3b8' }}>
                  {customer.pan || 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Contact Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <Phone size={16} color="#059669" />
              <span>Contact Channels</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Primary Mobile:</span>
                <span style={{ fontWeight: 600 }}>{customer.mobile || '-'}</span>
              </div>
              {customer.alternateMobile && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Alternate Phone:</span>
                  <span>{customer.alternateMobile}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span style={{ color: '#2563eb' }}>{customer.email || '-'}</span>
              </div>
              {safeExternalHref(customer.website) && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Website:</span>
                  <a href={safeExternalHref(customer.website)} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>
                    {customer.website}
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Billing Address */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <MapPin size={16} color="#d97706" />
              <span>Billing Address</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
              <div>{customer.address || 'No street address provided'}</div>
              {customer.addressLine2 && <div style={{ color: '#64748b' }}>{customer.addressLine2}</div>}
              <div style={{ marginTop: 4, fontWeight: 600, color: '#334155' }}>
                {[customer.city, customer.state].filter(Boolean).join(', ')}
                {customer.pinCode ? ` - ${customer.pinCode}` : ''}
              </div>
              <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                Country: {customer.country || 'India'} {customer.stateCode ? `(State Code: ${customer.stateCode})` : ''}
              </div>
            </div>
          </div>

          {/* Card 4: Accounting & Commercial Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <CreditCard size={16} color="#7c3aed" />
              <span>Commercial Terms & Ledger</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Linked Ledger:</span>
                <span style={{ fontWeight: 600, color: customer.linkedLedgerId ? '#0f172a' : '#94a3b8' }}>
                  {customer.linkedLedgerId?.name
                    ? `${customer.linkedLedgerId.name} (${customer.linkedLedgerId.code || 'Ledger'})`
                    : 'Not Linked'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Limit:</span>
                <span style={{ fontWeight: 600 }}>
                  ₹{Number(customer.creditLimit || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Credit Period:</span>
                <span>{customer.creditPeriod || 0} Days</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Payment Terms:</span>
                <span>{customer.paymentTerms || '-'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bank & Audit Details */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#f8fafc' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', marginBottom: '0.5rem' }}>
            <Landmark size={16} color="#475569" />
            <span>Bank Details & Internal Notes</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
            <div>
              <span style={{ color: '#64748b' }}>Bank: </span>
              <strong>{customer.bankName || '-'}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Beneficiary: </span>
              <strong>{customer.accountHolderName || '-'}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>A/C Number: </span>
              <strong style={{ fontFamily: 'monospace' }}>{customer.accountNumber || '-'}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>IFSC / Branch: </span>
              <strong style={{ fontFamily: 'monospace' }}>{[customer.ifscCode, customer.bankBranch].filter(Boolean).join(' • ') || '-'}</strong>
            </div>
          </div>
          {customer.remarks && (
            <div style={{ marginTop: '0.75rem', paddingTop: '0.5rem', borderTop: '1px dashed #cbd5e1', fontSize: '0.8rem', color: '#475569' }}>
              <strong>Remarks: </strong> {customer.remarks}
            </div>
          )}
        </div>
      </div>

      <div
        className="modal-footer"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '0.85rem 1.25rem',
          borderTop: '1px solid #e2e8f0',
        }}
      >
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
