import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  GitFork,
  Building2,
  MapPin,
  Coins,
  CheckCircle2,
  XCircle,
  Calendar,
  Edit,
  User,
  Layers,
} from 'lucide-react';

export default function AccountBranchMappingDisplayModal({
  isOpen,
  onClose,
  mapping,
  onEdit,
}) {
  if (!mapping) return null;

  const isActive = mapping.status === 'active';

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <GitFork size={20} color="#2563eb" />
          <span>Account Branch Mapping Details</span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 4,
              backgroundColor: isActive ? '#f0fdf4' : '#fef2f2',
              color: isActive ? '#166534' : '#991b1b',
              border: `1px solid ${isActive ? '#bbf7d0' : '#fecaca'}`,
            }}
          >
            {isActive ? 'Active' : 'Inactive'}
          </span>
        </div>
      }
      maxWidth="700px"
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Top Banner Card */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1.25rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                {mapping.account?.name || '—'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#2563eb', fontWeight: 600, marginTop: 2 }}>
                Code: {mapping.account?.code || '—'} {mapping.account?.accountType ? `• ${mapping.account.accountType}` : ''}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ALLOCATED BUDGET</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#16a34a', marginTop: 2 }}>
                {formatCurrency(mapping.budget)}
              </div>
              {mapping.budgetApplicableToAll && (
                <div style={{ fontSize: '0.72rem', color: '#2563eb', fontWeight: 600, marginTop: 2 }}>
                  Budget Applicable to All Scope
                </div>
              )}
            </div>
          </div>

          {/* Organizational Scope Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="info-block" style={{ padding: '0.85rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6 }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>COMPANY</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 3 }}>
                {mapping.company?.name || '—'}
              </div>
            </div>

            <div className="info-block" style={{ padding: '0.85rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6 }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>BRANCH</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 3 }}>
                {mapping.branch?.name} [{mapping.branch?.code}]
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                {[mapping.branch?.city, mapping.branch?.state].filter(Boolean).join(', ') || 'Head Office'}
              </div>
            </div>

            <div className="info-block" style={{ padding: '0.85rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6 }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>DIVISION</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 3 }}>
                {mapping.division?.name ? `${mapping.division.name} (${mapping.division.code})` : 'All Divisions / Default'}
              </div>
            </div>

            <div className="info-block" style={{ padding: '0.85rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6 }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ZONE</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 3 }}>
                {mapping.zone?.name ? `${mapping.zone.name} (${mapping.zone.code})` : 'All Zones / Default'}
              </div>
            </div>
          </div>

          {/* Audit Metadata */}
          <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, fontSize: '0.75rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
            <div>
              Created: {mapping.createdAt ? new Date(mapping.createdAt).toLocaleString('en-IN') : '—'}
            </div>
            <div>
              Updated: {mapping.updatedAt ? new Date(mapping.updatedAt).toLocaleString('en-IN') : '—'}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>

          {onEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onEdit(mapping);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, backgroundColor: '#2563eb' }}
            >
              <Edit size={15} />
              Edit Mapping
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

