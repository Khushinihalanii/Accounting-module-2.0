import React, { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  Plus,
  Search,
  Eye,
  Edit3,
  History,
  Power,
  CheckCircle2,
  Upload,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { getVillages, getVillageLookups, updateVillageStatus, deleteVillage } from '../../api/villages.js';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import VillageFormModal from './VillageFormModal.jsx';
import VillageDetailsModal from './VillageDetailsModal.jsx';
import VillageHistoryModal from './VillageHistoryModal.jsx';
import VillageImportModal from './VillageImportModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import DeleteRecordButton from '../../components/common/DeleteRecordButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { VILLAGE_MAPPING_COLUMNS } from '../../config/masterExportColumns.js';

export default function VillageMasterPage() {
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const canCreate = hasPermission('village.create');
  const canEdit = hasPermission('village.update');
  const canDisable = hasPermission('village.disable');

  const [villages, setVillages] = useState([]);
  const [lookups, setLookups] = useState({ fpos: [], mappedBranchesByFpo: {}, states: [] });
  const [summary, setSummary] = useState({ totalCount: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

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
  const [historyTarget, setHistoryTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLookups = useCallback(async () => {
    try {
      const data = await getVillageLookups();
      setLookups({
        fpos: Array.isArray(data?.fpos) ? data.fpos : [],
        mappedBranchesByFpo: data?.mappedBranchesByFpo || {},
        states: Array.isArray(data?.states) ? data.states : [],
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const fetchVillages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getVillages({
        search: searchQuery,
        fpoId: fpoFilter,
        state: stateFilter,
        status: statusFilter,
        page,
        limit: 15,
      });
      setVillages(Array.isArray(data?.villages) ? data.villages : []);
      if (data?.summary) setSummary(data.summary);
      if (data?.pagination) setPagination(data.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load villages.');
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

  const handleDeleted = async () => {
    if (villages.length === 1 && page > 1) setPage(page - 1);
    else await fetchVillages();
    await fetchLookups();
  };

  const handleConfirmStatus = async () => {
    if (!statusTarget || toggling) return;
    const id = statusTarget.id || statusTarget._id;
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    setToggling(true);
    try {
      await updateVillageStatus(id, nextStatus);
      notify.success(`Village "${statusTarget.village_name}" marked ${nextStatus === 'active' ? 'Active' : 'Inactive'}.`);
      setStatusTarget(null);
      fetchVillages();
      fetchLookups();
    } catch (err) {
      notify.error(err?.message || 'Failed to update village status.');
    } finally {
      setToggling(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <MapPin size={22} color="#2563eb" />
            <span>Village Mapping</span>
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Village Master directory mapped against active FPOs and Phase 2 FPO Branch Mappings with full audit history.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Village_Mapping_Export.csv"
            columns={VILLAGE_MAPPING_COLUMNS}
            recordLabel="villages"
            load={() => fetchAllPages(
              (paging) => getVillages({ search: searchInput.trim(), fpoId: fpoFilter, state: stateFilter, status: statusFilter, ...paging }),
              (res) => res?.villages
            )}
          />
          {canCreate && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Upload size={15} /> Import Excel / CSV
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingVillage(null);
                  setFormOpen(true);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Plus size={16} /> Add Village
              </button>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Villages</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', marginTop: '0.25rem' }}>{summary.totalCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#059669', textTransform: 'uppercase' }}>Active Villages</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', marginTop: '0.25rem' }}>{summary.activeCount}</div>
        </div>
        <div className="card" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Inactive Villages</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#475569', marginTop: '0.25rem' }}>{summary.inactiveCount}</div>
        </div>
      </div>

      {error && <AlertBanner error={error} onDismiss={() => setError('')} />}

      <div className="card" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.25rem' }}
              placeholder="Search by Code, LGD Code, Name, Tehsil, or PIN..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '175px' }}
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
            style={{ width: 'auto', minWidth: '145px' }}
            value={stateFilter}
            onChange={(e) => {
              setPage(1);
              setStateFilter(e.target.value);
            }}
          >
            <option value="">All States</option>
            {lookups.states.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          <select
            className="form-input"
            style={{ width: 'auto', minWidth: '130px' }}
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

        {loading ? (
          <LoadingState message="Loading Village Master records..." />
        ) : villages.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No villages found"
            description="Add a village manually or import validated village records via Excel/CSV."
            action={
              canCreate ? (
                <button type="button" className="btn btn-primary" style={{ marginTop: '0.5rem' }} onClick={() => { setEditingVillage(null); setFormOpen(true); }}>
                  + Add Village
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
                    <th>Village Code</th>
                    <th>Village Name</th>
                    <th>Location (Tehsil / District / State)</th>
                    <th>PIN</th>
                    <th>FPO</th>
                    <th>Branch</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {villages.map((row) => {
                    const rowId = row.id || row._id;
                    const isActive = row.status === 'active';
                    return (
                      <tr key={rowId}>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem', color: '#1d4ed8', background: '#eff6ff', padding: '2px 7px', borderRadius: 5 }}>
                            {row.village_code}
                          </span>
                          {row.lgd_village_code && (
                            <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2, fontFamily: 'monospace' }}>
                              LGD: {row.lgd_village_code}
                            </div>
                          )}
                        </td>
                        <td style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.88rem' }}>{row.village_name}</td>
                        <td style={{ fontSize: '0.82rem', color: '#334155' }}>
                          {row.tehsil}, {row.district}
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{row.state}</div>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{row.pincode}</td>
                        <td style={{ fontSize: '0.82rem' }}>
                          <div style={{ fontWeight: 600 }}>{row.fpo?.fpoName || '—'}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'monospace' }}>{row.fpo?.fpoCode || ''}</div>
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>
                          {row.branch ? `${row.branch.code} — ${row.branch.name}` : '—'}
                        </td>
                        <td>
                          <Badge status={row.status} label={isActive ? 'Active' : 'Inactive'} />
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '0.32rem', alignItems: 'center' }}>
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.32rem 0.5rem' }} title="View Details" onClick={() => setViewTarget(row)}>
                              <Eye size={14} />
                            </button>
                            {canEdit && (
                              <button type="button" className="btn btn-secondary" style={{ padding: '0.32rem 0.5rem' }} title="Edit Village" onClick={() => { setEditingVillage(row); setFormOpen(true); }}>
                                <Edit3 size={14} />
                              </button>
                            )}
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.32rem 0.5rem' }} title="Mapping History" onClick={() => setHistoryTarget(row)}>
                              <History size={14} />
                            </button>
                            {canDisable && (
                              <button type="button" className="btn btn-secondary" style={{ padding: '0.32rem 0.5rem', color: isActive ? '#dc2626' : '#059669' }} title={isActive ? 'Deactivate' : 'Activate'} onClick={() => setStatusTarget(row)}>
                                {isActive ? <Power size={14} /> : <CheckCircle2 size={14} />}
                              </button>
                            )}
                            {canDisable && (
                              <DeleteRecordButton
                                label="Village"
                                name={`${row.village_name} (${row.village_code})`}
                                style={{ padding: '0.32rem 0.5rem' }}
                                onDelete={() => deleteVillage(row.id || row._id)}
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

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid #e2e8f0', fontSize: '0.82rem', color: '#64748b' }}>
              <span>
                Showing {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} village(s)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button type="button" className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} disabled={pagination.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ fontWeight: 600, color: '#0f172a', padding: '0 0.4rem' }}>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button type="button" className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}>
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <VillageFormModal
        isOpen={formOpen}
        onClose={() => { setFormOpen(false); setEditingVillage(null); }}
        onSuccess={() => { fetchVillages(); fetchLookups(); }}
        editingVillage={editingVillage}
        lookups={lookups}
      />

      <VillageDetailsModal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        village={viewTarget}
        canEdit={canEdit}
        onEdit={(v) => { setEditingVillage(v); setFormOpen(true); }}
      />

      <VillageHistoryModal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        village={historyTarget}
      />

      <VillageImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onSuccess={() => { fetchVillages(); fetchLookups(); }}
      />

      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={toggling ? undefined : () => setStatusTarget(null)}
        title={statusTarget?.status === 'active' ? 'Deactivate Village' : 'Activate Village'}
        maxWidth="460px"
      >
        <div style={{ padding: '1.25rem 1.5rem', fontSize: '0.9rem', color: '#334155' }}>
          {statusTarget?.status === 'active'
            ? `Mark "${statusTarget?.village_name}" (${statusTarget?.village_code}) as Inactive? All historical mapping records will be preserved.`
            : `Reactivate "${statusTarget?.village_name}" (${statusTarget?.village_code})?`}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setStatusTarget(null)} disabled={toggling}>Cancel</button>
          <button type="button" className="btn btn-primary" style={statusTarget?.status === 'active' ? { backgroundColor: '#dc2626', borderColor: '#dc2626' } : undefined} onClick={handleConfirmStatus} disabled={toggling}>
            {toggling ? 'Updating...' : statusTarget?.status === 'active' ? 'Confirm Deactivate' : 'Confirm Activate'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
