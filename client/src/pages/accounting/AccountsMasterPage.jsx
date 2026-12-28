import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listLedgers, updateLedger, deleteLedger } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { branchesApi } from '../../api/branches.js';
import AccountMasterModal from './AccountMasterModal.jsx';
import AccountDisplayModal from './AccountDisplayModal.jsx';
import LedgerFormModal from './LedgerFormModal.jsx';
import { formatCompanyCurrency } from '../../utils/currency.js';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import { LEDGER_COLUMNS } from '../../config/masterExportColumns.js';
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  Eye,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Users,
  Building,
  CreditCard,
  Wallet,
  ArrowUpDown,
  ChevronDown,
  Layers,
  Shield,
  HelpCircle,
  Info,
} from 'lucide-react';

const ACCOUNT_TYPES = [
  'All',
  'General Ledger',
  'Customer',
  'Vendor',
  'Bank',
  'Cash',
  'Employee',
  'Other',
];

function sortLedgers(ledgers, sortField, sortOrder) {
  const list = [...ledgers];
  list.sort((a, b) => {
    let valA = a[sortField];
    let valB = b[sortField];

    if (sortField === 'group') {
      valA = a.group?.name || '';
      valB = b.group?.name || '';
    } else if (sortField === 'branch') {
      valA = a.branch?.name || '';
      valB = b.branch?.name || '';
    }

    if (typeof valA === 'string') {
      const cmp = valA.localeCompare(valB || '');
      return sortOrder === 'asc' ? cmp : -cmp;
    }

    if (typeof valA === 'number') {
      return sortOrder === 'asc' ? (valA || 0) - (valB || 0) : (valB || 0) - (valA || 0);
    }

    return 0;
  });
  return list;
}

