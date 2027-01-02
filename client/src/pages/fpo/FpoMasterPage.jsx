import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Plus,
  Search,
  Eye,
  Edit3,
  Power,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { getFpos, getFpoConfig, updateFpoStatus, deleteFpo } from '../../api/fpos.js';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import FpoFormModal from './FpoFormModal.jsx';
import FpoDetailsModal from './FpoDetailsModal.jsx';
import FpoLogoPreview from './FpoLogoPreview.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import DeleteRecordButton from '../../components/common/DeleteRecordButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { FPO_COLUMNS } from '../../config/masterExportColumns.js';

export default function FpoMasterPage() {
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const canCreate = hasPermission('fpo.create');
  const canEdit = hasPermission('fpo.update');
  const canToggleStatus = hasPermission('fpo.disable');

  const [fpos, setFpos] = useState([]);
  const [summary, setSummary] = useState({ totalCount: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [registrationTypes, setRegistrationTypes] = useState([]);

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingFpo, setEditingFpo] = useState(null);

  const [viewTarget, setViewTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    getFpoConfig()
      .then((res) => {
        if (Array.isArray(res?.registrationTypes)) {
          setRegistrationTypes(res.registrationTypes);
        }
      })
      .catch(() => {});
  }, []);

  const fetchFpos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getFpos({
        search: searchQuery,
        status: statusFilter,
        page,
        limit: 15,
      });
      setFpos(Array.isArray(data?.fpos) ? data.fpos : []);
      if (data?.summary) setSummary(data.summary);
      if (data?.pagination) setPagination(data.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load FPO Master directory.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, page]);

  useEffect(() => {
    fetchFpos();
  }, [fetchFpos]);

  const handleOpenCreate = () => {
    setEditingFpo(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (fpo) => {
    setEditingFpo(fpo);
    setFormOpen(true);
  };

  const handleDeleted = async () => {
    if (fpos.length === 1 && page > 1) setPage(page - 1);
    else await fetchFpos();
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || togglingStatus) return;
    const targetId = statusTarget.id || statusTarget._id;
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    setTogglingStatus(true);
    try {
      await updateFpoStatus(targetId, nextStatus);
      notify.success(
        `FPO "${statusTarget.fpoName}" (${statusTarget.fpoCode}) marked ${nextStatus === 'active' ? 'Active' : 'Inactive'}.`
      );
      setStatusTarget(null);
      await fetchFpos();
    } catch (err) {
      notify.error(err?.message || 'Failed to update FPO status.');
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Building2 size={22} color="#2563eb" />
            <span>FPO Master</span>
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Centralized Farmer Producer Organization profile, statutory compliance, and communication master.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="FPO_Master_Export.csv"
            columns={FPO_COLUMNS}
            recordLabel="FPOs"
            load={() => fetchAllPages(
              (paging) => getFpos({ search: searchInput.trim(), status: statusFilter, ...paging }),
              (res) => res?.fpos
            )}
          />
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenCreate}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
            >
              <Plus size={16} /> New FPO
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total FPOs</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', marginTop: '0.25rem' }}>{summary.totalCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#059669', textTransform: 'uppercase' }}>Active FPOs</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', marginTop: '0.25rem' }}>{summary.activeCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Inactive FPOs</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#475569', marginTop: '0.25rem' }}>{summary.inactiveCount}</div>
        </div>
      </div>

      {error && <AlertBanner error={error} onDismiss={() => setError('')} />}

      {/* Search & Filter Toolbar */}
      <div className="card" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'center', marginBottom: '1rem' }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
            <Search
              size={16}
              color="#94a3b8"
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.25rem' }}
              placeholder="Search by FPO Code, FPO Name, or CIN / Reg. No..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div style={{ minWidth: '175px' }}>
            <select
              className="form-input"
              aria-label="Filter by FPO status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {/* Directory Table */}
        {loading ? (
          <LoadingState message="Loading FPO Master directory..." />
        ) : fpos.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={searchQuery || statusFilter ? 'No matching FPO records found' : 'No FPO profiles created yet'}
            description={
              searchQuery || statusFilter
                ? 'Try clearing your search or status filter.'
                : 'Create your first FPO profile to begin managing FPO statutory details and operations.'
            }
            action={
              canCreate && !searchQuery && !statusFilter ? (
                <button type="button" className="btn btn-primary" onClick={handleOpenCreate} style={{ marginTop: '0.5rem' }}>
                  + New FPO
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
                    <th>FPO Code</th>
                    <th>FPO Name</th>
                    <th>CIN / Reg. No.</th>
                    <th>PAN</th>
                    <th>Official Email</th>
                    <th>Mobile</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {fpos.map((row) => {
                    const rowId = row.id || row._id;
                    const isActive = row.status === 'active';
                    return (
                      <tr key={rowId}>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.82rem', color: '#1d4ed8', background: '#eff6ff', padding: '2px 7px', borderRadius: 5 }}>
                            {row.fpoCode}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <FpoLogoPreview logoUrl={row.logo?.url || ''} alt={row.fpoName} size={32} rounded={6} />
                            <div>
                              <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.88rem' }}>{row.fpoName}</div>
                              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{row.registeredUnder}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.82rem', color: '#334155' }}>
                          {row.cinOrRegNo}
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.82rem', color: '#475569' }}>
                          {row.panMasked}
                        </td>
                        <td style={{ fontSize: '0.84rem', color: '#334155' }}>{row.officialEmail}</td>
                        <td style={{ fontSize: '0.84rem', color: '#334155' }}>{row.mobile}</td>
                        <td>
                          <Badge status={row.status} label={isActive ? 'Active' : 'Inactive'} />
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.35rem 0.55rem' }}
                              title="View FPO Profile"
                              onClick={() => setViewTarget(row)}
                            >
                              <Eye size={14} />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.35rem 0.55rem' }}
                                title="Edit FPO Profile"
                                onClick={() => handleOpenEdit(row)}
                              >
                                <Edit3 size={14} />
                              </button>
                            )}
                            {canToggleStatus && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.35rem 0.55rem',
                                  color: isActive ? '#dc2626' : '#059669',
                                }}
                                title={isActive ? 'Deactivate FPO' : 'Activate FPO'}
                                onClick={() => setStatusTarget(row)}
                              >
                                {isActive ? <Power size={14} /> : <CheckCircle2 size={14} />}
                              </button>
                            )}
                            {canToggleStatus && (
                              <DeleteRecordButton
                                label="FPO"
                                name={`${row.fpoName} (${row.fpoCode})`}
                                style={{ padding: '0.35rem 0.55rem' }}
                                onDelete={() => deleteFpo(row.id || row._id)}
                                onDeleted={handleDeleted}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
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
                {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} FPO record(s)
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

      {/* Add / Edit Modal */}
      <FpoFormModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingFpo(null);
        }}
        onSuccess={() => fetchFpos()}
        editingFpo={editingFpo}
        registrationTypes={registrationTypes}
      />

      {/* View Details Modal */}
      <FpoDetailsModal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        fpoId={viewTarget?.id || viewTarget?._id || ''}
        initialSummary={viewTarget}
        canEdit={canEdit}
        onEdit={(fpoRecord) => handleOpenEdit(fpoRecord)}
      />

      {/* Activate / Deactivate Confirmation Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={togglingStatus ? undefined : () => setStatusTarget(null)}
        title={statusTarget?.status === 'active' ? 'Deactivate FPO Profile' : 'Activate FPO Profile'}
        maxWidth="480px"
      >
        <div style={{ padding: '1.25rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', color: '#334155', fontSize: '0.9rem' }}>
            {statusTarget?.status === 'active' ? (
              <XCircle size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <CheckCircle2 size={20} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <p style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>
                {statusTarget?.status === 'active'
                  ? `Are you sure you want to mark "${statusTarget?.fpoName}" (${statusTarget?.fpoCode}) as Inactive?`
                  : `Reactivate "${statusTarget?.fpoName}" (${statusTarget?.fpoCode})?`}
              </p>
              <p style={{ margin: '0.45rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                {statusTarget?.status === 'active'
                  ? 'All historical records and statutory references remain intact, and the FPO can be reactivated at any time.'
                  : 'This will restore Active status for operational use across FPO Management.'}
              </p>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.85rem 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setStatusTarget(null)}
            disabled={togglingStatus}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={statusTarget?.status === 'active' ? { backgroundColor: '#dc2626', borderColor: '#dc2626' } : undefined}
            onClick={handleConfirmStatusChange}
            disabled={togglingStatus}
          >
            {togglingStatus
              ? 'Updating...'
              : statusTarget?.status === 'active'
                ? 'Confirm Deactivate'
                : 'Confirm Activate'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
