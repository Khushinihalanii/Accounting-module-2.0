import React, { useState } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { postInventoryVoucher, cancelInventoryVoucher } from '../../api/inventoryVouchers.js';
import Modal from '../../components/common/Modal.jsx';
import {
  Boxes,
  Calendar,
  Building2,
  GitBranch,
  ArrowRightLeft,
  CheckCircle2,
  Ban,
  Clock,
  Printer,
  Link2,
  Eye,
  Layers,
  Tag,
  User,
} from 'lucide-react';

export default function InventoryVoucherDisplayModal({
  isOpen,
  onClose,
  voucher,
  onPostSuccess,
  onCancelSuccess,
}) {
  const { selectedCompany } = useCompany();
  const [loading, setLoading] = useState(false);
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  if (!voucher) return null;

  const handlePost = async () => {
    if (!window.confirm('Post this inventory voucher and update godown stock movements?')) return;
    try {
      setLoading(true);
      const res = await postInventoryVoucher(selectedCompany._id, voucher._id);
      if (res.success) {
        alert('Inventory voucher posted successfully!');
        if (onPostSuccess) onPostSuccess();
        onClose();
      } else {
        alert(res.message || 'Failed to post voucher');
      }
    } catch (err) {
      alert(err.message || 'Error posting voucher');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      alert('Please enter a cancellation reason');
      return;
    }
    try {
      setLoading(true);
      const res = await cancelInventoryVoucher(selectedCompany._id, voucher._id, cancelReason);
      if (res.success) {
        alert('Inventory voucher cancelled successfully!');
        if (onCancelSuccess) onCancelSuccess();
        onClose();
      } else {
        alert(res.message || 'Failed to cancel voucher');
      }
    } catch (err) {
      alert(err.message || 'Error cancelling voucher');
    } finally {
      setLoading(false);
    }
  };

  const isTransfer = voucher.voucherType === 'Stock Transfer';
  const isVerificationOrRecon =
    voucher.voucherType === 'Physical Stock Verification' ||
    voucher.voucherType === 'Stock Reconciliation';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Boxes size={20} style={{ color: '#4f46e5' }} />
          <span>Inventory Voucher: {voucher.voucherNumber}</span>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '0.2rem 0.5rem',
              borderRadius: '4px',
              background:
                voucher.status === 'posted'
                  ? '#ecfdf5'
                  : voucher.status === 'draft'
                  ? '#fffbeb'
                  : '#fef2f2',
              color:
                voucher.status === 'posted'
                  ? '#047857'
                  : voucher.status === 'draft'
                  ? '#b45309'
                  : '#b91c1c',
              textTransform: 'capitalize',
            }}
          >
            {voucher.status}
          </span>
        </div>
      }
      maxWidth="950px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
        {/* Info Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            fontSize: '0.82rem',
          }}
        >
          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Voucher Type</div>
            <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
              {voucher.voucherType}
            </div>
          </div>

          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Date</div>
            <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
              {voucher.date ? new Date(voucher.date).toLocaleDateString('en-IN') : '-'}
            </div>
          </div>

          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Branch</div>
            <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
              {voucher.branch?.name || 'Head Office'}
            </div>
          </div>

          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Party / Supplier / Customer</div>
            <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
              {voucher.party?.name || 'Internal Warehouse Transaction'}
            </div>
          </div>

          {isTransfer ? (
            <>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Source Godown (Out)</div>
                <div style={{ fontWeight: 600, color: '#1d4ed8', marginTop: '0.15rem' }}>
                  {voucher.sourceWarehouse?.name || '-'}
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Destination Godown (In)</div>
                <div style={{ fontWeight: 600, color: '#047857', marginTop: '0.15rem' }}>
                  {voucher.destinationWarehouse?.name || '-'}
                </div>
              </div>
            </>
          ) : (
            <div>
              <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Godown / Warehouse</div>
              <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
                {voucher.items?.[0]?.warehouse?.name || voucher.sourceWarehouse?.name || 'Main Godown'}
              </div>
            </div>
          )}

          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Reference #</div>
            <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.15rem' }}>
              {voucher.referenceNumber || 'N/A'}
            </div>
          </div>

          {/* Linking Badge / Link Status */}
          <div>
            <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Accounting Link Status</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.15rem' }}>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.45rem',
                  borderRadius: '4px',
                  background: voucher.linkingStatus === 'linked' ? '#ecfdf5' : '#fef2f2',
                  color: voucher.linkingStatus === 'linked' ? '#047857' : '#b91c1c',
                  border: `1px solid ${voucher.linkingStatus === 'linked' ? '#a7f3d0' : '#fecaca'}`,
                }}
              >
                {voucher.linkingStatus || 'Unlinked'}
              </span>
              {voucher.linkedAccountingVoucher && (
                <span style={{ fontSize: '0.75rem', color: '#4f46e5', fontWeight: 600 }}>
                  ({voucher.linkedAccountingVoucher.voucherNumber || 'Linked'})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <div style={{ padding: '0.65rem 0.85rem', background: '#f1f5f9', fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>
            Transacted Stock Items ({voucher.items?.length || 0})
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '0.6rem 0.75rem' }}>#</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Item Details</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Godown</th>
                  {isVerificationOrRecon && (
                    <>
                      <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Sys Qty</th>
                      <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Counted</th>
                      <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Variance</th>
                    </>
                  )}
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Quantity</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>UOM</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Rate (₹)</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Taxable (₹)</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>GST (₹)</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Total (₹)</th>
                </tr>
              </thead>
              <tbody>
                {(voucher.items || []).map((it, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.55rem 0.75rem', color: '#94a3b8' }}>{idx + 1}</td>
                    <td style={{ padding: '0.55rem 0.75rem', fontWeight: 600, color: '#1e293b' }}>
                      {it.itemName || it.stockItem?.name || 'Stock Item'}
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        Code: {it.itemCode || it.stockItem?.code || 'N/A'}
                      </div>
                    </td>
                    <td style={{ padding: '0.55rem 0.75rem', color: '#475569' }}>
                      {it.warehouse?.name || 'Main Godown'}
                    </td>
                    {isVerificationOrRecon && (
                      <>
                        <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right' }}>{it.systemQuantity ?? 0}</td>
                        <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>{it.countedQuantity ?? 0}</td>
                        <td
                          style={{
                            padding: '0.55rem 0.75rem',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: (it.varianceQuantity || 0) >= 0 ? '#047857' : '#dc2626',
                          }}
                        >
                          {(it.varianceQuantity || 0) > 0 ? `+${it.varianceQuantity}` : it.varianceQuantity || 0}
                        </td>
                      </>
                    )}
                    <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                      {it.quantity}
                    </td>
                    <td style={{ padding: '0.55rem 0.75rem', color: '#64748b' }}>{it.uom || 'PCS'}</td>
                    <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right' }}>
                      ₹{(it.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right' }}>
                      ₹{(it.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', color: '#64748b' }}>
                      ₹{(it.gstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: 600, color: '#1e293b' }}>
                      ₹{(it.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Narration & Totals Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1rem', alignItems: 'flex-start' }}>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Narration / Remarks</div>
            <div style={{ fontSize: '0.82rem', color: '#334155', marginTop: '0.3rem', fontStyle: voucher.narration ? 'normal' : 'italic' }}>
              {voucher.narration || 'No narration entered for this inventory transaction.'}
            </div>

            {voucher.cancelReason && (
              <div style={{ marginTop: '0.75rem', padding: '0.5rem', background: '#fef2f2', borderRadius: '6px', color: '#b91c1c', fontSize: '0.78rem' }}>
                <strong>Cancellation Reason:</strong> {voucher.cancelReason}
              </div>
            )}
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem 1rem', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
              <span>Taxable Subtotal:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                ₹{(voucher.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
              <span>GST Total:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                ₹{(voucher.taxTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '1px solid #cbd5e1',
                paddingTop: '0.45rem',
                marginTop: '0.2rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                color: '#4f46e5',
              }}
            >
              <span>Grand Total:</span>
              <span>₹{(voucher.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        {/* Cancellation inline input */}
        {showCancelPrompt && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.85rem' }}>
            <div style={{ fontWeight: 600, color: '#b91c1c', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
              Confirm Cancellation
            </div>
            <input
              type="text"
              className="form-control"
              placeholder="Reason for cancelling this voucher..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              style={{ fontSize: '0.82rem', marginBottom: '0.5rem' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCancelPrompt(false)}
                style={{ fontSize: '0.78rem' }}
              >
                Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626', fontSize: '0.78rem' }}
                onClick={handleCancel}
                disabled={loading || !cancelReason.trim()}
              >
                {loading ? 'Cancelling...' : 'Confirm Rollback & Cancel'}
              </button>
            </div>
          </div>
        )}

        {/* Actions Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.print()}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
            >
              <Printer size={14} />
              <span>Print Slip</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {voucher.status === 'draft' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handlePost}
                disabled={loading}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
              >
                <CheckCircle2 size={14} />
                <span>Post Voucher Now</span>
              </button>
            )}

            {voucher.status === 'posted' && !showCancelPrompt && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCancelPrompt(true)}
                disabled={loading}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: '#dc2626' }}
              >
                <Ban size={14} />
                <span>Cancel Voucher</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ fontSize: '0.8rem' }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