export default function AccountsMasterPage() {
  const { selectedCompany } = useCompany();
  const { isSuperAdmin, hasPermission } = useAuth();
  const companyId = selectedCompany?._id;

  const canCreate = isSuperAdmin || hasPermission('ledgers.create');
  const canUpdate = isSuperAdmin || hasPermission('ledgers.update');
  const canDelete = isSuperAdmin || hasPermission('ledgers.delete');

  // Data state
  const [ledgers, setLedgers] = useState([]);
  const [stats, setStats] = useState(null);
  const [groups, setGroups] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [accountTypeFilter, setAccountTypeFilter] = useState('All');
  const [groupFilter, setGroupFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Sorting & Pagination
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' or 'desc'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState(null);

  // Delete Confirmation Modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Fetch groups and branches on mount
  useEffect(() => {
    if (!companyId) return;

    accountingGroupsApi.list(companyId, { limit: 1000 })
      .then((res) => {
        if (res?.groups) setGroups(res.groups);
      })
      .catch((err) => console.warn('Failed to load groups:', err.message));

    branchesApi.listByCompany(companyId)
      .then((res) => {
        if (res?.branches) setBranches(res.branches);
      })
      .catch((err) => console.warn('Failed to load branches:', err.message));
  }, [companyId]);

  // Search and filters of this page, used by the list and by Export CSV
  const listParams = useCallback(() => {
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (accountTypeFilter !== 'All') params.accountType = accountTypeFilter;
    if (groupFilter) params.groupId = groupFilter;
    if (branchFilter) params.branch = branchFilter;
    if (statusFilter === 'Active') params.status = 'active';
    if (statusFilter === 'Inactive') params.status = 'inactive';
    return params;
  }, [search, accountTypeFilter, groupFilter, branchFilter, statusFilter]);

  // Load ledgers and stats
  const fetchAccounts = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');

    try {
      const res = await listLedgers(companyId, listParams());
      setLedgers(res.ledgers || []);
      setStats(res.stats || null);
    } catch (err) {
      setError(err.message || 'Failed to load accounts.');
    } finally {
      setLoading(false);
    }
  }, [companyId, listParams]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // Handle Sort Toggle
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Sorting
  const sortedLedgers = useMemo(() => sortLedgers(ledgers, sortField, sortOrder), [ledgers, sortField, sortOrder]);

  // Pagination slice
  const paginatedLedgers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedLedgers.slice(start, start + pageSize);
  }, [sortedLedgers, page, pageSize]);

  const totalPages = Math.ceil(sortedLedgers.length / pageSize) || 1;

  // Toggle active status
  const handleToggleStatus = async (account) => {
    if (!canUpdate) return;
    try {
      await updateLedger(companyId, account._id, {
        isActive: !account.isActive,
      });
      fetchAccounts();
    } catch (err) {
      alert(err.message || 'Failed to toggle account status.');
    }
  };

  // Delete Account
  const handleDeleteAccount = async () => {
    if (!accountToDelete || !companyId) return;
    setDeleting(true);
    setDeleteError('');

    try {
      await deleteLedger(companyId, accountToDelete._id);
      setDeleteModalOpen(false);
      setAccountToDelete(null);
      fetchAccounts();
    } catch (err) {
      setDeleteError(err.message || 'Cannot delete account.');
    } finally {
      setDeleting(false);
    }
  };

  const formatCurrency = (amount) => formatCompanyCurrency(amount, selectedCompany);

  const getAccountTypeBadgeStyle = (type) => {
    switch (type) {
      case 'Customer':
        return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' };
      case 'Vendor':
        return { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
      case 'Bank':
        return { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' };
      case 'Cash':
        return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' };
      case 'Employee':
        return { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' };
      default:
        return { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' };
    }
  };

  return (
    <div className="page-container" style={{ padding: '1.5rem 2rem' }}>
      {/* ======================================================== */}
      {/* HEADER SECTION */}
      {/* ======================================================== */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Accounts Master
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                backgroundColor: '#e0e7ff',
                color: '#3730a3',
                padding: '3px 8px',
                borderRadius: 999,
                fontWeight: 700,
              }}
            >
              Master Records
            </span>
          </div>
          <p style={{ color: '#64748b', fontSize: '0.88rem', margin: '0.35rem 0 0 0' }}>
            Manage financial accounts with structured ledger configuration, account group mapping, credit terms, and statutory information.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchAccounts}
            title="Refresh accounts"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RotateCcw size={15} />
            Refresh
          </button>

          <ExportCsvButton
            filename="Account_Ledger_Master_Export.csv"
            columns={LEDGER_COLUMNS}
            recordLabel="accounts"
            companyId={companyId || ''}
            load={async () => sortLedgers((await listLedgers(companyId, listParams())).ledgers || [], sortField, sortOrder)}
            iconSize={15}
          />

          {canCreate && (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSelectedAccount(null);
                  setFormModalOpen(true);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: '#2563eb',
                  borderColor: '#2563eb',
                  fontWeight: 600,
                }}
              >
                <Plus size={16} />
                Create New Account
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setLedgerModalOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: '#2563eb',
                  borderColor: '#2563eb',
                  fontWeight: 600,
                }}
              >
                <Plus size={16} />
                Create Ledger
              </button>
            </>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* KPI STATS CARDS */}
      {/* ======================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* KPI 1: Total Accounts */}
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Total Accounts
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                {stats?.total ?? ledgers.length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Full ledger chart count
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <BookOpen size={22} />
            </div>
          </div>
        </div>

        {/* KPI 2: Active Accounts */}
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Active Accounts
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: 4 }}>
                {stats?.active ?? ledgers.filter((l) => l.isActive !== false).length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Eligible for transaction entry
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: '#f0fdf4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#16a34a',
              }}
            >
              <CheckCircle2 size={22} />
            </div>
          </div>
        </div>

        {/* KPI 3: Customer Accounts */}
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #7c3aed' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Customer Accounts
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
                {stats?.customerCount ?? ledgers.filter((l) => l.accountType === 'Customer').length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Sundry debtors & trade receivables
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: '#f5f3ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7c3aed',
              }}
            >
              <Users size={22} />
            </div>
          </div>
        </div>

        {/* KPI 4: Vendor Accounts */}
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #d97706' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Vendor Accounts
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>
                {stats?.vendorCount ?? ledgers.filter((l) => l.accountType === 'Vendor').length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Sundry creditors & trade suppliers
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: '#fef3c7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#d97706',
              }}
            >
              <Building size={22} />
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* FILTER & SEARCH BAR */}
      {/* ======================================================== */}
      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr 1fr 1fr', gap: '0.75rem' }}>
          {/* Search Box */}
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              className="form-input"
              placeholder="Search by Account Name, Code, Alias, GSTIN, PAN..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              style={{ paddingLeft: '2rem' }}
            />
          </div>

          {/* Account Type Filter */}
          <div>
            <select
              className="form-input"
              value={accountTypeFilter}
              onChange={(e) => {
                setAccountTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'All' ? 'All Account Types' : t}
                </option>
              ))}
            </select>
          </div>

          {/* Group Filter */}
          <div>
            <select
              className="form-input"
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Under Groups</option>
              {groups.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Branch Filter */}
          <div>
            <select
              className="form-input"
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Branches</option>
              <option value="none">Head Office (No Branch)</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              className="form-input"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* ACCOUNTS DATA TABLE */}
      {/* ======================================================== */}
      <div
        className="card"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
        }}
      >
        {error && (
          <div
            style={{
              padding: '0.75rem 1.25rem',
              backgroundColor: '#fef2f2',
              borderBottom: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: '0.84rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th
                  onClick={() => handleSort('code')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'left',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                    width: '120px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Account Code</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('name')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'left',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Account Name</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('accountType')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'left',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                    width: '140px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Account Type</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('group')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'left',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Under Group</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('branch')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'left',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Branch</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('openingBalance')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'right',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                    <span>Opening Balance</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('isActive')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                    width: '100px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <span>Status</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    width: '120px',
                  }}
                >
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {loading && ledgers.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                    Loading accounts master...
                  </td>
                </tr>
              ) : paginatedLedgers.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <BookOpen size={36} color="#cbd5e1" />
                      <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                        No accounts found
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                        Try adjusting your search query or active filter settings.
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedLedgers.map((acc) => {
                  const typeBadge = getAccountTypeBadgeStyle(acc.accountType || 'General Ledger');
                  const isActive = acc.isActive !== false;

                  return (
                    <tr
                      key={acc._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* Code */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
                        {acc.code || '—'}
                      </td>

                      {/* Name */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a' }}>
                            {acc.name}
                          </span>
                        </div>
                        {acc.alias && (
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                            Alias: {acc.alias}
                          </div>
                        )}
                      </td>

                      {/* Account Type */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            padding: '3px 8px',
                            borderRadius: 6,
                            backgroundColor: typeBadge.bg,
                            color: typeBadge.color,
                            border: `1px solid ${typeBadge.border}`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {acc.accountType || 'General Ledger'}
                        </span>
                      </td>

                      {/* Under Group */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 500, color: '#1e293b' }}>
                          {acc.group?.name || '—'}
                        </div>
                        {acc.group?.nature && (
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 1 }}>
                            {acc.group.nature}
                          </div>
                        )}
                      </td>

                      {/* Branch */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', color: '#475569' }}>
                        {acc.branch ? acc.branch.name : <span style={{ color: '#94a3b8' }}>Global / Head Office</span>}
                      </td>

                      {/* Opening Balance */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>
                          {formatCurrency(acc.openingBalance)}
                        </span>{' '}
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            color: acc.openingBalanceType === 'Cr' ? '#dc2626' : '#2563eb',
                          }}
                        >
                          {acc.openingBalanceType || 'Dr'}
                        </span>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(acc)}
                          disabled={!canUpdate}
                          title={canUpdate ? 'Click to toggle status' : undefined}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: canUpdate ? 'pointer' : 'default',
                            padding: 0,
                          }}
                        >
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              backgroundColor: isActive ? '#f0fdf4' : '#fef2f2',
                              color: isActive ? '#15803d' : '#991b1b',
                              border: `1px solid ${isActive ? '#bbf7d0' : '#fecaca'}`,
                              display: 'inline-block',
                            }}
                          >
                            {isActive ? 'Active' : 'Inactive'}
                          </span>
                        </button>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          {/* View */}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAccount(acc);
                              setDisplayModalOpen(true);
                            }}
                            title="View Account Details"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: 4,
                              borderRadius: 4,
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.color = '#2563eb')}
                            onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
                          >
                            <Eye size={15} />
                          </button>

                          {/* Edit */}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAccount(acc);
                                setFormModalOpen(true);
                              }}
                              title="Edit Account"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#64748b',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = '#2563eb')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
                            >
                              <Edit size={15} />
                            </button>
                          )}

                          {/* Delete */}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setAccountToDelete(acc);
                                setDeleteError('');
                                setDeleteModalOpen(true);
                              }}
                              title="Delete Account"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#64748b',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = '#dc2626')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
                            >
                              <Trash2 size={15} />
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

        {/* ======================================================== */}
        {/* PAGINATION FOOTER */}
        {/* ======================================================== */}
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.82rem',
            color: '#64748b',
          }}
        >
          <div>
            Showing <strong>{sortedLedgers.length === 0 ? 0 : (page - 1) * pageSize + 1}</strong> to{' '}
            <strong>{Math.min(page * pageSize, sortedLedgers.length)}</strong> of{' '}
            <strong>{sortedLedgers.length}</strong> accounts
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="form-input"
                style={{ width: 'auto', padding: '2px 8px', height: '28px', fontSize: '0.8rem' }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                style={{ padding: '3px 10px', fontSize: '0.8rem' }}
              >
                Previous
              </button>
              <span>
                Page <strong>{page}</strong> of <strong>{totalPages}</strong>
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                style={{ padding: '3px 10px', fontSize: '0.8rem' }}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* CREATE / EDIT MODAL */}
      {/* ======================================================== */}
      {formModalOpen && (
        <AccountMasterModal
          isOpen={formModalOpen}
          onClose={() => {
            setFormModalOpen(false);
            setSelectedAccount(null);
          }}
          companyId={companyId}
          account={selectedAccount}
          existingGroups={groups}
          existingBranches={branches}
          onSuccess={fetchAccounts}
        />
      )}

      {ledgerModalOpen && (
        <LedgerFormModal
          isOpen={ledgerModalOpen}
          onClose={() => setLedgerModalOpen(false)}
          companyId={companyId}
          existingBranches={branches}
          initialBranchId={branchFilter && branchFilter !== 'none' ? branchFilter : ''}
          onSaved={fetchAccounts}
        />
      )}

      {/* ======================================================== */}
      {/* VIEW DISPLAY MODAL */}
      {/* ======================================================== */}
      {displayModalOpen && selectedAccount && (
        <AccountDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setSelectedAccount(null);
          }}
          account={selectedAccount}
          onEdit={(acc) => {
            setSelectedAccount(acc);
            setFormModalOpen(true);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* DELETE CONFIRMATION MODAL */}
      {/* ======================================================== */}
      {deleteModalOpen && accountToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1050,
          }}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '440px',
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626', marginBottom: '0.75rem' }}>
              <AlertTriangle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Confirm Account Deletion</h3>
            </div>

            <p style={{ color: '#475569', fontSize: '0.88rem', margin: '0 0 1rem 0' }}>
              Are you sure you want to permanently delete account{' '}
              <strong>"{accountToDelete.name}"</strong>?
            </p>

            {deleteError && (
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 6,
                  color: '#b91c1c',
                  fontSize: '0.82rem',
                  marginBottom: '1rem',
                }}
              >
                {deleteError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setAccountToDelete(null);
                }}
                disabled={deleting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteAccount}
                disabled={deleting}
                style={{ backgroundColor: '#dc2626', color: '#ffffff', borderColor: '#dc2626' }}
              >
                {deleting ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

