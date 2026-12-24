import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  FileBarChart2,
  Download,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, ErrorBanner, EmptyState } from '../../components/common/Feedback.jsx';
import HatcheryReportPrintLayout from '../../components/hatchery/HatcheryReportPrintLayout.jsx';

const REPORT_TABS = [
  { key: 'batch_summary', label: 'Batch Summary' },
  { key: 'egg_inward', label: '1. Egg Inward' },
  { key: 'grading_fumigation', label: '2. Grading & Fumigation' },
  { key: 'incubation', label: '3. Incubation & Monitoring' },
  { key: 'candling', label: '4. Candling' },
  { key: 'hatcher_transfer', label: '5. Hatcher Transfer' },
  { key: 'chick_production', label: '6. Chick Production' },
  { key: 'vaccination_packing', label: '7. Vaccination & Packing' },
  { key: 'doc_dispatch', label: '8. DOC Dispatch' },
];

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

function formatPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0%';
  return `${Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
}

export default function HatcheryReportsPage() {
  const { selectedCompany, loading: companyLoading } = useCompany();
  const { selectedBranch, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission, isSuperAdmin } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const canExport = isSuperAdmin || hasPermission('hatchery_reports.export');
  const canPrint = isSuperAdmin || hasPermission('hatchery_reports.print');

  const [activeReport, setActiveReport] = useState('batch_summary');
  const [branchFilter, setBranchFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [batchId, setBatchId] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('');
  const [dispatchStatus, setDispatchStatus] = useState('');
  const [search, setSearch] = useState('');

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const effectiveBranchQuery = useMemo(() => {
    if (branchFilter) return branchFilter;
    if (selectedBranch?._id) return selectedBranch._id;
    return isConsolidated ? 'all' : '';
  }, [branchFilter, selectedBranch?._id, isConsolidated]);

  const loadReports = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setReportData(null);
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      setError('From Date cannot be later than To Date.');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const res = await hatcheryApi.getReports(companyId, {
        branchId: effectiveBranchQuery,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        batchId: batchId || undefined,
        lifecycleStatus: lifecycleStatus || undefined,
        dispatchStatus: dispatchStatus || undefined,
        search: search.trim() || undefined,
        reportType: activeReport,
      });
      setReportData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load Hatchery reports.');
    } finally {
      setLoading(false);
    }
  }, [
    companyId,
    loadingBranches,
    hasNoAssignedBranches,
    effectiveBranchQuery,
    fromDate,
    toDate,
    batchId,
    lifecycleStatus,
    dispatchStatus,
    search,
    activeReport,
  ]);

  useEffect(() => {
    if (!companyLoading) {
      loadReports();
    }
  }, [companyLoading, loadReports]);

  const handleResetFilters = () => {
    setBranchFilter('');
    setFromDate('');
    setToDate('');
    setBatchId('');
    setLifecycleStatus('');
    setDispatchStatus('');
    setSearch('');
  };

  const handleExportExcel = () => {
    if (!reportData?.reports) return;
    const r = reportData.reports;
    const wb = XLSX.utils.book_new();

    const addSheet = (name, rows) => {
      const sheetRows = rows.length > 0 ? rows : [{ Message: 'No records match current filters' }];
      const ws = XLSX.utils.json_to_sheet(sheetRows);
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    };

    addSheet(
      'Batch Summary',
      (r.batchSummary?.rows || []).map((b) => ({
        'Batch #': b.batchNumber,
        Branch: b.branch?.name || '',
        'Setting Date': b.settingDateKey,
        'Source': b.sourceSummary,
        'Eggs Set': b.totalEggsSet,
        'Loaded in Setter': b.eggsLoadedInSetter,
        Candled: b.totalCandledEggs,
        Fertile: b.fertileEggs,
        'Fertility %': b.fertilityPct,
        'Transferred to Hatcher': b.eggsTransferredToHatcher,
        'Chicks Hatched': b.totalChicksHatched,
        'Grade-A Saleable': b.gradeASaleableDOCs,
        'Weak + Deformed': b.weakAndDeformedChicks,
        'Hatchability %': b.hatchabilityPct,
        Vaccinated: b.chicksVaccinated,
        Packed: b.totalChicksPacked,
        Dispatched: b.totalDocsDispatched,
        'Remaining Packed': b.remainingPackedDocs,
        Status: b.lifecycleStatus,
      }))
    );

    addSheet(
      'Egg Inward',
      (r.eggInward?.rows || []).map((x) => ({
        'Inward #': x.inwardNumber,
        Date: x.inwardDateKey,
        Branch: x.branch?.name || '',
        Source: x.sourceName,
        Vehicle: x.vehicleNumber || '',
        Received: x.eggsReceived,
        'Transit Broken': x.transitBrokenEggs,
        'Other Rejected': x.otherRejectedEggs,
        Accepted: x.acceptedEggs,
        Status: x.status,
      }))
    );

    addSheet(
      'Egg Grading',
      (r.gradingFumigation?.gradings || []).map((g) => ({
        'Grading #': g.gradingNumber,
        Date: g.gradingDateKey,
        Branch: g.branch?.name || '',
        'Inward #': g.eggInward?.inwardNumber || '',
        Processed: g.totalEggsProcessed,
        Settable: g.settableEggs,
        Cracked: g.crackedEggs,
        Dirty: g.dirtyEggs,
        Misshapen: g.misshapenEggs,
        'Other Rejected': g.otherRejectedEggs,
        Status: g.status,
      }))
    );

    addSheet(
      'Fumigation Logs',
      (r.gradingFumigation?.fumigations || []).map((f) => ({
        'Fumigation #': f.fumigationNumber,
        Date: f.fumigationDateKey,
        Branch: f.branch?.name || '',
        Chemical: f.chemicalItem?.name || f.chemicalNameSnapshot || '',
        Quantity: f.quantity,
        Unit: f.unit,
        'Start - End': `${f.startTime} - ${f.endTime}`,
      }))
    );

    addSheet(
      'Setter Loadings',
      (r.incubation?.setterLoadings || []).map((l) => ({
        'Loading #': l.loadingNumber,
        Date: l.loadingDateKey,
        Time: l.loadingTime,
        Branch: l.branch?.name || '',
        'Batch #': l.batch?.batchNumber || '',
        Setter: l.setterMachine ? `${l.setterMachine.machineName} (${l.setterMachine.machineCode})` : '',
        Trays: l.traysLoaded,
        'Eggs Loaded': l.eggsLoaded,
      }))
    );

    addSheet(
      'Environment Logs',
      (r.incubation?.environmentLogs || []).map((e) => ({
        'Log #': e.logNumber,
        Date: e.logDateKey,
        Time: e.logTime,
        Branch: e.branch?.name || '',
        'Batch #': e.batch?.batchNumber || '',
        Machine: e.machine ? `${e.machine.machineCode} (${e.machinePhase})` : '',
        'Dry Bulb': `${e.dryBulbTemp}°${e.tempUnit}`,
        'Humidity %': e.humidityPct,
        Turning: e.turningStatus,
        Deviation: e.deviations?.hasDeviation ? 'Yes' : 'No',
      }))
    );

    addSheet(
      'Candling',
      (r.candling?.rows || []).map((c) => ({
        'Audit #': c.auditNumber,
        Date: c.candlingDateKey,
        Branch: c.branch?.name || '',
        'Batch #': c.batch?.batchNumber || '',
        Inspected: c.eggsInspected,
        Fertile: c.fertileEggs,
        'Infertile / Clear': c.infertileClearEggs,
        'Early Dead': c.earlyDeadEggs,
        'Rotten / Exploded': c.rottenExplodedEggs,
        'Fertility %': c.fertilityPct,
      }))
    );

    addSheet(
      'Hatcher Transfer',
      (r.hatcherTransfer?.rows || []).map((t) => ({
        'Transfer #': t.transferNumber,
        Date: t.transferDateKey,
        Time: t.transferTime,
        Branch: t.branch?.name || '',
        'Batch #': t.batch?.batchNumber || '',
        'From Setter': t.sourceSetterMachine?.machineCode || '',
        'To Hatcher': t.targetHatcherMachine?.machineCode || '',
        'Eggs Transferred': t.eggsTransferred,
        Baskets: t.basketsUsed,
      }))
    );

    addSheet(
      'Chick Production',
      (r.chickProduction?.rows || []).map((p) => ({
        'Pullout #': p.pulloutNumber,
        Date: p.pulloutDateKey,
        Branch: p.branch?.name || '',
        'Batch #': p.batch?.batchNumber || '',
        'Transferred Eggs': p.eggsTransferredToHatcher,
        'Total Hatched': p.totalChicksHathed,
        'Grade-A Saleable': p.gradeASaleableDOCs,
        Weak: p.weakChicks,
        Deformed: p.deformedChicks,
        'Unhatched / Dead-in-Shell': p.unhatchedEggs,
        Waste: p.rottenOrOtherWaste,
        'Hatchability %': p.hatchabilityPct,
      }))
    );

    addSheet(
      'Vaccination & Packing',
      (r.vaccinationPacking?.rows || []).map((v) => ({
        'Record #': v.recordNumber,
        Date: v.vaccinationDateKey,
        Branch: v.branch?.name || '',
        'Batch #': v.batch?.batchNumber || '',
        Vaccine: v.vaccineItem?.name || v.vaccineNameSnapshot || '',
        'Chicks Vaccinated': v.chicksVaccinated,
        'Packing Box': v.packingBoxItem?.name || v.packingBoxNameSnapshot || '',
        Boxes: v.boxesPacked,
        'Per Box': v.chicksPerBox,
        Buffer: v.extraBufferChicks,
        'Total Packed': v.totalChicksPacked,
      }))
    );

    addSheet(
      'DOC Dispatch',
      (r.docDispatch?.rows || []).map((d) => ({
        'Dispatch #': d.dispatchNumber,
        Date: d.dispatchDateKey,
        Time: d.dispatchTime,
        Branch: d.branch?.name || '',
        'Batch #': d.batch?.batchNumber || '',
        Type: d.dispatchType,
        Receiver: d.receiverName,
        Destination: d.destinationLocation || '',
        'Challan #': d.deliveryChallanNumber || '',
        Vehicle: d.vehicleNumber || '',
        'Dispatch Qty': d.dispatchQuantity,
        'Remaining Packed': d.remainingPackedAfterDispatch,
        Status: d.dispatchStatus,
      }))
    );

    const fileDate = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Hatchery_Reports_${fileDate}.xlsx`);
    notify.success('Exported Hatchery Reports workbook (.xlsx).');
  };

  if (companyLoading || loadingBranches || loading) {
    return <LoadingState message="Generating Hatchery operational reports..." />;
  }

  const filterOptions = reportData?.filterOptions || {};
  const r = reportData?.reports || {};

  const activeTabMeta = REPORT_TABS.find((t) => t.key === activeReport) || REPORT_TABS[0];
  let branchLabel = isConsolidated ? 'Anuppur & Jamani (Consolidated)' : 'Authorized Branch Scope';
  if (branchFilter) {
    const foundBranch = (filterOptions.branches || []).find((b) => String(b._id) === String(branchFilter));
    if (foundBranch) branchLabel = `${foundBranch.name} (${foundBranch.code})`;
  } else if (selectedBranch) {
    branchLabel = `${selectedBranch.name} (${selectedBranch.code || ''})`;
  }

  let selectedBatchMeta = 'All Batches';
  if (batchId) {
    const foundBatch = (filterOptions.batches || []).find((b) => String(b._id) === String(batchId));
    selectedBatchMeta = foundBatch ? `${foundBatch.batchNumber} (${foundBatch.settingDateKey})` : batchId;
  }

  return (
    <div style={{ padding: '1.15rem', maxWidth: '1320px', margin: '0 auto' }}>
      <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
      {/* Header */}
      <div
        className="card"
        style={{
          padding: '0.95rem 1.15rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FileBarChart2 size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 700, color: '#0f172a' }}>
              Hatchery Operational & Lifecycle Reports
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              {selectedCompany?.name || 'Company'} • {branchLabel}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {canExport && (
            <button type="button" className="btn btn-secondary" onClick={handleExportExcel} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Download size={14} />
              <span>Export Excel (.xlsx)</span>
            </button>
          )}
          {canPrint && (
            <button type="button" className="btn btn-secondary" onClick={() => window.print()} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Printer size={14} />
              <span>Print / PDF ({activeTabMeta.label})</span>
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={loadReports} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Filters */}
      <div className="card" style={{ padding: '0.9rem 1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem', alignItems: 'end' }}>
          {(filterOptions.branches || []).length > 1 && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Branch</label>
              <select className="form-control" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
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
            <label className="form-label">Hatchery Batch</label>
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
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Dispatch Status</label>
            <select className="form-control" value={dispatchStatus} onChange={(e) => setDispatchStatus(e.target.value)}>
              <option value="">All Dispatch Statuses</option>
              {(filterOptions.dispatchStatuses || []).map((ds) => (
                <option key={ds} value={ds}>
                  {ds}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Search</label>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                className="form-control"
                style={{ paddingLeft: '1.9rem' }}
                placeholder="Ref #, receiver, machine..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div>
            <button type="button" className="btn btn-secondary" onClick={handleResetFilters} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="card" style={{ padding: '0.7rem 0.85rem', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
        {REPORT_TABS.map((tab) => {
          const active = activeReport === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveReport(tab.key)}
              style={{
                padding: '0.42rem 0.8rem',
                borderRadius: '8px',
                cursor: 'pointer',
                fontSize: '0.8rem',
                fontWeight: active ? 700 : 600,
                border: `1.5px solid ${active ? '#2563eb' : '#e2e8f0'}`,
                background: active ? '#eff6ff' : '#ffffff',
                color: active ? '#1d4ed8' : '#334155',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Report Content */}
      <div className="card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.55rem' }}>
          <div>
            <strong style={{ fontSize: '0.96rem', color: '#0f172a' }}>{activeTabMeta.label} Report</strong>
            <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
              Branch: {branchLabel} • Period: {fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Present'}` : 'All Dates'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {canPrint && (
              <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }} onClick={() => window.print()}>
                <Printer size={13} />
                <span>Print / PDF</span>
              </button>
            )}
          </div>
        </div>
        {/* 9. Batch Summary Report */}
        {activeReport === 'batch_summary' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Batches', value: formatInt(r.batchSummary?.summary?.count) },
                { label: 'Total Eggs Set', value: formatInt(r.batchSummary?.summary?.totalEggsSet) },
                { label: 'Fertile Eggs', value: formatInt(r.batchSummary?.summary?.fertileEggs) },
                { label: 'Total Hatched', value: formatInt(r.batchSummary?.summary?.totalChicksHatched) },
                { label: 'Grade-A DOCs', value: formatInt(r.batchSummary?.summary?.gradeASaleableDOCs), tone: 'green' },
                { label: 'Packed', value: formatInt(r.batchSummary?.summary?.totalChicksPacked) },
                { label: 'Dispatched', value: formatInt(r.batchSummary?.summary?.totalDocsDispatched), tone: 'blue' },
                { label: 'Remaining Packed', value: formatInt(r.batchSummary?.summary?.remainingPackedDocs), tone: 'amber' },
              ]}
            />
            {(r.batchSummary?.rows || []).length === 0 ? (
              <EmptyState title="No Batch Records" description="No Hatchery batches match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Batch #</th>
                      <th>Branch</th>
                      <th>Setting Date</th>
                      <th style={{ textAlign: 'right' }}>Set / Loaded</th>
                      <th style={{ textAlign: 'right' }}>Candled / Fertile (%)</th>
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
                    {r.batchSummary.rows.map((b) => (
                      <tr key={b._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                          <Link to={`/hatchery/batches/${b._id}`} style={{ color: '#1d4ed8' }}>{b.batchNumber}</Link>
                        </td>
                        <td>{b.branch?.name || '—'}</td>
                        <td>{b.settingDateKey}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.totalEggsSet)} / {formatInt(b.eggsLoadedInSetter)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.totalCandledEggs)} / {formatInt(b.fertileEggs)} ({formatPct(b.fertilityPct)})</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.eggsTransferredToHatcher)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.totalChicksHatched)} ({formatPct(b.hatchabilityPct)})</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(b.gradeASaleableDOCs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.chicksVaccinated)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(b.totalChicksPacked)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{formatInt(b.totalDocsDispatched)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(b.remainingPackedDocs)}</td>
                        <td>{b.lifecycleStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={3}>Total ({formatInt(r.batchSummary?.summary?.count)} Batches)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalEggsSet)} / {formatInt(r.batchSummary?.summary?.eggsLoadedInSetter)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalCandledEggs)} / {formatInt(r.batchSummary?.summary?.fertileEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.eggsTransferredToHatcher)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalChicksHatched)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.batchSummary?.summary?.gradeASaleableDOCs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.chicksVaccinated)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalChicksPacked)}</td>
                      <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{formatInt(r.batchSummary?.summary?.totalDocsDispatched)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.remainingPackedDocs)}</td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 1. Egg Inward Report */}
        {activeReport === 'egg_inward' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Inward Entries', value: formatInt(r.eggInward?.summary?.count) },
                { label: 'Total Received', value: formatInt(r.eggInward?.summary?.eggsReceived), tone: 'blue' },
                { label: 'Accepted Eggs', value: formatInt(r.eggInward?.summary?.acceptedEggs), tone: 'green' },
                { label: 'Transit Broken', value: formatInt(r.eggInward?.summary?.transitBrokenEggs), tone: 'amber' },
                { label: 'Other Rejected', value: formatInt(r.eggInward?.summary?.otherRejectedEggs), tone: 'amber' },
              ]}
            />
            {(r.eggInward?.rows || []).length === 0 ? (
              <EmptyState title="No Egg Inward Records" description="No Egg Inward entries match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Inward #</th>
                      <th>Date</th>
                      <th>Branch</th>
                      <th>Source</th>
                      <th>Vehicle #</th>
                      <th style={{ textAlign: 'right' }}>Received</th>
                      <th style={{ textAlign: 'right' }}>Broken</th>
                      <th style={{ textAlign: 'right' }}>Other Rejected</th>
                      <th style={{ textAlign: 'right' }}>Accepted</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.eggInward.rows.map((x) => (
                      <tr key={x._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{x.inwardNumber}</td>
                        <td>{x.inwardDateKey}</td>
                        <td>{x.branch?.name || '—'}</td>
                        <td>{x.sourceName || '—'}</td>
                        <td>{x.vehicleNumber || '—'}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(x.eggsReceived)}</td>
                        <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(x.transitBrokenEggs)}</td>
                        <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(x.otherRejectedEggs)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(x.acceptedEggs)}</td>
                        <td>{x.status}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={5}>Total ({formatInt(r.eggInward?.summary?.count)} Entries)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.eggInward?.summary?.eggsReceived)}</td>
                      <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(r.eggInward?.summary?.transitBrokenEggs)}</td>
                      <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(r.eggInward?.summary?.otherRejectedEggs)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.eggInward?.summary?.acceptedEggs)}</td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 2. Grading & Fumigation Report */}
        {activeReport === 'grading_fumigation' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Grading Lots', value: formatInt(r.gradingFumigation?.summary?.count) },
                { label: 'Processed Eggs', value: formatInt(r.gradingFumigation?.summary?.totalEggsProcessed) },
                { label: 'Settable Eggs', value: formatInt(r.gradingFumigation?.summary?.settableEggs), tone: 'green' },
                { label: 'Grading Rejects', value: formatInt(r.gradingFumigation?.summary?.totalRejectedInGrading), tone: 'amber' },
                { label: 'Fumigation Logs', value: formatInt(r.gradingFumigation?.summary?.fumigationCount), tone: 'blue' },
              ]}
            />
            <strong style={{ fontSize: '0.88rem' }}>Egg Grading Records</strong>
            {(r.gradingFumigation?.gradings || []).length === 0 ? (
              <EmptyState title="No Egg Grading Records" description="No Egg Grading entries match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Grading #</th>
                      <th>Date</th>
                      <th>Branch</th>
                      <th>Inward #</th>
                      <th style={{ textAlign: 'right' }}>Processed</th>
                      <th style={{ textAlign: 'right' }}>Settable</th>
                      <th style={{ textAlign: 'right' }}>Cracked</th>
                      <th style={{ textAlign: 'right' }}>Dirty</th>
                      <th style={{ textAlign: 'right' }}>Misshapen</th>
                      <th style={{ textAlign: 'right' }}>Other Rejected</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.gradingFumigation.gradings.map((g) => (
                      <tr key={g._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{g.gradingNumber}</td>
                        <td>{g.gradingDateKey}</td>
                        <td>{g.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace' }}>{g.eggInward?.inwardNumber || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(g.totalEggsProcessed)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(g.settableEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(g.crackedEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(g.dirtyEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(g.misshapenEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(g.otherRejectedEggs)}</td>
                        <td>{g.status}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={4}>Total ({formatInt(r.gradingFumigation?.summary?.count)} Lots)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.totalEggsProcessed)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.gradingFumigation?.summary?.settableEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.crackedEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.dirtyEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.misshapenEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.otherRejectedEggs)}</td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            <strong style={{ fontSize: '0.88rem', marginTop: '0.35rem' }}>Fumigation Records</strong>
            {(r.gradingFumigation?.fumigations || []).length === 0 ? (
              <EmptyState title="No Fumigation Logs" description="No Fumigation logs match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Fumigation #</th>
                      <th>Date</th>
                      <th>Branch</th>
                      <th>Inward / Grading</th>
                      <th>Chemical</th>
                      <th style={{ textAlign: 'right' }}>Quantity</th>
                      <th>Window</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.gradingFumigation.fumigations.map((f) => (
                      <tr key={f._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{f.fumigationNumber}</td>
                        <td>{f.fumigationDateKey}</td>
                        <td>{f.branch?.name || '—'}</td>
                        <td>{f.eggGrading?.gradingNumber || f.eggInward?.inwardNumber || '—'}</td>
                        <td>{f.chemicalItem?.name || f.chemicalNameSnapshot || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{f.quantity} {f.unit}</td>
                        <td>{f.startTime} – {f.endTime}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* 3. Incubation Report */}
        {activeReport === 'incubation' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Setter Loadings', value: formatInt(r.incubation?.summary?.loadingCount) },
                { label: 'Total Eggs Loaded', value: formatInt(r.incubation?.summary?.totalEggsLoaded), tone: 'blue' },
                { label: 'Trays Loaded', value: formatInt(r.incubation?.summary?.totalTraysLoaded) },
                { label: 'Env Monitoring Logs', value: formatInt(r.incubation?.summary?.environmentLogCount) },
                { label: 'Deviation Alerts', value: formatInt(r.incubation?.summary?.deviationCount), tone: 'amber' },
                { label: 'Active Machines', value: formatInt(r.incubation?.summary?.activeMachines), tone: 'green' },
              ]}
            />
            <strong style={{ fontSize: '0.88rem' }}>Setter Loading Details</strong>
            {(r.incubation?.setterLoadings || []).length === 0 ? (
              <EmptyState title="No Setter Loadings" description="No Setter loading records match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Loading #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Setter Machine</th>
                      <th>Trolley / Trays</th>
                      <th style={{ textAlign: 'right' }}>Eggs Loaded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.incubation.setterLoadings.map((l) => (
                      <tr key={l._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{l.loadingNumber}</td>
                        <td>{l.loadingDateKey} {l.loadingTime}</td>
                        <td>{l.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{l.batch?.batchNumber || '—'}</td>
                        <td>{l.setterMachine ? `${l.setterMachine.machineName} (${l.setterMachine.machineCode})` : '—'}</td>
                        <td>{l.trolleyCode || '—'} / {formatInt(l.traysLoaded)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{formatInt(l.eggsLoaded)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={5}>Total ({formatInt(r.incubation?.summary?.loadingCount)} Loadings)</td>
                      <td>{formatInt(r.incubation?.summary?.totalTraysLoaded)} trays</td>
                      <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{formatInt(r.incubation?.summary?.totalEggsLoaded)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            <strong style={{ fontSize: '0.88rem', marginTop: '0.35rem' }}>Environment Monitoring Logs</strong>
            {(r.incubation?.environmentLogs || []).length === 0 ? (
              <EmptyState title="No Environment Logs" description="No daily machine environment readings match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Log #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Machine (Phase)</th>
                      <th>Dry / Wet Temp</th>
                      <th>Humidity</th>
                      <th>Turning</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.incubation.environmentLogs.map((e) => (
                      <tr key={e._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{e.logNumber}</td>
                        <td>{e.logDateKey} {e.logTime}</td>
                        <td>{e.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace' }}>{e.batch?.batchNumber || '—'}</td>
                        <td>{e.machine ? `${e.machine.machineCode} (${e.machinePhase})` : '—'}</td>
                        <td>{e.dryBulbTemp}°{e.tempUnit}{e.wetBulbTemp !== null && e.wetBulbTemp !== undefined ? ` / ${e.wetBulbTemp}°${e.tempUnit}` : ''}</td>
                        <td>{e.humidityPct}%</td>
                        <td>{e.turningStatus}</td>
                        <td style={{ color: e.deviations?.hasDeviation ? '#b91c1c' : '#047857', fontWeight: 600 }}>
                          {e.deviations?.hasDeviation ? 'Deviation' : 'Normal'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* 4. Candling Report */}
        {activeReport === 'candling' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Candling Audits', value: formatInt(r.candling?.summary?.count) },
                { label: 'Eggs Inspected', value: formatInt(r.candling?.summary?.eggsInspected), tone: 'blue' },
                { label: 'Fertile Eggs', value: formatInt(r.candling?.summary?.fertileEggs), tone: 'green' },
                { label: 'Infertile / Clear', value: formatInt(r.candling?.summary?.infertileClearEggs), tone: 'amber' },
                { label: 'Early Dead', value: formatInt(r.candling?.summary?.earlyDeadEggs), tone: 'amber' },
                { label: 'Rotten / Exploded', value: formatInt(r.candling?.summary?.rottenExplodedEggs), tone: 'amber' },
                { label: 'Weighted Fertility %', value: formatPct(r.candling?.summary?.fertilityPct), tone: 'green' },
              ]}
            />
            {(r.candling?.rows || []).length === 0 ? (
              <EmptyState title="No Candling Records" description="No Candling audits match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Audit #</th>
                      <th>Date</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th style={{ textAlign: 'right' }}>Inspected</th>
                      <th style={{ textAlign: 'right' }}>Fertile</th>
                      <th style={{ textAlign: 'right' }}>Infertile / Clear</th>
                      <th style={{ textAlign: 'right' }}>Early Dead</th>
                      <th style={{ textAlign: 'right' }}>Rotten</th>
                      <th style={{ textAlign: 'right' }}>Fertility %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.candling.rows.map((c) => (
                      <tr key={c._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{c.auditNumber}</td>
                        <td>{c.candlingDateKey}</td>
                        <td>{c.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{c.batch?.batchNumber || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(c.eggsInspected)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(c.fertileEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(c.infertileClearEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(c.earlyDeadEggs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(c.rottenExplodedEggs)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatPct(c.fertilityPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={4}>Total ({formatInt(r.candling?.summary?.count)} Audits)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.eggsInspected)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.candling?.summary?.fertileEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.infertileClearEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.earlyDeadEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.rottenExplodedEggs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatPct(r.candling?.summary?.fertilityPct)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 5. Hatcher Transfer Report */}
        {activeReport === 'hatcher_transfer' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Transfer Entries', value: formatInt(r.hatcherTransfer?.summary?.count) },
                { label: 'Total Eggs Transferred', value: formatInt(r.hatcherTransfer?.summary?.eggsTransferred), tone: 'green' },
                { label: 'Hatch Baskets Used', value: formatInt(r.hatcherTransfer?.summary?.basketsUsed) },
              ]}
            />
            {(r.hatcherTransfer?.rows || []).length === 0 ? (
              <EmptyState title="No Hatcher Transfers" description="No Hatcher transfers match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Transfer #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Source Setter</th>
                      <th>Target Hatcher</th>
                      <th style={{ textAlign: 'right' }}>Baskets</th>
                      <th style={{ textAlign: 'right' }}>Eggs Transferred</th>
                      <th>Batch Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.hatcherTransfer.rows.map((t) => (
                      <tr key={t._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{t.transferNumber}</td>
                        <td>{t.transferDateKey} {t.transferTime}</td>
                        <td>{t.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{t.batch?.batchNumber || '—'}</td>
                        <td>{t.sourceSetterMachine ? `${t.sourceSetterMachine.machineName} (${t.sourceSetterMachine.machineCode})` : '—'}</td>
                        <td>{t.targetHatcherMachine ? `${t.targetHatcherMachine.machineName} (${t.targetHatcherMachine.machineCode})` : '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(t.basketsUsed)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(t.eggsTransferred)}</td>
                        <td>{t.batch?.lifecycleStatus || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={6}>Total ({formatInt(r.hatcherTransfer?.summary?.count)} Transfers)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.hatcherTransfer?.summary?.basketsUsed)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.hatcherTransfer?.summary?.eggsTransferred)}</td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 6. Chick Production Report */}
        {activeReport === 'chick_production' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Pullout Lots', value: formatInt(r.chickProduction?.summary?.count) },
                { label: 'Total Hatched', value: formatInt(r.chickProduction?.summary?.totalChicksHatched), tone: 'blue' },
                { label: 'Grade-A Saleable', value: formatInt(r.chickProduction?.summary?.gradeASaleableDOCs), tone: 'green' },
                { label: 'Weak / Deformed', value: `${formatInt(r.chickProduction?.summary?.weakChicks)} / ${formatInt(r.chickProduction?.summary?.deformedChicks)}`, tone: 'amber' },
                { label: 'Dead-in-Shell / Waste', value: `${formatInt(r.chickProduction?.summary?.unhatchedEggs)} / ${formatInt(r.chickProduction?.summary?.rottenOrOtherWaste)}`, tone: 'amber' },
                { label: 'Weighted Hatchability %', value: formatPct(r.chickProduction?.summary?.hatchabilityPct), tone: 'green' },
              ]}
            />
            {(r.chickProduction?.rows || []).length === 0 ? (
              <EmptyState title="No Chick Pullout Records" description="No Chick pullout records match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Pullout #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Hatcher</th>
                      <th style={{ textAlign: 'right' }}>Transferred</th>
                      <th style={{ textAlign: 'right' }}>Hatched</th>
                      <th style={{ textAlign: 'right' }}>Grade-A</th>
                      <th style={{ textAlign: 'right' }}>Weak / Def</th>
                      <th style={{ textAlign: 'right' }}>Unhatched / Waste</th>
                      <th style={{ textAlign: 'right' }}>Hatch %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.chickProduction.rows.map((p) => (
                      <tr key={p._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.pulloutNumber}</td>
                        <td>{p.pulloutDateKey} {p.pulloutTime}</td>
                        <td>{p.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{p.batch?.batchNumber || '—'}</td>
                        <td>{p.hatcherMachine?.machineCode || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(p.eggsTransferredToHatcher)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(p.totalChicksHathed)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(p.gradeASaleableDOCs)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(p.weakChicks)} / {formatInt(p.deformedChicks)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(p.unhatchedEggs)} / {formatInt(p.rottenOrOtherWaste)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatPct(p.hatchabilityPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={5}>Total ({formatInt(r.chickProduction?.summary?.count)} Pullout Lots)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.eggsTransferredToHatcher)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.totalChicksHatched)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.chickProduction?.summary?.gradeASaleableDOCs)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.weakChicks)} / {formatInt(r.chickProduction?.summary?.deformedChicks)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.unhatchedEggs)} / {formatInt(r.chickProduction?.summary?.rottenOrOtherWaste)}</td>
                      <td style={{ textAlign: 'right' }}>{formatPct(r.chickProduction?.summary?.hatchabilityPct)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 7. Vaccination & Packing Report */}
        {activeReport === 'vaccination_packing' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Records', value: formatInt(r.vaccinationPacking?.summary?.count) },
                { label: 'Chicks Vaccinated', value: formatInt(r.vaccinationPacking?.summary?.chicksVaccinated), tone: 'blue' },
                { label: 'Boxes Packed', value: formatInt(r.vaccinationPacking?.summary?.boxesPacked) },
                { label: 'Extra / Buffer', value: formatInt(r.vaccinationPacking?.summary?.extraBufferChicks) },
                { label: 'Total Chicks Packed', value: formatInt(r.vaccinationPacking?.summary?.totalChicksPacked), tone: 'green' },
              ]}
            />
            {(r.vaccinationPacking?.rows || []).length === 0 ? (
              <EmptyState title="No Vaccination & Packing Records" description="No Step 8 Vaccination & Packing entries match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Record #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Vaccine</th>
                      <th style={{ textAlign: 'right' }}>Vaccinated</th>
                      <th>Packing Box</th>
                      <th style={{ textAlign: 'right' }}>Boxes × Per Box</th>
                      <th style={{ textAlign: 'right' }}>Buffer</th>
                      <th style={{ textAlign: 'right' }}>Total Packed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.vaccinationPacking.rows.map((v) => (
                      <tr key={v._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{v.recordNumber}</td>
                        <td>{v.vaccinationDateKey} {v.vaccinationTime}</td>
                        <td>{v.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{v.batch?.batchNumber || '—'}</td>
                        <td>{v.vaccineItem?.name || v.vaccineNameSnapshot || '—'}{v.vaccineQty > 0 ? ` (${v.vaccineQty} ${v.vaccineUnit || ''})` : ''}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(v.chicksVaccinated)}</td>
                        <td>{v.packingBoxItem?.name || v.packingBoxNameSnapshot || '—'}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(v.boxesPacked)} × {formatInt(v.chicksPerBox)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(v.extraBufferChicks)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(v.totalChicksPacked)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={5}>Total ({formatInt(r.vaccinationPacking?.summary?.count)} Records)</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.chicksVaccinated)}</td>
                      <td>—</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.boxesPacked)} boxes</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.extraBufferChicks)}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.vaccinationPacking?.summary?.totalChicksPacked)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        {/* 8. DOC Dispatch Report */}
        {activeReport === 'doc_dispatch' && (
          <>
            <SummaryStrip
              items={[
                { label: 'Dispatch Entries', value: formatInt(r.docDispatch?.summary?.count) },
                { label: 'Total Dispatched Qty', value: formatInt(r.docDispatch?.summary?.totalDispatchedQty), tone: 'blue' },
                { label: 'Boxes Dispatched', value: formatInt(r.docDispatch?.summary?.totalBoxesDispatched) },
                { label: 'Batch Packed Pool', value: formatInt(r.docDispatch?.summary?.distinctPackedChicksInBatches), tone: 'green' },
                { label: 'Remaining Packed', value: formatInt(r.docDispatch?.summary?.remainingPackedQty), tone: 'amber' },
              ]}
            />
            {(r.docDispatch?.rows || []).length === 0 ? (
              <EmptyState title="No DOC Dispatch Records" description="No Step 9 DOC Dispatch entries match current filters." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Dispatch #</th>
                      <th>Date / Time</th>
                      <th>Branch</th>
                      <th>Batch #</th>
                      <th>Type</th>
                      <th>Receiver</th>
                      <th>Destination</th>
                      <th>Vehicle / Challan</th>
                      <th style={{ textAlign: 'right' }}>Dispatched</th>
                      <th style={{ textAlign: 'right' }}>Remaining After</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.docDispatch.rows.map((d) => (
                      <tr key={d._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{d.dispatchNumber}</td>
                        <td>{d.dispatchDateKey} {d.dispatchTime}</td>
                        <td>{d.branch?.name || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{d.batch?.batchNumber || '—'}</td>
                        <td>{d.dispatchType === 'village_cooperative_indent' ? 'Village/Coop' : 'Commercial'}</td>
                        <td>{d.receiverName}</td>
                        <td>{d.destinationLocation || '—'}</td>
                        <td>{d.vehicleNumber || '—'}{d.deliveryChallanNumber ? ` / ${d.deliveryChallanNumber}` : ''}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(d.dispatchQuantity)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(d.remainingPackedAfterDispatch)}</td>
                        <td>{d.dispatchStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                      <td colSpan={8}>
                        Total ({formatInt(r.docDispatch?.summary?.count)} Dispatches • Batch Packed Pool: {formatInt(r.docDispatch?.summary?.distinctPackedChicksInBatches)})
                      </td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(r.docDispatch?.summary?.totalDispatchedQty)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(r.docDispatch?.summary?.remainingPackedQty)}</td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      </div>

      {/* Dedicated A4 Formal Print-Only Report Layout */}
      <HatcheryReportPrintLayout
        companyName={selectedCompany?.name}
        branchLabel={branchLabel}
        activeReport={activeReport}
        filters={{ fromDate, toDate, batchId, lifecycleStatus, dispatchStatus, search }}
        filterLabels={{ batch: selectedBatchMeta }}
        reportData={reportData}
      />
    </div>
  );
}

function SummaryStrip({ items = [] }) {
  const colors = {
    blue: { bg: '#eff6ff', border: '#bfdbfe', title: '#1d4ed8', val: '#1e3a8a' },
    green: { bg: '#ecfdf5', border: '#a7f3d0', title: '#047857', val: '#065f46' },
    amber: { bg: '#fffbeb', border: '#fde68a', title: '#92400e', val: '#78350f' },
    slate: { bg: '#f8fafc', border: '#e2e8f0', title: '#64748b', val: '#0f172a' },
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.6rem' }}>
      {items.map((item) => {
        const c = colors[item.tone] || colors.slate;
        return (
          <div key={item.label} style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: c.bg, border: `1px solid ${c.border}` }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: c.title }}>{item.label}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: c.val }}>{item.value}</div>
          </div>
        );
      })}
    </div>
  );
}
