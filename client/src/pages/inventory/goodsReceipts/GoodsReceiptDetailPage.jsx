import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, CheckCircle2, Edit3, Printer, Send, XCircle } from 'lucide-react';
import { goodsReceiptsApi } from '../../../api/goodsReceipts.js';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, LoadingState, WarningBanner } from '../../../components/common/Feedback.jsx';
import Modal, { ModalBody, ModalFooter } from '../../../components/common/Modal.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useCompany } from '../../../context/CompanyContext.jsx';
import {
  GRN_STATUS,
  formatDay,
  formatMoment,
  formatMoney,
  formatQuantity,
  grnStatusLabel,
  isEditableGrn,
} from '../../../utils/goodsReceipt.js';
import { notify } from '../../../utils/notificationStore.js';
import GoodsReceiptPrint from './GoodsReceiptPrint.jsx';
import './goodsReceipts.css';

const HISTORY_LABELS = {
  created: 'Created', edited: 'Edited', submitted: 'Submitted for approval', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled',
};

const ACTIONS = {
  submit: { title: 'Submit for approval', button: 'Submit', done: 'sent for approval', text: 'The GRN cannot be edited while it is waiting for approval.' },
  approve: { title: 'Approve GRN', button: 'Approve & Post Stock', done: 'approved and stock posted', text: 'The accepted quantities will be added to stock.' },
  reject: { title: 'Reject GRN', button: 'Reject', done: 'rejected', text: 'The GRN goes back for correction. Stock does not change.', reason: 'Rejection reason', danger: true },
  cancel: { title: 'Cancel GRN', button: 'Cancel GRN', done: 'cancelled', text: 'A cancelled GRN cannot be opened again.', reason: 'Cancellation reason', danger: true },
};

