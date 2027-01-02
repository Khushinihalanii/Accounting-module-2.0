import React, { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  Plus,
  Search,
  Eye,
  Edit3,
  Power,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import {
  getVillageMasters,
  getVillageMasterLookups,
  updateVillageMasterStatus,
  deleteVillageMaster,
} from '../../api/villageMasters.js';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import VillageMasterFormModal from './VillageMasterFormModal.jsx';
import VillageMasterDetailsModal from './VillageMasterDetailsModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import DeleteRecordButton from '../../components/common/DeleteRecordButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { VILLAGE_MASTER_COLUMNS } from '../../config/masterExportColumns.js';

export default function VillageMasterPage() {
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const canCreate = hasPermission('village_master.create');
  const canEdit = hasPermission('village_master.update');
  const canToggleStatus = hasPermission('village_master.disable');

  const [villages, setVillages] = useState([]);
  const [summary, setSummary] = useState({ totalCount: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [fpos, setFpos] = useState([]);
  const [states, setStates] = useState([]);

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [fpoFilter, setFpoFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingVillage, setEditingVillage] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLookups = useCallback(async () => {
    try {
      const data = await getVillageMasterLookups();
      setFpos(Array.isArray(data?.fpos) ? data.fpos : []);
      setStates(Array.isArray(data?.states) ? data.states : []);
    } catch {
      // Keep page usable even if lookups refresh fails transiently
    }
  }, []);

  const fetchVillages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getVillageMasters({
        search: searchQuery,
        fpoId: fpoFilter,
        stateName: stateFilter,
        status: statusFilter,
        page,
        limit: 15,
      });
      setVillages(Array.isArray(data?.villages) ? data.villages : []);
      if (data?.summary) setSummary(data.summary);
      if (data?.pagination) setPagination(data.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load Village Master directory.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, fpoFilter, stateFilter, statusFilter, page]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    fetchVillages();
  }, [fetchVillages]);

  const handleOpenCreate = () => {
    setEditingVillage(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (village) => {
    setEditingVillage(village);
    setFormOpen(true);
  };

  const handleSaved = async (savedVillage, wasEdit) => {
    notify.success(
      wasEdit
        ? `Village "${savedVillage?.villageName || ''}" (${savedVillage?.villageCode || ''}) updated successfully.`
        : `Village "${savedVillage?.villageName || ''}" (${savedVillage?.villageCode || ''}) created successfully.`
    );
    await Promise.all([fetchVillages(), fetchLookups()]);
  };

  const handleDeleted = async () => {
    if (villages.length === 1 && page > 1) setPage(page - 1);
    else await fetchVillages();
    await fetchLookups();
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || togglingStatus) return;
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    setTogglingStatus(true);
    try {
      await updateVillageMasterStatus(statusTarget.id || statusTarget._id, nextStatus);
      notify.success(
        `Village "${statusTarget.villageName}" (${statusTarget.villageCode}) marked ${nextStatus === 'active' ? 'Active' : 'Inactive'}.`
      );
      setStatusTarget(null);
      await fetchVillages();
    } catch (err) {
      notify.error(err?.message || 'Failed to update village status.');
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <MapPin size={22} style={{ color: '#2563eb' }} />
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
              Village Master
            </h1>
          </div>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Geographic master mapping villages to administrative hierarchy, FPOs, service providers, and aggregated capacity.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Village_Master_Export.csv"
            columns={VILLAGE_MASTER_COLUMNS}
            recordLabel="villages"
            load={() => fetchAllPages(
              (paging) => getVillageMasters({ search: searchInput.trim(), fpoId: fpoFilter, stateName: stateFilter, status: statusFilter, ...paging }),
              (res) => res?.villages
            )}
          />
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={handleOpenCreate} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} />
              <span>Add Village</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.9rem', marginBottom: '1.15rem' }}>
        <div className="card" style={{ padding: '0.95rem 1.15rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>
            Total Villages
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>
            {summary.totalCount}
          </div>
        </div>
        <div className="card" style={{ padding: '0.95rem 1.15rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>
            Active Villages
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#16a34a', marginTop: '0.2rem' }}>
            {summary.activeCount}
          </div>
        </div>
        <div className="card" style={{ padding: '0.95rem 1.15rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>
            Inactive Villages
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#64748b', marginTop: '0.2rem' }}>
            {summary.inactiveCount}
          </div>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: '1rem' }}>
          <AlertBanner type="error" message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {/* Search & Filters */}
      <div className="card" style={{ padding: '0.9rem 1rem', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={15} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              className="form-control"
              style={{ paddingLeft: '2.1rem' }}
              placeholder="Search by Village Code, Name, District, Tehsil, Block, PIN, or FPO..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '160px' }}
            value={fpoFilter}
            onChange={(e) => {
              setPage(1);
              setFpoFilter(e.target.value);
            }}
          >
            <option value="">All FPOs</option>
            {fpos.map((f) => (
              <option key={f.id} value={f.id}>
                {f.fpoCode} — {f.fpoName}
              </option>
            ))}
          </select>

          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '150px' }}
            value={stateFilter}
            onChange={(e) => {
              setPage(1);
              setStateFilter(e.target.value);
            }}
          >
            <option value="">All States</option>
            {states.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '135px' }}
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
        </div>
      </div>

      {/* Table Card */}
      <div className="card" style={{ overflow: 'hidden' }}>
        {loading ? (
          <LoadingState message="Loading Village Master records..." />
        ) : villages.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              icon={MapPin}
              title="No villages found"
              description={
                searchQuery || fpoFilter || stateFilter || statusFilter
                  ? 'No Village Master records match the current search or filters.'
                  : 'Create your first Village Master record to start mapping villages to FPOs.'
              }
              actionLabel={canCreate ? 'Add Village' : undefined}
              onAction={canCreate ? handleOpenCreate : undefined}
            />
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Village Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Country Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>State Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>District</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Tehsil Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Block Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Village Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>Pin Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>FPO Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>FPO Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left', whiteSpace: 'nowrap' }}>SP Assigned</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>No. Of Member</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>Total Production Space (Sq. Ft.)</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>Total Placement Capacity (Birds)</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center', whiteSpace: 'nowrap' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {villages.map((v) => (
                    <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap' }}>
                        {v.villageCode}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>{v.countryName}</td>
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>{v.stateName}</td>
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>{v.district}</td>
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>{v.tehsilName}</td>
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>{v.blockName}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap' }}>
                        {v.villageName}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{v.pinCode}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {v.fpoCode}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.fpoName}>
                        {v.fpoName}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {v.spAssigned || '—'}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {v.noOfMember ?? 0}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {v.totalProductionSpaceSqFt ?? 0}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {v.totalPlacementCapacityBirds ?? 0}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <Badge variant={v.status === 'active' ? 'success' : 'secondary'}>
                          {v.status === 'active' ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.3rem 0.45rem' }}
                            title="View Village Details"
                            onClick={() => setViewTarget(v)}
                          >
                            <Eye size={14} />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.3rem 0.45rem' }}
                              title="Edit Village"
                              onClick={() => handleOpenEdit(v)}
                            >
                              <Edit3 size={14} />
                            </button>
                          )}
                          {canToggleStatus && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.3rem 0.45rem',
                                color: v.status === 'active' ? '#dc2626' : '#16a34a',
                              }}
                              title={v.status === 'active' ? 'Deactivate Village' : 'Activate Village'}
                              onClick={() => setStatusTarget(v)}
                            >
                              <Power size={14} />
                            </button>
                          )}
                          {canToggleStatus && (
                            <DeleteRecordButton
                              label="Village"
                              name={`${v.villageName} (${v.villageCode})`}
                              style={{ padding: '0.3rem 0.45rem' }}
                              onDelete={() => deleteVillageMaster(v.id || v._id)}
                              onDeleted={handleDeleted}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                borderTop: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                color: '#64748b',
              }}
            >
              <span>
                Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} total)
              </span>
              <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.3rem 0.55rem' }}
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.3rem 0.55rem' }}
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
      <VillageMasterFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        initialData={editingVillage}
        fpos={fpos}
        onSaved={handleSaved}
      />

      {/* View Modal */}
      <VillageMasterDetailsModal village={viewTarget} onClose={() => setViewTarget(null)} />

      {/* Activate / Deactivate Confirmation Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => !togglingStatus && setStatusTarget(null)}
        title={statusTarget?.status === 'active' ? 'Deactivate Village' : 'Activate Village'}
        maxWidth="460px"
      >
        <div style={{ padding: '1.25rem 1.5rem' }}>
          <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
            Are you sure you want to {statusTarget?.status === 'active' ? 'deactivate' : 'activate'}{' '}
            <strong>{statusTarget?.villageName}</strong> ({statusTarget?.villageCode})?
          </p>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            padding: '0.85rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            disabled={togglingStatus}
            onClick={() => setStatusTarget(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={togglingStatus}
            style={
              statusTarget?.status === 'active'
                ? { backgroundColor: '#dc2626', borderColor: '#dc2626' }
                : { backgroundColor: '#16a34a', borderColor: '#16a34a' }
            }
            onClick={handleConfirmStatusChange}
          >
            {togglingStatus
              ? 'Updating...'
              : statusTarget?.status === 'active'
              ? 'Deactivate'
              : 'Activate'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
