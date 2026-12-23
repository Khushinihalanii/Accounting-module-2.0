import React, { useState, useEffect, useMemo } from 'react';
import {
  Save,
  Send,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  Paperclip,
  AlertTriangle,
  Truck,
} from 'lucide-react';
import { hatcheryApi } from '../../api/hatchery.js';
import AutoCodeField from '../common/AutoCodeField.jsx';
import { ErrorBanner } from '../common/Feedback.jsx';
import Modal, { ModalBody, ModalFooter } from '../common/Modal.jsx';

const STATUS_BADGE = {
  draft: { label: 'Draft', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  pending_approval: { label: 'Pending Approval', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  approved: { label: 'Approved', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  rejected: { label: 'Rejected', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};

const SECTION_BOX = {
  background: 'var(--bg-subtle, #f8fafc)',
  border: '1px solid var(--border-light, #e2e8f0)',
  borderRadius: '8px',
  padding: '0.9rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.75rem',
};

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

function parseStrictInt(rawValue, label, { min = 0, defaultZero = false } = {}) {
  const str = String(rawValue ?? '').trim();
  if (str === '') {
    if (defaultZero) return { ok: true, value: 0 };
    return { ok: false, error: `${label} is required.` };
  }
  if (/^-?\d+\.\d+$/.test(str)) return { ok: false, error: `${label} cannot contain decimals.` };
  if (!/^-?\d+$/.test(str)) return { ok: false, error: `${label} must be a whole integer.` };
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < min) {
    return { ok: false, error: min === 1 ? `${label} must be greater than zero.` : `${label} cannot be negative.` };
  }
  return { ok: true, value: num };
}

export default function EggInwardStagePanel({
  companyId,
  companyName,
  activeBranchId,
  authorizedBranches,
  inwardRecord,
  batchSourceInwards = [],
  masterOptions,
  permissions,
  onSaved,
  onDeleted,
  onAdvanceStage,
  notify,
}) {
  const { canCreate, canUpdate, canApprove, canDelete } = permissions;
  const canSubmit = canCreate || canUpdate;

  const isBatchMode = batchSourceInwards.length > 0 && !inwardRecord;
  const [editingDraft, setEditingDraft] = useState(false);

  const [eligibleDispatches, setEligibleDispatches] = useState([]);
  const [loadingDispatches, setLoadingDispatches] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyWorkflow, setBusyWorkflow] = useState(false);
  const [formError, setFormError] = useState('');

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const defaultBranch = activeBranchId || inwardRecord?.branch?._id || inwardRecord?.branch || authorizedBranches?.[0]?._id || '';

  const [form, setForm] = useState({
    inwardNumber: '',
    inwardDate: getTodayKey(),
    branchId: defaultBranch,
    sourceType: 'breeder_farm',
    breederDispatch: '',
    supplierVendor: '',
    breed: '',
    challanReference: '',
    transporter: '',
    transporterName: '',
    vehicleNumber: '',
    driverName: '',
    driverContact: '',
    transportDetails: '',
    receivedByEmployee: '',
    eggsReceived: '',
    transitBrokenEggs: '0',
    otherRejectedEggs: '0',
    eggCondition: '',
    arrivalTemperature: '',
    arrivalTempUnit: 'C',
    qualityObservations: '',
    remarks: '',
    attachment: null,
  });

  const isCreatingNew = !inwardRecord && !isBatchMode;
  const showForm = isCreatingNew || (editingDraft && inwardRecord?.status === 'draft');

  // Sync form when inwardRecord or new creation starts
  useEffect(() => {
    setFormError('');
    if (!inwardRecord) {
      setEditingDraft(false);
      setForm({
        inwardNumber: '',
        inwardDate: getTodayKey(),
        branchId: defaultBranch,
        sourceType: 'breeder_farm',
        breederDispatch: '',
        supplierVendor: '',
        breed: '',
        challanReference: '',
        transporter: '',
        transporterName: '',
        vehicleNumber: '',
        driverName: '',
        driverContact: '',
        transportDetails: '',
        receivedByEmployee: '',
        eggsReceived: '',
        transitBrokenEggs: '0',
        otherRejectedEggs: '0',
        eggCondition: '',
        arrivalTemperature: '',
        arrivalTempUnit: 'C',
        qualityObservations: '',
        remarks: '',
        attachment: null,
      });
    } else {
      setEditingDraft(false);
      setForm({
        inwardNumber: inwardRecord.inwardNumber || '',
        inwardDate: inwardRecord.inwardDateKey || getTodayKey(),
        branchId: inwardRecord.branch?._id || inwardRecord.branch || defaultBranch,
        sourceType: inwardRecord.sourceType || 'breeder_farm',
        breederDispatch: inwardRecord.breederDispatch?._id || inwardRecord.breederDispatch || '',
        supplierVendor: inwardRecord.supplierVendor?._id || inwardRecord.supplierVendor || '',
        breed: inwardRecord.breed?._id || inwardRecord.breed || '',
        challanReference: inwardRecord.challanReference || '',
        transporter: inwardRecord.transporter?._id || inwardRecord.transporter || '',
        transporterName: inwardRecord.transporterName || '',
        vehicleNumber: inwardRecord.vehicleNumber || '',
        driverName: inwardRecord.driverName || '',
        driverContact: inwardRecord.driverContact || '',
        transportDetails: inwardRecord.transportDetails || '',
        receivedByEmployee: inwardRecord.receivedByEmployee?._id || inwardRecord.receivedByEmployee || '',
        eggsReceived: inwardRecord.eggsReceived !== undefined && inwardRecord.eggsReceived !== null ? String(inwardRecord.eggsReceived) : '',
        transitBrokenEggs: inwardRecord.transitBrokenEggs !== undefined && inwardRecord.transitBrokenEggs !== null ? String(inwardRecord.transitBrokenEggs) : '0',
        otherRejectedEggs: inwardRecord.otherRejectedEggs !== undefined && inwardRecord.otherRejectedEggs !== null ? String(inwardRecord.otherRejectedEggs) : '0',
        eggCondition: inwardRecord.eggCondition || '',
        arrivalTemperature: inwardRecord.arrivalTemperature !== undefined && inwardRecord.arrivalTemperature !== null ? String(inwardRecord.arrivalTemperature) : '',
        arrivalTempUnit: inwardRecord.arrivalTempUnit || 'C',
        qualityObservations: inwardRecord.qualityObservations || '',
        remarks: inwardRecord.remarks || '',
        attachment: inwardRecord.attachment || null,
      });
    }
  }, [inwardRecord?._id, defaultBranch]);

  useEffect(() => {
    if (!showForm || !companyId || !form.branchId) return;
    let active = true;
    (async () => {
      setLoadingDispatches(true);
      try {
        const [dispRes, codeRes] = await Promise.all([
          hatcheryApi.eggInwards.listEligibleDispatches(companyId, {
            branchId: form.branchId,
            excludeInwardId: inwardRecord?._id || '',
          }),
          !inwardRecord ? hatcheryApi.eggInwards.getNextCode(companyId, { branchId: form.branchId }) : Promise.resolve(null),
        ]);
        if (!active) return;
        setEligibleDispatches(dispRes?.dispatches || []);
        if (codeRes?.code && !inwardRecord) {
          setForm((p) => ({ ...p, inwardNumber: codeRes.code }));
        }
      } catch {
        if (active) setEligibleDispatches([]);
      } finally {
        if (active) {
          setLoadingDispatches(false);
          setLoadingCode(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [showForm, companyId, form.branchId, inwardRecord?._id]);

  const branchConfig = useMemo(
    () => (masterOptions.branchConfigs || []).find((c) => String(c.branch) === String(form.branchId)),
    [masterOptions.branchConfigs, form.branchId]
  );
  const allowExternal = branchConfig ? branchConfig.allowExternalEggInward !== false : true;

  const branchVendors = useMemo(
    () => (masterOptions.vendors || []).filter((v) => !v.branchId || !form.branchId || String(v.branchId) === String(form.branchId)),
    [masterOptions.vendors, form.branchId]
  );
  const branchTransporters = useMemo(
    () => (masterOptions.transporters || []).filter((t) => !t.branchId || !form.branchId || String(t.branchId) === String(form.branchId)),
    [masterOptions.transporters, form.branchId]
  );
  const branchEmployees = useMemo(
    () => (masterOptions.employees || []).filter((e) => !e.branchId || !form.branchId || String(e.branchId) === String(form.branchId)),
    [masterOptions.employees, form.branchId]
  );

  const selectedDispatchDoc = useMemo(() => {
    if (form.sourceType !== 'breeder_farm' || !form.breederDispatch) return null;
    return (
      eligibleDispatches.find((d) => String(d._id) === String(form.breederDispatch)) ||
      (inwardRecord?.breederDispatch && String(inwardRecord.breederDispatch._id || inwardRecord.breederDispatch) === String(form.breederDispatch)
        ? inwardRecord.breederDispatch
        : null)
    );
  }, [form.sourceType, form.breederDispatch, eligibleDispatches, inwardRecord]);

  const qtySummary = useMemo(() => {
    const rec = Number(form.eggsReceived);
    const brk = Number(form.transitBrokenEggs || 0);
    const rej = Number(form.otherRejectedEggs || 0);
    const okNums = form.eggsReceived !== '' && Number.isInteger(rec) && Number.isInteger(brk) && Number.isInteger(rej);
    const accepted = okNums ? rec - brk - rej : null;
    const dispatched = selectedDispatchDoc ? Number(selectedDispatchDoc.quantityDispatched) : null;
    const diff = dispatched !== null && form.eggsReceived !== '' && Number.isInteger(rec) ? dispatched - rec : null;
    return {
      accepted,
      dispatched,
      diff,
      exceedsReceived: okNums && brk + rej > rec,
      exceedsDispatched: dispatched !== null && form.eggsReceived !== '' && Number.isInteger(rec) && rec > dispatched,
    };
  }, [form.eggsReceived, form.transitBrokenEggs, form.otherRejectedEggs, selectedDispatchDoc]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setFormError('Supporting document size must not exceed 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((p) => ({
        ...p,
        attachment: {
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
          dataUrl: reader.result,
          uploadedAt: new Date().toISOString(),
        },
      }));
      setFormError('');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e, { submitAfterSave = false, approveAfterSave = false } = {}) => {
    if (e?.preventDefault) e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (!form.branchId) return setFormError('Hatchery Branch is required.');
    if (!form.inwardDate) return setFormError('Inward Date is required.');
    if (form.sourceType === 'breeder_farm' && !form.breederDispatch) {
      return setFormError('Select an approved Breeder Egg Dispatch reference.');
    }
    if (form.sourceType === 'external_supplier') {
      if (!allowExternal) return setFormError('External supplier inward is disabled for this branch.');
      if (!form.supplierVendor) return setFormError('Select an External Supplier.');
    }

    const recCheck = parseStrictInt(form.eggsReceived, 'Eggs Received', { min: 1 });
    if (!recCheck.ok) return setFormError(recCheck.error);
    const brkCheck = parseStrictInt(form.transitBrokenEggs, 'Transit Broken Eggs', { min: 0, defaultZero: true });
    if (!brkCheck.ok) return setFormError(brkCheck.error);
    const rejCheck = parseStrictInt(form.otherRejectedEggs, 'Other Rejected / Damaged Eggs', { min: 0, defaultZero: true });
    if (!rejCheck.ok) return setFormError(rejCheck.error);

    if (brkCheck.value + rejCheck.value > recCheck.value) {
      return setFormError('Transit Broken + Other Rejected cannot exceed Eggs Received.');
    }
    if (selectedDispatchDoc && recCheck.value > Number(selectedDispatchDoc.quantityDispatched)) {
      return setFormError(`Eggs Received (${recCheck.value}) cannot exceed Dispatched (${selectedDispatchDoc.quantityDispatched}).`);
    }

    const payload = {
      branchId: form.branchId,
      inwardDate: form.inwardDate,
      sourceType: form.sourceType,
      breederDispatch: form.sourceType === 'breeder_farm' ? form.breederDispatch : null,
      supplierVendor: form.sourceType === 'external_supplier' ? form.supplierVendor : null,
      breed: form.sourceType === 'external_supplier' ? form.breed || null : null,
      challanReference: form.challanReference.trim(),
      transporter: form.transporter || null,
      transporterName: form.transporterName.trim(),
      vehicleNumber: form.vehicleNumber.trim(),
      driverName: form.driverName.trim(),
      driverContact: form.driverContact.trim(),
      transportDetails: form.transportDetails.trim(),
      receivedByEmployee: form.receivedByEmployee || null,
      eggsReceived: recCheck.value,
      transitBrokenEggs: brkCheck.value,
      otherRejectedEggs: rejCheck.value,
      acceptedEggs: recCheck.value - brkCheck.value - rejCheck.value,
      eggCondition: form.eggCondition,
      arrivalTemperature: form.arrivalTemperature !== '' ? Number(form.arrivalTemperature) : null,
      arrivalTempUnit: form.arrivalTempUnit || 'C',
      qualityObservations: form.qualityObservations.trim(),
      remarks: form.remarks.trim(),
      attachment: form.attachment,
    };
    if (!inwardRecord && form.inwardNumber.trim()) {
      payload.inwardNumber = form.inwardNumber.trim();
    }

    setSaving(true);
    try {
      let saved;
      if (inwardRecord) {
        const res = await hatcheryApi.eggInwards.update(companyId, inwardRecord._id, payload);
        saved = res?.inward || res;
      } else {
        const res = await hatcheryApi.eggInwards.create(companyId, payload);
        saved = res?.inward || res;
      }

      if (approveAfterSave && saved?._id) {
        const appRes = await hatcheryApi.eggInwards.approve(companyId, saved._id);
        saved = appRes?.inward || saved;
        notify.success(`Inward ${saved.inwardNumber} approved. Proceed to Grading & Fumigation.`);
      } else if (submitAfterSave && saved?._id) {
        const subRes = await hatcheryApi.eggInwards.submit(companyId, saved._id);
        saved = subRes?.inward || saved;
        notify.success(`Inward ${saved.inwardNumber} submitted for approval.`);
      } else {
        notify.success(inwardRecord ? `Inward ${saved.inwardNumber} draft updated.` : `Inward ${saved.inwardNumber} draft created.`);
      }
      setEditingDraft(false);
      await onSaved(saved);
    } catch (err) {
      setFormError(err?.message || 'Failed to save Hatching Egg Inward.');
    } finally {
      setSaving(false);
    }
  };

  const handleWorkflowAction = async (action) => {
    if (!inwardRecord?._id || busyWorkflow) return;
    setBusyWorkflow(true);
    try {
      let res;
      if (action === 'submit') {
        res = await hatcheryApi.eggInwards.submit(companyId, inwardRecord._id);
        notify.success(`Inward ${inwardRecord.inwardNumber} submitted for approval.`);
      } else if (action === 'approve') {
        res = await hatcheryApi.eggInwards.approve(companyId, inwardRecord._id);
        notify.success(`Inward ${inwardRecord.inwardNumber} approved and eligible for Grading.`);
      } else if (action === 'reject') {
        res = await hatcheryApi.eggInwards.reject(companyId, inwardRecord._id, rejectionReason);
        notify.success(`Inward ${inwardRecord.inwardNumber} rejected.`);
        setRejectModalOpen(false);
        setRejectionReason('');
      }
      await onSaved(res?.inward || inwardRecord);
    } catch (err) {
      notify.error(err?.message || `Failed to ${action} inward.`);
    } finally {
      setBusyWorkflow(false);
    }
  };

  const handleDelete = async () => {
    if (!inwardRecord?._id || busyWorkflow) return;
    setBusyWorkflow(true);
    try {
      await hatcheryApi.eggInwards.remove(companyId, inwardRecord._id);
      notify.success(`Deleted draft inward ${inwardRecord.inwardNumber}.`);
      setDeleteModalOpen(false);
      await onDeleted();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete draft inward.');
    } finally {
      setBusyWorkflow(false);
    }
  };

  if (isBatchMode) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Linked Approved Egg Inward Lots ({batchSourceInwards.length})</div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Inward #</th>
                <th>Date</th>
                <th>Source</th>
                <th>Dispatch Ref</th>
                <th style={{ textAlign: 'right' }}>Accepted Eggs</th>
              </tr>
            </thead>
            <tbody>
              {batchSourceInwards.map((inw, i) => (
                <tr key={inw?._id || i}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{inw?.inwardNumber || '—'}</td>
                  <td>{inw?.inwardDateKey || '—'}</td>
                  <td>{inw?.sourceName || '—'}</td>
                  <td style={{ fontFamily: 'monospace' }}>{inw?.dispatchReferenceSnapshot || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(inw?.acceptedEggs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (!showForm && inwardRecord) {
    const badge = STATUS_BADGE[inwardRecord.status] || STATUS_BADGE.draft;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <strong style={{ fontSize: '0.98rem', fontFamily: 'monospace' }}>{inwardRecord.inwardNumber}</strong>
            <span style={{ padding: '0.18rem 0.6rem', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 600, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
              {badge.label}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {inwardRecord.status === 'draft' && canUpdate && (
              <button type="button" className="btn btn-secondary" onClick={() => setEditingDraft(true)}>
                <Edit2 size={14} /> <span>Edit Draft</span>
              </button>
            )}
            {inwardRecord.status === 'draft' && canSubmit && (
              <button type="button" className="btn btn-primary" disabled={busyWorkflow} onClick={() => handleWorkflowAction('submit')}>
                <Send size={14} /> <span>Submit for Approval</span>
              </button>
            )}
            {(inwardRecord.status === 'draft' || inwardRecord.status === 'pending_approval') && canApprove && (
              <button type="button" className="btn btn-primary" disabled={busyWorkflow} onClick={() => handleWorkflowAction('approve')}>
                <CheckCircle2 size={14} /> <span>Approve Inward</span>
              </button>
            )}
            {inwardRecord.status === 'pending_approval' && canApprove && (
              <button type="button" className="btn btn-danger" disabled={busyWorkflow} onClick={() => setRejectModalOpen(true)}>
                <XCircle size={14} /> <span>Reject</span>
              </button>
            )}
            {inwardRecord.status === 'draft' && canDelete && (
              <button type="button" className="btn btn-danger" disabled={busyWorkflow} onClick={() => setDeleteModalOpen(true)}>
                <Trash2 size={14} /> <span>Delete Draft</span>
              </button>
            )}
            {inwardRecord.status === 'approved' && onAdvanceStage && (
              <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('grading_fumigation')}>
                <span>Proceed to Grading & Fumigation →</span>
              </button>
            )}
          </div>
        </div>

        <div style={{ ...SECTION_BOX, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', fontSize: '0.85rem' }}>
          <div><strong>Inward Date:</strong> {inwardRecord.inwardDateKey}</div>
          <div><strong>Branch:</strong> {inwardRecord.branch ? `${inwardRecord.branch.name} (${inwardRecord.branch.code})` : '—'}</div>
          <div><strong>Source Type:</strong> {inwardRecord.sourceType === 'breeder_farm' ? 'Breeder Farm' : 'External Supplier'}</div>
          <div><strong>Source:</strong> {inwardRecord.sourceName || '—'}</div>
          <div><strong>Dispatch / Challan:</strong> {inwardRecord.dispatchReferenceSnapshot || inwardRecord.challanReference || '—'}</div>
          <div><strong>Vehicle / Driver:</strong> {[inwardRecord.vehicleNumber, inwardRecord.driverName].filter(Boolean).join(' / ') || '—'}</div>
          <div><strong>Received By:</strong> {inwardRecord.receivedByEmployee ? `${inwardRecord.receivedByEmployee.fullName} (${inwardRecord.receivedByEmployee.employeeCode})` : '—'}</div>
          <div><strong>Eggs Dispatched:</strong> {formatInt(inwardRecord.eggsDispatched)}</div>
          <div><strong>Eggs Received:</strong> {formatInt(inwardRecord.eggsReceived)}</div>
          <div><strong>Transit Broken:</strong> {formatInt(inwardRecord.transitBrokenEggs)}</div>
          <div><strong>Other Rejected:</strong> {formatInt(inwardRecord.otherRejectedEggs)}</div>
          <div style={{ color: '#047857', fontWeight: 700 }}><strong>Accepted Eggs:</strong> {formatInt(inwardRecord.acceptedEggs)}</div>
        </div>

        {inwardRecord.status === 'rejected' && (
          <div style={{ padding: '0.65rem 0.85rem', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.84rem' }}>
            <strong>Rejection Reason:</strong> {inwardRecord.rejectionReason || 'Not specified'}. Start a <strong>New Production</strong> record to re-inward if needed.
          </div>
        )}

        <Modal isOpen={rejectModalOpen} onClose={() => setRejectModalOpen(false)} title="Reject Egg Inward" size="sm">
          <ModalBody>
            <div className="form-group">
              <label className="form-label">Rejection Reason (Optional)</label>
              <textarea rows={3} className="form-control" value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} placeholder="Enter rejection reason..." />
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setRejectModalOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={busyWorkflow} onClick={() => handleWorkflowAction('reject')}>Confirm Reject</button>
          </ModalFooter>
        </Modal>

        <Modal isOpen={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} title="Delete Draft Egg Inward" size="sm">
          <ModalBody><p style={{ margin: 0 }}>Delete draft inward <strong>{inwardRecord.inwardNumber}</strong>?</p></ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteModalOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={busyWorkflow} onClick={handleDelete}>Delete</button>
          </ModalFooter>
        </Modal>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => handleSave(e, { submitAfterSave: false })} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {formError && <ErrorBanner message={formError} />}

      <div style={SECTION_BOX}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>1. Basic Details & Egg Source</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.75rem' }}>
          <AutoCodeField label="Inward Number" value={form.inwardNumber} onChange={(v) => setForm((p) => ({ ...p, inwardNumber: v }))} loading={loadingCode} disabled={Boolean(inwardRecord)} placeholder="Auto-generated" />
          <div className="form-group">
            <label className="form-label">Inward Date *</label>
            <input type="date" className="form-control" value={form.inwardDate} onChange={(e) => setForm((p) => ({ ...p, inwardDate: e.target.value }))} required />
          </div>
          <div className="form-group">
            <label className="form-label">Company</label>
            <input type="text" className="form-control" value={companyName || ''} disabled />
          </div>
          <div className="form-group">
            <label className="form-label">Hatchery Branch *</label>
            <select
              className="form-control"
              value={form.branchId}
              disabled={Boolean(inwardRecord) || Boolean(activeBranchId)}
              onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, breederDispatch: '', supplierVendor: '', receivedByEmployee: '' }))}
              required
            >
              <option value="">Select Hatchery Branch...</option>
              {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Source Type *</label>
            <select
              className="form-control"
              value={form.sourceType}
              onChange={(e) => setForm((p) => ({ ...p, sourceType: e.target.value, breederDispatch: '', supplierVendor: '', breed: '' }))}
              required
            >
              <option value="breeder_farm">Breeder Farm (Approved Dispatch)</option>
              <option value="external_supplier" disabled={!allowExternal}>External Supplier {!allowExternal ? '(Disabled)' : ''}</option>
            </select>
          </div>

          {form.sourceType === 'breeder_farm' ? (
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label">Eligible Approved Breeder Dispatch *</label>
              <select
                className="form-control"
                value={form.breederDispatch}
                disabled={loadingDispatches}
                onChange={(e) => {
                  const id = e.target.value;
                  const m = eligibleDispatches.find((d) => String(d._id) === String(id));
                  setForm((p) => ({ ...p, breederDispatch: id, challanReference: m?.challanRef || p.challanReference }));
                }}
                required
              >
                <option value="">{loadingDispatches ? 'Loading dispatches...' : eligibleDispatches.length === 0 ? 'No pending approved Breeder Dispatches' : 'Select Breeder Dispatch...'}</option>
                {eligibleDispatches.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.dispatchId} | {d.dispatchDateKey} | {d.branch?.name || 'Farm'} ({d.flock?.flockCode || 'Flock'}) — {formatInt(d.quantityDispatched)} eggs
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label">External Supplier (Vendor) *</label>
                <select className="form-control" value={form.supplierVendor} onChange={(e) => setForm((p) => ({ ...p, supplierVendor: e.target.value }))} required>
                  <option value="">Select Supplier...</option>
                  {branchVendors.map((v) => <option key={v._id} value={v._id}>{v.vendorName} ({v.vendorCode})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Breed (Optional)</label>
                <select className="form-control" value={form.breed} onChange={(e) => setForm((p) => ({ ...p, breed: e.target.value }))}>
                  <option value="">Select Breed...</option>
                  {(masterOptions.breeds || []).map((b) => <option key={b._id} value={b._id}>{b.breedName} ({b.breedCode})</option>)}
                </select>
              </div>
            </>
          )}
          <div className="form-group">
            <label className="form-label">Challan / DC Ref</label>
            <input type="text" className="form-control" value={form.challanReference} onChange={(e) => setForm((p) => ({ ...p, challanReference: e.target.value }))} />
          </div>
        </div>
      </div>

      <div style={SECTION_BOX}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Truck size={15} /><span>2. Transport & Receiving Staff</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem' }}>
          <div className="form-group">
            <label className="form-label">Transporter</label>
            <select
              className="form-control"
              value={form.transporter}
              onChange={(e) => {
                const tId = e.target.value;
                const tDoc = branchTransporters.find((t) => String(t._id) === String(tId));
                setForm((p) => ({ ...p, transporter: tId, transporterName: tDoc ? tDoc.transporterName : p.transporterName, vehicleNumber: p.vehicleNumber || tDoc?.defaultVehicleNumber || '' }));
              }}
            >
              <option value="">Select Transporter...</option>
              {branchTransporters.map((t) => <option key={t._id} value={t._id}>{t.transporterName} ({t.transporterCode})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Vehicle Number</label><input type="text" className="form-control" value={form.vehicleNumber} onChange={(e) => setForm((p) => ({ ...p, vehicleNumber: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Driver Name</label><input type="text" className="form-control" value={form.driverName} onChange={(e) => setForm((p) => ({ ...p, driverName: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Driver Contact</label><input type="text" className="form-control" value={form.driverContact} onChange={(e) => setForm((p) => ({ ...p, driverContact: e.target.value }))} /></div>
          <div className="form-group">
            <label className="form-label">Received By (Employee)</label>
            <select className="form-control" value={form.receivedByEmployee} onChange={(e) => setForm((p) => ({ ...p, receivedByEmployee: e.target.value }))}>
              <option value="">Select Employee...</option>
              {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Transport Notes</label><input type="text" className="form-control" value={form.transportDetails} onChange={(e) => setForm((p) => ({ ...p, transportDetails: e.target.value }))} /></div>
        </div>
      </div>

      <div style={SECTION_BOX}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>3. Egg Quantity & Reconciliation</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
          {selectedDispatchDoc && <div className="form-group"><label className="form-label">Eggs Dispatched</label><input type="text" className="form-control" value={formatInt(selectedDispatchDoc.quantityDispatched)} disabled /></div>}
          <div className="form-group"><label className="form-label">Eggs Received *</label><input type="number" min={1} step={1} className="form-control" value={form.eggsReceived} onChange={(e) => setForm((p) => ({ ...p, eggsReceived: e.target.value }))} required /></div>
          <div className="form-group"><label className="form-label">Transit Broken</label><input type="number" min={0} step={1} className="form-control" value={form.transitBrokenEggs} onChange={(e) => setForm((p) => ({ ...p, transitBrokenEggs: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Other Rejected / Damaged</label><input type="number" min={0} step={1} className="form-control" value={form.otherRejectedEggs} onChange={(e) => setForm((p) => ({ ...p, otherRejectedEggs: e.target.value }))} /></div>
          <div className="form-group">
            <label className="form-label">Accepted Eggs</label>
            <input type="text" className="form-control" value={qtySummary.accepted !== null ? formatInt(qtySummary.accepted) : '—'} disabled style={{ fontWeight: 700, background: qtySummary.exceedsReceived ? '#fef2f2' : '#ecfdf5', color: qtySummary.exceedsReceived ? '#b91c1c' : '#047857' }} />
          </div>
        </div>
        {(qtySummary.exceedsReceived || qtySummary.exceedsDispatched || qtySummary.diff !== null) && (
          <div style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: qtySummary.exceedsReceived || qtySummary.exceedsDispatched ? '#b91c1c' : qtySummary.diff > 0 ? '#b45309' : '#047857' }}>
            <AlertTriangle size={14} />
            <span>
              {qtySummary.exceedsReceived
                ? 'Broken + Rejected exceeds Eggs Received.'
                : qtySummary.exceedsDispatched
                  ? `Received exceeds Dispatched (${formatInt(qtySummary.dispatched)}).`
                  : qtySummary.diff === 0
                    ? 'Dispatch & Received quantities match.'
                    : `Dispatch reconciliation shortage: ${formatInt(qtySummary.diff)} eggs.`}
            </span>
          </div>
        )}
      </div>

      <div style={SECTION_BOX}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>4. Receiving Conditions (Optional)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.75rem' }}>
          <div className="form-group">
            <label className="form-label">Egg Condition</label>
            <select className="form-control" value={form.eggCondition} onChange={(e) => setForm((p) => ({ ...p, eggCondition: e.target.value }))}>
              <option value="">Not specified</option>
              {(masterOptions.conditionOptions || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Arrival Temperature</label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input type="number" step="0.1" className="form-control" value={form.arrivalTemperature} onChange={(e) => setForm((p) => ({ ...p, arrivalTemperature: e.target.value }))} />
              <select className="form-control" style={{ width: '75px' }} value={form.arrivalTempUnit} onChange={(e) => setForm((p) => ({ ...p, arrivalTempUnit: e.target.value }))}><option value="C">°C</option><option value="F">°F</option></select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Attachment (Max 1.5 MB)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label className="btn btn-secondary" style={{ cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Paperclip size={14} /><span>{form.attachment?.fileName ? 'Replace File' : 'Attach File'}</span>
                <input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={handleFileChange} />
              </label>
              {form.attachment?.fileName && <button type="button" className="btn btn-secondary" onClick={() => setForm((p) => ({ ...p, attachment: null }))}>Clear ({form.attachment.fileName})</button>}
            </div>
          </div>
          <div className="form-group"><label className="form-label">Quality Observations</label><input type="text" className="form-control" value={form.qualityObservations} onChange={(e) => setForm((p) => ({ ...p, qualityObservations: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Remarks</label><input type="text" className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
        {inwardRecord && editingDraft && (
          <button type="button" className="btn btn-secondary" onClick={() => setEditingDraft(false)}>Cancel Edit</button>
        )}
        {(canCreate || canUpdate) && (
          <button type="submit" className="btn btn-secondary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : inwardRecord ? 'Update Draft' : 'Save Draft'}</span></button>
        )}
        {canSubmit && (
          <button type="button" className="btn btn-primary" disabled={saving} onClick={(e) => handleSave(e, { submitAfterSave: true })}>
            <Send size={15} /> <span>Save & Submit</span>
          </button>
        )}
        {canApprove && (
          <button type="button" className="btn btn-primary" disabled={saving} onClick={(e) => handleSave(e, { approveAfterSave: true })}>
            <CheckCircle2 size={15} /> <span>Save & Approve</span>
          </button>
        )}
      </div>
    </form>
  );
}
