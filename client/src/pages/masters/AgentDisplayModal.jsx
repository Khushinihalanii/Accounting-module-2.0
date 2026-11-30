import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  Users,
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
  Percent,
  Calendar,
  Layers,
  User,
  Clock,
  Briefcase,
  TrendingUp,
} from 'lucide-react';

export default function AgentDisplayModal({ isOpen, onClose, agent }) {
  if (!agent) return null;

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(val);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Agent / Broker Profile: ${agent.agentName} (${agent.agentCode})`}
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
                backgroundColor: '#f5f3ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7c3aed',
                flexShrink: 0,
              }}
            >
              <Users size={26} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
                  {agent.agentName}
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
                  {agent.agentCode}
                </span>
                <span
                  style={{
                    backgroundColor: agent.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                    color: agent.status === 'Active' ? '#059669' : '#dc2626',
                    border: `1px solid ${agent.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                  }}
                >
                  {agent.status}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem', color: '#64748b', fontSize: '0.85rem' }}>
                <span><strong>Type:</strong> {agent.agentType || 'Individual'}</span>
                {agent.contactPerson && <span><strong>Contact:</strong> {agent.contactPerson}</span>}
              </div>
            </div>
          </div>
        </div>

        {/* 2-Column Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Contact Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <Phone size={16} color="#2563eb" /> Contact Information
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Primary Mobile:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{agent.mobile || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Alternate Mobile:</span>
                <span style={{ color: '#1e293b' }}>{agent.alternateMobile || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span style={{ color: '#1e293b' }}>{agent.email || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Contact Person:</span>
                <span style={{ color: '#1e293b' }}>{agent.contactPerson || '—'}</span>
              </div>
            </div>
          </div>

          {/* Card 2: Location & Address */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <MapPin size={16} color="#059669" /> Address & Location
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Street Address:</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>{agent.address || '—'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.25rem' }}>
                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>City:</span>
                  <span style={{ color: '#1e293b', fontWeight: 500 }}>{agent.city || '—'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>PIN Code:</span>
                  <span style={{ color: '#1e293b', fontWeight: 500 }}>{agent.pincode || '—'}</span>
                </div>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>State:</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>{agent.state || '—'}</span>
              </div>
            </div>
          </div>

          {/* Card 3: Commission Schedule */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <TrendingUp size={16} color="#7c3aed" /> Commission Configuration
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Commission Type:</span>
                <span
                  style={{
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: '0.75rem',
                    backgroundColor: agent.commissionType === 'Percentage' ? '#eff6ff' : '#f0fdf4',
                    color: agent.commissionType === 'Percentage' ? '#2563eb' : '#16a34a',
                  }}
                >
                  {agent.commissionType || 'Percentage'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>
                  {agent.commissionType === 'Fixed' ? 'Fixed Amount:' : 'Commission Rate:'}
                </span>
                <span style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem' }}>
                  {agent.commissionType === 'Fixed'
                    ? `₹${Number(agent.fixedCommissionAmount || 0).toLocaleString('en-IN')}`
                    : `${agent.commissionRate || 0}%`}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Commission Basis:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>
                  {agent.commissionBasis || 'Net Sales Amount'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: Tax & TDS Compliance (Section 194H) */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <ShieldCheck size={16} color="#ea580c" /> Tax & TDS Compliance (Sec 194H)
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                  {agent.pan || '—'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>GSTIN:</span>
                <span style={{ fontFamily: 'monospace', color: '#1e293b' }}>
                  {agent.gstin || '—'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#64748b' }}>TDS Applicable:</span>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    color: agent.tdsApplicable ? '#059669' : '#64748b',
                    fontWeight: 600,
                  }}
                >
                  {agent.tdsApplicable ? (
                    <>
                      <CheckCircle2 size={14} /> Yes
                    </>
                  ) : (
                    <>
                      <XCircle size={14} /> No
                    </>
                  )}
                </span>
              </div>
              {agent.tdsApplicable && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>TDS Section:</span>
                    <span style={{ fontWeight: 600, color: '#ea580c' }}>
                      {agent.tdsSection || '194H'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>TDS Rate:</span>
                    <span style={{ fontWeight: 600, color: '#1e293b' }}>
                      {agent.tdsRate !== undefined ? `${agent.tdsRate}%` : '5%'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>TDS Threshold:</span>
                    <span style={{ fontWeight: 600, color: '#1e293b' }}>
                      ₹{Number(agent.tdsThreshold || 15000).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Effective Period:</span>
                    <span style={{ color: '#1e293b', fontSize: '0.8rem' }}>
                      {formatDate(agent.effectiveFrom)} {agent.effectiveTo ? `to ${formatDate(agent.effectiveTo)}` : '(Active onwards)'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Accounting Configuration Card */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
          <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
            <Landmark size={16} color="#0891b2" /> Accounting & Branch Configuration
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Commission Expense Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.commissionExpenseLedgerId?.name || (typeof agent.commissionExpenseLedgerId === 'string' ? agent.commissionExpenseLedgerId : '—')}
              </span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Agent Payable Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.agentPayableLedgerId?.name || (typeof agent.agentPayableLedgerId === 'string' ? agent.agentPayableLedgerId : '—')}
              </span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>TDS Payable Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.tdsPayableLedgerId?.name || (typeof agent.tdsPayableLedgerId === 'string' ? agent.tdsPayableLedgerId : '—')}
              </span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Branch:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.branchId?.name || 'All Branches / Head Office'}
              </span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Cost Centre:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.costCentreId?.name || '—'}
              </span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Payment Terms:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {agent.paymentTerms || 'Immediate'}
              </span>
            </div>
          </div>
        </div>

        {/* Audit Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.75rem',
            color: '#94a3b8',
            borderTop: '1px solid #f1f5f9',
            paddingTop: '0.75rem',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div>
            Created By: <strong>{agent.createdBy?.name || 'System / Admin'}</strong> on {formatDate(agent.createdAt)}
          </div>
          <div>
            Last Updated: {formatDate(agent.updatedAt)}
          </div>
        </div>
      </div>

      <div
        className="modal-footer"
        style={{
          padding: '0.75rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'flex-end',
          backgroundColor: '#fff',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            padding: '0.5rem 1.25rem',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            color: '#475569',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
