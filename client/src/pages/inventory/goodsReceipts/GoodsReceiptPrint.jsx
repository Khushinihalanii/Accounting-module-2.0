import React from 'react';
import { formatDay, formatMoment, formatMoney, formatQuantity, grnStatusLabel } from '../../../utils/goodsReceipt.js';

const joined = (parts) => parts.map((part) => String(part || '').trim()).filter(Boolean).join(', ');

/** A4 slip of one GRN. Hidden on screen; the browser prints it instead of the page. */
export default function GoodsReceiptPrint({ receipt }) {
  const grn = receipt.goodsReceipt;
  const { company, branch } = receipt;
  const gstin = branch?.gstin || company?.gstin;
  const facts = [
    ['GRN Number', receipt.voucherNumber, 'Supplier', joined([grn.supplierName, grn.supplierCode])],
    ['GRN Date', formatDay(receipt.date), 'Supplier Address', grn.supplierAddress],
    ['Branch', joined([branch?.name, branch?.code]), 'Supplier GSTIN', grn.supplierGstin],
    ['Godown', receipt.destinationWarehouse?.name, 'Challan', joined([grn.challanNumber, grn.challanDate && formatDay(grn.challanDate)])],
    ['Transporter', grn.transporterName, 'Supplier Invoice', joined([grn.supplierInvoiceNumber, grn.supplierInvoiceDate && formatDay(grn.supplierInvoiceDate)])],
    ['Vehicle / LR No.', joined([grn.vehicleNumber, grn.lrNumber]), 'Status', grnStatusLabel(receipt.status)],
  ];

  return (
    <div className="grn-print-only" aria-hidden="true">
      <div className="grn-print-head">
        <div style={{ fontSize: '13pt', fontWeight: 800 }}>{company?.legalName || company?.name}</div>
        <div>{joined([branch?.address || company?.address, branch?.city || company?.city, branch?.state || company?.state, branch?.pinCode || company?.pinCode])}</div>
        {gstin && <div>GSTIN: {gstin}</div>}
        <div style={{ fontSize: '11pt', fontWeight: 700, marginTop: '4pt' }}>GOODS RECEIPT NOTE</div>
        {receipt.status !== 'posted' && (
          <div className="grn-print-mark">{receipt.status === 'cancelled' ? 'CANCELLED' : 'NOT APPROVED'}</div>
        )}
      </div>

      <table>
        <tbody>
          {facts.map(([a, b, c, d]) => (
            <tr key={a}>
              <th style={{ width: '14%' }}>{a}</th>
              <td style={{ width: '32%' }}>{b || '-'}</td>
              <th style={{ width: '14%' }}>{c}</th>
              <td>{d || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table>
        <thead>
          <tr>
            <th>#</th><th>Item</th><th>HSN</th><th>UOM</th>
            <th className="num">Ordered</th><th className="num">Received</th><th className="num">Rejected</th><th className="num">Accepted</th>
            <th className="num">Rate</th><th className="num">Taxable</th><th className="num">GST</th><th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((row, index) => (
            <tr key={row._id}>
              <td>{index + 1}</td>
              <td>
                {row.itemName} ({row.itemCode})
                {row.rejectionReason && <div>Rejected: {row.rejectionReason}</div>}
              </td>
              <td>{row.hsnCode || '-'}</td>
              <td>{row.uom || '-'}</td>
              <td className="num">{row.orderedQuantity ? formatQuantity(row.orderedQuantity) : '-'}</td>
              <td className="num">{formatQuantity(row.receivedQuantity)}</td>
              <td className="num">{formatQuantity(row.rejectedQuantity)}</td>
              <td className="num"><strong>{formatQuantity(row.quantity)}</strong></td>
              <td className="num">{formatMoney(row.rate)}</td>
              <td className="num">{formatMoney(row.taxableAmount)}</td>
              <td className="num">{formatMoney(row.gstAmount)} ({row.gstRate}%)</td>
              <td className="num">{formatMoney(row.totalAmount)}</td>
            </tr>
          ))}
          <tr>
            <th colSpan={9} className="num">Total (Rs.)</th>
            <th className="num">{formatMoney(receipt.subtotal)}</th>
            <th className="num">{formatMoney(receipt.taxTotal)}</th>
            <th className="num">{formatMoney(receipt.grandTotal)}</th>
          </tr>
        </tbody>
      </table>

      {receipt.narration && <div><strong>Remarks:</strong> {receipt.narration}</div>}
      {receipt.status === 'cancelled' && <div><strong>Cancellation reason:</strong> {receipt.cancelReason}</div>}

      <div className="grn-print-signs">
        <div>Supplier / Driver</div>
        <div>Received By<br />{receipt.createdBy?.name || ''}</div>
        <div>
          Approved By<br />
          {grn.approvedBy ? `${grn.approvedBy.name}, ${formatMoment(grn.approvedAt)}` : ''}
        </div>
      </div>
    </div>
  );
}
