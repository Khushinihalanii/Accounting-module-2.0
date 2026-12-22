import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { formatINR } from '../../utils/currency.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { safeAttachmentHref } from '../../utils/urlSanitizer.js';
import {
  FileText,
  Printer,
  CheckCircle2,
  XCircle,
  Paperclip,
  Download,
  AlertCircle,
} from 'lucide-react';

export default function VendorBillDisplayModal({
  isOpen,
  onClose,
  bill,
  onPostDraft,
  onCancelBill,
  canPost = false,
  canCancel = false,
}) {
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState('');

  useSyncNotification(actionError, 'error', 'Vendor Bill Action Error');

  if (!isOpen || !bill) return null;

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  const handlePost = async () => {
    try {
      setProcessing(true);
      setActionError('');
      await onPostDraft?.(bill);
      onClose();
    } catch (err) {
      setActionError(err?.message || 'Failed to post draft vendor bill.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelReason.trim()) {
      setActionError('Please enter a cancellation reason.');
      return;
    }
    try {
      setProcessing(true);
      setActionError('');
      await onCancelBill?.(bill, cancelReason.trim());
      setCancelMode(false);
      setCancelReason('');
      onClose();
    } catch (err) {
      setActionError(err?.message || 'Failed to cancel vendor bill.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <FileText size={18} color="#dc2626" />
          <span>Vendor Bill — {bill.billNumber}</span>
        </div>
      }
      maxWidth="880px"
    >
      <div style={{ maxHeight: 'calc(88vh - 70px)', overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {actionError && (
          <div style={{ padding: '0.65rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#991b1b', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <AlertCircle size={15} />
            <span>{actionError}</span>
          </div>
        )}

        {/* Header Metadata */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', backgroundColor: '#f8fafc', padding: '0.9rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Vendor / Creditor</div>
            <div style={{ fontWeight: 700, color: '#0f172a' }}>{bill.vendorName || bill.vendorLedger?.name}</div>
            {bill.vendorGstin && <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#475569' }}>GSTIN: {bill.vendorGstin}</div>}
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Bill Date / Due Date</div>
            <div style={{ fontWeight: 600 }}>{formatDate(bill.billDate)}</div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Due: {formatDate(bill.dueDate)}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Supplier Inv # & Supply</div>
            <div style={{ fontWeight: 600 }}>{bill.vendorInvoiceNumber || '—'}</div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{bill.supplyType} {bill.isRcm ? '• RCM' : ''}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Status & Payment</div>
            <div style={{ fontWeight: 700, textTransform: 'uppercase', color: bill.status === 'cancelled' ? '#dc2626' : bill.status === 'draft' ? '#d97706' : '#059669' }}>
              {bill.status} {bill.paymentStatus ? `• ${bill.paymentStatus}` : ''}
            </div>
            {bill.voucherNumber && <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#475569' }}>Voucher: {bill.voucherNumber}</div>}
          </div>
        </div>

        {/* Line Items */}
        <table className="erp-table" style={{ fontSize: '0.8rem' }}>
          <thead>
            <tr>
              <th>Description</th>
              <th>HSN/SAC</th>
              <th style={{ textAlign: 'right' }}>Qty</th>
              <th style={{ textAlign: 'right' }}>Rate</th>
              <th style={{ textAlign: 'right' }}>Taxable</th>
              <th style={{ textAlign: 'right' }}>GST</th>
              <th style={{ textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(bill.items || []).map((it, idx) => (
              <tr key={idx}>
                <td>{it.description}</td>
                <td style={{ fontFamily: 'monospace' }}>{it.hsnSacCode || '—'}</td>
                <td style={{ textAlign: 'right' }}>{it.quantity} {it.unit}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.rate)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.taxableAmount)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.gstAmount)} ({it.gstRate || 0}%)</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{formatINR(it.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Tax, TDS & Settlement */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem', fontSize: '0.8rem' }}>
            <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '0.4rem' }}>Tax & TDS Breakdown</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Taxable Amount:</span><strong>{formatINR(bill.taxableTotal)}</strong></div>
            {bill.cgstTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Input CGST:</span><span>{formatINR(bill.cgstTotal)}</span></div>}
            {bill.sgstTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Input SGST:</span><span>{formatINR(bill.sgstTotal)}</span></div>}
            {bill.igstTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Input IGST:</span><span>{formatINR(bill.igstTotal)}</span></div>}
            {bill.otherCharges > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Other Charges:</span><span>{formatINR(bill.otherCharges)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem', fontWeight: 600 }}><span>Gross Bill Value:</span><span>{formatINR(bill.totalAmount)}</span></div>
            {bill.tdsApplicable && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem', color: '#7e22ce', fontWeight: 600 }}>
                <span>TDS Deducted ({bill.tdsSection} @ {bill.tdsRate}%):</span>
                <span>- {formatINR(bill.tdsAmount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem', marginTop: '0.35rem', fontWeight: 700, fontSize: '0.9rem' }}>
              <span>Net Payable to Vendor:</span><span style={{ color: '#dc2626' }}>{formatINR(bill.netPayableAmount)}</span>
            </div>
          </div>

          <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.85rem', fontSize: '0.8rem' }}>
            <div style={{ fontWeight: 700, color: '#991b1b', marginBottom: '0.4rem' }}>Payable Balance Status</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Net Vendor Liability:</span><strong>{formatINR(bill.netPayableAmount)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Paid / Adjusted:</span><strong style={{ color: '#059669' }}>{formatINR(bill.settledAmount || 0)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #fca5a5', paddingTop: '0.35rem', marginTop: '0.35rem', fontWeight: 800, fontSize: '0.92rem' }}>
              <span>Balance Due:</span><span style={{ color: (bill.balanceDue || 0) > 0 ? '#dc2626' : '#059669' }}>{formatINR(bill.balanceDue ?? bill.netPayableAmount)}</span>
            </div>
            {bill.settlementRecords?.length > 0 && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.73rem', color: '#475569' }}>
                <strong>Payments / Debit Notes:</strong> {bill.settlementRecords.map((s) => `${s.voucherNumber} (${formatINR(s.amount)})`).join(', ')}
              </div>
            )}
          </div>
        </div>

        {bill.narration && (
          <div style={{ fontSize: '0.8rem', color: '#475569', backgroundColor: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <strong>Narration:</strong> {bill.narration}
          </div>
        )}

        {bill.attachment?.fileName && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', backgroundColor: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Paperclip size={14} /> Attachment: <strong>{bill.attachment.fileName}</strong></span>
            {safeAttachmentHref(bill.attachment.dataUrl) && (
              <a href={safeAttachmentHref(bill.attachment.dataUrl)} download={bill.attachment.fileName} style={{ color: '#dc2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none' }}>
                <Download size={14} /> Download
              </a>
            )}
          </div>
        )}

        {cancelMode && (
          <div style={{ padding: '0.85rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#991b1b' }}>Cancel Vendor Bill & Linked Purchase Voucher</div>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Enter mandatory cancellation reason..."
              style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #fca5a5', fontSize: '0.82rem', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCancelMode(false)}>Back</button>
              <button type="button" className="btn btn-primary" disabled={processing} onClick={handleCancelConfirm} style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}>
                {processing ? 'Cancelling...' : 'Confirm Cancel Bill'}
              </button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Printer size={14} /> Print
          </button>

          <div style={{ display: 'flex', gap: '0.6rem' }}>
            {bill.status === 'draft' && canPost && (
              <button type="button" className="btn btn-primary" disabled={processing} onClick={handlePost} style={{ backgroundColor: '#059669', borderColor: '#059669', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <CheckCircle2 size={14} /> {processing ? 'Posting...' : 'Post Draft Bill'}
              </button>
            )}
            {bill.status !== 'cancelled' && canCancel && !cancelMode && (
              <button type="button" className="btn btn-secondary" onClick={() => setCancelMode(true)} style={{ color: '#dc2626', borderColor: '#fecaca', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <XCircle size={14} /> Cancel Bill
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
