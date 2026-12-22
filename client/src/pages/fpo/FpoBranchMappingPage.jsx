import React, { useCallback, useEffect, useState } from 'react';
import {
  GitMerge,
  Plus,
  Search,
  Star,
  Edit3,
  Power,
  History,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import {
  getFpoBranchMappings,
  getFpoBranchMappingLookups,
  setPrimaryFpoBranchMapping,
} from '../../api/fpoBranchMappings.js';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import FpoBranchMappingFormModal from './FpoBranchMappingFormModal.jsx';
import SetPrimaryBranchModal from './SetPrimaryBranchModal.jsx';
import FpoMappingHistoryModal from './FpoMappingHistoryModal.jsx';

function formatDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function FpoBranchMappingPage() {
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const canCreate = hasPermission('fpo_branch_mapping.create');
  const canEdit = hasPermission('fpo_branch_mapping.update');
  const canDisable = hasPermission('fpo_branch_mapping.disable');

  const [mappings, setMappings] = useState([]);
  const [lookups, setLookups] = useState({ fpos: [], companies: [], branches: [] });
  const [summary, setSummary] = useState({ activeCount: 0, inactiveCount: 0, fposWithPrimaryCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [fpoFilter, setFpoFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [primaryFilter, setPrimaryFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState(null);
  const [disableTarget, setDisableTarget] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [promotingId, setPromotingId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLookups = useCallback(async () => {
    try {
      const data = await getFpoBranchMappingLookups();
      setLookups({
        fpos: Array.isArray(data?.fpos) ? data.fpos : [],
        companies: Array.isArray(data?.companies) ? data.companies : [],
        branches: Array.isArray(data?.branches) ? data.branches : [],
      });
    } catch {
      // Non-fatal fallback
    }
  }, []);

  const fetchMappings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getFpoBranchMappings({
        search: searchQuery,
        companyId: companyFilter,
        fpoId: fpoFilter,
        status: statusFilter,
        isPrimary: primaryFilter,
        page,
        limit: 15,
      });
      setMappings(Array.isArray(data?.mappings) ? data.mappings : []);
      if (data?.summary) setSummary(data.summary);
      if (data?.pagination) setPagination(data.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load FPO Branch Mappings.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, companyFilter, fpoFilter, statusFilter, primaryFilter, page]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    fetchMappings();
  }, [fetchMappings]);

  const handleRefreshAll = () => {
    fetchLookups();
    fetchMappings();
  };

  const handlePromotePrimary = async (row) => {
    const id = row.id || row._id;
    if (!id || promotingId) return;
    setPromotingId(id);
    try {
      await setPrimaryFpoBranchMapping(id);
      notify.success(`Branch "${row.branch?.name || row.mapping_id}" set as Primary Branch.`);
      handleRefreshAll();
    } catch (err) {
      notify.error(err?.message || 'Failed to promote Primary Branch.');
    } finally {
      setPromotingId('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <GitMerge size={22} color="#2563eb" />
            <span>FPO Branch Mapping</span>
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Map existing ERP branches to FPO profiles with strict Primary Branch invariants and preserved mapping history.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setHistoryTarget({ fpoId: fpoFilter || '', label: '' })}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <History size={15} /> View History
          </button>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingMapping(null);
                setFormOpen(true);
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Plus size={16} /> Add Mapping
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#059669', textTransform: 'uppercase' }}>Active Mappings</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', marginTop: '0.25rem' }}>{summary.activeCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2563eb', textTransform: 'uppercase' }}>FPOs w/ Primary Branch</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#2563eb', marginTop: '0.25rem' }}>{summary.fposWithPrimaryCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Historical / Inactive</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#475569', marginTop: '0.25rem' }}>{summary.inactiveCount}</div>
        </div>
      </div>

      {error && <AlertBanner error={error} onDismiss={() => setError('')} />}

      {/* Filter Toolbar & Table */}
      <div className="card" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.25rem' }}
              placeholder="Search by Mapping ID, FPO, or Branch..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '170px' }}
            aria-label="Filter by Company"
            value={companyFilter}
            onChange={(e) => {
              setPage(1);
              setCompanyFilter(e.target.value);
            }}
          >
            <option value="">All Companies</option>
            {lookups.companies.map((c) => (
              <option key={c._id} value={c._id}>{c.name}</option>
            ))}
          </select>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '175px' }}
            aria-label="Filter by FPO"
            value={fpoFilter}
            onChange={(e) => {
              setPage(1);
              setFpoFilter(e.target.value);
            }}
          >
            <option value="">All FPOs</option>
            {lookups.fpos.map((f) => (
              <option key={f._id} value={f._id}>{f.fpoCode} — {f.fpoName}</option>
            ))}
          </select>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '130px' }}
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '130px' }}
            aria-label="Filter by Primary Branch"
            value={primaryFilter}
            onChange={(e) => {
              setPage(1);
              setPrimaryFilter(e.target.value);
            }}
          >
            <option value="">All Types</option>
            <option value="true">Primary Only</option>
            <option value="false">Secondary Only</option>
          </select>
        </div>

        {loading ? (
          <LoadingState message="Loading FPO Branch Mappings..." />
        ) : mappings.length === 0 ? (
          <EmptyState
            icon={GitMerge}
            title="No FPO Branch Mappings found"
            description="Create a mapping to link an active ERP Branch with an active FPO Profile."
            action={
              canCreate ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: '0.5rem' }}
                  onClick={() => {
                    setEditingMapping(null);
                    setFormOpen(true);
                  }}
                >
                  + Add Mapping
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th>Mapping ID</th>
                    <th>FPO</th>
                    <th>Company</th>
                    <th>Branch</th>
                    <th>Primary</th>
                    <th>Effective Period</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {mappings.map((row) => {
                    const rowId = row.id || row._id;
                    const isActive = row.status === 'active';
                    return (
                      <tr key={rowId}>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem', color: '#1d4ed8', background: '#eff6ff', padding: '2px 7px', borderRadius: 5 }}>
                            {row.mapping_id}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.86rem' }}>{row.fpo?.fpoName || '—'}</div>
                          <div style={{ fontSize: '0.73rem', color: '#64748b', fontFamily: 'monospace' }}>{row.fpo?.fpoCode || ''}</div>
                        </td>
                        <td style={{ fontSize: '0.84rem', color: '#334155' }}>{row.company?.name || '—'}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.86rem' }}>{row.branch?.name || '—'}</div>
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                            {row.branch?.code}{row.branch?.city ? ` • ${row.branch.city}` : ''}
                          </div>
                        </td>
                        <td>
                          {row.is_primary ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem', fontWeight: 700, color: '#1d4ed8', background: '#dbeafe', padding: '2px 8px', borderRadius: 999 }}>
                              <Star size={12} fill="#1d4ed8" /> Primary
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Secondary</span>
                          )}
                        </td>
                        <td style={{ fontSize: '0.8rem', color: '#334155', whiteSpace: 'nowrap' }}>
                          {formatDate(row.effective_from)} → {row.effective_to ? formatDate(row.effective_to) : 'Present'}
                        </td>
                        <td>
                          <Badge status={row.status} label={isActive ? 'Active' : 'Inactive'} />
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                            {canEdit && isActive && !row.is_primary && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.32rem 0.52rem', color: '#2563eb' }}
                                title="Set as Primary Branch"
                                disabled={promotingId === rowId}
                                onClick={() => handlePromotePrimary(row)}
                              >
                                <Star size={14} />
                              </button>
                            )}
                            {canEdit && isActive && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.32rem 0.52rem' }}
                                title="Edit Mapping"
                                onClick={() => {
                                  setEditingMapping(row);
                                  setFormOpen(true);
                                }}
                              >
                                <Edit3 size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.32rem 0.52rem' }}
                              title="View Mapping History"
                              onClick={() =>
                                setHistoryTarget({
                                  fpoId: row.fpo_id,
                                  label: row.fpo ? `${row.fpo.fpoCode} — ${row.fpo.fpoName}` : '',
                                })
                              }
                            >
                              <History size={14} />
                            </button>
                            {canDisable && isActive && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.32rem 0.52rem', color: '#dc2626' }}
                                title={row.is_primary ? 'Replace Primary & Disable' : 'Disable Mapping'}
                                onClick={() => setDisableTarget(row)}
                              >
                                <Power size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginTop: '1rem',
                paddingTop: '0.85rem',
                borderTop: '1px solid #e2e8f0',
                fontSize: '0.82rem',
                color: '#64748b',
              }}
            >
              <span>
                Showing {(pagination.page - 1) * pagination.limit + 1}–
                {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} mapping(s)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ fontWeight: 600, color: '#0f172a', padding: '0 0.4rem' }}>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <FpoBranchMappingFormModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingMapping(null);
        }}
        onSuccess={handleRefreshAll}
        editingMapping={editingMapping}
        lookups={lookups}
      />

      <SetPrimaryBranchModal
        isOpen={Boolean(disableTarget)}
        onClose={() => setDisableTarget(null)}
        onSuccess={handleRefreshAll}
        targetMapping={disableTarget}
      />

      <FpoMappingHistoryModal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        fpoId={historyTarget?.fpoId || ''}
        fpoLabel={historyTarget?.label || ''}
      />
    </div>
  );
}