function Facts({ rows }) {
  return (
    <dl className="grn-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function GoodsReceiptDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id || '';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (!companyId) return;
    try {
      setData(await goodsReceiptsApi.get(companyId, id));
      setError('');
    } catch (err) {
      setData(null);
      setError(err.message || 'The GRN could not be loaded.');
    }
  }, [companyId, id]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const close = useCallback(() => {
    if (!busy.current) setAction('');
  }, []);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    try {
      const result = await goodsReceiptsApi[action](companyId, id, reason.trim());
      setData(result);
      notify.success(`${result.receipt.voucherNumber} ${ACTIONS[action].done}.`);
      setAction('');
    } catch (err) {
      setAction('');
      // Somebody else may have moved it on; show how it stands now, together with the reason for the refusal
      await load();
      setError(err.message || 'The action could not be completed.');
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };

  const back = (
    <button type="button" className="btn btn-secondary" onClick={() => navigate('/inventory/goods-receipts')}>
      <ArrowLeft size={16} /> All GRNs
    </button>
  );
  if (!data) {
    return error ? (
      <div className="grn-page">
        <AlertBanner error={error} showToast={false} />
        <div>{back}</div>
      </div>
    ) : (
      <LoadingState message="Loading GRN..." />
    );
  }

  const { receipt, movements, warnings, isMaker } = data;
  const grn = receipt.goodsReceipt;
  const { status } = receipt;
  const pending = status === 'pending_approval';
  const canApprove = hasPermission('purchasing.approve');
  const canCancel = status !== 'cancelled' && hasPermission('purchasing.delete') && (status !== 'posted' || canApprove);
  const start = (name) => {
    setReason('');
    setAction(name);
  };
  const current = ACTIONS[action];

  return (
    <>
      <div className="grn-page grn-screen">
        <div className="page-header">
          <div>
            <h1 className="page-title">
              {receipt.voucherNumber}{' '}
              <Badge variant={GRN_STATUS[status]?.variant}>{grnStatusLabel(status)}</Badge>
            </h1>
            <p className="grn-hint">Goods Receipt Note of {formatDay(receipt.date)}</p>
          </div>
          <div className="grn-actions">
            {back}
            {hasPermission('purchasing.print') && (
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                <Printer size={16} /> Print GRN
              </button>
            )}
            {isEditableGrn(status) && hasPermission('purchasing.update') && (
              <Link to={`/inventory/goods-receipts/${id}/edit`} className="btn btn-secondary">
                <Edit3 size={16} /> Edit
              </Link>
            )}
            {canCancel && (
              <button type="button" className="btn btn-secondary" onClick={() => start('cancel')}>
                <Ban size={16} /> Cancel GRN
              </button>
            )}
            {isEditableGrn(status) && (hasPermission('purchasing.create') || hasPermission('purchasing.update')) && (
              <button type="button" className="btn btn-primary" onClick={() => start('submit')}>
                <Send size={16} /> Submit for Approval
              </button>
            )}
            {pending && canApprove && !isMaker && (
              <>
                <button type="button" className="btn btn-danger" onClick={() => start('reject')}>
                  <XCircle size={16} /> Reject
                </button>
                <button type="button" className="btn btn-primary" onClick={() => start('approve')}>
                  <CheckCircle2 size={16} /> Approve
                </button>
              </>
            )}
          </div>
        </div>

        <AlertBanner error={error} onDismiss={() => setError('')} showToast={false} />
        {warnings.map((message) => <WarningBanner key={message} title="Please check" message={message} showToast={false} />)}
        {status === 'rejected' && <WarningBanner title="Rejected" message={grn.rejectionReason} showToast={false} />}
        {status === 'cancelled' && <WarningBanner title="Cancelled" message={receipt.cancelReason} showToast={false} />}
        {pending && canApprove && isMaker && (
          <AlertBanner variant="info" title="Waiting for approval" message="You created, edited or submitted this GRN, so another user must approve it." showToast={false} />
        )}

        <section className="card">
          <h2 className="grn-section-title">General Information</h2>
          <Facts
            rows={[
              ['Company', receipt.company?.name],
              ['Branch', receipt.branch?.name],
              ['Godown', receipt.destinationWarehouse?.name],
              ['Created By', receipt.createdBy?.name],
              ['Approved By', grn.approvedBy && `${grn.approvedBy.name}, ${formatMoment(grn.approvedAt)}`],
            ]}
          />
        </section>

        <section className="card">
          <h2 className="grn-section-title">Supplier Information</h2>
          <Facts
            rows={[
              ['Supplier', grn.supplierName],
              ['Supplier Code', grn.supplierCode],
              ['GSTIN', grn.supplierGstin],
              ['Address', grn.supplierAddress],
              ['Challan', grn.challanNumber && `${grn.challanNumber}, ${formatDay(grn.challanDate)}`],
              ['Supplier Invoice', grn.supplierInvoiceNumber && `${grn.supplierInvoiceNumber}, ${formatDay(grn.supplierInvoiceDate)}`],
              ['Transporter', grn.transporterName],
              ['Vehicle Number', grn.vehicleNumber],
              ['LR Number', grn.lrNumber],
              ['Remarks', receipt.narration],
            ]}
          />
        </section>

        <section className="card">
          <h2 className="grn-section-title">Material Details</h2>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th><th>Category</th><th>UOM</th>
                  <th className="num">Ordered</th><th className="num">Received</th><th className="num">Rejected</th><th className="num">Accepted</th>
                  <th className="num">Rate (₹)</th><th className="num">Taxable (₹)</th><th className="num">GST (₹)</th><th className="num">Total (₹)</th>
                </tr>
              </thead>
              <tbody>
                {receipt.items.length === 0 && <tr><td colSpan={11}>No material added yet.</td></tr>}
                {receipt.items.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <strong>{row.itemName}</strong>
                      <div className="grn-hint">{row.itemCode}{row.hsnCode ? ` · HSN ${row.hsnCode}` : ''}</div>
                    </td>
                    <td>{row.itemCategory?.name || '—'}</td>
                    <td>{row.uom || '—'}</td>
                    <td className="num">{row.orderedQuantity ? formatQuantity(row.orderedQuantity) : '—'}</td>
                    <td className="num">{formatQuantity(row.receivedQuantity)}</td>
                    <td className="num">
                      {formatQuantity(row.rejectedQuantity)}
                      {row.rejectionReason && <div className="grn-hint error">{row.rejectionReason}</div>}
                    </td>
                    <td className="num"><strong>{formatQuantity(row.quantity)}</strong></td>
                    <td className="num">{formatMoney(row.rate)}</td>
                    <td className="num">{formatMoney(row.taxableAmount)}</td>
                    <td className="num">{formatMoney(row.gstAmount)}<div className="grn-hint">{row.gstRate}%</div></td>
                    <td className="num">{formatMoney(row.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grn-totals">
            <div><span>Taxable Amount</span><span>₹ {formatMoney(receipt.subtotal)}</span></div>
            <div><span>GST</span><span>₹ {formatMoney(receipt.taxTotal)}</span></div>
            <div className="grand"><span>Total Amount</span><span>₹ {formatMoney(receipt.grandTotal)}</span></div>
          </div>
        </section>

        <section className="card">
          <h2 className="grn-section-title">Stock Posting</h2>
          {movements.length === 0 ? (
            <p className="grn-hint">{status === 'posted' ? 'Nothing was accepted, so no stock was added.' : 'No stock has been posted for this GRN.'}</p>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Item</th><th>Godown</th><th className="num">Quantity In</th><th>Posted On</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m._id}>
                      <td>{m.stockItem?.name || '—'}</td>
                      <td>{m.warehouse?.name || '—'}</td>
                      <td className="num">{formatQuantity(m.quantity)}</td>
                      <td>{formatMoment(m.createdAt)}</td>
                      <td>{m.status === 'cancelled' ? `Taken back on ${formatMoment(m.updatedAt)}` : 'In stock'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="grn-section-title">History</h2>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Action</th><th>User</th><th>Date &amp; Time</th><th>Reason</th></tr></thead>
              <tbody>
                {grn.history.map((entry, index) => (
                  <tr key={index}>
                    <td>{HISTORY_LABELS[entry.action] || entry.action}</td>
                    <td>{entry.by?.name || '—'}</td>
                    <td>{formatMoment(entry.at)}</td>
                    <td>{entry.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <GoodsReceiptPrint receipt={receipt} />

      <Modal isOpen={Boolean(current)} onClose={close} title={current?.title} size="sm">
        {current && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <ModalBody>
              <p style={{ marginTop: 0 }}>
                <strong>{receipt.voucherNumber}</strong>: {action === 'cancel' && status === 'posted'
                  ? 'The posted stock will be taken back. This is refused if the material is already used.'
                  : current.text}
              </p>
              {current.reason && (
                <>
                  <label className="form-label required" htmlFor="grn-reason">{current.reason}</label>
                  <textarea id="grn-reason" className="form-input" rows={3} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} />
                </>
              )}
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={close} disabled={working}>Close</button>
              <button type="submit" className={`btn ${current.danger ? 'btn-danger' : 'btn-primary'}`} disabled={working || (current.reason && !reason.trim())}>
                {working ? 'Please wait...' : current.button}
              </button>
            </ModalFooter>
          </form>
        )}
      </Modal>
    </>
  );
}
