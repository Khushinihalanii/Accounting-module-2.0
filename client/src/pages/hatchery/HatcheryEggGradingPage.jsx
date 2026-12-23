import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Filter,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  Save,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function HatcheryEggGradingPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_inward.create');
  const canUpdate = hasPermission('hatchery_inward.update');
  const canApprove = hasPermission('hatchery_inward.approve');
  const canDelete = hasPermission('hatchery_inward.delete');

  const [gradings, setGradings] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, approved: 0, totalApprovedSettableEggs: 0 });
  const [eligibleInwards, setEligibleInwards] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    gradingNumber: '',
    branchId: '',
    gradingDate: getTodayKey(),
    eggInward: '',
    totalEggsProcessed: '',
    settableEggs: '',
    crackedEggs: '0',
    dirtyEggs: '0',
    misshapenEggs: '0',
    otherRejectedEggs: '0',
    gradedByEmployee: '',
    remarks: '',
  });

  const branchQueryParam = useMemo(
    () => (activeBranchId ? activeBranchId : isConsolidated ? 'all' : ''),
    [activeBranchId, isConsolidated]
  );

  const loadData = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [listRes, lookupRes] = await Promise.all([
        hatcheryApi.eggGradings.list(companyId, {
          branchId: branchQueryParam,
          search,
          status: statusFilter,
        }),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setGradings(listRes?.gradings || []);
      setStats(listRes?.stats || { total: 0, draft: 0, approved: 0, totalApprovedSettableEggs: 0 });
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load Egg Grading records.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadEligibleForBranch = async (branchId, excludeGradingId = '') => {
    if (!companyId || !branchId) return;
    try {
      const res = await hatcheryApi.eggGradings.listEligibleInwards(companyId, {
        branchId,
        excludeGradingId,
      });
      setEligibleInwards(res?.inwards || []);
    } catch {
      setEligibleInwards([]);
    }
  };

  const fetchNextCode = async (branchId) => {
    if (!companyId || !branchId) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.eggGradings.getNextCode(companyId, { branchId });
      setForm((p) => ({ ...p, gradingNumber: res?.code || '' }));
    } catch {
      // ignore
    } finally {
      setLoadingCode(false);
    }
  };

  const selectedInward = useMemo(
    () => eligibleInwards.find((i) => String(i._id) === String(form.eggInward)) || null,
    [eligibleInwards, form.eggInward]
  );

  const reconciliation = useMemo(() => {
    const total = Number(form.totalEggsProcessed || 0);
    const s = Number(form.settableEggs || 0);
    const c = Number(form.crackedEggs || 0);
    const d = Number(form.dirtyEggs || 0);
    const m = Number(form.misshapenEggs || 0);
    const o = Number(form.otherRejectedEggs || 0);
    const categorySum = s + c + d + m + o;
    const diff = total - categorySum;
    const remainingAccepted = selectedInward ? Number(selectedInward.remainingForGrading ?? selectedInward.acceptedEggs) : null;
    const exceedsRemaining = remainingAccepted !== null && total > remainingAccepted;
    return { total, categorySum, diff, remainingAccepted, exceedsRemaining };
  }, [form, selectedInward]);

  const openCreateModal = async () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setEditing(null);
    setFormError('');
    setForm({
      gradingNumber: '',
      branchId: defaultBr,
      gradingDate: getTodayKey(),
      eggInward: '',
      totalEggsProcessed: '',
      settableEggs: '',
      crackedEggs: '0',
      dirtyEggs: '0',
      misshapenEggs: '0',
      otherRejectedEggs: '0',
      gradedByEmployee: '',
      remarks: '',
    });
    setModalOpen(true);
    if (defaultBr) {
      await Promise.all([fetchNextCode(defaultBr), loadEligibleForBranch(defaultBr)]);
    }
  };

  const openEditModal = async (rec) => {
    const brId = rec.branch?._id || rec.branch || '';
    setEditing(rec);
    setFormError('');
    setForm({
      gradingNumber: rec.gradingNumber || '',
      branchId: brId,
      gradingDate: rec.gradingDateKey || getTodayKey(),
      eggInward: rec.eggInward?._id || rec.eggInward || '',
      totalEggsProcessed: String(rec.totalEggsProcessed ?? ''),
      settableEggs: String(rec.settableEggs ?? ''),
      crackedEggs: String(rec.crackedEggs ?? 0),
      dirtyEggs: String(rec.dirtyEggs ?? 0),
      misshapenEggs: String(rec.misshapenEggs ?? 0),
      otherRejectedEggs: String(rec.otherRejectedEggs ?? 0),
      gradedByEmployee: rec.gradedByEmployee?._id || rec.gradedByEmployee || '',
      remarks: rec.remarks || '',
    });
    setModalOpen(true);
    if (brId) await loadEligibleForBranch(brId, rec._id);
  };

  const handleSave = async (e, { finalize = false } = {}) => {
    if (e?.preventDefault) e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (!form.branchId) return setFormError('Branch is required.');
    if (!form.eggInward) return setFormError('Approved Egg Inward selection is required.');
    if (reconciliation.total <= 0) return setFormError('Total eggs processed must be greater than zero.');
    if (reconciliation.diff !== 0) {
      return setFormError(
        `Category total (${reconciliation.categorySum}) must reconcile cleanly with Total Eggs Processed (${reconciliation.total}).`
      );
    }
    if (reconciliation.exceedsRemaining) {
      return setFormError(
        `Total processed (${reconciliation.total}) exceeds remaining ungraded inward eggs (${reconciliation.remainingAccepted}).`
      );
    }

    const payload = {
      branchId: form.branchId,
      gradingDate: form.gradingDate,
      eggInward: form.eggInward,
      totalEggsProcessed: Number(form.totalEggsProcessed),
      settableEggs: Number(form.settableEggs),
      crackedEggs: Number(form.crackedEggs || 0),
      dirtyEggs: Number(form.dirtyEggs || 0),
      misshapenEggs: Number(form.misshapenEggs || 0),
      otherRejectedEggs: Number(form.otherRejectedEggs || 0),
      gradedByEmployee: form.gradedByEmployee || null,
      remarks: form.remarks.trim(),
      finalize,
    };

    setSaving(true);
    try {
      if (editing) {
        await hatcheryApi.eggGradings.update(companyId, editing._id, payload);
        if (finalize) {
          await hatcheryApi.eggGradings.approve(companyId, editing._id);
        }
        notify.success(finalize ? 'Egg grading approved for Incubation Batch.' : 'Draft grading updated.');
      } else {
        await hatcheryApi.eggGradings.create(companyId, payload);
        notify.success(finalize ? 'Egg grading approved for Incubation Batch.' : 'Draft egg grading created.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save egg grading.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (rec) => {
    try {
      await hatcheryApi.eggGradings.approve(companyId, rec._id);
      notify.success(`Grading ${rec.gradingNumber} approved and ready for batch setting.`);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to approve egg grading.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await hatcheryApi.eggGradings.remove(companyId, deleteTarget._id);
      notify.success(`Deleted draft grading ${deleteTarget.gradingNumber}.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete grading.');
    } finally {
      setDeleting(false);
    }
  };

  const branchEmployees = useMemo(
    () => employees.filter((emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)),
    [employees, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Filter size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Egg Grading</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Grade approved Egg Inward lots into settable eggs and reject categories before setting batches.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData} title="Refresh"><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>New Egg Grading</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Total Gradings</div><div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{stats.total}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Draft</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b45309' }}>{stats.draft}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Approved</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#047857' }}>{stats.approved}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Approved Settable Eggs</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#2563eb' }}>{formatInt(stats.totalApprovedSettableEggs)}</div></div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search grading #, remarks..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="form-control" style={{ width: '160px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="approved">Approved</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading egg gradings..." />
      ) : gradings.length === 0 ? (
        <EmptyState title="No Egg Grading Records" message="Select an approved Egg Inward record to grade accepted eggs into settable eggs." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Grading #</th>
                <th>Date</th>
                <th>Inward Ref</th>
                <th style={{ textAlign: 'right' }}>Processed</th>
                <th style={{ textAlign: 'right' }}>Settable</th>
                <th style={{ textAlign: 'right' }}>Cracked</th>
                <th style={{ textAlign: 'right' }}>Dirty</th>
                <th style={{ textAlign: 'right' }}>Misshapen / Other</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {gradings.map((g) => (
                <tr key={g._id}>
                  <td>
                    <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{g.gradingNumber}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{g.branch ? `${g.branch.name} (${g.branch.code})` : ''}</div>
                  </td>
                  <td>{g.gradingDateKey}</td>
                  <td>
                    <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>{g.eggInward?.inwardNumber || '—'}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{g.eggInward?.sourceName || ''}</div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(g.totalEggsProcessed)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(g.settableEggs)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(g.crackedEggs)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(g.dirtyEggs)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt((g.misshapenEggs || 0) + (g.otherRejectedEggs || 0))}</td>
                  <td>
                    <span style={{ padding: '0.18rem 0.55rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 600, background: g.status === 'approved' ? '#ecfdf5' : '#fffbeb', color: g.status === 'approved' ? '#047857' : '#b45309' }}>
                      {g.status === 'approved' ? 'Approved' : 'Draft'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                      {g.status === 'draft' && canUpdate && (
                        <button type="button" className="btn-icon" title="Edit Draft" onClick={() => openEditModal(g)}><Edit2 size={15} /></button>
                      )}
                      {g.status === 'draft' && canApprove && (
                        <button type="button" className="btn-icon" title="Approve Grading" onClick={() => handleApprove(g)}><CheckCircle2 size={15} color="#047857" /></button>
                      )}
                      {g.status === 'draft' && canDelete && (
                        <button type="button" className="btn-icon" title="Delete Draft" onClick={() => setDeleteTarget(g)}><Trash2 size={15} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Egg Grading — ${editing.gradingNumber}` : 'Create Egg Grading'} size="lg">
        <form onSubmit={(e) => handleSave(e, { finalize: false })}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <AutoCodeField label="Grading Number" value={form.gradingNumber} onChange={(v) => setForm((p) => ({ ...p, gradingNumber: v }))} loading={loadingCode} disabled placeholder="Auto-generated" />
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select
                  className="form-control"
                  value={form.branchId}
                  disabled={Boolean(editing) || Boolean(activeBranchId)}
                  onChange={async (e) => {
                    const br = e.target.value;
                    setForm((p) => ({ ...p, branchId: br, eggInward: '' }));
                    if (br) await Promise.all([fetchNextCode(br), loadEligibleForBranch(br)]);
                  }}
                  required
                >
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Grading Date *</label>
                <input type="date" className="form-control" value={form.gradingDate} onChange={(e) => setForm((p) => ({ ...p, gradingDate: e.target.value }))} required />
              </div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Approved Egg Inward Reference *</label>
                <select
                  className="form-control"
                  value={form.eggInward}
                  disabled={Boolean(editing)}
                  onChange={(e) => {
                    const id = e.target.value;
                    const found = eligibleInwards.find((i) => String(i._id) === String(id));
                    const rem = found ? String(found.remainingForGrading ?? found.acceptedEggs) : '';
                    setForm((p) => ({ ...p, eggInward: id, totalEggsProcessed: rem, settableEggs: rem }));
                  }}
                  required
                >
                  <option value="">Select Approved Egg Inward...</option>
                  {eligibleInwards.map((inw) => (
                    <option key={inw._id} value={inw._id}>
                      {inw.inwardNumber} | {inw.inwardDateKey} | {inw.sourceName} — Available: {formatInt(inw.remainingForGrading)} / {formatInt(inw.acceptedEggs)} accepted
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Total Eggs Processed *</label>
                <input type="number" min={1} step={1} className="form-control" value={form.totalEggsProcessed} onChange={(e) => setForm((p) => ({ ...p, totalEggsProcessed: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Suitable / Settable Eggs *</label>
                <input type="number" min={0} step={1} className="form-control" value={form.settableEggs} onChange={(e) => setForm((p) => ({ ...p, settableEggs: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Cracked Eggs</label>
                <input type="number" min={0} step={1} className="form-control" value={form.crackedEggs} onChange={(e) => setForm((p) => ({ ...p, crackedEggs: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Dirty Eggs</label>
                <input type="number" min={0} step={1} className="form-control" value={form.dirtyEggs} onChange={(e) => setForm((p) => ({ ...p, dirtyEggs: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Misshapen Eggs</label>
                <input type="number" min={0} step={1} className="form-control" value={form.misshapenEggs} onChange={(e) => setForm((p) => ({ ...p, misshapenEggs: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Other Rejected Eggs</label>
                <input type="number" min={0} step={1} className="form-control" value={form.otherRejectedEggs} onChange={(e) => setForm((p) => ({ ...p, otherRejectedEggs: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Graded By (Employee)</label>
                <select className="form-control" value={form.gradedByEmployee} onChange={(e) => setForm((p) => ({ ...p, gradedByEmployee: e.target.value }))}>
                  <option value="">Select Employee...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>

            {form.totalEggsProcessed !== '' && (
              <div style={{ padding: '0.6rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: reconciliation.diff === 0 && !reconciliation.exceedsRemaining ? '#ecfdf5' : '#fef2f2', border: `1px solid ${reconciliation.diff === 0 && !reconciliation.exceedsRemaining ? '#a7f3d0' : '#fecaca'}`, color: reconciliation.diff === 0 && !reconciliation.exceedsRemaining ? '#047857' : '#b91c1c' }}>
                <AlertTriangle size={15} />
                <span>
                  {reconciliation.exceedsRemaining
                    ? `Processed (${reconciliation.total}) exceeds remaining inward balance (${reconciliation.remainingAccepted}).`
                    : reconciliation.diff === 0
                      ? `Reconciled: Categories sum (${reconciliation.categorySum}) matches Total Processed (${reconciliation.total}).`
                      : `Mismatch: Categories sum (${reconciliation.categorySum}) differs from Total Processed (${reconciliation.total}) by ${reconciliation.diff}.`}
                </span>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Remarks</label>
              <textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-secondary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Save Draft'}</span></button>
            {canApprove && (
              <button type="button" className="btn btn-primary" disabled={saving} onClick={(e) => handleSave(e, { finalize: true })}>
                <CheckCircle2 size={15} /> <span>Save & Approve</span>
              </button>
            )}
          </ModalFooter>
        </form>
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Draft Egg Grading" size="sm">
        {deleteTarget && (
          <>
            <ModalBody><p style={{ margin: 0 }}>Delete grading <strong>{deleteTarget.gradingNumber}</strong>?</p></ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleDelete}>{deleting ? 'Deleting...' : 'Delete'}</button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
