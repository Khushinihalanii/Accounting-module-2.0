import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  Shield,
  Hash,
  Sliders,
  FileText,
  Calendar,
  CheckCircle2,
  XCircle,
  Edit,
} from 'lucide-react';

export default function VoucherTypeDisplayModal({
  isOpen,
  onClose,
  voucherType,
  onEdit,
  canEdit = false,
}) {
  if (!isOpen || !voucherType) return null;

  const computeSampleVoucherNumber = () => {
    if (voucherType.numberingMethod === 'None') return '(No Numbering)';
    if (voucherType.numberingMethod === 'Manual') return '(Manual user input)';

    const num = voucherType.startingNumber || 1;
    const width = voucherType.widthOfNumericalPart || 0;
    let numStr = String(num);

    if (voucherType.prefillWithZero && width > numStr.length) {
      numStr = numStr.padStart(width, '0');
    }

    return `${voucherType.prefix || ''}${numStr}${voucherType.suffix || ''}`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Voucher Type Details — ${voucherType.name}`}
      maxWidth="720px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div className="modal-body" style={{ padding: '1.5rem', overflowY: 'auto' }}>
          {/* Header Card */}
          <div
            style={{
              padding: '1.25rem',
              backgroundColor: '#f8fafc',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>
                  {voucherType.name}
                </h3>
                {voucherType.isSystem ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 8px',
                      borderRadius: 12,
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #dbeafe',
                    }}
                  >
                    <Shield size={12} /> Standard Predefined
                  </span>
                ) : (
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 12,
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      backgroundColor: '#fdf4ff',
                      color: '#a21caf',
                      border: '1px solid #f5d0fe',
                    }}
                  >
                    Custom Type
                  </span>
                )}
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 12,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    backgroundColor: voucherType.isActive ? '#ecfdf5' : '#fef2f2',
                    color: voucherType.isActive ? '#047857' : '#b91c1c',
                    border: `1px solid ${voucherType.isActive ? '#a7f3d0' : '#fecaca'}`,
                  }}
                >
                  {voucherType.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                Category: <strong>{voucherType.category}</strong> ({voucherType.nature} Nature)
              </p>
            </div>

            <div
              style={{
                textAlign: 'right',
                padding: '0.5rem 0.85rem',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
              }}
            >
              <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                Format Preview
              </div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e3a8a', fontFamily: 'monospace' }}>
                {computeSampleVoucherNumber()}
              </div>
            </div>
          </div>

          {/* Section 1: General Attributes */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h4
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                margin: '0 0 0.5rem',
                borderBottom: '1px solid #dbeafe',
                paddingBottom: '0.3rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <FileText size={15} /> General Attributes
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem', fontSize: '0.875rem' }}>
              <div>
                <span style={{ color: '#64748b' }}>Alias: </span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{voucherType.alias || '—'}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Accounting Nature: </span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{voucherType.nature}</span>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ color: '#64748b' }}>Description: </span>
                <span style={{ color: '#334155' }}>{voucherType.description || 'No description provided.'}</span>
              </div>
            </div>
          </div>

          {/* Section 2: Numbering Rules */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h4
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                margin: '0 0 0.5rem',
                borderBottom: '1px solid #dbeafe',
                paddingBottom: '0.3rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Hash size={15} /> Numbering Configuration
            </h4>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '0.75rem',
                fontSize: '0.875rem',
                backgroundColor: '#f8fafc',
                padding: '1rem',
                borderRadius: 6,
                border: '1px solid #e2e8f0',
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Method of Numbering: </span>
                <span style={{ fontWeight: 700, color: '#1d4ed8' }}>{voucherType.numberingMethod}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Prevent Duplicates: </span>
                <span style={{ fontWeight: 600, color: voucherType.preventDuplicates ? '#047857' : '#b91c1c' }}>
                  {voucherType.preventDuplicates ? 'Yes (Enforced)' : 'No'}
                </span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Starting Number: </span>
                <span style={{ fontWeight: 600 }}>{voucherType.startingNumber}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Restart Periodicity: </span>
                <span style={{ fontWeight: 600 }}>{voucherType.restartPeriodicity}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Width / Zero Padding: </span>
                <span style={{ fontWeight: 600 }}>
                  {voucherType.widthOfNumericalPart > 0
                    ? `${voucherType.widthOfNumericalPart} digits (${voucherType.prefillWithZero ? 'Padded with zero' : 'Unpadded'})`
                    : 'Auto width'}
                </span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Prefix / Suffix: </span>
                <span style={{ fontWeight: 600, fontFamily: 'monospace' }}>
                  Prefix: "{voucherType.prefix || ''}" / Suffix: "{voucherType.suffix || ''}"
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Voucher Behavior Options */}
          <div>
            <h4
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                margin: '0 0 0.5rem',
                borderBottom: '1px solid #dbeafe',
                paddingBottom: '0.3rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Sliders size={15} /> Behavior & Controls
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.6rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {voucherType.allowZeroValuedTransactions ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#94a3b8" />}
                <span>Allow Zero-Valued Transactions</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {voucherType.isOptionalByDefault ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#94a3b8" />}
                <span>Make 'Optional' as Default</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {voucherType.allowNarrationPerLedger ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#94a3b8" />}
                <span>Narration for each Ledger Line</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {voucherType.allowCommonNarration ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#94a3b8" />}
                <span>Provide Common Narration</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {voucherType.printAfterSaving ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#94a3b8" />}
                <span>Print Voucher after Saving</span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          className="modal-footer"
          style={{
            padding: '0.85rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                if (onEdit) onEdit(voucherType);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Edit size={15} /> Alter Voucher Type
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
