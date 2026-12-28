import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { accountBranchMappingsApi } from '../../api/accountBranchMappings.js';
import { companiesApi } from '../../api/companies.js';
import AccountBranchMappingModal from './AccountBranchMappingModal.jsx';
import AccountBranchMappingDisplayModal from './AccountBranchMappingDisplayModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import { ACCOUNT_BRANCH_MAPPING_COLUMNS } from '../../config/masterExportColumns.js';
import {
  GitFork,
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
  Building2,
  Coins,
  MapPin,
  ArrowUpDown,
  Layers,
} from 'lucide-react';

function sortMappings(mappings, sortField, sortOrder) {
  const list = [...mappings];
  list.sort((a, b) => {
    let valA = a[sortField];
    let valB = b[sortField];

    if (sortField === 'accountCode') {
      valA = a.account?.code || '';
      valB = b.account?.code || '';
    } else if (sortField === 'accountName') {
      valA = a.account?.name || '';
      valB = b.account?.name || '';
    } else if (sortField === 'company') {
      valA = a.company?.name || '';
      valB = b.company?.name || '';
    } else if (sortField === 'division') {
      valA = a.division?.name || '';
      valB = b.division?.name || '';
    } else if (sortField === 'zone') {
      valA = a.zone?.name || '';
      valB = b.zone?.name || '';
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

export default function AccountBranchMappingPage() {
  const { selectedCompany, companies } = useCompany();
  const { isSuperAdmin, hasPermission } = useAuth();
  const companyId = selectedCompany?._id;

  const canManage = isSuperAdmin || hasPermission('branches.manage') || hasPermission('ledgers.create');
  const canDelete = isSuperAdmin || hasPermission('branches.manage') || hasPermission('ledgers.delete');

  // Data state
  const [mappings, setMappings] = useState([]);
  const [stats, setStats] = useState(null);
  const [divisions, setDivisions] = useState([]);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Sorting & Pagination
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedMapping, setSelectedMapping] = useState(null);

  // Delete modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [mappingToDelete, setMappingToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Load divisions & zones for company
  useEffect(() => {
    const targetCompId = companyFilter || companyId;
    if (!targetCompId) return;

    accountBranchMappingsApi.listDivisions(targetCompId)
      .then((res) => {
        if (res?.divisions) setDivisions(res.divisions);
      })
      .catch((err) => console.warn('Failed to load divisions:', err.message));

    accountBranchMappingsApi.listZones(targetCompId, { divisionId: divisionFilter })
      .then((res) => {
        if (res?.zones) setZones(res.zones);
      })
      .catch((err) => console.warn('Failed to load zones:', err.message));
  }, [companyId, companyFilter, divisionFilter]);

  // Search and filters of this page, used by the list and by Export CSV
  const listParams = useCallback(() => {
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (divisionFilter) params.divisionId = divisionFilter;
    if (zoneFilter) params.zoneId = zoneFilter;
    if (statusFilter === 'Active') params.status = 'active';
    if (statusFilter === 'Inactive') params.status = 'inactive';
    return params;
  }, [search, divisionFilter, zoneFilter, statusFilter]);

  // Load mappings
  const fetchMappings = useCallback(async () => {
    const targetCompId = companyFilter || companyId;
    if (!targetCompId) return;

    setLoading(true);
    setError('');

    try {
      const res = await accountBranchMappingsApi.list(targetCompId, listParams());
      setMappings(res.mappings || []);
      setStats(res.stats || null);
    } catch (err) {
      setError(err.message || 'Failed to load account branch mappings.');
    } finally {
      setLoading(false);
    }
  }, [companyId, companyFilter, listParams]);

  useEffect(() => {
    fetchMappings();
  }, [fetchMappings]);

  // Sorting
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const sortedMappings = useMemo(() => sortMappings(mappings, sortField, sortOrder), [mappings, sortField, sortOrder]);

  const paginatedMappings = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedMappings.slice(start, start + pageSize);
  }, [sortedMappings, page, pageSize]);

  const totalPages = Math.ceil(sortedMappings.length / pageSize) || 1;

  // Toggle active status
  const handleToggleStatus = async (item) => {
    if (!canManage) return;
    const targetCompId = companyFilter || companyId;
    try {
      await accountBranchMappingsApi.update(targetCompId, item._id, {
        status: item.status === 'active' ? 'inactive' : 'active',
      });
      fetchMappings();
    } catch (err) {
      alert(err.message || 'Failed to toggle mapping status.');
    }
  };

  // Delete mapping
  const handleDelete = async () => {
    if (!mappingToDelete) return;
    const targetCompId = companyFilter || companyId;
    setDeleting(true);
    setDeleteError('');

    try {
      await accountBranchMappingsApi.delete(targetCompId, mappingToDelete._id);
      setDeleteModalOpen(false);
      setMappingToDelete(null);
      fetchMappings();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete mapping.');
    } finally {
      setDeleting(false);
    }
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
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
              Account Branch Mapping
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
            Map accounting accounts to companies, divisions, zones and branches with branch-specific budget allocations.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchMappings}
            title="Refresh mappings"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RotateCcw size={15} />
            Refresh
          </button>

          <ExportCsvButton
            filename="Account_Branch_Mapping_Export.csv"
            columns={ACCOUNT_BRANCH_MAPPING_COLUMNS}
            recordLabel="account branch mappings"
            companyId={companyFilter || companyId || ''}
            load={async () => {
              const res = await accountBranchMappingsApi.list(companyFilter || companyId, listParams());
              return sortMappings(res.mappings || [], sortField, sortOrder);
            }}
            iconSize={15}
          />

          {canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setSelectedMapping(null);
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
              Create New Mapping
            </button>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* KPI METRIC CARDS */}
      {/* ======================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Total Mappings
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                {stats?.total ?? mappings.length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Account-branch allocations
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
              <GitFork size={22} />
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Active Mappings
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: 4 }}>
                {stats?.active ?? mappings.filter((m) => m.status === 'active').length}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Operational branch limits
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

        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #7c3aed' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Total Allocated Budget
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
                {stats?.totalBudget !== undefined ? formatCurrency(stats.totalBudget) : '₹0.00'}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Across mapped branches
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
              <Coins size={22} />
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid #d97706' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Branches Covered
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>
                {stats?.mappedBranches ?? 0}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                Assigned active budgets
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
              <Building2 size={22} />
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
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr', gap: '0.75rem' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              className="form-input"
              placeholder="Search by Account, Company, Branch..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              style={{ paddingLeft: '2rem' }}
            />
          </div>

          <div>
            <select
              className="form-input"
              value={companyFilter}
              onChange={(e) => {
                setCompanyFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Current: {selectedCompany?.name || 'Active Company'}</option>
              {companies.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              className="form-input"
              value={divisionFilter}
              onChange={(e) => {
                setDivisionFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Divisions</option>
              {divisions.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              className="form-input"
              value={zoneFilter}
              onChange={(e) => {
                setZoneFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Zones</option>
              {zones.map((z) => (
                <option key={z._id} value={z._id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>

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
      {/* DATA TABLE */}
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
                  onClick={() => handleSort('accountCode')}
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
                  onClick={() => handleSort('accountName')}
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
                  onClick={() => handleSort('company')}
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
                    <span>Company</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('division')}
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
                    <span>Division</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('zone')}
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
                    <span>Zone</span>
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
                  onClick={() => handleSort('budget')}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: 'right',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                    width: '130px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                    <span>Budget</span>
                    <ArrowUpDown size={12} color="#94a3b8" />
                  </div>
                </th>

                <th
                  onClick={() => handleSort('status')}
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
                    <span>Active Status</span>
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
                    width: '110px',
                  }}
                >
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {loading && mappings.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                    Loading account branch mappings...
                  </td>
                </tr>
              ) : paginatedMappings.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <GitFork size={36} color="#cbd5e1" />
                      <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                        No Account Branch Mappings Found
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                        Click "+ Create New Mapping" to map an account to company branches.
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedMappings.map((item) => {
                  const isActive = item.status === 'active';

                  return (
                    <tr
                      key={item._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* 1. Account Code */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                        {item.account?.code || '—'}
                      </td>

                      {/* 2. Account Name */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a' }}>
                          {item.account?.name || '—'}
                        </div>
                        {item.account?.accountType && (
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 1 }}>
                            {item.account.accountType}
                          </div>
                        )}
                      </td>

                      {/* 3. Company */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.84rem', color: '#334155' }}>
                        {item.company?.name || '—'}
                      </td>

                      {/* 4. Division */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', color: '#475569' }}>
                        {item.division?.name || <span style={{ color: '#94a3b8' }}>All / Default</span>}
                      </td>

                      {/* 5. Zone */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', color: '#475569' }}>
                        {item.zone?.name || <span style={{ color: '#94a3b8' }}>All / Default</span>}
                      </td>

                      {/* 6. Branch */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                          {item.branch?.name || '—'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          Code: {item.branch?.code || '—'}
                        </div>
                      </td>

                      {/* 7. Budget */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>
                          {formatCurrency(item.budget)}
                        </span>
                        {item.budgetApplicableToAll && (
                          <div style={{ fontSize: '0.65rem', color: '#2563eb', fontWeight: 600 }}>
                            All Scope
                          </div>
                        )}
                      </td>

                      {/* 8. Active Status */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(item)}
                          disabled={!canManage}
                          title={canManage ? 'Click to toggle status' : undefined}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: canManage ? 'pointer' : 'default',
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

                      {/* 9. Actions */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMapping(item);
                              setDisplayModalOpen(true);
                            }}
                            title="View Mapping Details"
                            style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
                            onMouseEnter={(e) => (e.currentTarget.style.color = '#2563eb')}
                            onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
                          >
                            <Eye size={15} />
                          </button>

                          {canManage && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMapping(item);
                                setFormModalOpen(true);
                              }}
                              title="Edit Mapping"
                              style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = '#2563eb')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
                            >
                              <Edit size={15} />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setMappingToDelete(item);
                                setDeleteError('');
                                setDeleteModalOpen(true);
                              }}
                              title="Delete Mapping"
                              style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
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

        {/* Pagination Footer */}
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
            Showing <strong>{sortedMappings.length === 0 ? 0 : (page - 1) * pageSize + 1}</strong> to{' '}
            <strong>{Math.min(page * pageSize, sortedMappings.length)}</strong> of{' '}
            <strong>{sortedMappings.length}</strong> mappings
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
      {/* MODALS */}
      {/* ======================================================== */}
      {formModalOpen && (
        <AccountBranchMappingModal
          isOpen={formModalOpen}
          onClose={() => {
            setFormModalOpen(false);
            setSelectedMapping(null);
          }}
          companyId={companyFilter || companyId}
          mapping={selectedMapping}
          onSuccess={fetchMappings}
        />
      )}

      {displayModalOpen && selectedMapping && (
        <AccountBranchMappingDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setSelectedMapping(null);
          }}
          mapping={selectedMapping}
          onEdit={(m) => {
            setSelectedMapping(m);
            setFormModalOpen(true);
          }}
        />
      )}

      {deleteModalOpen && mappingToDelete && (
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
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Confirm Mapping Deletion</h3>
            </div>

            <p style={{ color: '#475569', fontSize: '0.88rem', margin: '0 0 1rem 0' }}>
              Are you sure you want to delete branch mapping for account{' '}
              <strong>"{mappingToDelete.account?.name}"</strong> to branch{' '}
              <strong>"{mappingToDelete.branch?.name}"</strong>?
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
                  setMappingToDelete(null);
                }}
                disabled={deleting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDelete}
                disabled={deleting}
                style={{ backgroundColor: '#dc2626', color: '#ffffff', borderColor: '#dc2626' }}
              >
                {deleting ? 'Deleting...' : 'Delete Mapping'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

