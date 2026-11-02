import React from 'react';
import {
  X,
  FileSpreadsheet,
  Building2,
  GitBranch,
  ShieldCheck,
  Percent,
  CheckCircle,
  XCircle,
  Clock,
  Sparkles,
  Layers,
  Edit2,
} from 'lucide-react';

export default function ServiceChargeOtherDisplayModal({
  isOpen,
  onClose,
  charge,
  onEdit,
}) {
  if (!isOpen || !charge) return null;

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(dateStr);
    }
  };

  const isActive = charge.status === 'active';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '820px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #bfdbfe',
              }}
            >
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    color: '#2563eb',
                    backgroundColor: '#dbeafe',
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}
                >
                  {charge.serviceCode}
                </span>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    backgroundColor: isActive ? '#ecfdf5' : '#fef2f2',
                    color: isActive ? '#059669' : '#dc2626',
                    border: `1px solid ${isActive ? '#a7f3d0' : '#fecaca'}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  {isActive ? <CheckCircle size={12} /> : <XCircle size={12} />}
                  {isActive ? 'ACTIVE MASTER' : 'INACTIVE'}
                </span>
              </div>
              <h2 style={{ margin: '4px 0 0 0', fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>
                {charge.serviceName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '6px',
              cursor: 'pointer',
              color: '#64748b',
              borderRadius: '6px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
          {/* Top Info Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
              backgroundColor: '#f8fafc',
              padding: '1.1rem',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Service Type & Code
              </span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                {charge.serviceTypeCode ? `[${charge.serviceTypeCode}] ` : ''}
                {charge.serviceType || 'Maintenance Services'}
              </p>
            </div>

            <div>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Branch Allocation
              </span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                {charge.branch?.name
                  ? `${charge.branch.code ? `[${charge.branch.code}] ` : ''}${charge.branch.name}`
                  : 'All Branches / Global Master'}
              </p>
            </div>

            <div>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Expense Account (Ledger)
              </span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#2563eb' }}>
                {charge.expenseAccount?.name || '—'}
                {charge.expenseAccount?.code ? ` (${charge.expenseAccount.code})` : ''}
              </p>
            </div>

            <div>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Default Service Provider (Vendor)
              </span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                {charge.serviceProvider?.name || 'Not Assigned / Selected on Entry'}
              </p>
            </div>
          </div>

          {/* Section: TDS Configuration Details */}
          <div
            style={{
              marginBottom: '1.5rem',
              padding: '1.1rem',
              borderRadius: '10px',
              border: '1px solid #cffafe',
              backgroundColor: '#f0fdfa',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.85rem' }}>
              <Percent size={18} style={{ color: '#0d9488' }} />
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#134e4a' }}>
                TDS Configuration & Deduction Details
              </h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                  TDS Applicable
                </span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 700, color: '#115e59' }}>
                  {charge.tdsApplicable ? 'YES (Featzsoft Configured)' : 'NO'}
                </p>
              </div>

              {charge.tdsApplicable && (
                <>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                      Service Nature (TDS Section)
                    </span>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#115e59' }}>
                      {charge.serviceNature || '194C'}
                    </p>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                      TDS Percentage
                    </span>
                    <p style={{ margin: '4px 0 0 0', fontSize: '1rem', fontWeight: 700, color: '#0f766e' }}>
                      {charge.tdsPercentage || 0}%
                    </p>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                      TDS Payable Account
                    </span>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', fontWeight: 600, color: '#115e59' }}>
                      {charge.tdsAccount?.name || 'Linked to Company Duties & Taxes'}
                    </p>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                      Effect From
                    </span>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', fontWeight: 500, color: '#115e59' }}>
                      {formatDate(charge.effectiveFrom)}
                    </p>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: 600, textTransform: 'uppercase' }}>
                      Effect To
                    </span>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', fontWeight: 500, color: '#115e59' }}>
                      {formatDate(charge.effectiveTo)}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Section: Extended Master Configuration */}
          <div
            style={{
              marginBottom: '1.5rem',
              padding: '1.1rem',
              borderRadius: '10px',
              border: '1px solid #f1f5f9',
              backgroundColor: '#ffffff',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.85rem' }}>
              <Sparkles size={18} style={{ color: '#7c3aed' }} />
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#4c1d95' }}>
                Extended Featzsoft Configuration (CM039)
              </h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Pooja Type
                </span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                  {charge.poojaType || 'NONE'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Subscription Type
                </span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                  {charge.subscriptionType || 'NONE'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Default Tax Rate
                </span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>
                  {charge.defaultTaxRate !== undefined ? `${charge.defaultTaxRate}% GST` : '18% GST'}
                </p>
              </div>
            </div>

            {charge.remarks && (
              <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Remarks / Notes
                </span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', color: '#334155', fontStyle: 'italic' }}>
                  "{charge.remarks}"
                </p>
              </div>
            )}
          </div>

          {/* Audit / Metadata */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#f8fafc',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              color: '#64748b',
            }}
          >
            <div>
              Created: <strong>{formatDate(charge.createdAt)}</strong>
              {charge.createdBy?.name ? ` by ${charge.createdBy.name}` : ''}
            </div>
            <div>
              Updated: <strong>{formatDate(charge.updatedAt)}</strong>
              {charge.updatedBy?.name ? ` by ${charge.updatedBy.name}` : ''}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            backgroundColor: '#f8fafc',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#475569',
              fontSize: '0.875rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
          {onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(charge);
              }}
              style={{
                padding: '8px 18px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Edit2 size={15} />
              Edit Master
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
