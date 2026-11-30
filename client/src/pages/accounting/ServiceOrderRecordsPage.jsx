import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Eye,
  Edit2,
  Trash2,
  AlertCircle,
  Calendar,
  Building2,
  TrendingUp,
  RefreshCw,
  Printer,
  ShieldAlert,
  Percent,
  Layers,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { serviceOrderRecordsApi } from '../../api/serviceOrderRecords.js';
import { branchesApi } from '../../api/branches.js';
import ServiceOrderRecordModal from './ServiceOrderRecordModal.jsx';

export default function ServiceOrderRecordsPage() {
  const [companyId, setCompanyId] = useState('');
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('');

  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSor, setEditingSor] = useState(null);
  const [viewingSor, setViewingSor] = useState(null);

  // Read company ID from local storage or context
  useEffect(() => {
    const cid =
      localStorage.getItem('selectedCompanyId') ||
      localStorage.getItem('companyId') ||
      '';
    setCompanyId(cid);
  }, []);

  // Fetch branches
  useEffect(() => {
    if (!companyId) return;
    branchesApi
      .list(companyId)
      .then((res) => {
        const bList = res.data?.branches || res.data || [];
        setBranches(bList);
      })
      .catch(() => {});
  }, [companyId]);

  // Fetch SOR list
  const fetchRecords = useCallback(
    async (page = 1) => {
      if (!companyId) return;
      try {
        setLoading(true);
        setError('');
        const res = await serviceOrderRecordsApi.list(companyId, {
          page,
          limit: pagination.limit,
          status: statusFilter,
          branch: selectedBranch,
          search: search.trim(),
          startDate,
          endDate,
        });

        setRecords(res.data || []);
        if (res.meta?.pagination) {
          setPagination(res.meta.pagination);
        }
      } catch (err) {
        setError(err.message || 'Failed to fetch Service Order Records');
      } finally {
        setLoading(false);
      }
    },
    [companyId, selectedBranch, statusFilter, search, startDate, endDate, pagination.limit]
  );

  useEffect(() => {
    fetchRecords(1);
  }, [fetchRecords]);

  // Approve Action
  const handleApprove = async (sor) => {
    if (!window.confirm(`Approve Service Order Record "${sor.sorNumber}"?`)) return;
    try {
      setLoading(true);
      await serviceOrderRecordsApi.approve(companyId, sor._id, 'Approved by accounts officer');
      await fetchRecords(pagination.page);
    } catch (err) {
      alert(err.message || 'Approval failed');
    } finally {
      setLoading(false);
    }
  };

  // Cancel Action
  const handleCancel = async (sor) => {
    const reason = window.prompt(`Enter cancellation reason for "${sor.sorNumber}":`);
    if (reason === null) return;
    try {
      setLoading(true);
      await serviceOrderRecordsApi.cancel(companyId, sor._id, reason || 'Cancelled by user');
      await fetchRecords(pagination.page);
    } catch (err) {
      alert(err.message || 'Cancellation failed');
    } finally {
      setLoading(false);
    }
  };

  // Calculate summary metrics
  const totalSorCount = pagination.total || records.length;
  const totalBilledValue = records.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
  const totalTdsDeducted = records.reduce((sum, r) => sum + (r.tdsAmount || 0), 0);
  const pendingApprovals = records.filter((r) => r.status === 'draft').length;

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto animate-in fade-in duration-150">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Service Order Records (SOR)
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Mandatory service expense routing, SAC verification, inline GST & TDS deduction
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchRecords(pagination.page)}
            disabled={loading}
            className="p-2 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => {
              setEditingSor(null);
              setIsModalOpen(true);
            }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg text-sm shadow-sm flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create Service Order
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>TOTAL ORDERS</span>
            <FileText className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            {totalSorCount}
          </p>
          <span className="text-xs text-slate-500">Across branches</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>TOTAL VALUE (PAGE)</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 font-mono">
            ₹{totalBilledValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-xs text-slate-500">Gross order value</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>TDS PAYABLE (PAGE)</span>
            <ShieldAlert className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-2 font-mono">
            ₹{totalTdsDeducted.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-xs text-slate-500">Section 194C / 194J / 194H</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>PENDING APPROVAL</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            {pendingApprovals}
          </p>
          <span className="text-xs text-slate-500">Draft orders requiring review</span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by SOR #, Vendor, Expense Head, SAC..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft (Pending)</option>
            <option value="approved">Approved</option>
            <option value="billed">Billed (Voucher Created)</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {/* Branch Filter */}
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b._id || b.id} value={b._id || b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date Filters */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Date:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl flex items-center gap-3 text-rose-700 dark:text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SOR Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">SOR # & Date</th>
                <th className="py-3 px-4">Vendor / Service Provider</th>
                <th className="py-3 px-4">Expense Head</th>
                <th className="py-3 px-4">SAC Code</th>
                <th className="py-3 px-4 text-right">Taxable (₹)</th>
                <th className="py-3 px-4 text-right">GST (₹)</th>
                <th className="py-3 px-4 text-right">TDS (₹)</th>
                <th className="py-3 px-4 text-right">Net Payable (₹)</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {loading && records.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Loading Service Order Records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-base font-semibold text-slate-600 dark:text-slate-300">
                      No Service Order Records Found
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Create an approved SOR before booking service expense vouchers.
                    </p>
                  </td>
                </tr>
              ) : (
                records.map((sor) => {
                  const statusColors = {
                    draft:
                      'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300',
                    approved:
                      'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300',
                    billed:
                      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300',
                    cancelled:
                      'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300',
                  };

                  return (
                    <tr
                      key={sor._id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white font-mono">
                          {sor.sorNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {sor.orderDate ? new Date(sor.orderDate).toLocaleDateString('en-IN') : 'NA'}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {sor.vendorName || sor.vendor?.name || 'Unknown Vendor'}
                        </div>
                        {sor.vendorGstin && (
                          <div className="text-[10px] font-mono text-slate-500">
                            GSTIN: {sor.vendorGstin}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="text-slate-700 dark:text-slate-300">
                          {sor.expenseLedgerName || sor.expenseLedger?.name || 'Expense Head'}
                        </div>
                        {sor.costCentreAllocations?.length > 0 && (
                          <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                            {sor.costCentreAllocations.length} Cost Centre(s) mapped
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono font-medium text-slate-600 dark:text-slate-300">
                        {sor.sacCode || '—'}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-slate-900 dark:text-white font-medium">
                        ₹{(sor.taxableAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                        {sor.isGstExempt ? (
                          <span className="text-[10px] text-slate-400">EXEMPT</span>
                        ) : (
                          `₹${(sor.totalGstAmount || 0).toFixed(2)}`
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-purple-600 dark:text-purple-400 font-medium">
                        {sor.tdsAmount > 0 ? `₹${sor.tdsAmount.toFixed(2)}` : '—'}
                        {sor.tdsSection && sor.tdsSection !== 'None' && (
                          <div className="text-[9px] text-slate-400">{sor.tdsSection}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        ₹{(sor.netPayableAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                            statusColors[sor.status] || statusColors.draft
                          }`}
                        >
                          {sor.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* View details */}
                          <button
                            onClick={() => setViewingSor(sor)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit (only if draft) */}
                          {sor.status === 'draft' && (
                            <button
                              onClick={() => {
                                setEditingSor(sor);
                                setIsModalOpen(true);
                              }}
                              className="p-1 text-blue-500 hover:text-blue-700 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              title="Edit Draft"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Quick Approve (only if draft) */}
                          {sor.status === 'draft' && (
                            <button
                              onClick={() => handleApprove(sor)}
                              className="p-1 text-emerald-600 hover:text-emerald-800 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              title="Approve SOR"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Cancel (if not cancelled or billed) */}
                          {sor.status !== 'cancelled' && sor.status !== 'billed' && (
                            <button
                              onClick={() => handleCancel(sor)}
                              className="p-1 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Cancel SOR"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {pagination.pages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {records.length} of {pagination.total} records
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => fetchRecords(pagination.page - 1)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {pagination.page} of {pagination.pages}
              </span>
              <button
                disabled={pagination.page >= pagination.pages}
                onClick={() => fetchRecords(pagination.page + 1)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Service Order Create/Edit Modal */}
      <ServiceOrderRecordModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingSor(null);
        }}
        companyId={companyId}
        selectedBranchId={selectedBranch}
        editingSor={editingSor}
        onSaved={() => fetchRecords(pagination.page)}
      />

      {/* Viewing Details Modal */}
      {viewingSor && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{viewingSor.sorNumber}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full uppercase border font-semibold">
                    {viewingSor.status}
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  Date:{' '}
                  {viewingSor.orderDate
                    ? new Date(viewingSor.orderDate).toLocaleDateString('en-IN')
                    : 'NA'}
                </p>
              </div>
              <button
                onClick={() => setViewingSor(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">Service Provider:</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {viewingSor.vendorName || viewingSor.vendor?.name}
                </p>
                <p className="text-[10px] font-mono text-slate-400">
                  GSTIN: {viewingSor.vendorGstin || 'NA'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Expense Ledger:</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {viewingSor.expenseLedgerName || viewingSor.expenseLedger?.name}
                </p>
                <p className="text-[10px] font-mono text-slate-400">
                  SAC Code: {viewingSor.sacCode || 'NA'}
                </p>
              </div>
            </div>

            {viewingSor.description && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-lg text-xs">
                <span className="text-slate-500 font-semibold block mb-0.5">Scope of Work:</span>
                <p className="text-slate-700 dark:text-slate-300">{viewingSor.description}</p>
              </div>
            )}

            {/* Financial Breakdown Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden text-xs">
              <table className="w-full text-left font-mono">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="p-2 text-slate-500 font-sans">Taxable Amount</td>
                    <td className="p-2 text-right">₹{(viewingSor.taxableAmount || 0).toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="p-2 text-slate-500 font-sans">
                      GST ({viewingSor.gstRate}%)
                      {viewingSor.isGstExempt && ' [EXEMPT]'}
                      {viewingSor.isRcm && ' [RCM]'}
                    </td>
                    <td className="p-2 text-right text-emerald-600 dark:text-emerald-400">
                      + ₹{(viewingSor.totalGstAmount || 0).toFixed(2)}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2 text-slate-500 font-sans">
                      TDS Deduction ({viewingSor.tdsSection} @ {viewingSor.tdsRate}%)
                    </td>
                    <td className="p-2 text-right text-purple-600 dark:text-purple-400">
                      - ₹{(viewingSor.tdsAmount || 0).toFixed(2)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold">
                    <td className="p-2 font-sans text-slate-900 dark:text-white">
                      Net Payable to Vendor
                    </td>
                    <td className="p-2 text-right text-indigo-600 dark:text-indigo-400">
                      ₹{(viewingSor.netPayableAmount || 0).toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Cost Centre Allocations */}
            {viewingSor.costCentreAllocations?.length > 0 && (
              <div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  Cost Centre Allocations:
                </span>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-lg space-y-1 text-xs font-mono">
                  {viewingSor.costCentreAllocations.map((a, i) => (
                    <div key={i} className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-300">
                        {a.costCentre?.name || 'Cost Centre'} ({a.percentage || 100}%)
                      </span>
                      <span className="font-semibold">₹{(a.amount || 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setViewingSor(null)}
                className="px-4 py-1.5 text-xs font-semibold bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-lg text-slate-800 dark:text-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
