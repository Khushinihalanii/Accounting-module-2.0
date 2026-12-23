import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  PackageCheck,
  Plus,
  Search,
  Eye,
  Edit2,
  Trash2,
  Send,
  CheckCircle2,
  XCircle,
  Save,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  AlertTriangle,
  Truck,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';

const STATUS_BADGE_MAP = {
  draft: { label: 'Draft', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  pending_approval: { label: 'Pending Approval', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  approved: { label: 'Approved', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  rejected: { label: 'Rejected', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};

const SOURCE_TYPE_MAP = {
  breeder_farm: { label: 'Breeder Farm', bg: '#e0f2fe', color: '#0369a1' },
  external_supplier: { label: 'External Supplier', bg: '#f3e8ff', color: '#7e22ce' },
};

const SECTION_STYLE = {
  backgroundColor: 'var(--bg-subtle, #f8fafc)',
  border: '1px solid var(--border-light, #e2e8f0)',
  borderRadius: '8px',
  padding: '0.95rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.75rem',
};

const SECTION_TITLE_STYLE = {
  fontWeight: 700,
  fontSize: '0.84rem',
  color: 'var(--text-main, #0f172a)',
  borderBottom: '1px solid var(--border-light, #e2e8f0)',
  paddingBottom: '0.4rem',
};

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEmptyForm(defaultBranchId = '', defaultTempUnit = 'C') {
  return {
    inwardNumber: '',
    inwardDate: getTodayDateKey(),
    branchId: defaultBranchId,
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
    arrivalTempUnit: defaultTempUnit || 'C',
    qualityObservations: '',
    remarks: '',
    attachment: null,
  };
}

function parseStrictIntCheck(rawValue, label, { min = 0, defaultZero = false } = {}) {
  const str = String(rawValue ?? '').trim();
  if (str === '') {
    if (defaultZero) return { ok: true, value: 0 };
    return { ok: false, error: `${label} is required.` };
  }
  if (/^-?\d+\.\d+$/.test(str)) {
    return { ok: false, error: `${label} cannot contain decimal values.` };
  }
  if (!/^-?\d+$/.test(str)) {
    return { ok: false, error: `${label} must be a whole integer.` };
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < min) {
    return {
      ok: false,
      error: min === 1 ? `${label} must be greater than zero.` : `${label} cannot be negative.`,
    };
  }
  return { ok: true, value: num };
}

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString('en-IN');
}

function formatDateDisplay(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function HatcheryEggInwardPage() {
  const { selectedCompany } = useCompany();
  const {
    selectedBranch,
    authorizedBranches,
    isConsolidated,
    loadingBranches,
    hasNoAssignedBranches,
  } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_inward.create');
  const canUpdate = hasPermission('hatchery_inward.update');
  const canSubmit = canCreate || canUpdate;
  const canApprove = hasPermission('hatchery_inward.approve');
  const canDelete = hasPermission('hatchery_inward.delete');

  const [inwards, setInwards] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    draft: 0,
    pendingApproval: 0,
    approved: 0,
    rejected: 0,
    totalAcceptedEggs: 0,
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [page, setPage] = useState(1);

  const [masterOptions, setMasterOptions] = useState({
    branches: [],
    branchConfigs: [],
    vendors: [],
    transporters: [],
    employees: [],
    breeds: [],
    conditionOptions: [],
  });
  const [eligibleDispatches, setEligibleDispatches] = useState([]);
  const [loadingDispatches, setLoadingDispatches] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(buildEmptyForm());
  const [loadingCode, setLoadingCode] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [viewing, setViewing] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [workflowBusyId, setWorkflowBusyId] = useState('');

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
      const [inwardRes, optsRes] = await Promise.all([
        hatcheryApi.eggInwards.list(companyId, {
          branchId: branchQueryParam,
          search,
          status: statusFilter,
          sourceType: sourceTypeFilter,
          date: dateFilter,
          page,
          limit: 20,
        }),
        hatcheryApi.eggInwards.getMasterOptions(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);

      setInwards(inwardRes?.inwards || []);
      setStats(
        inwardRes?.stats || {
          total: 0,
          draft: 0,
          pendingApproval: 0,
          approved: 0,
          rejected: 0,
          totalAcceptedEggs: 0,
        }
      );
      setPagination(inwardRes?.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
      if (optsRes && Object.keys(optsRes).length > 0) {
        setMasterOptions({
          branches: optsRes.branches || [],
          branchConfigs: optsRes.branchConfigs || [],
          vendors: optsRes.vendors || [],
          transporters: optsRes.transporters || [],
          employees: optsRes.employees || [],
          breeds: optsRes.breeds || [],
          conditionOptions: optsRes.conditionOptions || [],
        });
      }
    } catch (err) {
      setError(err?.message || 'Failed to load Hatching Egg Inward records.');
    } finally {
      setLoading(false);
    }
  }, [
    companyId,
    loadingBranches,
    hasNoAssignedBranches,
    branchQueryParam,
    search,
    statusFilter,
    sourceTypeFilter,
    dateFilter,
    page,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fetchNextCode = async (targetBranchId) => {
    if (!companyId || !targetBranchId) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.eggInwards.getNextCode(companyId, { branchId: targetBranchId });
      setForm((prev) => ({ ...prev, inwardNumber: res?.code || '' }));
    } catch {
      // ignore preview error
    } finally {
      setLoadingCode(false);
    }
  };

  const loadDispatchesForBranch = useCallback(
    async (targetBranchId, excludeInwardId = '') => {
      if (!companyId || !targetBranchId) {
        setEligibleDispatches([]);
        return;
      }
      setLoadingDispatches(true);
      try {
        const res = await hatcheryApi.eggInwards.listEligibleDispatches(companyId, {
          branchId: targetBranchId,
          excludeInwardId,
        });
        setEligibleDispatches(res?.dispatches || []);
      } catch {
        setEligibleDispatches([]);
      } finally {
        setLoadingDispatches(false);
      }
    },
    [companyId]
  );

  const selectedBranchConfig = useMemo(() => {
    return (masterOptions.branchConfigs || []).find(
      (c) => String(c.branch) === String(form.branchId)
    );
  }, [masterOptions.branchConfigs, form.branchId]);

  const allowExternalForBranch = selectedBranchConfig ? selectedBranchConfig.allowExternalEggInward !== false : true;

  const branchEmployees = useMemo(() => {
    return (masterOptions.employees || []).filter(
      (emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)
    );
  }, [masterOptions.employees, form.branchId]);

  const branchVendors = useMemo(() => {
    return (masterOptions.vendors || []).filter(
      (v) => !v.branchId || !form.branchId || String(v.branchId) === String(form.branchId)
    );
  }, [masterOptions.vendors, form.branchId]);

  const branchTransporters = useMemo(() => {
    return (masterOptions.transporters || []).filter(
      (t) => !t.branchId || !form.branchId || String(t.branchId) === String(form.branchId)
    );
  }, [masterOptions.transporters, form.branchId]);

  const selectedDispatchDoc = useMemo(() => {
    if (form.sourceType !== 'breeder_farm' || !form.breederDispatch) return null;
    const found = eligibleDispatches.find((d) => String(d._id) === String(form.breederDispatch));
    if (found) return found;
    if (editing?.breederDispatch && String(editing.breederDispatch._id || editing.breederDispatch) === String(form.breederDispatch)) {
      return editing.breederDispatch;
    }
    return null;
  }, [form.sourceType, form.breederDispatch, eligibleDispatches, editing]);

  const quantitySummary = useMemo(() => {
    const recParsed = Number(form.eggsReceived);
    const brkParsed = Number(form.transitBrokenEggs || 0);
    const rejParsed = Number(form.otherRejectedEggs || 0);
    const validNums =
      form.eggsReceived !== '' &&
      Number.isInteger(recParsed) &&
      Number.isInteger(brkParsed) &&
      Number.isInteger(rejParsed);
    const accepted = validNums ? recParsed - brkParsed - rejParsed : null;
    const dispatched = selectedDispatchDoc ? Number(selectedDispatchDoc.quantityDispatched) : null;
    const diff = dispatched !== null && form.eggsReceived !== '' && Number.isInteger(recParsed)
      ? dispatched - recParsed
      : null;
    return {
      accepted,
      dispatched,
      diff,
      exceedsReceived: validNums && brkParsed + rejParsed > recParsed,
      exceedsDispatched: dispatched !== null && form.eggsReceived !== '' && Number.isInteger(recParsed) && recParsed > dispatched,
    };
  }, [form.eggsReceived, form.transitBrokenEggs, form.otherRejectedEggs, selectedDispatchDoc]);

  const openCreateModal = async () => {
    const defaultBr =
      activeBranchId ||
      masterOptions.branches?.[0]?._id ||
      authorizedBranches?.[0]?._id ||
      '';
    const cfg = (masterOptions.branchConfigs || []).find((c) => String(c.branch) === String(defaultBr));
    setEditing(null);
    setFormError('');
    setForm(buildEmptyForm(defaultBr, cfg?.defaultTempUnit || 'C'));
    setModalOpen(true);
    if (defaultBr) {
      await Promise.all([fetchNextCode(defaultBr), loadDispatchesForBranch(defaultBr, '')]);
    }
  };

  const openEditModal = async (rec) => {
    if (rec.status !== 'draft') {
      notify.error('Only draft egg inward records can be edited.');
      return;
    }
    const targetBranch = rec.branch?._id || rec.branch || '';
    setEditing(rec);
    setFormError('');
    setForm({
      inwardNumber: rec.inwardNumber || '',
      inwardDate: rec.inwardDateKey || getTodayDateKey(),
      branchId: targetBranch,
      sourceType: rec.sourceType || 'breeder_farm',
      breederDispatch: rec.breederDispatch?._id || rec.breederDispatch || '',
      supplierVendor: rec.supplierVendor?._id || rec.supplierVendor || '',
      breed: rec.breed?._id || rec.breed || '',
      challanReference: rec.challanReference || '',
      transporter: rec.transporter?._id || rec.transporter || '',
      transporterName: rec.transporterName || '',
      vehicleNumber: rec.vehicleNumber || '',
      driverName: rec.driverName || '',
      driverContact: rec.driverContact || '',
      transportDetails: rec.transportDetails || '',
      receivedByEmployee: rec.receivedByEmployee?._id || rec.receivedByEmployee || '',
      eggsReceived: rec.eggsReceived !== undefined && rec.eggsReceived !== null ? String(rec.eggsReceived) : '',
      transitBrokenEggs: rec.transitBrokenEggs !== undefined && rec.transitBrokenEggs !== null ? String(rec.transitBrokenEggs) : '0',
      otherRejectedEggs: rec.otherRejectedEggs !== undefined && rec.otherRejectedEggs !== null ? String(rec.otherRejectedEggs) : '0',
      eggCondition: rec.eggCondition || '',
      arrivalTemperature:
        rec.arrivalTemperature !== undefined && rec.arrivalTemperature !== null
          ? String(rec.arrivalTemperature)
          : '',
      arrivalTempUnit: rec.arrivalTempUnit || 'C',
      qualityObservations: rec.qualityObservations || '',
      remarks: rec.remarks || '',
      attachment: rec.attachment || null,
    });
    setModalOpen(true);
    if (targetBranch) {
      await loadDispatchesForBranch(targetBranch, rec._id);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setFormError('Supporting document size must not exceed 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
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

  const handleSave = async (e, { submitAfterSave = false } = {}) => {
    if (e?.preventDefault) e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (!form.branchId) {
      setFormError('Hatchery Branch is required.');
      return;
    }
    if (!form.inwardDate) {
      setFormError('Inward Date is required.');
      return;
    }
    if (form.sourceType === 'breeder_farm' && !form.breederDispatch) {
      setFormError('Please select an approved Breeder Egg Dispatch reference.');
      return;
    }
    if (form.sourceType === 'external_supplier') {
      if (!allowExternalForBranch) {
        setFormError('External egg inward is disabled in Hatchery Configuration for this branch.');
        return;
      }
      if (!form.supplierVendor) {
        setFormError('Please select an External Supplier.');
        return;
      }
    }

    const recCheck = parseStrictIntCheck(form.eggsReceived, 'Eggs Received', { min: 1 });
    if (!recCheck.ok) {
      setFormError(recCheck.error);
      return;
    }
    const brkCheck = parseStrictIntCheck(form.transitBrokenEggs, 'Transit Broken Eggs', {
      min: 0,
      defaultZero: true,
    });
    if (!brkCheck.ok) {
      setFormError(brkCheck.error);
      return;
    }
    const rejCheck = parseStrictIntCheck(form.otherRejectedEggs, 'Other Rejected / Damaged Eggs', {
      min: 0,
      defaultZero: true,
    });
    if (!rejCheck.ok) {
      setFormError(rejCheck.error);
      return;
    }

    if (brkCheck.value + rejCheck.value > recCheck.value) {
      setFormError(
        `Transit broken (${brkCheck.value}) + other rejected (${rejCheck.value}) cannot exceed Eggs Received (${recCheck.value}).`
      );
      return;
    }

    if (selectedDispatchDoc && recCheck.value > Number(selectedDispatchDoc.quantityDispatched)) {
      setFormError(
        `Eggs Received (${recCheck.value}) cannot exceed Dispatched Quantity (${selectedDispatchDoc.quantityDispatched}).`
      );
      return;
    }

    const acceptedEggs = recCheck.value - brkCheck.value - rejCheck.value;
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
      acceptedEggs,
      eggCondition: form.eggCondition,
      arrivalTemperature:
        form.arrivalTemperature !== '' ? Number(form.arrivalTemperature) : null,
      arrivalTempUnit: form.arrivalTempUnit || 'C',
      qualityObservations: form.qualityObservations.trim(),
      remarks: form.remarks.trim(),
      attachment: form.attachment,
    };

    if (!editing && form.inwardNumber.trim()) {
      payload.inwardNumber = form.inwardNumber.trim();
    }

    setSaving(true);
    try {
      let saved;
      if (editing) {
        const res = await hatcheryApi.eggInwards.update(companyId, editing._id, payload);
        saved = res?.inward || res;
      } else {
        const res = await hatcheryApi.eggInwards.create(companyId, payload);
        saved = res?.inward || res;
      }

      if (submitAfterSave && saved?._id) {
        await hatcheryApi.eggInwards.submit(companyId, saved._id);
        notify.success(`Inward ${saved.inwardNumber} saved and submitted for approval.`);
      } else {
        notify.success(
          editing
            ? `Inward ${saved?.inwardNumber || ''} draft updated.`
            : `Inward ${saved?.inwardNumber || ''} draft created.`
        );
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save Hatching Egg Inward.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitWorkflow = async (rec) => {
    if (!companyId || workflowBusyId) return;
    setWorkflowBusyId(rec._id);
    try {
      await hatcheryApi.eggInwards.submit(companyId, rec._id);
      notify.success(`Egg inward ${rec.inwardNumber} submitted for approval.`);
      setViewing(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to submit inward for approval.');
    } finally {
      setWorkflowBusyId('');
    }
  };

  const handleApproveWorkflow = async (rec) => {
    if (!companyId || workflowBusyId) return;
    setWorkflowBusyId(rec._id);
    try {
      await hatcheryApi.eggInwards.approve(companyId, rec._id);
      notify.success(`Egg inward ${rec.inwardNumber} approved and ready for Egg Grading.`);
      setViewing(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to approve egg inward.');
    } finally {
      setWorkflowBusyId('');
    }
  };

  const handleConfirmReject = async () => {
    if (!companyId || !rejectTarget || rejecting) return;
    setRejecting(true);
    try {
      await hatcheryApi.eggInwards.reject(companyId, rejectTarget._id, rejectionReason);
      notify.success(`Egg inward ${rejectTarget.inwardNumber} rejected.`);
      setRejectTarget(null);
      setRejectionReason('');
      setViewing(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to reject egg inward.');
    } finally {
      setRejecting(false);
    }
  };

  const handleDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await hatcheryApi.eggInwards.remove(companyId, deleteTarget._id);
      notify.success(`Draft inward ${deleteTarget.inwardNumber} deleted.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete draft egg inward.');
    } finally {
      setDeleting(false);
    }
  };

  const activeBranches = authorizedBranches || masterOptions.branches || [];

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <PackageCheck size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Hatching Egg Inward</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Receive hatching eggs from approved Breeder Dispatches or External Suppliers with transit breakage & reconciliation.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData} title="Refresh">
            <RefreshCw size={15} />
          </button>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateModal}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Plus size={16} />
              <span>New Egg Inward</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
        {[
          { label: 'Total Inwards', val: stats.total, color: '#0f172a' },
          { label: 'Drafts', val: stats.draft, color: '#b45309' },
          { label: 'Pending Approval', val: stats.pendingApproval, color: '#1d4ed8' },
          { label: 'Approved', val: stats.approved, color: '#047857' },
          { label: 'Accepted Eggs (Approved)', val: formatInt(stats.totalAcceptedEggs), color: '#2563eb' },
        ].map((kpi) => (
          <div key={kpi.label} className="card" style={{ padding: '0.8rem 1rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>{kpi.label}</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: kpi.color, marginTop: '0.2rem' }}>{kpi.val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '2.2rem' }}
            placeholder="Search inward #, source, dispatch #, vehicle, driver..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="form-control"
          style={{ width: '165px' }}
          value={sourceTypeFilter}
          onChange={(e) => {
            setSourceTypeFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Sources</option>
          <option value="breeder_farm">Breeder Farm</option>
          <option value="external_supplier">External Supplier</option>
        </select>
        <select
          className="form-control"
          style={{ width: '165px' }}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <input
          type="date"
          className="form-control"
          style={{ width: '160px' }}
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value);
            setPage(1);
          }}
        />
        {(search || statusFilter || sourceTypeFilter || dateFilter) && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearch('');
              setStatusFilter('');
              setSourceTypeFilter('');
              setDateFilter('');
              setPage(1);
            }}
          >
            Reset
          </button>
        )}
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Table */}
      {loading ? (
        <LoadingState message="Loading hatching egg inward records..." />
      ) : inwards.length === 0 ? (
        <EmptyState
          title="No Egg Inward Records Found"
          message="Record an egg inward receipt from an approved Breeder Egg Dispatch or an External Supplier."
        />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Inward Number</th>
                <th>Inward Date</th>
                <th>Source Farm / Supplier</th>
                <th>Dispatch Reference</th>
                <th>Vehicle Number</th>
                <th style={{ textAlign: 'right' }}>Eggs Received</th>
                <th style={{ textAlign: 'right' }}>Transit Breakage</th>
                <th style={{ textAlign: 'right' }}>Accepted Eggs</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {inwards.map((rec) => {
                const badge = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.draft;
                const srcBadge = SOURCE_TYPE_MAP[rec.sourceType] || SOURCE_TYPE_MAP.breeder_farm;
                const busy = workflowBusyId === rec._id;
                return (
                  <tr key={rec._id}>
                    <td>
                      <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{rec.inwardNumber}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {rec.branch ? `${rec.branch.name} (${rec.branch.code})` : ''}
                      </div>
                    </td>
                    <td>{formatDateDisplay(rec.inwardDateKey || rec.inwardDate)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{rec.sourceName || '—'}</div>
                      <span
                        style={{
                          display: 'inline-block',
                          marginTop: '0.15rem',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.1rem 0.45rem',
                          borderRadius: '999px',
                          background: srcBadge.bg,
                          color: srcBadge.color,
                        }}
                      >
                        {srcBadge.label}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {rec.dispatchReferenceSnapshot || rec.challanReference || '—'}
                      </div>
                      {rec.eggsDispatched !== null && rec.eggsDispatched !== undefined && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          Disp: {formatInt(rec.eggsDispatched)}
                          {rec.reconciliationDifference > 0 && ` (Short: ${formatInt(rec.reconciliationDifference)})`}
                        </div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'monospace' }}>{rec.vehicleNumber || '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(rec.eggsReceived)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div>{formatInt(rec.transitBrokenEggs)}</div>
                      {rec.otherRejectedEggs > 0 && (
                        <div style={{ fontSize: '0.71rem', color: '#64748b' }}>
                          +{formatInt(rec.otherRejectedEggs)} other
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>
                      {formatInt(rec.acceptedEggs)}
                    </td>
                    <td>
                      <span
                        style={{
                          padding: '0.18rem 0.55rem',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                        <button type="button" className="btn-icon" title="View Details" onClick={() => setViewing(rec)}>
                          <Eye size={15} />
                        </button>
                        {rec.status === 'draft' && canUpdate && (
                          <button type="button" className="btn-icon" title="Edit Draft" onClick={() => openEditModal(rec)}>
                            <Edit2 size={15} />
                          </button>
                        )}
                        {rec.status === 'draft' && canSubmit && (
                          <button
                            type="button"
                            className="btn-icon"
                            title="Submit for Approval"
                            disabled={busy}
                            onClick={() => handleSubmitWorkflow(rec)}
                          >
                            <Send size={15} />
                          </button>
                        )}
                        {(rec.status === 'draft' || rec.status === 'pending_approval') && canApprove && (
                          <button
                            type="button"
                            className="btn-icon"
                            title="Approve Inward"
                            disabled={busy}
                            onClick={() => handleApproveWorkflow(rec)}
                          >
                            <CheckCircle2 size={15} color="#047857" />
                          </button>
                        )}
                        {rec.status === 'pending_approval' && canApprove && (
                          <button
                            type="button"
                            className="btn-icon"
                            title="Reject Inward"
                            disabled={busy}
                            onClick={() => {
                              setRejectTarget(rec);
                              setRejectionReason('');
                            }}
                          >
                            <XCircle size={15} color="#b91c1c" />
                          </button>
                        )}
                        {rec.status === 'draft' && canDelete && (
                          <button type="button" className="btn-icon" title="Delete Draft" onClick={() => setDeleteTarget(rec)}>
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {pagination.pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderTop: '1px solid var(--border-light, #e2e8f0)' }}>
              <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                Page {pagination.page} of {pagination.pages} ({pagination.total} total)
              </span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft size={14} />
                </button>
                <button type="button" className="btn btn-secondary" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)}>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Egg Inward — ${editing.inwardNumber}` : 'Create Hatching Egg Inward'}
        size="lg"
      >
        <form onSubmit={(e) => handleSave(e, { submitAfterSave: false })}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {formError && <ErrorBanner message={formError} />}

            {/* Section 1: Basic & Source Details */}
            <div style={SECTION_STYLE}>
              <div style={SECTION_TITLE_STYLE}>Basic Details & Source</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
                <AutoCodeField
                  label="Inward Number"
                  value={form.inwardNumber}
                  onChange={(val) => setForm((p) => ({ ...p, inwardNumber: val }))}
                  loading={loadingCode}
                  disabled={Boolean(editing)}
                  placeholder="Auto-generated"
                />

                <div className="form-group">
                  <label className="form-label">Inward Date *</label>
                  <input
                    type="date"
                    className="form-control"
                    value={form.inwardDate}
                    onChange={(e) => setForm((p) => ({ ...p, inwardDate: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Company</label>
                  <input
                    type="text"
                    className="form-control"
                    value={selectedCompany?.name || ''}
                    disabled
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Hatchery Branch *</label>
                  <select
                    className="form-control"
                    value={form.branchId}
                    disabled={Boolean(editing) || Boolean(activeBranchId)}
                    onChange={async (e) => {
                      const nextBr = e.target.value;
                      const cfg = (masterOptions.branchConfigs || []).find(
                        (c) => String(c.branch) === String(nextBr)
                      );
                      setForm((p) => ({
                        ...p,
                        branchId: nextBr,
                        breederDispatch: '',
                        supplierVendor: '',
                        receivedByEmployee: '',
                        arrivalTempUnit: cfg?.defaultTempUnit || p.arrivalTempUnit || 'C',
                      }));
                      if (!editing && nextBr) {
                        await Promise.all([
                          fetchNextCode(nextBr),
                          loadDispatchesForBranch(nextBr, ''),
                        ]);
                      }
                    }}
                    required
                  >
                    <option value="">Select Hatchery Branch...</option>
                    {activeBranches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Source Type *</label>
                  <select
                    className="form-control"
                    value={form.sourceType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) => ({
                        ...p,
                        sourceType: val,
                        breederDispatch: val === 'breeder_farm' ? p.breederDispatch : '',
                        supplierVendor: val === 'external_supplier' ? p.supplierVendor : '',
                        breed: val === 'external_supplier' ? p.breed : '',
                      }));
                    }}
                    required
                  >
                    <option value="breeder_farm">Breeder Farm (Approved Dispatch)</option>
                    <option value="external_supplier" disabled={!allowExternalForBranch}>
                      External Supplier {!allowExternalForBranch ? '(Disabled in Config)' : ''}
                    </option>
                  </select>
                </div>

                {form.sourceType === 'breeder_farm' ? (
                  <div className="form-group" style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Eligible Approved Breeder Egg Dispatch *</label>
                    <select
                      className="form-control"
                      value={form.breederDispatch}
                      disabled={loadingDispatches}
                      onChange={(e) => {
                        const dId = e.target.value;
                        const matched = eligibleDispatches.find((d) => String(d._id) === String(dId));
                        setForm((p) => ({
                          ...p,
                          breederDispatch: dId,
                          challanReference: matched?.challanRef || p.challanReference,
                        }));
                      }}
                      required
                    >
                      <option value="">
                        {loadingDispatches
                          ? 'Loading eligible dispatches...'
                          : eligibleDispatches.length === 0
                            ? 'No pending approved Breeder Dispatches for this branch'
                            : 'Select Breeder Egg Dispatch...'}
                      </option>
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
                      <select
                        className="form-control"
                        value={form.supplierVendor}
                        onChange={(e) => setForm((p) => ({ ...p, supplierVendor: e.target.value }))}
                        required
                      >
                        <option value="">Select Supplier...</option>
                        {branchVendors.map((v) => (
                          <option key={v._id} value={v._id}>
                            {v.vendorName} ({v.vendorCode})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Breed (Optional)</label>
                      <select
                        className="form-control"
                        value={form.breed}
                        onChange={(e) => setForm((p) => ({ ...p, breed: e.target.value }))}
                      >
                        <option value="">Select Breed...</option>
                        {(masterOptions.breeds || []).map((b) => (
                          <option key={b._id} value={b._id}>
                            {b.breedName} ({b.breedCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div className="form-group">
                  <label className="form-label">Challan / Reference No.</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.challanReference}
                    onChange={(e) => setForm((p) => ({ ...p, challanReference: e.target.value }))}
                    placeholder="Auto-filled from dispatch or supplier DC"
                  />
                </div>
              </div>

              {selectedDispatchDoc && (
                <div
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    borderRadius: '6px',
                    padding: '0.65rem 0.85rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: '0.5rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <div><strong>Dispatch ID:</strong> {selectedDispatchDoc.dispatchId}</div>
                  <div><strong>Source Farm:</strong> {selectedDispatchDoc.branch?.name || '—'}</div>
                  <div><strong>Flock:</strong> {selectedDispatchDoc.flock ? `${selectedDispatchDoc.flock.flockCode} (${selectedDispatchDoc.flock.flockName})` : '—'}</div>
                  <div><strong>Dispatched Qty:</strong> {formatInt(selectedDispatchDoc.quantityDispatched)}</div>
                </div>
              )}
            </div>

            {/* Section 2: Transport & Receiving Personnel */}
            <div style={SECTION_STYLE}>
              <div style={{ ...SECTION_TITLE_STYLE, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Truck size={15} />
                <span>Transport & Receiving Staff</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.8rem' }}>
                <div className="form-group">
                  <label className="form-label">Transporter (Optional)</label>
                  <select
                    className="form-control"
                    value={form.transporter}
                    onChange={(e) => {
                      const tId = e.target.value;
                      const tDoc = branchTransporters.find((t) => String(t._id) === String(tId));
                      setForm((p) => ({
                        ...p,
                        transporter: tId,
                        transporterName: tDoc ? tDoc.transporterName : p.transporterName,
                        vehicleNumber: p.vehicleNumber || tDoc?.defaultVehicleNumber || '',
                      }));
                    }}
                  >
                    <option value="">Select Transporter / Manual...</option>
                    {branchTransporters.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.transporterName} ({t.transporterCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Vehicle Number</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.vehicleNumber}
                    onChange={(e) => setForm((p) => ({ ...p, vehicleNumber: e.target.value }))}
                    placeholder="e.g. MP-18-G-1234"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Driver Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.driverName}
                    onChange={(e) => setForm((p) => ({ ...p, driverName: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Driver Contact</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.driverContact}
                    onChange={(e) => setForm((p) => ({ ...p, driverContact: e.target.value }))}
                    placeholder="Phone number"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Received By (Employee)</label>
                  <select
                    className="form-control"
                    value={form.receivedByEmployee}
                    onChange={(e) => setForm((p) => ({ ...p, receivedByEmployee: e.target.value }))}
                  >
                    <option value="">Select Employee...</option>
                    {branchEmployees.map((emp) => (
                      <option key={emp._id} value={emp._id}>
                        {emp.fullName} ({emp.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Transport Details / LR No.</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.transportDetails}
                    onChange={(e) => setForm((p) => ({ ...p, transportDetails: e.target.value }))}
                    placeholder="e.g. Insulated Egg Van / Seal #42"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Egg Quantity & Reconciliation */}
            <div style={SECTION_STYLE}>
              <div style={SECTION_TITLE_STYLE}>Egg Quantity & Reconciliation</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.8rem' }}>
                {selectedDispatchDoc && (
                  <div className="form-group">
                    <label className="form-label">Eggs Dispatched</label>
                    <input
                      type="text"
                      className="form-control"
                      value={formatInt(selectedDispatchDoc.quantityDispatched)}
                      disabled
                    />
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Eggs Received *</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    className="form-control"
                    value={form.eggsReceived}
                    onChange={(e) => setForm((p) => ({ ...p, eggsReceived: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Transit Broken Eggs</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="form-control"
                    value={form.transitBrokenEggs}
                    onChange={(e) => setForm((p) => ({ ...p, transitBrokenEggs: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Other Rejected / Damaged</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="form-control"
                    value={form.otherRejectedEggs}
                    onChange={(e) => setForm((p) => ({ ...p, otherRejectedEggs: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Accepted Eggs (Computed)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={quantitySummary.accepted !== null ? formatInt(quantitySummary.accepted) : '—'}
                    disabled
                    style={{
                      fontWeight: 700,
                      color: quantitySummary.exceedsReceived ? '#b91c1c' : '#047857',
                      backgroundColor: quantitySummary.exceedsReceived ? '#fef2f2' : '#ecfdf5',
                    }}
                  />
                </div>
              </div>

              {(quantitySummary.exceedsReceived || quantitySummary.exceedsDispatched || quantitySummary.diff !== null) && (
                <div
                  style={{
                    padding: '0.6rem 0.85rem',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background:
                      quantitySummary.exceedsReceived || quantitySummary.exceedsDispatched
                        ? '#fef2f2'
                        : quantitySummary.diff > 0
                          ? '#fffbeb'
                          : '#ecfdf5',
                    border: `1px solid ${
                      quantitySummary.exceedsReceived || quantitySummary.exceedsDispatched
                        ? '#fecaca'
                        : quantitySummary.diff > 0
                          ? '#fde68a'
                          : '#a7f3d0'
                    }`,
                    color:
                      quantitySummary.exceedsReceived || quantitySummary.exceedsDispatched
                        ? '#b91c1c'
                        : quantitySummary.diff > 0
                          ? '#b45309'
                          : '#047857',
                  }}
                >
                  <AlertTriangle size={15} />
                  <span>
                    {quantitySummary.exceedsReceived
                      ? 'Transit Broken + Other Rejected exceeds Eggs Received.'
                      : quantitySummary.exceedsDispatched
                        ? `Eggs Received exceeds Dispatched Quantity (${formatInt(quantitySummary.dispatched)}).`
                        : quantitySummary.diff === 0
                          ? `Dispatch Reconciliation: Exact quantity match (${formatInt(quantitySummary.dispatched)} dispatched = ${formatInt(form.eggsReceived)} received).`
                          : `Dispatch Reconciliation Variance: ${formatInt(quantitySummary.diff)} egg(s) short vs dispatched (${formatInt(quantitySummary.dispatched)}).`}
                  </span>
                </div>
              )}
            </div>

            {/* Section 4: Receiving Conditions */}
            <div style={SECTION_STYLE}>
              <div style={SECTION_TITLE_STYLE}>Receiving Conditions (Optional)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
                <div className="form-group">
                  <label className="form-label">Egg Condition / Quality</label>
                  <select
                    className="form-control"
                    value={form.eggCondition}
                    onChange={(e) => setForm((p) => ({ ...p, eggCondition: e.target.value }))}
                  >
                    <option value="">Not specified</option>
                    {(masterOptions.conditionOptions || []).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Arrival Temperature</label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control"
                      value={form.arrivalTemperature}
                      onChange={(e) => setForm((p) => ({ ...p, arrivalTemperature: e.target.value }))}
                      placeholder="e.g. 18.5"
                    />
                    <select
                      className="form-control"
                      style={{ width: '80px' }}
                      value={form.arrivalTempUnit}
                      onChange={(e) => setForm((p) => ({ ...p, arrivalTempUnit: e.target.value }))}
                    >
                      <option value="C">°C</option>
                      <option value="F">°F</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Supporting Document (Max 1.5 MB)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <label className="btn btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                      <Paperclip size={14} />
                      <span>{form.attachment?.fileName ? 'Replace File' : 'Attach File'}</span>
                      <input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={handleFileChange} />
                    </label>
                    {form.attachment?.fileName && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setForm((p) => ({ ...p, attachment: null }))}
                      >
                        Clear ({form.attachment.fileName})
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.8rem' }}>
                <div className="form-group">
                  <label className="form-label">Quality Observations</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    value={form.qualityObservations}
                    onChange={(e) => setForm((p) => ({ ...p, qualityObservations: e.target.value }))}
                    placeholder="Shell cleanliness, tray condition, cooling notes..."
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Remarks</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    value={form.remarks}
                    onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          </ModalBody>

          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-secondary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Save size={15} />
              <span>{saving ? 'Saving...' : editing ? 'Update Draft' : 'Save Draft'}</span>
            </button>
            {canSubmit && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={(e) => handleSave(e, { submitAfterSave: true })}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Send size={15} />
                <span>{saving ? 'Submitting...' : 'Save & Submit'}</span>
              </button>
            )}
          </ModalFooter>
        </form>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`Egg Inward Details — ${viewing?.inwardNumber || ''}`}
        size="lg"
      >
        {viewing && (
          <>
            <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.7rem' }}>
                <div><strong>Inward Number:</strong> {viewing.inwardNumber}</div>
                <div><strong>Inward Date:</strong> {formatDateDisplay(viewing.inwardDateKey || viewing.inwardDate)}</div>
                <div><strong>Hatchery Branch:</strong> {viewing.branch ? `${viewing.branch.name} (${viewing.branch.code})` : '—'}</div>
                <div><strong>Status:</strong> {(STATUS_BADGE_MAP[viewing.status] || {}).label || viewing.status}</div>
                <div><strong>Source Type:</strong> {(SOURCE_TYPE_MAP[viewing.sourceType] || {}).label || viewing.sourceType}</div>
                <div><strong>Source:</strong> {viewing.sourceName || '—'}</div>
                <div><strong>Dispatch / Challan Ref:</strong> {viewing.dispatchReferenceSnapshot || viewing.challanReference || '—'}</div>
                <div><strong>Breed:</strong> {viewing.breed ? `${viewing.breed.breedName} (${viewing.breed.breedCode})` : '—'}</div>
                <div><strong>Vehicle No.:</strong> {viewing.vehicleNumber || '—'}</div>
                <div><strong>Transporter:</strong> {viewing.transporterName || viewing.transporter?.transporterName || '—'}</div>
                <div><strong>Driver:</strong> {[viewing.driverName, viewing.driverContact].filter(Boolean).join(' / ') || '—'}</div>
                <div><strong>Received By:</strong> {viewing.receivedByEmployee ? `${viewing.receivedByEmployee.fullName} (${viewing.receivedByEmployee.employeeCode})` : '—'}</div>
              </div>

              <div style={{ ...SECTION_STYLE, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.8rem' }}>
                {viewing.eggsDispatched !== null && viewing.eggsDispatched !== undefined && (
                  <div><strong>Dispatched:</strong> {formatInt(viewing.eggsDispatched)}</div>
                )}
                <div><strong>Received:</strong> {formatInt(viewing.eggsReceived)}</div>
                <div><strong>Transit Broken:</strong> {formatInt(viewing.transitBrokenEggs)}</div>
                <div><strong>Other Rejected:</strong> {formatInt(viewing.otherRejectedEggs)}</div>
                <div style={{ color: '#047857' }}><strong>Accepted Eggs:</strong> {formatInt(viewing.acceptedEggs)}</div>
                {viewing.reconciliationDifference !== null && viewing.reconciliationDifference !== undefined && (
                  <div><strong>Variance (Disp - Rec):</strong> {formatInt(viewing.reconciliationDifference)}</div>
                )}
                <div><strong>Grading Eligible:</strong> {viewing.eligibleForGrading ? 'Yes' : 'No'}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.7rem' }}>
                <div><strong>Egg Condition:</strong> {viewing.eggCondition || '—'}</div>
                <div>
                  <strong>Arrival Temp:</strong>{' '}
                  {viewing.arrivalTemperature !== null && viewing.arrivalTemperature !== undefined
                    ? `${viewing.arrivalTemperature}°${viewing.arrivalTempUnit || 'C'}`
                    : '—'}
                </div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Transport Details:</strong> {viewing.transportDetails || '—'}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Quality Observations:</strong> {viewing.qualityObservations || '—'}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Remarks:</strong> {viewing.remarks || '—'}</div>
                {viewing.status === 'rejected' && (
                  <div style={{ gridColumn: '1 / -1', color: '#b91c1c' }}>
                    <strong>Rejection Reason:</strong> {viewing.rejectionReason || 'Not specified'}
                  </div>
                )}
                {viewing.attachment?.dataUrl && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <strong>Attachment:</strong>{' '}
                    <a href={viewing.attachment.dataUrl} download={viewing.attachment.fileName || 'inward-doc'}>
                      {viewing.attachment.fileName || 'Download Document'}
                    </a>
                  </div>
                )}
              </div>
            </ModalBody>
            <ModalFooter>
              {viewing.status === 'draft' && canSubmit && (
                <button type="button" className="btn btn-primary" disabled={Boolean(workflowBusyId)} onClick={() => handleSubmitWorkflow(viewing)}>
                  Submit for Approval
                </button>
              )}
              {(viewing.status === 'draft' || viewing.status === 'pending_approval') && canApprove && (
                <button type="button" className="btn btn-primary" disabled={Boolean(workflowBusyId)} onClick={() => handleApproveWorkflow(viewing)}>
                  Approve Inward
                </button>
              )}
              {viewing.status === 'pending_approval' && canApprove && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={Boolean(workflowBusyId)}
                  onClick={() => {
                    setRejectTarget(viewing);
                    setRejectionReason('');
                  }}
                >
                  Reject
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>
                Close
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject Egg Inward — ${rejectTarget?.inwardNumber || ''}`}
        size="sm"
      >
        {rejectTarget && (
          <>
            <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <p style={{ margin: 0, fontSize: '0.88rem' }}>
                Rejecting inward <strong>{rejectTarget.inwardNumber}</strong> marks it ineligible for Egg Grading. If linked to a Breeder Dispatch, that dispatch will become selectable again for a corrected inward.
              </p>
              <div className="form-group">
                <label className="form-label">Rejection Reason (Optional)</label>
                <textarea
                  rows={3}
                  className="form-control"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Enter reason for rejection..."
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setRejectTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={rejecting} onClick={handleConfirmReject}>
                {rejecting ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Delete Draft Confirm Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Draft Egg Inward"
        size="sm"
      >
        {deleteTarget && (
          <>
            <ModalBody>
              <p style={{ margin: 0 }}>
                Delete draft inward <strong>{deleteTarget.inwardNumber}</strong>?
              </p>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleDelete}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
