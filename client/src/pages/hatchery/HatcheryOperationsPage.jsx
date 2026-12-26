import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams } from 'react-router-dom';
import {
  Activity,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  Lock,
  Clock,
  GitBranch,
  History,
  Layers,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import EggInwardStagePanel from '../../components/hatchery/EggInwardStagePanel.jsx';
import GradingFumigationStagePanel from '../../components/hatchery/GradingFumigationStagePanel.jsx';
import SetterLoadingStagePanel from '../../components/hatchery/SetterLoadingStagePanel.jsx';
import {
  EnvironmentMonitoringStagePanel,
  CandlingStagePanel,
  HatcherTransferStagePanel,
  ChickPulloutStagePanel,
} from '../../components/hatchery/IncubationStagesPanel.jsx';
import VaccinationPackingStagePanel from '../../components/hatchery/VaccinationPackingStagePanel.jsx';
import DocDispatchStagePanel from '../../components/hatchery/DocDispatchStagePanel.jsx';
import BatchHistoryPanel from '../../components/hatchery/BatchHistoryPanel.jsx';

const LIFECYCLE_STAGES = [
  { key: 'egg_inward', step: 1, label: 'Egg Inward', future: false },
  { key: 'grading_fumigation', step: 2, label: 'Grading & Fumigation', future: false },
  { key: 'setter_loading', step: 3, label: 'Setter Loading', future: false },
  { key: 'incubation_monitoring', step: 4, label: 'Incubation Monitoring', future: false },
  { key: 'candling', step: 5, label: 'Candling', future: false },
  { key: 'hatcher_transfer', step: 6, label: 'Hatcher Transfer', future: false },
  { key: 'chick_pullout', step: 7, label: 'Chick Pullout & Grading', future: false },
  { key: 'vaccination_packing', step: 8, label: 'Vaccination & Packing', future: false },
  { key: 'doc_dispatch', step: 9, label: 'DOC Dispatch', future: false },
];

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

function deriveCurrentStageKey({ inward, gradingsForInward = [], batch }) {
  if (batch) {
    switch (batch.lifecycleStatus) {
      case 'Ready for Setting':
        return 'setter_loading';
      case 'In Setter':
        return 'candling';
      case 'Candling Completed':
        return 'candling';
      case 'Ready for Transfer':
      case 'Transferred to Hatcher':
        return 'hatcher_transfer';
      case 'In Hatcher':
        return 'chick_pullout';
      case 'Pullout Completed':
        return 'vaccination_packing';
      case 'Vaccination & Packing Completed':
      case 'Partially Dispatched':
      case 'DOC Dispatched':
        return 'doc_dispatch';
      default:
        return 'setter_loading';
    }
  }
  if (!inward || inward.status !== 'approved') {
    return 'egg_inward';
  }
  const hasApprovedGrading = gradingsForInward.some((g) => g.status === 'approved' && Number(g.settableEggs || 0) > 0);
  if (hasApprovedGrading) {
    return 'setter_loading';
  }
  return 'grading_fumigation';
}

export default function HatcheryOperationsPage() {
  const { id: routeBatchId } = useParams();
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
  const historyRef = useRef(null);

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const permissions = useMemo(
    () => ({
      inward: {
        canRead: hasPermission('hatchery_inward.read'),
        canCreate: hasPermission('hatchery_inward.create'),
        canUpdate: hasPermission('hatchery_inward.update'),
        canApprove: hasPermission('hatchery_inward.approve'),
        canDelete: hasPermission('hatchery_inward.delete'),
      },
      incubation: {
        canRead: hasPermission('hatchery_incubation.read'),
        canCreate: hasPermission('hatchery_incubation.create'),
        canUpdate: hasPermission('hatchery_incubation.update'),
        canApprove: hasPermission('hatchery_incubation.approve'),
        canTransition:
          hasPermission('hatchery_incubation.update') ||
          hasPermission('hatchery_incubation.approve'),
      },
      candling: {
        canRead: hasPermission('hatchery_candling.read'),
        canCreate: hasPermission('hatchery_candling.create'),
        canTransition:
          hasPermission('hatchery_incubation.update') ||
          hasPermission('hatchery_incubation.approve'),
      },
      pullout: {
        canRead: hasPermission('hatchery_pullout.read'),
        canCreate: hasPermission('hatchery_pullout.create'),
        canUpdate:
          hasPermission('hatchery_pullout.update') ||
          hasPermission('hatchery_pullout.approve'),
      },
      vaccinationPacking: {
        canRead: hasPermission('hatchery_vaccination_packing.read'),
        canCreate: hasPermission('hatchery_vaccination_packing.create'),
        canUpdate:
          hasPermission('hatchery_vaccination_packing.update') ||
          hasPermission('hatchery_vaccination_packing.approve'),
      },
    }),
    [hasPermission]
  );

  const branchQueryParam = useMemo(
    () => (activeBranchId ? activeBranchId : isConsolidated ? 'all' : ''),
    [activeBranchId, isConsolidated]
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Consolidated backend feeds
  const [batches, setBatches] = useState([]);
  const [inwards, setInwards] = useState([]);
  const [gradings, setGradings] = useState([]);
  const [fumigations, setFumigations] = useState([]);
  const [masterOptions, setMasterOptions] = useState({
    branches: [],
    branchConfigs: [],
    vendors: [],
    transporters: [],
    employees: [],
    breeds: [],
    conditionOptions: [],
  });
  const [lookups, setLookups] = useState({});
  const [machinesWithCap, setMachinesWithCap] = useState([]);
  const [incubationSettings, setIncubationSettings] = useState([]);
  const [eligibleGradingsForBatch, setEligibleGradingsForBatch] = useState([]);

  // Selection state: { mode: 'new' | 'inward' | 'batch', id?: string }
  const [selection, setSelection] = useState(
    routeBatchId ? { mode: 'batch', id: routeBatchId } : { mode: 'auto', id: '' }
  );
  const [selectedStageKey, setSelectedStageKey] = useState('egg_inward');
  const [selectedBatchDetail, setSelectedBatchDetail] = useState(null);
  const [showHistory, setShowHistory] = useState(true);

  const loadWorkspaceData = useCallback(async () => {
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
      const [
        batchesRes,
        inwardsRes,
        gradingsRes,
        fumRes,
        optsRes,
        lookupRes,
        capRes,
        settingsRes,
        eligGrdRes,
      ] = await Promise.all([
        permissions.incubation.canRead
          ? hatcheryApi.batches.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({}))
          : Promise.resolve({}),
        permissions.inward.canRead
          ? hatcheryApi.eggInwards.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({}))
          : Promise.resolve({}),
        permissions.inward.canRead
          ? hatcheryApi.eggGradings.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({}))
          : Promise.resolve({}),
        permissions.inward.canRead
          ? hatcheryApi.fumigations.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({}))
          : Promise.resolve({}),
        permissions.inward.canRead
          ? hatcheryApi.eggInwards.getMasterOptions(companyId, { branchId: branchQueryParam }).catch(() => ({}))
          : Promise.resolve({}),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
        permissions.incubation.canRead
          ? hatcheryApi.batches.getMachineCapacity(companyId, { branchId: branchQueryParam }).catch(() => ({}))
          : Promise.resolve({}),
        hatcheryApi.listIncubationSettings(companyId, { branchId: branchQueryParam, status: 'active', limit: 100 }).catch(() => ({})),
        permissions.incubation.canRead
          ? hatcheryApi.batches.listEligibleGradings(companyId, { branchId: branchQueryParam }).catch(() => ({}))
          : Promise.resolve({}),
      ]);

      setBatches(batchesRes?.batches || []);
      setInwards(inwardsRes?.inwards || []);
      setGradings(gradingsRes?.gradings || []);
      setFumigations(fumRes?.fumigations || []);
      if (optsRes && Object.keys(optsRes).length > 0) {
        setMasterOptions(optsRes);
      }
      setLookups(lookupRes || {});
      setMachinesWithCap(capRes?.machines || []);
      setIncubationSettings(settingsRes?.settings || []);
      setEligibleGradingsForBatch(eligGrdRes?.gradings || []);
    } catch (err) {
      setError(err?.message || 'Failed to load Hatchery Operations.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, permissions.inward.canRead, permissions.incubation.canRead]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Build unified production selector list: batches first + standalone inwards not fully allocated to batches
  const productionItems = useMemo(() => {
    const batchedInwardIds = new Set();
    batches.forEach((b) => {
      (b.sources || []).forEach((s) => {
        const inwId = s.eggInward?._id || s.eggInward;
        if (inwId) batchedInwardIds.add(String(inwId));
      });
    });

    const items = [];
    for (const b of batches) {
      const sourceNames = (b.sources || [])
        .map((s) => s.eggInward?.sourceName || s.eggInward?.inwardNumber)
        .filter(Boolean);
      items.push({
        key: `batch:${b._id}`,
        mode: 'batch',
        id: b._id,
        code: b.batchNumber,
        subtitle: sourceNames.join(', ') || b.batchName || 'Incubation Batch',
        branchName: b.branch?.name || '',
        dateKey: b.settingDateKey,
        totalEggs: b.totalEggsSet,
        statusLabel: b.lifecycleStatus,
        batch: b,
      });
    }

    for (const inw of inwards) {
      if (batchedInwardIds.has(String(inw._id))) continue;
      const inwGradings = gradings.filter((g) => String(g.eggInward?._id || g.eggInward) === String(inw._id));
      const approvedGrd = inwGradings.find((g) => g.status === 'approved' && g.settableEggs > 0);
      const statusText =
        inw.status === 'draft'
          ? 'Inward Draft'
          : inw.status === 'pending_approval'
            ? 'Inward Pending Approval'
            : inw.status === 'rejected'
              ? 'Inward Rejected'
              : approvedGrd
                ? 'Graded (Ready for Batch/Setter)'
                : 'Inward Approved (Pending Grading)';

      items.push({
        key: `inward:${inw._id}`,
        mode: 'inward',
        id: inw._id,
        code: inw.inwardNumber,
        subtitle: inw.sourceName || inw.dispatchReferenceSnapshot || 'Egg Inward',
        branchName: inw.branch?.name || '',
        dateKey: inw.inwardDateKey,
        totalEggs: inw.acceptedEggs || inw.eggsReceived,
        statusLabel: statusText,
        inward: inw,
      });
    }

    if (!search.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter(
      (it) =>
        String(it.code || '').toLowerCase().includes(q) ||
        String(it.subtitle || '').toLowerCase().includes(q) ||
        String(it.statusLabel || '').toLowerCase().includes(q)
    );
  }, [batches, inwards, gradings, search]);

  // Resolve current selection
  const activeSelection = useMemo(() => {
    if (selection.mode === 'new') return { mode: 'new', id: '' };
    if (selection.mode === 'batch') {
      const found = batches.find((b) => String(b._id) === String(selection.id));
      if (found) return { mode: 'batch', id: found._id, batch: found };
    }
    if (selection.mode === 'inward') {
      const found = inwards.find((i) => String(i._id) === String(selection.id));
      if (found) return { mode: 'inward', id: found._id, inward: found };
    }
    if (productionItems.length > 0) {
      const first = productionItems[0];
      return first.mode === 'batch'
        ? { mode: 'batch', id: first.id, batch: first.batch }
        : { mode: 'inward', id: first.id, inward: first.inward };
    }
    return { mode: 'new', id: '' };
  }, [selection, batches, inwards, productionItems]);

  // Load full detail whenever active batch changes
  const activeBatchId = activeSelection.mode === 'batch' ? activeSelection.id : '';
  const loadSelectedBatchDetail = useCallback(async () => {
    if (!companyId || !activeBatchId || !permissions.incubation.canRead) {
      setSelectedBatchDetail(null);
      return;
    }
    try {
      const detail = await hatcheryApi.batches.getDetail(companyId, activeBatchId);
      setSelectedBatchDetail(detail);
    } catch {
      setSelectedBatchDetail(null);
    }
  }, [companyId, activeBatchId, permissions.incubation.canRead]);

  useEffect(() => {
    loadSelectedBatchDetail();
  }, [loadSelectedBatchDetail]);

  const currentBatch = selectedBatchDetail?.batch || activeSelection.batch || null;
  const currentInward = activeSelection.mode === 'inward' ? activeSelection.inward : null;

  const gradingsForCurrentInward = useMemo(() => {
    if (!currentInward) return [];
    return gradings.filter((g) => String(g.eggInward?._id || g.eggInward) === String(currentInward._id));
  }, [gradings, currentInward]);

  const fumigationsForCurrentInward = useMemo(() => {
    if (!currentInward) return [];
    const grdIds = new Set(gradingsForCurrentInward.map((g) => String(g._id)));
    return fumigations.filter(
      (f) =>
        String(f.eggInward?._id || f.eggInward) === String(currentInward._id) ||
        grdIds.has(String(f.eggGrading?._id || f.eggGrading))
    );
  }, [fumigations, currentInward, gradingsForCurrentInward]);

  const batchSourceInwards = useMemo(() => {
    if (!currentBatch) return [];
    const seen = new Set();
    const list = [];
    for (const s of currentBatch.sources || []) {
      const populated = s.eggInward && typeof s.eggInward === 'object' ? s.eggInward : null;
      const id = String(populated?._id || s.eggInward || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const fromList = inwards.find((i) => String(i._id) === id);
      const resolved = fromList || populated;
      if (resolved) list.push(resolved);
    }
    return list;
  }, [currentBatch, inwards]);

  const batchSourceGradings = useMemo(() => {
    if (!currentBatch) return [];
    const seen = new Set();
    const list = [];
    for (const s of currentBatch.sources || []) {
      const populated = s.eggGrading && typeof s.eggGrading === 'object' ? s.eggGrading : null;
      const id = String(populated?._id || s.eggGrading || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const fromList = gradings.find((g) => String(g._id) === id);
      const resolved = fromList || populated;
      if (resolved) list.push(resolved);
    }
    return list;
  }, [currentBatch, gradings]);

  // Compute current active stage whenever selected record changes
  useEffect(() => {
    const nextStage = deriveCurrentStageKey({
      inward: currentInward,
      gradingsForInward: gradingsForCurrentInward,
      batch: currentBatch,
    });
    setSelectedStageKey(nextStage);
  }, [activeSelection.mode, activeSelection.id, currentInward?.status, currentBatch?.lifecycleStatus]);

  // Stage Eligibility & Visual State Machine
  const stageStates = useMemo(() => {
    const states = {};
    const hasBatch = Boolean(currentBatch);
    const hasApprovedInward = Boolean(currentInward?.status === 'approved') || hasBatch;
    const hasApprovedGrading =
      hasBatch || gradingsForCurrentInward.some((g) => g.status === 'approved' && Number(g.settableEggs || 0) > 0);
    const batchStatus = currentBatch?.lifecycleStatus || '';
    const hasSetterLoaded = Boolean(currentBatch && Number(currentBatch.eggsLoadedInSetter || 0) > 0);
    const hasCandled = Boolean(
      currentBatch &&
        [
          'Candling Completed',
          'Ready for Transfer',
          'Transferred to Hatcher',
          'In Hatcher',
          'Pullout Completed',
          'Vaccination & Packing Completed',
          'Partially Dispatched',
          'DOC Dispatched',
        ].includes(batchStatus)
    );
    const readyOrTransferred = Boolean(
      currentBatch &&
        [
          'Ready for Transfer',
          'Transferred to Hatcher',
          'In Hatcher',
          'Pullout Completed',
          'Vaccination & Packing Completed',
          'Partially Dispatched',
          'DOC Dispatched',
        ].includes(batchStatus)
    );
    const transferredDone = Boolean(
      currentBatch &&
        [
          'Transferred to Hatcher',
          'In Hatcher',
          'Pullout Completed',
          'Vaccination & Packing Completed',
          'Partially Dispatched',
          'DOC Dispatched',
        ].includes(batchStatus)
    );
    const pulloutDone = Boolean(
      currentBatch &&
        [
          'Pullout Completed',
          'Vaccination & Packing Completed',
          'Partially Dispatched',
          'DOC Dispatched',
        ].includes(batchStatus)
    );
    const vaccinationDone = Boolean(
      currentBatch &&
        ['Vaccination & Packing Completed', 'Partially Dispatched', 'DOC Dispatched'].includes(
          batchStatus
        )
    );

    // 1. Egg Inward
    states.egg_inward = hasApprovedInward
      ? { status: 'completed', eligible: true }
      : { status: 'current', eligible: true };

    // 2. Grading & Fumigation
    if (!hasApprovedInward) {
      states.grading_fumigation = { status: 'locked', eligible: false, reason: 'Approve Egg Inward first.' };
    } else if (hasApprovedGrading) {
      states.grading_fumigation = { status: 'completed', eligible: true };
    } else {
      states.grading_fumigation = { status: 'current', eligible: true };
    }

    // 3. Setter Loading
    if (!hasApprovedGrading) {
      states.setter_loading = { status: 'locked', eligible: false, reason: 'Approve Egg Grading with settable eggs first.' };
    } else if (hasSetterLoaded) {
      states.setter_loading = { status: 'completed', eligible: ['Ready for Setting', 'In Setter'].includes(batchStatus) };
    } else {
      states.setter_loading = { status: 'current', eligible: true };
    }

    // 4. Incubation Monitoring
    if (!hasSetterLoaded) {
      states.incubation_monitoring = { status: 'locked', eligible: false, reason: 'Load eggs into a Setter machine first.' };
    } else if ((selectedBatchDetail?.environmentLogs || []).length > 0 || hasCandled) {
      states.incubation_monitoring = { status: 'completed', eligible: true };
    } else {
      states.incubation_monitoring = { status: 'current', eligible: true };
    }

    // 5. Candling
    if (!hasSetterLoaded) {
      states.candling = { status: 'locked', eligible: false, reason: 'Complete Setter Loading before Candling.' };
    } else if (readyOrTransferred) {
      states.candling = { status: 'completed', eligible: true };
    } else if (batchStatus === 'Candling Completed') {
      states.candling = { status: 'current', eligible: true };
    } else {
      states.candling = { status: 'current', eligible: true };
    }

    // 6. Hatcher Transfer
    if (!readyOrTransferred) {
      states.hatcher_transfer = {
        status: 'locked',
        eligible: false,
        reason: batchStatus === 'Candling Completed'
          ? 'Mark batch Ready for Transfer from Candling stage first.'
          : 'Complete Candling & mark Ready for Transfer first.',
      };
    } else if (
      batchStatus === 'In Hatcher' ||
      pulloutDone ||
      (transferredDone && Number(currentBatch.fertileEggs || 0) <= Number(currentBatch.eggsTransferredToHatcher || 0))
    ) {
      states.hatcher_transfer = { status: 'completed', eligible: true };
    } else {
      states.hatcher_transfer = { status: 'current', eligible: true };
    }

    // 7. Chick Pullout & Grading
    if (pulloutDone) {
      states.chick_pullout = { status: 'completed', eligible: true };
    } else if (batchStatus === 'In Hatcher') {
      states.chick_pullout = { status: 'current', eligible: true };
    } else {
      states.chick_pullout = {
        status: 'locked',
        eligible: false,
        reason: 'Complete Hatcher Transfer and start the In Hatcher stage first.',
      };
    }

    // 8. Vaccination & Packing
    if (vaccinationDone) {
      states.vaccination_packing = { status: 'completed', eligible: true };
    } else if (batchStatus === 'Pullout Completed') {
      states.vaccination_packing = { status: 'current', eligible: true };
    } else {
      states.vaccination_packing = {
        status: 'locked',
        eligible: false,
        reason: 'Complete Step 7 Chick Pullout & Grading first.',
      };
    }

    // 9. DOC Dispatch
    if (batchStatus === 'DOC Dispatched') {
      states.doc_dispatch = { status: 'completed', eligible: true };
    } else if (vaccinationDone) {
      states.doc_dispatch = { status: 'current', eligible: true };
    } else {
      states.doc_dispatch = {
        status: 'locked',
        eligible: false,
        reason: 'Complete Step 8 Vaccination & Packing first.',
      };
    }

    return states;
  }, [currentInward, gradingsForCurrentInward, currentBatch, selectedBatchDetail?.environmentLogs]);

  const effectiveBranchId =
    currentBatch?.branch?._id ||
    currentBatch?.branch ||
    currentInward?.branch?._id ||
    currentInward?.branch ||
    activeBranchId ||
    authorizedBranches?.[0]?._id ||
    '';

  const currentStageMeta = LIFECYCLE_STAGES.find((s) => s.key === selectedStageKey) || LIFECYCLE_STAGES[0];
  const approvedPreselectedGradingId =
    gradingsForCurrentInward.find((g) => g.status === 'approved' && Number(g.settableEggs || 0) > 0)?._id || '';

  const batchSummary = useMemo(() => {
    if (currentBatch) {
      const sourceNames = (currentBatch.sources || [])
        .map((s) => s.eggInward?.sourceName || s.eggInward?.inwardNumber)
        .filter(Boolean);
      return {
        batchNumber: currentBatch.batchNumber,
        sourceFarm: sourceNames.join(', ') || currentBatch.batchName || '—',
        settingDate: `${currentBatch.settingDateKey} ${currentBatch.settingTime || ''}`.trim(),
        totalEggs: formatInt(currentBatch.totalEggsSet),
        currentStage: `${currentStageMeta.step}. ${currentStageMeta.label}`,
        lifecycleStatus: currentBatch.lifecycleStatus,
        branchName: currentBatch.branch?.name ? `${currentBatch.branch.name} (${currentBatch.branch.code})` : '—',
      };
    }
    if (currentInward) {
      return {
        batchNumber: `Pre-Batch (${currentInward.inwardNumber})`,
        sourceFarm: currentInward.sourceName || '—',
        settingDate: `Inward: ${currentInward.inwardDateKey}`,
        totalEggs: `${formatInt(currentInward.acceptedEggs)} accepted`,
        currentStage: `${currentStageMeta.step}. ${currentStageMeta.label}`,
        lifecycleStatus:
          currentInward.status === 'draft'
            ? 'Inward Draft'
            : currentInward.status === 'pending_approval'
              ? 'Pending Approval'
              : currentInward.status === 'rejected'
                ? 'Rejected'
                : 'Approved Inward',
        branchName: currentInward.branch?.name ? `${currentInward.branch.name} (${currentInward.branch.code})` : '—',
      };
    }
    return {
      batchNumber: 'New Production',
      sourceFarm: 'Pending Egg Inward',
      settingDate: '—',
      totalEggs: '—',
      currentStage: '1. Egg Inward',
      lifecycleStatus: 'New Entry',
      branchName: selectedBranch ? `${selectedBranch.name} (${selectedBranch.code})` : 'Select Branch in Form',
    };
  }, [currentBatch, currentInward, currentStageMeta, selectedBranch]);

  const handleStageClick = (stage) => {
    const st = stageStates[stage.key];
    if (!st || st.status === 'locked') {
      notify.error(st?.reason || 'Complete previous required stage first.');
      return;
    }
    setSelectedStageKey(stage.key);
  };

  if (loading && productionItems.length === 0 && activeSelection.mode !== 'new') {
    return <LoadingState message="Loading Hatchery Operations workspace..." />;
  }

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* TOP SECTION */}
      <div className="card" style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Activity size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Hatchery Operations</h1>
              <div style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <GitBranch size={13} />
                <span>
                  Branch Context:{' '}
                  <strong>
                    {selectedBranch ? `${selectedBranch.name} (${selectedBranch.code})` : isConsolidated ? 'Consolidated (All Authorized Branches)' : 'Authorized Hatchery'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', width: '250px' }}>
              <Search size={14} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                className="form-control"
                style={{ paddingLeft: '2rem', height: '36px', fontSize: '0.84rem' }}
                placeholder="Search batch, inward #, farm..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={loadWorkspaceData} title="Refresh">
              <RefreshCw size={15} />
            </button>
            {permissions.inward.canCreate && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSelection({ mode: 'new', id: '' });
                  setSelectedStageKey('egg_inward');
                }}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Plus size={16} /><span>New Production</span>
              </button>
            )}
          </div>
        </div>

        {/* Batch Selector Strip */}
        <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
          {productionItems.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
              No existing production batches yet. Click <strong>New Production</strong> to begin at Egg Inward.
            </div>
          ) : (
            productionItems.map((item) => {
              const isSelected =
                activeSelection.mode === item.mode && String(activeSelection.id) === String(item.id);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelection({ mode: item.mode, id: item.id })}
                  style={{
                    minWidth: '215px',
                    maxWidth: '260px',
                    textAlign: 'left',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    border: `1.5px solid ${isSelected ? '#2563eb' : '#e2e8f0'}`,
                    background: isSelected ? '#eff6ff' : '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.2rem',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.83rem', color: isSelected ? '#1d4ed8' : '#0f172a' }}>
                      {item.code}
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#475569' }}>
                      {formatInt(item.totalEggs)} eggs
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.subtitle}
                  </div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 600, color: isSelected ? '#2563eb' : '#64748b' }}>
                    {item.statusLabel}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* BATCH SECTION */}
      <div className="card" style={{ padding: '0.95rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem', flex: 1 }}>
          <div><div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Batch Number</div><div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><Layers size={14} color="#2563eb" />{batchSummary.batchNumber}</div></div>
          <div><div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Source Farm / Supplier</div><div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{batchSummary.sourceFarm}</div></div>
          <div><div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Setting / Inward Date</div><div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{batchSummary.settingDate}</div></div>
          <div><div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Total Eggs</div><div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>{batchSummary.totalEggs}</div></div>
          <div><div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Current Stage</div><div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#1d4ed8' }}>{batchSummary.currentStage}</div></div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Lifecycle Status</div>
            <span style={{ display: 'inline-block', marginTop: '0.15rem', padding: '0.15rem 0.55rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
              {batchSummary.lifecycleStatus}
            </span>
          </div>
        </div>
        {(currentBatch || currentInward) && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setShowHistory(true);
              setTimeout(() => historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <History size={15} /><span>View History</span>
          </button>
        )}
      </div>

      {/* LIFECYCLE SECTION (9-Stage Visual Stepper) */}
      <div className="card" style={{ padding: '0.9rem 1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.45rem' }}>
          {LIFECYCLE_STAGES.map((stage) => {
            const st = stageStates[stage.key] || { status: 'locked', eligible: false };
            const isSelected = selectedStageKey === stage.key;
            const isDone = st.status === 'completed';
            const isLocked = st.status === 'locked';
            const isFuture = st.status === 'future';

            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => handleStageClick(stage)}
                title={isLocked ? st.reason : isFuture ? 'Pending Phase 4' : stage.label}
                style={{
                  padding: '0.55rem 0.6rem',
                  borderRadius: '8px',
                  textAlign: 'left',
                  cursor: isLocked ? 'not-allowed' : 'pointer',
                  border: `1.5px solid ${isSelected ? '#2563eb' : isDone ? '#a7f3d0' : isFuture ? '#e2e8f0' : '#cbd5e1'}`,
                  background: isSelected ? '#eff6ff' : isDone ? '#ecfdf5' : isFuture ? '#f8fafc' : '#ffffff',
                  opacity: isLocked ? 0.58 : isFuture ? 0.72 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: isSelected ? '#1d4ed8' : '#64748b' }}>
                    Step {stage.step}
                  </span>
                  {isDone ? (
                    <CheckCircle2 size={14} color="#047857" />
                  ) : isLocked ? (
                    <Lock size={13} color="#64748b" />
                  ) : isFuture ? (
                    <Clock size={13} color="#64748b" />
                  ) : (
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb' }} />
                  )}
                </div>
                <div style={{ fontSize: '0.77rem', fontWeight: isSelected ? 700 : 600, color: isSelected ? '#1d4ed8' : '#0f172a', lineHeight: 1.25 }}>
                  {stage.label}
                </div>
                {isFuture && <div style={{ fontSize: '0.66rem', color: '#64748b' }}>Pending Phase 4</div>}
              </button>
            );
          })}
        </div>
      </div>

      {/* STAGE DETAILS SECTION */}
      <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
        {selectedStageKey === 'egg_inward' && (
          <EggInwardStagePanel
            companyId={companyId}
            companyName={selectedCompany?.name}
            activeBranchId={activeBranchId}
            authorizedBranches={authorizedBranches || masterOptions.branches || []}
            inwardRecord={currentInward}
            batchSourceInwards={batchSourceInwards}
            masterOptions={masterOptions}
            permissions={permissions.inward}
            notify={notify}
            onSaved={async (savedInward) => {
              await loadWorkspaceData();
              if (savedInward?._id && !currentBatch) {
                setSelection({ mode: 'inward', id: savedInward._id });
              }
            }}
            onDeleted={async () => {
              setSelection({ mode: 'auto', id: '' });
              await loadWorkspaceData();
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'grading_fumigation' && (
          <GradingFumigationStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            inwardRecord={currentInward}
            batchSourceGradings={batchSourceGradings}
            gradingsForInward={gradingsForCurrentInward}
            fumigationsForLot={currentBatch ? selectedBatchDetail?.fumigations || [] : fumigationsForCurrentInward}
            lookups={lookups}
            permissions={permissions.inward}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'setter_loading' && (
          <SetterLoadingStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            setterLoadings={selectedBatchDetail?.setterLoadings || []}
            eligibleGradingsForNewBatch={eligibleGradingsForBatch}
            preselectedGradingId={approvedPreselectedGradingId}
            machinesWithCapacity={machinesWithCap}
            incubationSettings={incubationSettings}
            employees={lookups?.employees || masterOptions.employees || []}
            canCreate={permissions.incubation.canCreate}
            notify={notify}
            onBatchCreatedOrUpdated={async (batchId) => {
              await loadWorkspaceData();
              if (batchId) {
                setSelection({ mode: 'batch', id: batchId });
              }
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'incubation_monitoring' && currentBatch && (
          <EnvironmentMonitoringStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            environmentLogs={selectedBatchDetail?.environmentLogs || []}
            machinesWithCapacity={machinesWithCap}
            employees={lookups?.employees || masterOptions.employees || []}
            canCreate={permissions.incubation.canCreate}
            notify={notify}
            onChanged={async () => {
              await loadSelectedBatchDetail();
            }}
          />
        )}

        {selectedStageKey === 'candling' && currentBatch && (
          <CandlingStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            candlingAudits={selectedBatchDetail?.candlingAudits || []}
            employees={lookups?.employees || masterOptions.employees || []}
            permissions={permissions.candling}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'hatcher_transfer' && currentBatch && (
          <HatcherTransferStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            hatcherTransfers={selectedBatchDetail?.hatcherTransfers || []}
            machinesWithCapacity={machinesWithCap}
            employees={lookups?.employees || masterOptions.employees || []}
            permissions={permissions.incubation}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
          />
        )}

        {selectedStageKey === 'chick_pullout' && currentBatch && (
          <ChickPulloutStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            pullouts={selectedBatchDetail?.pullouts || []}
            employees={lookups?.employees || masterOptions.employees || []}
            permissions={permissions.pullout}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'vaccination_packing' && currentBatch && (
          <VaccinationPackingStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            pullouts={selectedBatchDetail?.pullouts || []}
            vaccinationPackings={selectedBatchDetail?.vaccinationPackings || []}
            lookups={lookups}
            employees={lookups?.employees || masterOptions.employees || []}
            permissions={permissions.vaccinationPacking}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
            onAdvanceStage={(nextKey) => setSelectedStageKey(nextKey)}
          />
        )}

        {selectedStageKey === 'doc_dispatch' && currentBatch && (
          <DocDispatchStagePanel
            companyId={companyId}
            branchId={effectiveBranchId}
            batch={currentBatch}
            vaccinationPackings={selectedBatchDetail?.vaccinationPackings || []}
            docDispatches={selectedBatchDetail?.docDispatches || []}
            lookups={lookups}
            employees={lookups?.employees || masterOptions.employees || []}
            permissions={permissions.vaccinationPacking}
            notify={notify}
            onChanged={async () => {
              await loadWorkspaceData();
              await loadSelectedBatchDetail();
            }}
          />
        )}
      </div>

      {/* HISTORY & RECONCILIATION SECTION */}
      {showHistory && (
        <div ref={historyRef}>
          <BatchHistoryPanel
            inwardRecord={currentInward || batchSourceInwards[0] || null}
            inwardRecords={currentBatch ? batchSourceInwards : currentInward ? [currentInward] : []}
            batchDetail={selectedBatchDetail}
            gradings={currentBatch ? batchSourceGradings : gradingsForCurrentInward}
            fumigations={currentBatch ? selectedBatchDetail?.fumigations || [] : fumigationsForCurrentInward}
          />
        </div>
      )}
    </div>
  );
}
