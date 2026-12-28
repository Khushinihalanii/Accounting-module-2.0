import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, PackageCheck, Plus, Search } from 'lucide-react';
import { goodsReceiptsApi } from '../../../api/goodsReceipts.js';
import Badge from '../../../components/common/Badge.jsx';
import ExportCsvButton from '../../../components/common/ExportCsvButton.jsx';
import { AlertBanner, EmptyState, LoadingState } from '../../../components/common/Feedback.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useBranch } from '../../../context/BranchContext.jsx';
import { useCompany } from '../../../context/CompanyContext.jsx';
import { GRN_STATUS, formatDay, formatMoney, formatQuantity, grnStatusLabel } from '../../../utils/goodsReceipt.js';
import { exportDate, fetchAllPages } from '../../../utils/masterExport.js';
import './goodsReceipts.css';

const quantityOf = (receipt, field) => (receipt.items || []).reduce((sum, row) => sum + Number(row[field] || 0), 0);

const CSV_COLUMNS = [
  ['GRN Number', (r) => r.voucherNumber],
  ['GRN Date', (r) => exportDate(r.date)],
  ['Status', (r) => grnStatusLabel(r.status)],
  ['Branch', (r) => r.branch?.name],
  ['Godown', (r) => r.destinationWarehouse?.name],
  ['Supplier Code', (r) => r.goodsReceipt?.supplierCode],
  ['Supplier', (r) => r.goodsReceipt?.supplierName],
  ['Challan Number', (r) => r.goodsReceipt?.challanNumber],
  ['Challan Date', (r) => exportDate(r.goodsReceipt?.challanDate)],
  ['Supplier Invoice Number', (r) => r.goodsReceipt?.supplierInvoiceNumber],
  ['Supplier Invoice Date', (r) => exportDate(r.goodsReceipt?.supplierInvoiceDate)],
  ['Transporter', (r) => r.goodsReceipt?.transporterName],
  ['Vehicle Number', (r) => r.goodsReceipt?.vehicleNumber],
  ['LR Number', (r) => r.goodsReceipt?.lrNumber],
  ['Items', (r) => (r.items || []).length],
  ['Taxable Amount', (r) => r.subtotal],
  ['GST', (r) => r.taxTotal],
  ['Total Amount', (r) => r.grandTotal],
  ['Created By', (r) => r.createdBy?.name],
  ['Approved By', (r) => r.goodsReceipt?.approvedBy?.name],
];

export default function GoodsReceiptListPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches } = useBranch();
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const companyId = selectedCompany?._id || '';
  const branchId = selectedBranch?._id || 'all';

  const [data, setData] = useState({ receipts: [], counts: {}, pagination: { page: 1, total: 0, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', startDate: '', endDate: '' });
  const [page, setPage] = useState(1);
  const latest = useRef(0);

  const change = (field, value) => {
    setPage(1);
    setFilters((prev) => (prev[field] === value ? prev : { ...prev, [field]: value }));
  };

  useEffect(() => {
    const timer = setTimeout(() => change('search', searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => setPage(1), [companyId, branchId]);

  const load = useCallback(async () => {
    if (!companyId || loadingBranches) return;
    const run = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await goodsReceiptsApi.list(companyId, { ...filters, branchId, page, limit: 20 });
      if (run === latest.current) setData(res);
    } catch (err) {
      if (run === latest.current) setError(err.message || 'Goods Receipt Notes could not be loaded.');
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [companyId, branchId, loadingBranches, filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const { receipts, counts, pagination } = data;
  const totalCount = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const canCreate = hasPermission('purchasing.create');
  const newButton = canCreate && (
    <Link to="/inventory/goods-receipts/new" className="btn btn-primary">
      <Plus size={16} /> New GRN
    </Link>
  );

  return (
    <div className="grn-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Goods Receipt Notes</h1>
          <p className="grn-hint">Material received from suppliers. Stock is added only when a GRN is approved.</p>
        </div>
        <div className="grn-actions">
          {hasPermission('purchasing.export') && (
            <ExportCsvButton
              filename="goods-receipt-notes.csv"
              columns={CSV_COLUMNS}
              recordLabel="GRNs"
              companyId={companyId}
              load={() =>
                fetchAllPages(
                  (paging) => goodsReceiptsApi.list(companyId, { ...filters, branchId, ...paging }),
                  (res) => res.receipts
                )
              }
            />
          )}
          {newButton}
        </div>
      </div>

      <AlertBanner error={error} onDismiss={() => setError('')} />

      <div className="grn-tabs" role="group" aria-label="Filter by status">
        {[['', 'All', totalCount], ...Object.entries(GRN_STATUS).map(([key, s]) => [key, s.label, counts[key] || 0])].map(
          ([key, label, count]) => (
            <button key={label} type="button" className="grn-tab" aria-pressed={filters.status === key} onClick={() => change('status', key)}>
              {label} ({count})
            </button>
          )
        )}
      </div>

      <div className="card grn-grid">
        <div>
          <label className="form-label" htmlFor="grn-search">Search</label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 12, color: '#94a3b8' }} />
            <input
              id="grn-search"
              className="form-input"
              style={{ paddingLeft: 32 }}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="GRN, supplier, challan, invoice, vehicle"
            />
          </div>
        </div>
        <div>
          <label className="form-label" htmlFor="grn-from">From date</label>
          <input id="grn-from" type="date" className="form-input" value={filters.startDate} onChange={(e) => change('startDate', e.target.value)} />
        </div>
        <div>
          <label className="form-label" htmlFor="grn-to">To date</label>
          <input id="grn-to" type="date" className="form-input" value={filters.endDate} onChange={(e) => change('endDate', e.target.value)} />
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading Goods Receipt Notes..." />
      ) : receipts.length === 0 ? (
        !error && (
          <EmptyState
            icon={PackageCheck}
            title={totalCount ? 'No GRN matches these filters' : 'No GRN yet'}
            description={totalCount ? 'Change the search, dates or status.' : 'Record material received from a supplier.'}
            action={totalCount ? null : newButton}
          />
        )
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>GRN No.</th>
                <th>Date</th>
                <th>Supplier</th>
                <th>Challan</th>
                <th>Branch / Godown</th>
                <th className="num">Received</th>
                <th className="num">Accepted</th>
                <th className="num">Total (₹)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/inventory/goods-receipts/${r._id}`)}>
                  <td>
                    <Link to={`/inventory/goods-receipts/${r._id}`} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>
                      {r.voucherNumber}
                    </Link>
                  </td>
                  <td>{formatDay(r.date)}</td>
                  <td>{r.goodsReceipt?.supplierName || '—'}</td>
                  <td>{r.goodsReceipt?.challanNumber || '—'}</td>
                  <td>
                    {r.branch?.name || '—'}
                    <div className="grn-hint">{r.destinationWarehouse?.name || 'No godown'}</div>
                  </td>
                  <td className="num">{formatQuantity(quantityOf(r, 'receivedQuantity'))}</td>
                  <td className="num">{formatQuantity(quantityOf(r, 'quantity'))}</td>
                  <td className="num">{formatMoney(r.grandTotal)}</td>
                  <td><Badge variant={GRN_STATUS[r.status]?.variant}>{grnStatusLabel(r.status)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="grn-actions" style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
          <span className="grn-hint">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} GRNs)
          </span>
          <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="btn btn-secondary" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)} aria-label="Next page">
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
