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
import { cancelVoucher } from '../../api/vouchers.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { describeVoucher, isProvisionalVoucherType, postDraftVoucher, saveWarnings } from '../../utils/voucherEntry.js';

function formatVoucherDate(val) {
  if (!val) return 'Not Provided';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
    if (/^\d{4}-\d{2}-\d{2}T00:00:00/.test(trimmed)) {
      return new Date(trimmed).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  const dt = new Date(val);
  if (isNaN(dt.getTime())) return 'Not Provided';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatINRValue(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function VoucherDisplayModal({
  isOpen,
  onClose,
  voucher,
  companyId,
  selectedCompany,
  canPost = false,
  canCancel = false,
  canUpdate = false,
  canCorrect = false,
  canOverrideCredit = false,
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
  const isProvisional = isDraft && isProvisionalVoucherType(voucher.voucherType);

  const entriesList = Array.isArray(voucher.entries) ? voucher.entries : [];
  const hasEntries = entriesList.length > 0;

  const computedTotalDebit = Number.isFinite(Number(voucher.totalDebit))
    ? Number(voucher.totalDebit)
    : entriesList.filter((e) => e.type === 'Dr').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const computedTotalCredit = Number.isFinite(Number(voucher.totalCredit))
    ? Number(voucher.totalCredit)
    : entriesList.filter((e) => e.type === 'Cr').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const computedDifference = Math.round(Math.abs(computedTotalDebit - computedTotalCredit) * 100) / 100;

  // Resolve actual party/account name from populated party or fallback to party ledger row
  const resolvedPartyObj =
    voucher.party && typeof voucher.party === 'object' && voucher.party.name
      ? voucher.party
      : entriesList.find((e) => {
          const led = e.ledger;
          if (!led || typeof led !== 'object' || !led.name) return false;
          const accType = (led.accountType || '').toLowerCase();
          const grpName = (led.group?.name || '').toLowerCase();
          return (
            accType === 'customer' ||
            accType === 'vendor' ||
            grpName.includes('debtor') ||
            grpName.includes('creditor')
          );
        })?.ledger || null;
  const resolvedPartyName = resolvedPartyObj?.name || null;
  const allocatedBills = voucher.billAllocations || [];
  const allocationLabel = billAllocationLabel(voucher.allocationMethod, allocatedBills.length > 0);

  const branchDisplay =
    voucher.branch && typeof voucher.branch === 'object' && voucher.branch.name
      ? `${voucher.branch.name}${voucher.branch.code ? ` (${voucher.branch.code})` : ''}`
      : 'Not assigned';

  const supplyJurisdictionLabel =
    voucher.isInterstate === true || voucher.gstSupplyType === 'inter'
      ? 'Inter-State (IGST)'
      : voucher.isInterstate === false || voucher.gstSupplyType === 'intra'
      ? 'Intra-State (CGST + SGST)'
      : null;

  const handlePostDirectly = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await postDraftVoucher(companyId, voucher._id, canOverrideCredit);
      notify.success(`${describeVoucher(voucher)} posted.`);
      const warnings = saveWarnings(res);
      if (warnings) notify.warning(warnings, { duration: 12000 });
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
      notify.success(`${describeVoucher(voucher)} cancelled.`);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <FileText size={20} color="#2563eb" />
            <span>Voucher Display: {voucher.voucherNumber}</span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.2rem 0.65rem',
                borderRadius: '9999px',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                background: isPosted ? '#ecfdf5' : isDraft ? '#fffbeb' : '#fef2f2',
                color: isPosted ? '#047857' : isDraft ? '#b45309' : '#b91c1c',
                border: `1px solid ${isPosted ? '#a7f3d0' : isDraft ? '#fde68a' : '#fecaca'}`,
              }}
            >
              {isPosted ? 'Posted' : isProvisional ? 'Provisional' : isDraft ? 'Draft' : 'Cancelled'}
            </span>
          </div>
        }
        maxWidth="min(940px, 95vw)"
      >
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem', padding: '1.25rem 1.5rem' }}>
          {/* Status Indicator Banner */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              padding: '0.55rem 0.9rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 600,
              background: isPosted ? '#ecfdf5' : isDraft ? '#fffbeb' : '#fef2f2',
              color: isPosted ? '#065f46' : isDraft ? '#92400e' : '#991b1b',
              border: `1px solid ${isPosted ? '#a7f3d0' : isDraft ? '#fde68a' : '#fecaca'}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              {isPosted ? <CheckCircle2 size={16} /> : isDraft ? <Clock size={16} /> : <XCircle size={16} />}
              <span>
                {isPosted
                  ? 'Posted Voucher — Recorded in accounting books and ledger balances.'
                  : isProvisional
                  ? 'Provisional Voucher — Kept for reference only. It never affects ledgers or reports and cannot be posted.'
                  : isDraft
                  ? 'Draft Voucher — Saved as draft only; not yet posted to accounting ledgers.'
                  : 'Cancelled Voucher — Voided and excluded from ledger balances.'}
              </span>
            </div>
            {isDraft && computedDifference > 0.01 && (
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b45309' }}>
                Unbalanced Draft (Diff: ₹{formatINRValue(computedDifference)})
              </span>
            )}
          </div>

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
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '0.85rem 1rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Type</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#1e293b', marginTop: '2px' }}>
                {voucher.voucherType?.name || 'Voucher'}
              </div>
              {voucher.voucherType?.category &&
                voucher.voucherType.category.toLowerCase() !== (voucher.voucherType.name || '').toLowerCase() && (
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Category: {voucher.voucherType.category}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Number</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#2563eb', marginTop: '2px', wordBreak: 'break-word' }}>
                {voucher.voucherNumber}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Voucher Date</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                {formatVoucherDate(voucher.date)}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Ref / Bill No.</div>
              <div
                style={{
                  fontSize: '0.9rem',
                  fontWeight: voucher.referenceNumber ? 600 : 500,
                  color: voucher.referenceNumber ? '#1e293b' : '#94a3b8',
                  marginTop: '2px',
                  wordBreak: 'break-word',
                }}
              >
                {voucher.referenceNumber?.trim() ? voucher.referenceNumber : 'Not Provided'}
              </div>
              {voucher.referenceDate && (
                <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '1px' }}>
                  Ref Date: {formatVoucherDate(voucher.referenceDate)}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Branch</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                {branchDisplay}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Party / Account</div>
              <div
                style={{
                  fontSize: '0.9rem',
                  fontWeight: resolvedPartyName ? 700 : 500,
                  color: resolvedPartyName ? '#0f766e' : '#94a3b8',
                  marginTop: '2px',
                }}
              >
                {resolvedPartyName || 'Not Applicable'}
              </div>
              {resolvedPartyObj?.taxDetails?.gstin && (
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>
                  GSTIN: {resolvedPartyObj.taxDetails.gstin}
                </div>
              )}
            </div>

            {supplyJurisdictionLabel && (
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>GST Supply Type</div>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f766e', marginTop: '2px' }}>
                  {supplyJurisdictionLabel}
                </div>
              </div>
            )}

            {voucher.linkedInventoryVoucher && (
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Linked Inventory Voucher</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0ea5e9', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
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
                flexShrink: 0,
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

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: '720px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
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
            </div>
          )}

          {/* Section B: Accounting Postings Table */}
          <div
            style={{
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              flexShrink: 0,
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
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: '620px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', width: '40px', color: '#64748b' }}>#</th>
                    <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', width: '80px', color: '#64748b' }}>Type</th>
                    <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', color: '#64748b' }}>Particulars (Ledger)</th>
                    <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', textAlign: 'right', width: '155px', color: '#64748b', whiteSpace: 'nowrap' }}>
                      Debit (₹)
                    </th>
                    <th style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', textAlign: 'right', width: '155px', color: '#64748b', whiteSpace: 'nowrap' }}>
                      Credit (₹)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {!hasEntries ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '1.75rem 1rem', textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                        No ledger entries recorded for this voucher yet.
                      </td>
                    </tr>
                  ) : (
                    entriesList.map((row, idx) => {
                      const isDr = row.type === 'Dr';
                      const ledgerName = row.ledger?.name || 'Unknown Ledger';
                      const groupName = row.ledger?.group?.name;
                      const amt = Number(row.amount);
                      const hasValidAmount = Number.isFinite(amt);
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
                                        ₹{formatINRValue(alloc.amount)}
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
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: isDr ? 700 : 400, color: isDr ? '#1d4ed8' : '#cbd5e1', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                            {isDr ? (hasValidAmount ? `₹${formatINRValue(amt)}` : '—') : '—'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: !isDr ? 700 : 400, color: !isDr ? '#c2410c' : '#cbd5e1', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                            {!isDr ? (hasValidAmount ? `₹${formatINRValue(amt)}` : '—') : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                    <td colSpan={3} style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#1e293b', textAlign: 'right' }}>
                      Total (₹)
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 800, color: hasEntries ? '#1d4ed8' : '#94a3b8', fontSize: '0.95rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {hasEntries ? `₹${formatINRValue(computedTotalDebit)}` : '—'}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 800, color: hasEntries ? '#c2410c' : '#94a3b8', fontSize: '0.95rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {hasEntries ? `₹${formatINRValue(computedTotalCredit)}` : '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Bill Allocation */}
          {allocationLabel && (
            <div
              data-testid="voucher-bill-allocation"
              style={{ padding: '0.75rem 1rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.85rem', color: '#1e293b' }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Bill Allocation</div>
              <div style={{ fontWeight: 700, marginTop: '2px' }}>{allocationLabel}</div>
              {allocatedBills.map((bill, idx) => (
                <div key={`${bill.billVoucher || bill.billReference}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', marginTop: '0.3rem' }}>
                  <span>{bill.billReference}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>₹{formatINRValue(bill.allocatedAmount || 0)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Common Narration */}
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
            <div
              style={{
                fontSize: '0.88rem',
                color: voucher.narration?.trim() ? '#1e293b' : '#94a3b8',
                fontStyle: voucher.narration?.trim() ? 'normal' : 'italic',
                marginTop: '3px',
              }}
            >
              {voucher.narration?.trim() ? voucher.narration : 'No narration provided.'}
            </div>
          </div>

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
                Updated By: <strong>{voucher.updatedBy?.name || 'Updated User'}</strong>
              </div>
            )}
            {voucher.postedAt && (
              <div>
                Posted At: <strong>{new Date(voucher.postedAt).toLocaleString('en-IN')}</strong>
              </div>
            )}
            {voucher.updatedAt && (
              <div>
                Last Updated: <strong>{new Date(voucher.updatedAt).toLocaleString('en-IN')}</strong>
              </div>
            )}
            {voucher.editHistory && voucher.editHistory.length > 0 && (
              <div style={{ color: '#2563eb', fontWeight: 600 }}>
                • Edited {voucher.editHistory.length} time(s)
              </div>
            )}
          </div>
        </div>

        {/* Pinned Footer Action Buttons */}
        <div
          className="modal-footer"
          style={{
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.65rem',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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

            {isPosted && canCorrect && onEdit && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onEdit(voucher);
                }}
                title="Reverse this voucher and post a corrected one"
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
              >
                <Edit2 size={15} />
                <span>Correct Voucher</span>
              </button>
            )}

            {isDraft && canPost && !isProvisional && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handlePostDirectly}
                disabled={actionLoading || !hasEntries || computedDifference > 0.01}
                title={
                  !hasEntries
                    ? 'Add balanced ledger entries before posting'
                    : computedDifference > 0.01
                    ? 'Debit and Credit totals must balance before posting'
                    : 'Post voucher to accounting books'
                }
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
      </Modal>

      {/* Cancellation Reason Confirmation Modal */}
      {cancelModalOpen && (
        <Modal
          isOpen={cancelModalOpen}
          onClose={() => setCancelModalOpen(false)}
          title="Confirm Voucher Cancellation"
          maxWidth="480px"
        >
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ fontSize: '0.85rem', color: '#475569' }}>
              Are you sure you want to cancel <strong>{describeVoucher(voucher)}</strong>? Cancelled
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
          </div>
          <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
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
        </Modal>
      )}
    </>
  );
}

