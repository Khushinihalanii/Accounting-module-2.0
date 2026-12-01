import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  Truck,
  Building,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Layers,
  User,
  Navigation,
} from 'lucide-react';

export default function TransporterDisplayModal({ isOpen, onClose, transporter }) {
  if (!transporter) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Transporter Profile: ${transporter.transporterName} (${transporter.transporterCode})`}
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
              <Truck size={26} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
                  {transporter.transporterName}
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
                  {transporter.transporterCode}
                </span>
                <span
                  style={{
                    backgroundColor: transporter.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                    color: transporter.status === 'Active' ? '#059669' : '#dc2626',
                    border: `1px solid ${transporter.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  {transporter.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {transporter.status}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>
                Type: <strong style={{ color: '#334155' }}>{transporter.transporterType || 'Company'}</strong>
                {transporter.contactPerson && (
                  <>
                    {' '}• Contact: <strong style={{ color: '#334155' }}>{transporter.contactPerson}</strong>
                  </>
                )}
              </div>
            </div>
          </div>

          <div
            style={{
              textAlign: 'right',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
              padding: '0.5rem 0.85rem',
            }}
          >
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>PRIMARY TRANSPORT MODE</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#2563eb' }}>
              {transporter.transportMode || 'Road'}
            </div>
            {transporter.defaultVehicleNumber && (
              <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#059669', fontWeight: 600 }}>
                {transporter.defaultVehicleNumber}
              </div>
            )}
          </div>
        </div>

        {/* Details Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Tax & E-Way Bill Compliance */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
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
              <span>Tax & E-Way Bill Compliance</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Transporter ID / TRANSIN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#2563eb' }}>
                  {transporter.transporterId || '-'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GSTIN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{transporter.gstin || 'Unregistered'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{transporter.pan || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Default Vehicle:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{transporter.defaultVehicleNumber || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Mode:</span>
                <span>{transporter.transportMode || 'Road'}</span>
              </div>
            </div>
          </div>

          {/* Card 2: Contact & Hub Location */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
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
              <span>Contact & Booking Hub</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Mobile / Helpline:</span>
                <span>{transporter.mobile || '-'}</span>
              </div>
              {transporter.alternateMobile && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Alternate Phone:</span>
                  <span>{transporter.alternateMobile}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span>{transporter.email || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>City / State:</span>
                <span>
                  {transporter.city || '-'}, {transporter.state || '-'} ({transporter.stateCode || '-'})
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ color: '#64748b' }}>Hub Address:</span>
                <span style={{ textAlign: 'right', maxWidth: '65%' }}>
                  {[transporter.address || transporter.addressLine1, transporter.addressLine2, transporter.pinCode]
                    .filter(Boolean)
                    .join(', ') || '-'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Accounting & Ledger Configuration */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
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
              <span>Accounting & Cost Configuration</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Freight Expense Ledger:</span>
                <span style={{ fontWeight: 600 }}>
                  {transporter.freightExpenseLedgerId?.name
                    ? `${transporter.freightExpenseLedgerId.name} (${transporter.freightExpenseLedgerId.code || 'Ledger'})`
                    : 'Not Linked'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Freight Payable Ledger:</span>
                <span style={{ fontWeight: 600 }}>
                  {transporter.freightPayableLedgerId?.name
                    ? `${transporter.freightPayableLedgerId.name} (${transporter.freightPayableLedgerId.code || 'Ledger'})`
                    : 'Not Linked'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Branch:</span>
                <span>{transporter.branchId?.name || 'All Branches / Unassigned'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Cost Centre:</span>
                <span>{transporter.costCentreId?.name || 'Unassigned'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Payment Terms:</span>
                <span>{transporter.paymentTerms || '-'}</span>
              </div>
            </div>
          </div>

          {/* Card 4: Operating Hub Notes */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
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
              <Navigation size={16} color="#d97706" />
              <span>Operations & Notes</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Operating Mode:</span>
                <span style={{ fontWeight: 600 }}>{transporter.transportMode || 'Road'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Internal Remarks:</span>
                <span style={{ fontStyle: transporter.remarks ? 'normal' : 'italic' }}>
                  {transporter.remarks || 'No special remarks recorded.'}
                </span>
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
              {transporter.createdAt ? new Date(transporter.createdAt).toLocaleDateString('en-IN') : '-'}
            </strong>{' '}
            {transporter.createdBy?.name && `by ${transporter.createdBy.name}`}
          </div>
          <div>
            Last Modified:{' '}
            <strong>
              {transporter.updatedAt ? new Date(transporter.updatedAt).toLocaleDateString('en-IN') : '-'}
            </strong>{' '}
            {transporter.updatedBy?.name && `by ${transporter.updatedBy.name}`}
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
