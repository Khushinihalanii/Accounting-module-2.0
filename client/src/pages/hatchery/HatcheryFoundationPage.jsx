import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  GitBranch,
  Building2,
  CheckCircle2,
  RefreshCw,
  Egg,
  Settings,
  Cpu,
  Thermometer,
  Boxes,
  Activity,
  FileBarChart2,
  RotateCcw,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, ErrorBanner, EmptyState } from '../../components/common/Feedback.jsx';

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

function formatPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0%';
  return `${Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
}

export default function HatcheryFoundationPage() {
  const { selectedCompany, loading: companyLoading } = useCompany();
  const { selectedBranch, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { getActiveRoleLabel, hasPermission, isSuperAdmin } = useAuth();

  const [contextData, setContextData] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showRbacDetails, setShowRbacDetails] = useState(false);

  const [branchFilter, setBranchFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [batchId, setBatchId] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('');

  const effectiveBranchQuery = useMemo(() => {
    if (branchFilter) return branchFilter;
    if (selectedBranch?._id) return selectedBranch._id;
    return isConsolidated ? 'all' : '';
  }, [branchFilter, selectedBranch?._id, isConsolidated]);

  const loadDashboard = useCallback(async () => {
    if (!selectedCompany?._id || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setContextData(null);
      setDashboard(null);
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      setError('From Date cannot be later than To Date.');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const [ctxRes, dashRes] = await Promise.all([
        hatcheryApi.getContext(selectedCompany._id, {
          branchId: effectiveBranchQuery,
        }),
        hatcheryApi.getDashboard(selectedCompany._id, {
          branchId: effectiveBranchQuery,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          batchId: batchId || undefined,
          lifecycleStatus: lifecycleStatus || undefined,
        }),
      ]);
      setContextData(ctxRes);
      setDashboard(dashRes);
    } catch (err) {
      setError(err?.message || 'Failed to load Hatchery overview dashboard.');
    } finally {
      setLoading(false);
    }
  }, [
    selectedCompany?._id,
    loadingBranches,
    hasNoAssignedBranches,
    effectiveBranchQuery,
    fromDate,
    toDate,
    batchId,
    lifecycleStatus,
  ]);

  useEffect(() => {
    if (!companyLoading) {
      loadDashboard();
    }
  }, [companyLoading, loadDashboard]);

  if (companyLoading || loadingBranches || loading) {
    return <LoadingState message="Loading Hatchery Overview Dashboard..." />;
  }

  const branchInfo = contextData?.branchAccess;
  const accessInfo = contextData?.accessControl;
  const kpis = dashboard?.kpis || {};
  const batchSummaries = dashboard?.batchSummaries || [];
  const lifecycleBreakdown = dashboard?.lifecycleBreakdown || {};
  const machineSummary = dashboard?.machineSummary || {};
  const filterOptions = dashboard?.filterOptions || {};
  const canViewReports = isSuperAdmin || hasPermission('hatchery_reports.read');

  const kpiCards = [
    {
      label: 'Total Eggs Received',
      value: formatInt(kpis.totalEggsReceived),
      sub: `${formatInt(kpis.inwardCount)} inward record(s) • ${formatInt(kpis.approvedInwardCount)} approved`,
      tone: 'blue',
    },
    {
      label: 'Accepted Eggs',
      value: formatInt(kpis.acceptedEggs),
      sub: 'After transit breakage & receipt rejects',
      tone: 'green',
    },
    {
      label: 'Rejected / Broken Eggs',
      value: formatInt(kpis.rejectedEggs),
      sub: `Transit broken: ${formatInt(kpis.transitBrokenEggs)} • Other: ${formatInt(kpis.otherRejectedEggs)}`,
      tone: 'amber',
    },
    {
      label: 'Eggs Set in Setters',
      value: formatInt(kpis.eggsSetInSetters),
      sub: `Physically loaded: ${formatInt(kpis.eggsLoadedInSetters)} across ${formatInt(kpis.totalBatches)} batch(es)`,
      tone: 'blue',
    },
    {
      label: 'Fertility %',
      value: formatPct(kpis.fertilityPct),
      sub: `${formatInt(kpis.totalFertileEggs)} fertile / ${formatInt(kpis.totalCandledEggs)} candled`,
      tone: 'green',
    },
    {
      label: 'Hatchability %',
      value: formatPct(kpis.hatchabilityPct),
      sub: `Saleable DOC % of set: ${formatPct(kpis.saleableDocPct)}`,
      tone: 'green',
    },
    {
      label: 'Total Chicks Hatched',
      value: formatInt(kpis.totalChicksHatched),
      sub: `Dead-in-shell / waste: ${formatInt(kpis.unhatchedAndWasteEggs)}`,
      tone: 'slate',
    },
    {
      label: 'Grade-A Saleable Chicks',
      value: formatInt(kpis.gradeASaleableChicks),
      sub: 'Eligible for vaccination & packing',
      tone: 'green',
    },
    {
      label: 'Weak / Deformed Chicks',
      value: formatInt(kpis.weakAndDeformedChicks),
      sub: `Weak: ${formatInt(kpis.weakChicks)} • Deformed: ${formatInt(kpis.deformedChicks)}`,
      tone: 'amber',
    },
    {
      label: 'Chicks Vaccinated',
      value: formatInt(kpis.chicksVaccinated),
      sub: 'Recorded in Step 8 vaccination',
      tone: 'blue',
    },
    {
      label: 'Chicks Packed',
      value: formatInt(kpis.chicksPacked),
      sub: `${formatInt(kpis.boxesPacked)} box(es) packed`,
      tone: 'green',
    },
    {
      label: 'Total Chicks Dispatched',
      value: formatInt(kpis.totalChicksDispatched),
      sub: 'Actual Step 9 dispatch records',
      tone: 'blue',
    },
    {
      label: 'Remaining Packed Chicks',
      value: formatInt(kpis.remainingPackedChicks),
      sub: 'Packed minus dispatched across batches',
      tone: kpis.remainingPackedChicks > 0 ? 'amber' : 'green',
    },
  ];

  const toneColors = {
    blue: { bg: '#eff6ff', border: '#bfdbfe', title: '#1d4ed8', val: '#1e3a8a' },
    green: { bg: '#ecfdf5', border: '#a7f3d0', title: '#047857', val: '#065f46' },
    amber: { bg: '#fffbeb', border: '#fde68a', title: '#92400e', val: '#78350f' },
    slate: { bg: '#f8fafc', border: '#e2e8f0', title: '#475569', val: '#0f172a' },
  };

  return (
    <div style={{ padding: '1.15rem', maxWidth: '1320px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
      {/* Header */}
      <div
        className="card"
        style={{
          padding: '0.95rem 1.15rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Egg size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 700, color: '#0f172a' }}>
              Hatchery Overview Dashboard
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              {contextData?.company?.name || selectedCompany?.name || 'Company'} •{' '}
              {branchInfo?.branch
                ? `${branchInfo.branch.name} (${branchInfo.branch.code})`
                : branchInfo?.isConsolidated
                  ? 'All Authorized Branches'
                  : 'Authorized Branch Scope'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to="/hatchery/operations" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Activity size={15} />
            <span>Hatchery Operations</span>
          </Link>
          {canViewReports && (
            <Link to="/hatchery/reports" className="btn btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <FileBarChart2 size={15} />
              <span>Hatchery Reports</span>
            </Link>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadDashboard}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Filter Bar */}
      <div className="card" style={{ padding: '0.85rem 1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem', alignItems: 'end' }}>
          {((filterOptions.branches || []).length > 1 || branchInfo?.canAccessAllBranches) && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Branch</label>
              <select
                className="form-control"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <option value="">Default ({selectedBranch ? selectedBranch.name : 'All Authorized'})</option>
                {(filterOptions.branches || []).map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">From Date</label>
            <input type="date" className="form-control" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">To Date</label>
            <input type="date" className="form-control" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Batch</label>
            <select className="form-control" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">All Batches</option>
              {(filterOptions.batches || []).map((b) => (
                <option key={b._id} value={b._id}>
                  {b.batchNumber} ({b.settingDateKey})
                </option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Lifecycle Stage</label>
            <select className="form-control" value={lifecycleStatus} onChange={(e) => setLifecycleStatus(e.target.value)}>
              <option value="">All Stages</option>
              {(filterOptions.lifecycleStatuses || []).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setBranchFilter('');
                setFromDate('');
                setToDate('');
                setBatchId('');
                setLifecycleStatus('');
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Hatchery KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.7rem' }}>
        {kpiCards.map((card) => {
          const palette = toneColors[card.tone] || toneColors.slate;
          return (
            <div
              key={card.label}
              style={{
                padding: '0.85rem 0.95rem',
                borderRadius: '10px',
                background: palette.bg,
                border: `1px solid ${palette.border}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
              }}
            >
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: palette.title }}>{card.label}</div>
              <div style={{ fontSize: '1.32rem', fontWeight: 800, color: palette.val }}>{card.value}</div>
              <div style={{ fontSize: '0.71rem', color: '#475569' }}>{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Lifecycle Distribution & Machine Capacity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.85rem' }}>
        <div className="card" style={{ padding: '0.9rem 1rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.6rem' }}>
            Batch Lifecycle Status Breakdown ({formatInt(kpis.totalBatches)} batch{kpis.totalBatches === 1 ? '' : 'es'})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {(filterOptions.lifecycleStatuses || []).map((st) => (
              <span
                key={st}
                style={{
                  padding: '0.25rem 0.6rem',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  background: (lifecycleBreakdown[st] || 0) > 0 ? '#eff6ff' : '#f8fafc',
                  color: (lifecycleBreakdown[st] || 0) > 0 ? '#1d4ed8' : '#64748b',
                  border: `1px solid ${(lifecycleBreakdown[st] || 0) > 0 ? '#bfdbfe' : '#e2e8f0'}`,
                }}
              >
                {st}: {formatInt(lifecycleBreakdown[st] || 0)}
              </span>
            ))}
          </div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Configured Machine Capacity</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', fontSize: '0.82rem' }}>
            <div style={{ padding: '0.5rem 0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ color: '#64748b', fontSize: '0.72rem' }}>Active Setters</div>
              <div style={{ fontWeight: 700 }}>
                {formatInt(machineSummary.activeSetters)} ({formatInt(machineSummary.totalSetterCapacity)} eggs)
              </div>
            </div>
            <div style={{ padding: '0.5rem 0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ color: '#64748b', fontSize: '0.72rem' }}>Active Hatchers</div>
              <div style={{ fontWeight: 700 }}>
                {formatInt(machineSummary.activeHatchers)} ({formatInt(machineSummary.totalHatcherCapacity)} eggs)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Batch-Wise Operational Summary */}
      <div className="card" style={{ padding: '0.95rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <strong style={{ fontSize: '0.95rem' }}>Batch-Wise Incubation & Dispatch Summary</strong>
          <Link to="/hatchery/operations" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#2563eb' }}>
            Open Hatchery Operations →
          </Link>
        </div>
        {batchSummaries.length === 0 ? (
          <EmptyState
            title="No Hatchery Batches Found"
            description="No incubation batches match your current branch or date filters."
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Batch #</th>
                  <th>Branch</th>
                  <th>Setting Date</th>
                  <th style={{ textAlign: 'right' }}>Set / Loaded</th>
                  <th style={{ textAlign: 'right' }}>Fertile (%)</th>
                  <th style={{ textAlign: 'right' }}>Transferred</th>
                  <th style={{ textAlign: 'right' }}>Hatched (Hatch %)</th>
                  <th style={{ textAlign: 'right' }}>Grade-A DOC</th>
                  <th style={{ textAlign: 'right' }}>Vaccinated</th>
                  <th style={{ textAlign: 'right' }}>Packed</th>
                  <th style={{ textAlign: 'right' }}>Dispatched</th>
                  <th style={{ textAlign: 'right' }}>Remaining</th>
                  <th>Lifecycle Status</th>
                </tr>
              </thead>
              <tbody>
                {batchSummaries.map((b) => (
                  <tr key={b._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      <Link to={`/hatchery/batches/${b._id}`} style={{ color: '#1d4ed8' }}>
                        {b.batchNumber}
                      </Link>
                    </td>
                    <td>{b.branch?.name || '—'}</td>
                    <td>{b.settingDateKey}</td>
                    <td style={{ textAlign: 'right' }}>
                      {formatInt(b.totalEggsSet)} / {formatInt(b.eggsLoadedInSetter)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {b.totalCandledEggs > 0 ? `${formatInt(b.fertileEggs)} (${formatPct(b.fertilityPct)})` : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.eggsTransferredToHatcher)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {b.totalChicksHatched > 0 ? `${formatInt(b.totalChicksHatched)} (${formatPct(b.hatchabilityPct)})` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>
                      {formatInt(b.gradeASaleableDOCs)}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.chicksVaccinated)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.totalChicksPacked)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>
                      {formatInt(b.totalDocsDispatched)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: b.remainingPackedDocs > 0 ? '#b45309' : '#047857' }}>
                      {formatInt(b.remainingPackedDocs)}
                    </td>
                    <td>
                      <span
                        style={{
                          padding: '0.12rem 0.5rem',
                          borderRadius: '999px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          background: b.lifecycleStatus === 'DOC Dispatched' ? '#ecfdf5' : '#eff6ff',
                          color: b.lifecycleStatus === 'DOC Dispatched' ? '#047857' : '#1d4ed8',
                          border: `1px solid ${b.lifecycleStatus === 'DOC Dispatched' ? '#a7f3d0' : '#bfdbfe'}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {b.lifecycleStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Navigation */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
        {[
          { to: '/hatchery/operations', title: 'Hatchery Operations', desc: 'Steps 1–9 unified batch workflow', icon: Activity },
          ...(canViewReports
            ? [{ to: '/hatchery/reports', title: 'Hatchery Reports', desc: '9 operational & batch lifecycle reports', icon: FileBarChart2 }]
            : []),
          { to: '/hatchery/config', title: 'Hatchery Configuration', desc: 'Branch-level unit defaults & capacities', icon: Settings },
          { to: '/hatchery/machines', title: 'Machine Master', desc: 'Setter & Hatcher machines & capacities', icon: Cpu },
          { to: '/hatchery/incubation-settings', title: 'Incubation Settings', desc: 'Temp, humidity, turning & milestone days', icon: Thermometer },
          { to: '/hatchery/test-inventory', title: 'Temp. Inventory Masters', desc: 'Vaccines, fumigants, boxes & godowns', icon: Boxes },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              className="card"
              style={{
                padding: '0.85rem 1rem',
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.3rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.88rem', color: '#2563eb' }}>
                <Icon size={16} />
                <span>{card.title}</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{card.desc}</div>
            </Link>
          );
        })}
      </div>

      {/* Collapsible RBAC & Branch Access Verification Card */}
      {contextData && (
        <div className="card" style={{ padding: '0.8rem 1rem' }}>
          <button
            type="button"
            onClick={() => setShowRbacDetails((v) => !v)}
            style={{
              width: '100%',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 0,
              color: '#0f172a',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <ShieldCheck size={16} color="#047857" />
              <span>
                Access & Branch Isolation Context ({getActiveRoleLabel('accounting')} • {accessInfo?.hatcheryPermissions?.length || 0} permission(s))
              </span>
            </span>
            {showRbacDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>

          {showRbacDetails && (
            <div style={{ marginTop: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', fontSize: '0.82rem' }}>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <Building2 size={13} /> Company
                  </div>
                  <div style={{ fontWeight: 700 }}>{contextData.company?.name || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <GitBranch size={13} /> Branch Scope
                  </div>
                  <div style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#047857' }}>
                    <CheckCircle2 size={13} />
                    {branchInfo?.canAccessAllBranches
                      ? 'All-branch oversight permitted'
                      : `Restricted to ${branchInfo?.authorizedBranchIds?.length || 0} authorized branch(es)`}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {(accessInfo?.hatcheryPermissions || []).map((perm) => (
                  <span
                    key={perm}
                    style={{
                      fontSize: '0.72rem',
                      padding: '0.16rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                      fontFamily: 'monospace',
                    }}
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
