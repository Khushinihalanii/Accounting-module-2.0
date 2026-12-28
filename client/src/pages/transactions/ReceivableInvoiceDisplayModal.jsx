import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import VoucherDisplayModal from '../accounting/VoucherDisplayModal.jsx';
import { receivableInvoicesApi } from '../../api/receivableInvoices.js';
import { getVoucher } from '../../api/vouchers.js';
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
  Eye,
  BookOpen,
  History,
  ExternalLink,
  Receipt,
} from 'lucide-react';

export default function ReceivableInvoiceDisplayModal({
  isOpen,
  onClose,
  invoice,
  initialTab = 'overview',
  companyId,
  selectedCompany,
  onPostDraft,
  onCancelInvoice,
  onRecordReceipt,
  canPost = false,
  canCancel = false,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || 'overview');
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [voucherModalData, setVoucherModalData] = useState(null);
  const [loadingVoucher, setLoadingVoucher] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'overview');
      setCancelMode(false);
      setCancelReason('');
      setActionError('');
      setVoucherModalData(null);
    }
  }, [isOpen, invoice?._id, initialTab]);

  useSyncNotification(actionError, 'error', 'Invoice Action Error');

  if (!isOpen || !invoice) return null;

  const effectiveCompanyId = companyId || invoice.company?._id || invoice.company || selectedCompany?._id;
  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const formatDateTime = (d) =>
    d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

  const handlePost = async () => {
    try {
      setProcessing(true);
      setActionError('');
      await onPostDraft?.(invoice);
      onClose();
    } catch (err) {
      setActionError(err?.message || 'Failed to post draft invoice.');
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
      await onCancelInvoice?.(invoice, cancelReason.trim());
      setCancelMode(false);
      setCancelReason('');
      onClose();
    } catch (err) {
      setActionError(err?.message || 'Failed to cancel invoice.');
    } finally {
      setProcessing(false);
    }
  };

  const handlePdfAction = async (mode) => {
    if (!effectiveCompanyId || !invoice?._id) return;
    setActionError('');
    setPdfBusy(true);
    try {
      if (mode === 'preview') {
        await receivableInvoicesApi.previewPdf(effectiveCompanyId, invoice._id);
      } else if (mode === 'download') {
        await receivableInvoicesApi.downloadPdf(effectiveCompanyId, invoice._id, invoice.invoiceNumber);
      } else if (mode === 'print') {
        await receivableInvoicesApi.printPdf(effectiveCompanyId, invoice._id);
      }
    } catch (err) {
      setActionError(err?.message || 'Unable to generate invoice PDF right now.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleOpenVoucher = async (voucherId) => {
    if (!effectiveCompanyId || !voucherId) return;
    setActionError('');
    setLoadingVoucher(true);
    try {
      const res = await getVoucher(effectiveCompanyId, voucherId);
      setVoucherModalData(res?.data?.voucher || res?.voucher || res);
    } catch (err) {
      setActionError(err?.message || 'Failed to load linked voucher details.');
    } finally {
      setLoadingVoucher(false);
    }
  };

  const accountingImpact = invoice.accountingImpact || (invoice.voucher
    ? {
        voucherId: invoice.voucher._id || invoice.voucher,
        voucherNumber: invoice.voucher.voucherNumber || invoice.voucherNumber,
        voucherType: invoice.voucher.voucherType?.name || 'Sales',
        postingDate: invoice.voucher.postedAt || invoice.voucher.date || invoice.postedAt,
        status: invoice.voucher.status || invoice.status,
        totalDebit: invoice.voucher.totalDebit || 0,
        totalCredit: invoice.voucher.totalCredit || 0,
        narration: invoice.voucher.narration || '',
        entries: (invoice.voucher.entries || []).map((e) => ({
          ledgerId: e.ledger?._id || e.ledger,
          ledgerName: e.ledger?.name || 'Ledger',
          ledgerCode: e.ledger?.code || '',
          type: e.type,
          amount: e.amount || 0,
          debit: e.type === 'Dr' ? e.amount || 0 : 0,
          credit: e.type === 'Cr' ? e.amount || 0 : 0,
          narration: e.narration || '',
        })),
      }
    : null);

  const paymentHistory = Array.isArray(invoice.paymentHistory) && invoice.paymentHistory.length > 0
    ? invoice.paymentHistory
    : Array.isArray(invoice.settlementRecords)
    ? invoice.settlementRecords
    : [];

  const isInterstate = invoice.supplyType === 'Interstate';

  const tabButtonStyle = (id) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    padding: '0.45rem 0.85rem',
    fontSize: '0.8rem',
    fontWeight: activeTab === id ? 700 : 500,
    color: activeTab === id ? '#1d4ed8' : '#475569',
    backgroundColor: activeTab === id ? '#eff6ff' : 'transparent',
    border: activeTab === id ? '1px solid #bfdbfe' : '1px solid transparent',
    borderRadius: '6px',
    cursor: 'pointer',
  });

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <FileText size={18} color="#2563eb" />
            <span>Receivable Invoice — {invoice.invoiceNumber}</span>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '0.15rem 0.55rem',
                borderRadius: '999px',
                textTransform: 'uppercase',
                backgroundColor:
                  invoice.status === 'cancelled'
                    ? '#fee2e2'
                    : invoice.status === 'draft'
                    ? '#fef3c7'
                    : '#dcfce7',
                color:
                  invoice.status === 'cancelled'
                    ? '#991b1b'
                    : invoice.status === 'draft'
                    ? '#92400e'
                    : '#166534',
              }}
            >
              {invoice.paymentStatus || invoice.status}
            </span>
          </div>
        }
        maxWidth="940px"
      >
        <div style={{ maxHeight: 'calc(88vh - 70px)', overflowY: 'auto', padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {/* Sub-navigation Tabs */}
          <div style={{ display: 'flex', gap: '0.4rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.55rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setActiveTab('overview')} style={tabButtonStyle('overview')}>
              <FileText size={14} /> Invoice Overview
            </button>
            <button type="button" onClick={() => setActiveTab('accounting')} style={tabButtonStyle('accounting')}>
              <BookOpen size={14} /> Accounting Impact {accountingImpact?.voucherNumber ? `(${accountingImpact.voucherNumber})` : ''}
            </button>
            <button type="button" onClick={() => setActiveTab('payments')} style={tabButtonStyle('payments')}>
              <History size={14} /> Payment History ({paymentHistory.length})
            </button>
          </div>

          {actionError && (
            <div role="alert" style={{ padding: '0.65rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#991b1b', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertCircle size={15} />
              <span>{actionError}</span>
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {/* Header Metadata */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', backgroundColor: '#f8fafc', padding: '0.9rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Customer / Debtor</div>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{invoice.customerName || invoice.customerLedger?.name}</div>
                  {invoice.customerGstin && <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#475569' }}>GSTIN: {invoice.customerGstin}</div>}
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Invoice Date / Due Date</div>
                  <div style={{ fontWeight: 600 }}>{formatDate(invoice.invoiceDate)}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Due: {formatDate(invoice.dueDate)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Branch & Supply Type</div>
                  <div style={{ fontWeight: 600 }}>{invoice.branch?.name || 'Head Office'}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {invoice.supplyType} ({isInterstate ? 'IGST' : 'CGST + SGST'}) • {billAllocationLabel(invoice.billingType)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Status & Linked Voucher</div>
                  <div style={{ fontWeight: 700, textTransform: 'uppercase', color: invoice.status === 'cancelled' ? '#dc2626' : invoice.status === 'draft' ? '#d97706' : '#059669' }}>
                    {invoice.status} {invoice.paymentStatus && invoice.paymentStatus.toLowerCase() !== invoice.status ? `• ${invoice.paymentStatus}` : ''}
                  </div>
                  {invoice.voucherNumber && <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#475569' }}>Voucher: {invoice.voucherNumber}</div>}
                </div>
              </div>

              {(invoice.billingAddress || invoice.shippingAddress || invoice.placeOfSupplyState) && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.78rem' }}>
                  <div style={{ padding: '0.65rem 0.85rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#ffffff' }}>
                    <div style={{ fontWeight: 700, color: '#475569', marginBottom: '0.2rem' }}>Billing Address</div>
                    <div style={{ color: '#0f172a' }}>{invoice.billingAddress || invoice.placeOfSupplyState || '—'}</div>
                  </div>
                  <div style={{ padding: '0.65rem 0.85rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#ffffff' }}>
                    <div style={{ fontWeight: 700, color: '#475569', marginBottom: '0.2rem' }}>Shipping Address & Place of Supply</div>
                    <div style={{ color: '#0f172a' }}>{invoice.shippingAddress || invoice.billingAddress || 'Same as billing'}</div>
                    {invoice.placeOfSupplyState && (
                      <div style={{ color: '#64748b', marginTop: '0.15rem' }}>
                        Place of Supply: {invoice.placeOfSupplyState} {invoice.placeOfSupplyCode ? `(${invoice.placeOfSupplyCode})` : ''}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Line Items */}
              <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                <table className="erp-table" style={{ fontSize: '0.79rem' }}>
                  <thead>
                    <tr>
                      <th>Item / Service & Description</th>
                      <th>HSN/SAC</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Rate</th>
                      <th style={{ textAlign: 'right' }}>Disc</th>
                      <th style={{ textAlign: 'right' }}>Taxable</th>
                      <th style={{ textAlign: 'right' }}>{isInterstate ? 'IGST' : 'CGST + SGST'}</th>
                      <th style={{ textAlign: 'right' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(invoice.items || []).map((it, idx) => (
                      <tr key={idx}>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{it.itemName || it.description}</div>
                          {it.itemName && it.description && it.itemName !== it.description && (
                            <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{it.description}</div>
                          )}
                        </td>
                        <td style={{ fontFamily: 'monospace' }}>{it.hsnSacCode || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{it.quantity} {it.unit}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.rate)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.discountAmount || 0)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(it.taxableAmount)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {isInterstate
                            ? `${formatINR(it.igstAmount)} (${it.igstRate || 0}%)`
                            : `${formatINR((it.cgstAmount || 0) + (it.sgstAmount || 0))} (${(it.cgstRate || 0) + (it.sgstRate || 0)}%)`}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{formatINR(it.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Settlement Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem', fontSize: '0.8rem' }}>
                  <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '0.4rem' }}>Tax Breakdown</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Subtotal:</span><span>{formatINR(invoice.subtotal)}</span></div>
                  {invoice.discountTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Discount (-):</span><span>{formatINR(invoice.discountTotal)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Taxable Amount:</span><strong>{formatINR(invoice.taxableTotal)}</strong></div>
                  {!isInterstate ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Output CGST:</span><span>{formatINR(invoice.cgstTotal)}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Output SGST:</span><span>{formatINR(invoice.sgstTotal)}</span></div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Output IGST:</span><span>{formatINR(invoice.igstTotal)}</span></div>
                  )}
                  {invoice.otherCharges > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Other Charges:</span><span>{formatINR(invoice.otherCharges)}</span></div>}
                  {Math.abs(invoice.roundOff || 0) >= 0.01 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Round Off:</span><span>{formatINR(invoice.roundOff)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem', marginTop: '0.35rem', fontWeight: 700, fontSize: '0.9rem' }}>
                    <span>Grand Total:</span><span style={{ color: '#2563eb' }}>{formatINR(invoice.totalAmount)}</span>
                  </div>
                </div>

                <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '0.85rem', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: '#1e40af', marginBottom: '0.4rem' }}>Receivable Balance Status</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Total Billed:</span><strong>{formatINR(invoice.totalAmount)}</strong></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}><span>Settled / Received:</span><strong style={{ color: '#059669' }}>{formatINR(invoice.settledAmount || 0)}</strong></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #93c5fd', paddingTop: '0.35rem', marginTop: '0.35rem', fontWeight: 800, fontSize: '0.92rem' }}>
                      <span>Balance Due:</span><span style={{ color: (invoice.balanceDue || 0) > 0 ? '#dc2626' : '#059669' }}>{formatINR(invoice.balanceDue ?? invoice.totalAmount)}</span>
                    </div>
                  </div>

                  {/* Audit Trail Metadata */}
                  <div style={{ marginTop: '0.75rem', paddingTop: '0.5rem', borderTop: '1px dashed #93c5fd', fontSize: '0.72rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div>Created: {formatDateTime(invoice.createdAt)}{invoice.createdBy?.name ? ` by ${invoice.createdBy.name}` : ''}</div>
                    {invoice.postedAt && <div>Posted: {formatDateTime(invoice.postedAt)}{invoice.postedBy?.name ? ` by ${invoice.postedBy.name}` : ''}</div>}
                    {invoice.cancelledAt && (
                      <div style={{ color: '#b91c1c' }}>
                        Cancelled: {formatDateTime(invoice.cancelledAt)}{invoice.cancelledBy?.name ? ` by ${invoice.cancelledBy.name}` : ''} ({invoice.cancellationReason || 'No reason'})
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {invoice.narration && (
                <div style={{ fontSize: '0.8rem', color: '#475569', backgroundColor: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <strong>Narration:</strong> {invoice.narration}
                </div>
              )}

              {invoice.attachment?.fileName && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', backgroundColor: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Paperclip size={14} /> Attachment: <strong>{invoice.attachment.fileName}</strong></span>
                  {safeAttachmentHref(invoice.attachment.dataUrl) && (
                    <a href={safeAttachmentHref(invoice.attachment.dataUrl)} download={invoice.attachment.fileName} style={{ color: '#2563eb', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none' }}>
                      <Download size={14} /> Download
                    </a>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'accounting' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {!accountingImpact ? (
                <div style={{ padding: '2rem', textAlign: 'center', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', color: '#475569', fontSize: '0.85rem' }}>
                  This invoice is currently in <strong>Draft</strong> status. No Sales Voucher or General Ledger entries have been posted yet.
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
                      <div><span style={{ color: '#64748b' }}>Voucher Number:</span><br /><strong style={{ fontFamily: 'monospace' }}>{accountingImpact.voucherNumber}</strong></div>
                      <div><span style={{ color: '#64748b' }}>Voucher Type:</span><br /><strong>{accountingImpact.voucherType}</strong></div>
                      <div><span style={{ color: '#64748b' }}>Posting Date:</span><br /><strong>{formatDate(accountingImpact.postingDate)}</strong></div>
                      <div><span style={{ color: '#64748b' }}>Voucher Status:</span><br /><strong style={{ textTransform: 'uppercase', color: accountingImpact.status === 'cancelled' ? '#dc2626' : '#059669' }}>{accountingImpact.status}</strong></div>
                    </div>

                    {accountingImpact.voucherId && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={loadingVoucher}
                        onClick={() => handleOpenVoucher(accountingImpact.voucherId)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                      >
                        <ExternalLink size={14} /> {loadingVoucher ? 'Loading Voucher...' : 'View Voucher'}
                      </button>
                    )}
                  </div>

                  <table className="erp-table" style={{ fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>Account / Ledger</th>
                        <th>Dr / Cr</th>
                        <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                        <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                        <th>Narration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(accountingImpact.entries || []).map((entry, idx) => (
                        <tr key={idx}>
                          <td>
                            <strong>{entry.ledgerName}</strong>
                            {entry.ledgerCode && <span style={{ color: '#64748b', fontSize: '0.73rem', marginLeft: '0.35rem' }}>({entry.ledgerCode})</span>}
                          </td>
                          <td>
                            <span style={{ fontWeight: 700, color: entry.type === 'Dr' ? '#2563eb' : '#059669' }}>{entry.type}</span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{entry.debit > 0 ? formatINR(entry.debit) : '—'}</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{entry.credit > 0 ? formatINR(entry.credit) : '—'}</td>
                          <td style={{ color: '#64748b', fontSize: '0.76rem' }}>{entry.narration || '—'}</td>
                        </tr>
                      ))}
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                        <td colSpan={2}>Total Voucher Balance</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(accountingImpact.totalDebit)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(accountingImpact.totalCredit)}</td>
                        <td></td>
                      </tr>
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '0.85rem 1rem', fontSize: '0.82rem' }}>
                <div><span style={{ color: '#64748b' }}>Total Billed</span><br /><strong>{formatINR(invoice.totalAmount)}</strong></div>
                <div><span style={{ color: '#64748b' }}>Received / Settled</span><br /><strong style={{ color: '#059669' }}>{formatINR(invoice.settledAmount || 0)}</strong></div>
                <div><span style={{ color: '#64748b' }}>Balance Due</span><br /><strong style={{ color: (invoice.balanceDue || 0) > 0 ? '#dc2626' : '#059669' }}>{formatINR(invoice.balanceDue ?? invoice.totalAmount)}</strong></div>
              </div>

              {paymentHistory.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', color: '#475569', fontSize: '0.85rem' }}>
                  No receipts or credit notes have been allocated against this invoice yet.
                </div>
              ) : (
                <table className="erp-table" style={{ fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      <th>Receipt / Voucher #</th>
                      <th>Date</th>
                      <th>Type / Reference</th>
                      <th style={{ textAlign: 'right' }}>Allocated Amount (₹)</th>
                      <th style={{ textAlign: 'center' }}>Voucher</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentHistory.map((p, idx) => (
                      <tr key={idx}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.voucherNumber || '—'}</td>
                        <td>{formatDate(p.date)}</td>
                        <td>{[p.voucherType, p.reference].filter(Boolean).join(' • ') || 'Receipt Adjustment'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#059669' }}>{formatINR(p.amount)}</td>
                        <td style={{ textAlign: 'center' }}>
                          {p.voucherId ? (
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.73rem' }} onClick={() => handleOpenVoucher(p.voucherId)}>
                              View
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {invoice.status === 'posted' && (invoice.balanceDue || 0) > 0 && onRecordReceipt && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onClose();
                      onRecordReceipt(invoice);
                    }}
                    style={{ backgroundColor: '#059669', borderColor: '#059669', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
                  >
                    <Receipt size={15} /> Record Customer Receipt
                  </button>
                </div>
              )}
            </div>
          )}

          {cancelMode && (
            <div style={{ padding: '0.85rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#991b1b' }}>Cancel Receivable Invoice & Linked Sales Voucher</div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Enter mandatory cancellation reason..."
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #fca5a5', fontSize: '0.82rem', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-primary" disabled={processing} onClick={handleCancelConfirm} style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}>
                  {processing ? 'Cancelling...' : 'Confirm Cancel Invoice'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setCancelMode(false)}>Back</button>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" disabled={pdfBusy} onClick={() => handlePdfAction('preview')} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Eye size={14} /> Preview PDF
              </button>
              <button type="button" className="btn btn-secondary" disabled={pdfBusy} onClick={() => handlePdfAction('download')} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Download size={14} /> Download PDF
              </button>
              <button type="button" className="btn btn-secondary" disabled={pdfBusy} onClick={() => handlePdfAction('print')} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Printer size={14} /> Print Invoice
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              {invoice.status === 'draft' && canPost && (
                <button type="button" className="btn btn-primary" disabled={processing} onClick={handlePost} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <CheckCircle2 size={14} /> {processing ? 'Posting...' : 'Post Draft Invoice'}
                </button>
              )}
              {invoice.status !== 'cancelled' && canCancel && !cancelMode && (
                <button type="button" className="btn btn-secondary" onClick={() => setCancelMode(true)} style={{ color: '#dc2626', borderColor: '#fecaca', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <XCircle size={14} /> Cancel Invoice
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
            </div>
          </div>
        </div>
      </Modal>

      <VoucherDisplayModal
        isOpen={Boolean(voucherModalData)}
        onClose={() => setVoucherModalData(null)}
        voucher={voucherModalData}
        companyId={effectiveCompanyId}
        selectedCompany={selectedCompany}
      />
    </>
  );
}
