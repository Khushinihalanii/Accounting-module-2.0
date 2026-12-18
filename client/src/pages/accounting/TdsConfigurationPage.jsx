import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BadgePercent,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  AlertCircle,
  Calculator,
  Calendar,
  Layers,
  ShieldCheck,
  Building2,
  ArrowUpDown,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import tdsConfigurationsApi from '../../api/tdsConfigurations.js';
import TdsConfigurationModal, { TDS_NATURE_OPTIONS } from './TdsConfigurationModal.jsx';
import TdsConfigurationDisplayModal from './TdsConfigurationDisplayModal.jsx';
import AdvanceTdsCalculatorModal from '../../components/accounting/AdvanceTdsCalculatorModal.jsx';

export default function TdsConfigurationPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('tds_configuration.create') || hasPermission('ledgers.create');
  const canEdit = hasPermission('tds_configuration.update') || hasPermission('ledgers.update');
  const canDelete = hasPermission('tds_configuration.delete') || hasPermission('ledgers.delete');

  // Data state
  const [rules, setRules] = useState([]);
  const [stats, setStats] = useState({
    totalRules: 0,
    activeRules: 0,
    inactiveRules: 0,
    effectiveRules: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNature, setSelectedNature] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [effectiveDateFilter, setEffectiveDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals state
  const [isCreateEditOpen, setIsCreateEditOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [displayRule, setDisplayRule] = useState(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [ruleToDelete, setRuleToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [isAdvanceWorkflowOpen, setIsAdvanceWorkflowOpen] = useState(false);

  // Fetch rules from API
  const fetchRules = useCallback(async () => {
    if (!companyId) return;

    setLoading(true);
    setError('');

    try {
      const res = await tdsConfigurationsApi.listRules(companyId, {
        search: searchTerm,
        nature: selectedNature,
        status: selectedStatus,
        effectiveDate: effectiveDateFilter,
        page,
        limit,
        sortBy,
        sortOrder,
      });

      if (res) {
        setRules(res.rules || []);
        if (res.stats) setStats(res.stats);
        if (res.pagination) setPagination(res.pagination);
      }
    } catch (err) {
      setError(err.message || 'Failed to load TDS configurations.');
    } finally {
      setLoading(false);
    }
  }, [companyId, searchTerm, selectedNature, selectedStatus, effectiveDateFilter, page, limit, sortBy, sortOrder]);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  // Handle Delete
  const handleConfirmDelete = async () => {
    if (!ruleToDelete || !companyId) return;

    setDeleting(true);
    try {
      await tdsConfigurationsApi.deleteRule(companyId, ruleToDelete._id);
      setIsDeleteModalOpen(false);
      setRuleToDelete(null);
      fetchRules();
    } catch (err) {
      setError(err.message || 'Failed to delete TDS rule.');
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(dateStr);
    }
  };

  const formatCurrency = (amt) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amt || 0);
  };

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  return (
    <div className="container" style={{ padding: '1.25rem 1.5rem', maxWidth: '100%' }}>
      {/* Page Title & Actions */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BadgePercent size={22} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
                TDS Configuration Master
              </h1>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                Configure statutory TDS sections (194Q/194C/194J), ₹50L thresholds, GST treatments, and accounting ledger mappings.
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setIsAdvanceWorkflowOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', backgroundColor: '#eef2ff', borderColor: '#c7d2fe', color: '#4338ca', fontWeight: 600 }}
          >
            <Calculator size={15} />
            TDS on Advance Payment
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchRules}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingRule(null);
                setIsCreateEditOpen(true);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600 }}
            >
              <Plus size={16} />
              Create TDS Configuration
            </button>
          )}
        </div>
      </div>

      {/* KPI Dashboard Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        {/* Total TDS Rules */}
        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '1.1rem 1.25rem',
            borderRadius: 10,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Total TDS Rules
            </span>
            <div style={{ padding: 6, borderRadius: 6, backgroundColor: '#eff6ff', color: '#2563eb' }}>
              <BadgePercent size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
            {stats.totalRules}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: 2 }}>
            Configured accounting rules
          </div>
        </div>

        {/* Active Rules */}
        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '1.1rem 1.25rem',
            borderRadius: 10,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
              Active Rules
            </span>
            <div style={{ padding: 6, borderRadius: 6, backgroundColor: '#dcfce7', color: '#16a34a' }}>
              <CheckCircle size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#166534', marginTop: 4 }}>
            {stats.activeRules}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#22c55e', marginTop: 2 }}>
            Ready for voucher calculation
          </div>
        </div>

        {/* Inactive Rules */}
        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '1.1rem 1.25rem',
            borderRadius: 10,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#991b1b', textTransform: 'uppercase' }}>
              Inactive Rules
            </span>
            <div style={{ padding: 6, borderRadius: 6, backgroundColor: '#fee2e2', color: '#dc2626' }}>
              <XCircle size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#991b1b', marginTop: 4 }}>
            {stats.inactiveRules}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: 2 }}>
            Disabled or superseded
          </div>
        </div>

        {/* Rules Currently Effective */}
        <div
          style={{
            backgroundColor: '#ffffff',
            padding: '1.1rem 1.25rem',
            borderRadius: 10,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>
              Currently Effective
            </span>
            <div style={{ padding: 6, borderRadius: 6, backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
              <Calendar size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#1d4ed8', marginTop: 4 }}>
            {stats.effectiveRules}
          </div>
          <div style={{ fontSize: '0.73rem', color: '#3b82f6', marginTop: 2 }}>
            Within valid date range
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          padding: '0.85rem 1rem',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
          display: 'flex',
          gap: '0.85rem',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '220px' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by Rule Name, Doc No, Section..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '32px', fontSize: '0.82rem', height: '36px' }}
          />
        </div>

        <div style={{ minWidth: '180px' }}>
          <select
            className="form-input"
            value={selectedNature}
            onChange={(e) => setSelectedNature(e.target.value)}
            style={{ fontSize: '0.82rem', height: '36px' }}
          >
            <option value="">All TDS Natures / Sections</option>
            {TDS_NATURE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ minWidth: '130px' }}>
          <select
            className="form-input"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ fontSize: '0.82rem', height: '36px' }}
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Effective on:</span>
          <input
            type="date"
            className="form-input"
            value={effectiveDateFilter}
            onChange={(e) => setEffectiveDateFilter(e.target.value)}
            style={{ fontSize: '0.82rem', height: '36px', width: '145px' }}
          />
          {effectiveDateFilter && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEffectiveDateFilter('')}
              style={{ padding: '4px 8px', fontSize: '0.72rem' }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 6,
            color: '#b91c1c',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* TDS Rules Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th
                  onClick={() => handleSort('documentNumber')}
                  style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}
                >
                  Document No.
                </th>
                <th
                  onClick={() => handleSort('documentDate')}
                  style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}
                >
                  Doc Date
                </th>
                <th
                  onClick={() => handleSort('ruleName')}
                  style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}
                >
                  TDS Rule Name
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155' }}>
                  TDS Account
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155' }}>
                  Nature / Section
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155', textAlign: 'right' }}>
                  TDS %
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155', textAlign: 'right' }}>
                  Threshold Amount
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155' }}>
                  Effective From
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155' }}>
                  Effective To
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontWeight: 700, color: '#334155', textAlign: 'center' }}>
                  Status
                </th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#334155', textAlign: 'center' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={11} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    Loading TDS configurations...
                  </td>
                </tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                    No TDS configuration rules found matching your filters.
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <tr key={r._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#2563eb', fontFamily: 'monospace' }}>
                      {r.documentNumber}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                      {formatDate(r.documentDate)}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#0f172a' }}>
                      <div>{r.ruleName}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{r.transactionType} &bull; {r.applicableTo}</div>
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', color: '#334155' }}>
                      {r.tdsAccount?.name || 'TDS Payable'}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                        }}
                      >
                        Sec {r.tdsNature}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 800, color: '#2563eb' }}>
                      {r.tdsPercentage}%
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#15803d' }}>
                      {formatCurrency(r.thresholdAmount)}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                      {formatDate(r.effectiveFrom)}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', color: '#64748b' }}>
                      {r.effectiveTo ? formatDate(r.effectiveTo) : 'Perpetual'}
                    </td>
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 9999,
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          backgroundColor: r.status === 'active' ? '#dcfce7' : '#fee2e2',
                          color: r.status === 'active' ? '#166534' : '#991b1b',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <button
                          type="button"
                          title="View Details"
                          onClick={() => setDisplayRule(r)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#0284c7',
                            cursor: 'pointer',
                            padding: 4,
                          }}
                        >
                          <Eye size={16} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            title="Edit Rule"
                            onClick={() => {
                              setEditingRule(r);
                              setIsCreateEditOpen(true);
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#2563eb',
                              cursor: 'pointer',
                              padding: 4,
                            }}
                          >
                            <Edit2 size={16} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title="Delete Rule"
                            onClick={() => {
                              setRuleToDelete(r);
                              setIsDeleteModalOpen(true);
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#ef4444',
                              cursor: 'pointer',
                              padding: 4,
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        {pagination.totalPages > 1 && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: '#f8fafc',
            }}
          >
            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Showing {rules.length} of {pagination.total} records (Page {pagination.page} of {pagination.totalPages})
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <TdsConfigurationModal
        isOpen={isCreateEditOpen}
        onClose={() => {
          setIsCreateEditOpen(false);
          setEditingRule(null);
        }}
        companyId={companyId}
        rule={editingRule}
        onSuccess={fetchRules}
      />

      {/* Display / Read-only Modal */}
      <TdsConfigurationDisplayModal
        isOpen={Boolean(displayRule)}
        onClose={() => setDisplayRule(null)}
        rule={displayRule}
        onEdit={
          canEdit
            ? (ruleToEdit) => {
                setEditingRule(ruleToEdit);
                setIsCreateEditOpen(true);
              }
            : undefined
        }
      />

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && ruleToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 10,
              width: '100%',
              maxWidth: '440px',
              padding: '1.25rem',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626', marginBottom: '0.75rem' }}>
              <AlertCircle size={22} />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Confirm Delete TDS Rule</h3>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              Are you sure you want to permanently delete rule{' '}
              <strong>"{ruleToDelete.ruleName}"</strong> ({ruleToDelete.documentNumber})?
              This action cannot be undone.
            </p>
            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={deleting}
                onClick={() => setIsDeleteModalOpen(false)}
                style={{ padding: '6px 14px', fontSize: '0.82rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                disabled={deleting}
                onClick={handleConfirmDelete}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  padding: '6px 16px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: 6,
                }}
              >
                {deleting ? 'Deleting...' : 'Delete Rule'}
              </button>
            </div>
          </div>
        </div>
      )}
      <AdvanceTdsCalculatorModal
        isOpen={isAdvanceWorkflowOpen}
        onClose={() => setIsAdvanceWorkflowOpen(false)}
        companyId={companyId}
        onTransactionSuccess={fetchRules}
      />
    </div>
  );
}

