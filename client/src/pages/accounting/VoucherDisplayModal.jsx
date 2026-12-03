import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  FileText,
  Calendar,
  Building,
  User,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Clock,
  Printer,
  Ban,
  Send,
  Edit2,
  Layers,
  Target,
  Package,
  Boxes,
  Scale,
  Link2,
} from 'lucide-react';
import { postVoucher, cancelVoucher } from '../../api/vouchers.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';

export default function VoucherDisplayModal({
  isOpen,
  onClose,
  voucher,
  companyId,
  selectedCompany,
  canPost = false,
  canCancel = false,
  canUpdate = false,
  onEdit,
  onStatusChanged,
}) {
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);

  useSyncNotification(actionError, 'error', 'Voucher Action Error');

  if (!voucher) return null;

  const isPosted = voucher.status === 'posted';
  const isDraft = voucher.status === 'draft';
  const isCancelled = voucher.status === 'cancelled';

  const handlePostDirectly = async () => {
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await postVoucher(companyId, voucher._id);
      if (onStatusChanged) onStatusChanged(res.data?.voucher || res.voucher);
      onClose();
    } catch (err) {
      setActionError(err.response?.data?.error?.message || err.message || 'Failed to post voucher');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelReason.trim()) {
      setActionError('Cancellation reason is required.');
      return;
    }
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await cancelVoucher(companyId, voucher._id, cancelReason);
      setCancelModalOpen(false);
      setCancelReason('');
      if (onStatusChanged) onStatusChanged(res.data?.voucher || res.voucher);
      onClose();
    } catch (err) {
      setActionError(err.response?.data?.error?.message || err.message || 'Failed to cancel voucher');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <FileText size={20} color="#2563eb" />
            <span>Voucher Display: {voucher.voucherNumber}</span>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '0.2rem 0.65rem',
                borderRadius: '9999px',
                textTransform: 'uppercase',
                background: isPosted ? '#ecfdf5' : isDraft ? '#fffbeb' : '#fef2f2',
                color: isPosted ? '#047857' : isDraft ? '#b45309' : '#b91c1c',
                border: `1px solid ${isPosted ? '#a7f3d0' : isDraft ? '#fde68a' : '#fecaca'}`,
              }}
            >
              {voucher.status}
            </span>
          </div>
        }
        maxWidth="840px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Action Error */}
          {actionError && (
            <div
              style={{
                padding: '0.65rem 0.85rem',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '6px',
                color: '#b91c1c',
                fontSize: '0.85rem',
              }}
            >
              {actionError}
            </div>
          )}

          {/* Voucher Header Card */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '1rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '0.85rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Type</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e293b', marginTop: '2px' }}>
                {voucher.voucherType?.name || 'Voucher'}
              </div>
              {voucher.voucherType?.category &&
                voucher.voucherType.category.toLowerCase() !== (voucher.voucherType.name || '').toLowerCase() && (
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Category: {voucher.voucherType.category}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Number</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#2563eb', marginTop: '2px' }}>
                {voucher.voucherNumber}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Date</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                {voucher.date ? new Date(voucher.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Ref / Bill No.</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                {voucher.referenceNumber || 'N/A'}
              </div>
            </div>

            {voucher.party && (
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Party / Account</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f766e', marginTop: '2px' }}>
                  {typeof voucher.party === 'object' ? voucher.party.name : 'Linked Party'}
                </div>
              </div>
            )}

            {voucher.linkedInventoryVoucher && (
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Linked Inventory Voucher</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0ea5e9', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Link2 size={14} />
                  <span>{typeof voucher.linkedInventoryVoucher === 'object' ? voucher.linkedInventoryVoucher.voucherNumber : voucher.linkedInventoryVoucher}</span>
                </div>
              </div>
            )}
          </div>

          {/* Section A: Inventory Details (If integrated voucher) */}
          {Array.isArray(voucher.inventoryItems) && voucher.inventoryItems.length > 0 && (
            <div
              style={{
                border: '1px solid #99f6e4',
                borderRadius: '8px',
                overflow: 'hidden',
                background: '#ffffff',
                marginBottom: '1rem',
              }}
            >
              <div
                style={{
                  background: '#f0fdfa',
                  padding: '0.65rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid #99f6e4',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Package size={16} color="#0f766e" />
                  <span style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f766e' }}>
                    Section A: Inventory Details ({voucher.inventoryItems.length} items)
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#0f766e', fontWeight: 600 }}>
                  Subtotal: ₹{Number(voucher.inventorySubtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} • Tax: ₹{Number(voucher.inventoryTaxTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} • Grand Total: ₹{Number(voucher.inventoryGrandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                    <th style={{ padding: '0.5rem 0.75rem', width: '35px' }}>#</th>
                    <th style={{ padding: '0.5rem 0.75rem' }}>Stock Item</th>
                    <th style={{ padding: '0.5rem 0.75rem' }}>Warehouse / Godown</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>UOM</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Rate (₹)</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Taxable Amt (₹)</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>GST Rate</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>GST Amt (₹)</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {voucher.inventoryItems.map((item, idx) => {
                    const itemName = typeof item.stockItem === 'object' ? item.stockItem?.name : (item.itemName || 'Stock Item');
                    const itemCode = typeof item.stockItem === 'object' ? item.stockItem?.code : (item.itemCode || '');
                    const whName = typeof item.warehouse === 'object' ? item.warehouse?.name : 'Main Godown';

                    return (
                      <tr key={item._id || idx} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#94a3b8', fontWeight: 600 }}>{idx + 1}</td>
                        <td style={{ padding: '0.5rem 0.75rem' }}>
                          <span style={{ fontWeight: 600, color: '#1e293b' }}>{itemName}</span>
                          {itemCode && <span style={{ fontSize: '0.72rem', color: '#64748b', marginLeft: '4px' }}>[{itemCode}]</span>}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#475569' }}>{whName}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>{item.quantity}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                          <span style={{ background: '#f1f5f9', padding: '1px 5px', borderRadius: '3px', fontSize: '0.72rem' }}>
                            {item.uom || 'PCS'}
                          </span>
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>₹{Number(item.rate || 0).toFixed(2)}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                          ₹{Number(item.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>{item.gstRate || 0}%</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: '#64748b' }}>
                          ₹{Number(item.gstAmount || 0).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 700, color: '#0f766e' }}>
                          ₹{Number(item.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Section B: Accounting Postings Table */}
          <div
            style={{
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              background: '#ffffff',
            }}
          >
            <div
              style={{
                background: '#f8fafc',
                padding: '0.65rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <Scale size={16} color="#2563eb" />
              <span style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1e293b' }}>
                {Array.isArray(voucher.inventoryItems) && voucher.inventoryItems.length > 0
                  ? 'Section B: Accounting Ledger Postings'
                  : 'Accounting Ledger Postings'}
              </span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', width: '40px', color: '#64748b' }}>#</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', width: '80px', color: '#64748b' }}>Type</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', color: '#64748b' }}>Particulars (Ledger)</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', textAlign: 'right', width: '150px', color: '#64748b' }}>
                    Debit (₹)
                  </th>
                  <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', textAlign: 'right', width: '150px', color: '#64748b' }}>
                    Credit (₹)
                  </th>
                </tr>
              </thead>
              <tbody>
                {voucher.entries?.map((row, idx) => {
                  const isDr = row.type === 'Dr';
                  const ledgerName = row.ledger?.name || 'Unknown Ledger';
                  const groupName = row.ledger?.group?.name;
                  return (
                    <tr
                      key={row._id || idx}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                      }}
                    >
                      <td style={{ padding: '0.65rem 0.85rem', fontSize: '0.8rem', color: '#94a3b8', fontWeight: 600 }}>
                        {idx + 1}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem' }}>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            padding: '0.2rem 0.45rem',
                            borderRadius: '4px',
                            background: isDr ? '#eff6ff' : '#fff7ed',
                            color: isDr ? '#1d4ed8' : '#c2410c',
                            border: `1px solid ${isDr ? '#bfdbfe' : '#fed7aa'}`,
                          }}
                        >
                          {row.type}
                        </span>
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem' }}>
                        <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.88rem' }}>{ledgerName}</div>
                        {groupName && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Under: {groupName}</div>
                        )}
                        {row.narration && (
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '2px' }}>
                            {row.narration}
                          </div>
                        )}
                        {Array.isArray(row.costCentreAllocations) && row.costCentreAllocations.length > 0 && (
                          <div
                            style={{
                              marginTop: '0.45rem',
                              padding: '0.45rem 0.65rem',
                              backgroundColor: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                color: '#4338ca',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                marginBottom: '0.25rem',
                              }}
                            >
                              <Target size={12} color="#4f46e5" />
                              <span>Cost Centre Allocations:</span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                              {row.costCentreAllocations.map((alloc, aIdx) => (
                                <div
                                  key={alloc._id || aIdx}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    fontSize: '0.74rem',
                                    color: '#334155',
                                  }}
                                >
                                  <span>
                                    • {alloc.costCentre?.name || 'Cost Centre'}
                                    {alloc.costCategory?.name && (
                                      <span style={{ color: '#64748b' }}> ({alloc.costCategory.name})</span>
                                    )}
                                  </span>
                                  <span style={{ fontWeight: 600, color: '#0f172a' }}>
                                    ₹
                                    {Number(alloc.amount).toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })}
                                    {alloc.percentage !== undefined && alloc.percentage !== null && (
                                      <span style={{ color: '#64748b', fontWeight: 400, marginLeft: '0.35rem' }}>
                                        ({alloc.percentage}%)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: isDr ? 700 : 400, color: isDr ? '#1d4ed8' : '#cbd5e1' }}>
                        {isDr
                          ? Number(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                          : '-'}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: !isDr ? 700 : 400, color: !isDr ? '#c2410c' : '#cbd5e1' }}>
                        {!isDr
                          ? Number(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                          : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                  <td colSpan={3} style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#1e293b', textAlign: 'right' }}>
                    Total (₹)
                  </td>
                  <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 800, color: '#1d4ed8', fontSize: '0.95rem' }}>
                    ₹{voucher.totalDebit?.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 800, color: '#c2410c', fontSize: '0.95rem' }}>
                    ₹{voucher.totalCredit?.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Common Narration */}
          {voucher.narration && (
            <div
              style={{
                padding: '0.75rem 1rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
              }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Narration
              </div>
              <div style={{ fontSize: '0.88rem', color: '#1e293b', marginTop: '3px' }}>
                {voucher.narration}
              </div>
            </div>
          )}

          {/* Cancellation Info (if cancelled) */}
          {isCancelled && (
            <div
              style={{
                padding: '0.75rem 1rem',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#991b1b', fontWeight: 700, fontSize: '0.82rem' }}>
                <XCircle size={16} />
                <span>Cancelled On: {voucher.cancelledAt ? new Date(voucher.cancelledAt).toLocaleString() : 'N/A'}</span>
              </div>
              {voucher.cancellationReason && (
                <div style={{ fontSize: '0.82rem', color: '#7f1d1d', marginTop: '4px' }}>
                  <strong>Reason:</strong> {voucher.cancellationReason}
                </div>
              )}
            </div>
          )}

          {/* Audit Trail Details */}
          <div
            style={{
              display: 'flex',
              gap: '1.5rem',
              flexWrap: 'wrap',
              fontSize: '0.75rem',
              color: '#94a3b8',
              borderTop: '1px solid #e2e8f0',
              paddingTop: '0.75rem',
            }}
          >
            <div>
              Created By: <strong>{voucher.createdBy?.name || 'System User'}</strong>
            </div>
            {voucher.updatedBy && (
              <div>
                Updated By: <strong>{voucher.updatedBy?.name || 'Super Admin'}</strong>
              </div>
            )}
            {voucher.postedAt && (
              <div>
                Posted At: <strong>{new Date(voucher.postedAt).toLocaleString()}</strong>
              </div>
            )}
            <div>
              Last Updated: <strong>{new Date(voucher.updatedAt).toLocaleString()}</strong>
            </div>
            {voucher.editHistory && voucher.editHistory.length > 0 && (
              <div style={{ color: '#2563eb', fontWeight: 600 }}>
                • Edited {voucher.editHistory.length} time(s) by Super Admin
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid #e2e8f0',
              paddingTop: '0.75rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrint}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
              >
                <Printer size={15} />
                <span>Print</span>
              </button>

              {!isCancelled && canCancel && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCancelModalOpen(true)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.8rem',
                    color: '#ef4444',
                    borderColor: '#fecaca',
                  }}
                >
                  <Ban size={15} />
                  <span>Cancel Voucher</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {isDraft && canUpdate && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    onClose();
                    if (onEdit) onEdit(voucher);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
                >
                  <Edit2 size={15} />
                  <span>Edit Draft</span>
                </button>
              )}

              {isDraft && canPost && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handlePostDirectly}
                  disabled={actionLoading || voucher.difference !== 0}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  <Send size={15} />
                  <span>{actionLoading ? 'Posting...' : 'Post Voucher'}</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                style={{ fontSize: '0.8rem', padding: '0.45rem 1rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Cancellation Reason Confirmation Modal */}
      {cancelModalOpen && (
        <Modal
          isOpen={cancelModalOpen}
          onClose={() => setCancelModalOpen(false)}
          title="Confirm Voucher Cancellation"
          maxWidth="480px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ fontSize: '0.85rem', color: '#475569' }}>
              Are you sure you want to cancel voucher <strong>{voucher.voucherNumber}</strong>? Cancelled
              vouchers remain in the system for accounting audit compliance and cannot be un-cancelled.
            </p>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#334155',
                  marginBottom: '0.35rem',
                }}
              >
                Cancellation Reason <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <textarea
                className="form-control"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Invoiced under incorrect party; duplicate entry; replaced by JV-101"
                style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCancelModalOpen(false)}
                disabled={actionLoading}
              >
                Go Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmCancel}
                disabled={actionLoading || !cancelReason.trim()}
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
              >
                {actionLoading ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

