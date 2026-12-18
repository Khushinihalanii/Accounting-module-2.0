import React, { useState, useEffect, useCallback } from 'react';
import {
  FileBarChart2,
  Printer,
  RefreshCw,
  RotateCcw,
  Calendar,
  Info,
  AlertCircle,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederOperationsApi } from '../../api/breederOperations.js';
import { LoadingState, EmptyState } from '../../components/common/Feedback.jsx';

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Unavailable';
  return Number(val).toLocaleString('en-IN');
}

function formatDec(val, suffix = '') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Unavailable';
  return `${Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })}${suffix}`;
}

function formatTimestamp(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function BreederReportsPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches, hasNoAssignedBranches, hasBranchesInCompany } = useBranch();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const branchId = selectedBranch?._id || '';

  const [mode, setMode] = useState('single');
  const [singleDate, setSingleDate] = useState(() => getTodayDateKey());
  const [fromDate, setFromDate] = useState(() => getTodayDateKey());
  const [toDate, setToDate] = useState(() => getTodayDateKey());
  const [shedId, setShedId] = useState('');
  const [flockId, setFlockId] = useState('');

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const loadReport = useCallback(
    async ({ silent = false } = {}) => {
      if (!companyId || loadingBranches || hasNoAssignedBranches) {
        setLoading(false);
        return;
      }
      if (mode === 'range' && fromDate && toDate && fromDate > toDate) {
        notify.error('From Date cannot be later than To Date.');
        return;
      }

      if (silent) setGenerating(true);
      try {
        const params = {
          branchId: branchId || undefined,
          shedId: shedId || undefined,
          flockId: flockId || undefined,
          ...(mode === 'single'
            ? { date: singleDate || getTodayDateKey() }
            : { fromDate: fromDate || getTodayDateKey(), toDate: toDate || getTodayDateKey() }),
        };
        const res = await breederOperationsApi.reports.getConsolidated(companyId, params);
        const payload = res?.header ? res : res?.data || null;
        setReport(payload);
      } catch (err) {
        notify.error(err?.message || 'Failed to generate Breeder consolidated report.');
      } finally {
        setLoading(false);
        setGenerating(false);
      }
    },
    [companyId, branchId, loadingBranches, hasNoAssignedBranches, mode, singleDate, fromDate, toDate, shedId, flockId, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setReport(null);
          setLoading(false);
        }
        return;
      }
      try {
        const today = getTodayDateKey();
        const res = await breederOperationsApi.reports.getConsolidated(companyId, {
          branchId: branchId || undefined,
          date: today,
        });
        if (!cancelled) {
          setReport(res?.header ? res : res?.data || null);
        }
      } catch (err) {
        if (!cancelled) notify.error(err?.message || 'Failed to load Breeder consolidated report.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyId, branchId, loadingBranches, hasNoAssignedBranches, notify]);

  const handleReset = () => {
    const today = getTodayDateKey();
    setMode('single');
    setSingleDate(today);
    setFromDate(today);
    setToDate(today);
    setShedId('');
    setFlockId('');
  };

  const handlePrint = () => {
    window.print();
  };

  if (!companyId) {
    return (
      <div className="page-container">
        <EmptyState
          icon={FileBarChart2}
          title="No Company Selected"
          description="Select an active company in the top bar to generate Breeder Daily / Periodic Reports."
        />
      </div>
    );
  }

  if (!loadingBranches && hasNoAssignedBranches) {
    return (
      <div className="page-container">
        <EmptyState
          icon={FileBarChart2}
          title={hasBranchesInCompany ? 'No Branch Assigned' : 'No Branches Configured'}
          description={
            hasBranchesInCompany
              ? 'Your account does not have an assigned branch under this company. Ask an Administrator to assign your branch in User Management.'
              : 'No branches have been created under this company yet. Create a branch in Branch Management to generate Breeder Reports.'
          }
        />
      </div>
    );
  }

  const header = report?.header;
  const sections = report?.sections || {};
  const stock = sections.birdStockSummary || {};
  const perf = sections.birdWeightAndPerformance || {};
  const feedMed = sections.feedAndMedicineSummary || {};
  const eggProd = sections.eggProductionAndGrading || {};
  const dispatchSec = sections.hatchingEggDispatch || {};
  const closingSec = sections.closingStockBalance || {};
  const sheds = report?.filterOptions?.sheds || [];
  const flocks = report?.filterOptions?.flocks || [];
  const unapproved = report?.unapprovedCounts || {};

  return (
    <div
      className="page-container report-page-container breeder-print-root"
      style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
    >
      {/* Top Action Header (hidden when printing) */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <h1
            className="page-title"
            style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}
          >
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                backgroundColor: '#dbeafe',
                color: '#1d4ed8',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <FileBarChart2 size={20} aria-hidden="true" />
            </span>
            <span>Breeder Reports</span>
          </h1>
          <p className="page-subtitle" style={{ marginTop: '0.3rem', marginBottom: 0 }}>
            Consolidated daily and periodic operational register across bird stock, performance, feed, medication, egg grading, and hatching egg dispatch.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => loadReport({ silent: true })}
            disabled={generating || loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{generating ? 'Generating...' : 'Generate Report'}</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePrint}
            disabled={loading || !report}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Printer size={16} aria-hidden="true" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Report Filters Toolbar (hidden when printing) */}
      <form
        className="card no-print"
        onSubmit={(e) => {
          e.preventDefault();
          loadReport({ silent: true });
        }}
        style={{
          padding: '0.95rem 1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <div>
          <label className="form-label" htmlFor="report-period-mode">
            Period Type
          </label>
          <select
            id="report-period-mode"
            className="form-select"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            style={{ height: 36 }}
          >
            <option value="single">Single Date</option>
            <option value="range">Date Range</option>
          </select>
        </div>

        {mode === 'single' ? (
          <div>
            <label className="form-label" htmlFor="report-single-date">
              Report Date
            </label>
            <input
              id="report-single-date"
              type="date"
              className="form-input"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              style={{ height: 36 }}
            />
          </div>
        ) : (
          <>
            <div>
              <label className="form-label" htmlFor="report-from-date">
                From Date
              </label>
              <input
                id="report-from-date"
                type="date"
                className="form-input"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{ height: 36 }}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="report-to-date">
                To Date
              </label>
              <input
                id="report-to-date"
                type="date"
                className="form-input"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{ height: 36 }}
              />
            </div>
          </>
        )}

        <div>
          <label className="form-label" htmlFor="report-shed-filter">
            Shed Filter
          </label>
          <select
            id="report-shed-filter"
            className="form-select"
            value={shedId}
            onChange={(e) => setShedId(e.target.value)}
            style={{ height: 36 }}
          >
            <option value="">All Sheds</option>
            {sheds.map((s) => (
              <option key={s._id} value={s._id}>
                {s.shedName} ({s.shedCode})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="report-flock-filter">
            Flock / Batch Filter
          </label>
          <select
            id="report-flock-filter"
            className="form-select"
            value={flockId}
            onChange={(e) => setFlockId(e.target.value)}
            style={{ height: 36 }}
          >
            <option value="">All Flocks</option>
            {flocks.map((f) => (
              <option key={f._id} value={f._id}>
                {f.flockName} ({f.flockCode})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={generating}
            style={{ height: 36, flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Apply</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleReset}
            title="Reset report filters"
            style={{ height: 36, display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </form>

      {/* Unapproved Operational Records Disclosure Banner (screen only) */}
      {!loading && unapproved.total > 0 && (
        <div
          className="no-print"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: 8,
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.55rem',
          }}
        >
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            <strong>{unapproved.total}</strong> draft or pending-approval record(s) exist in the selected period
            ({unapproved.dailyLogs} Daily Logs, {unapproved.feedDetails} Feed Entries, {unapproved.eggGradings} Egg Gradings,{' '}
            {unapproved.vaccinations} Vaccinations, {unapproved.dispatches} Dispatches). Only approved operational records are included in consolidated report totals.
          </span>
        </div>
      )}

      {loading ? (
        <div className="card">
          <LoadingState message="Aggregating consolidated Breeder Report from MongoDB..." />
        </div>
      ) : !report ? (
        <div className="card">
          <EmptyState
            icon={AlertCircle}
            title="Report Data Unavailable"
            description="Unable to load consolidated Breeder report data."
          />
        </div>
      ) : (
        <>
          {/* Screen Dashboard View (hidden on print; retains interactive cards & summary boxes) */}
          <div className="breeder-report-sheet no-print" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Formal ERP Report Header */}
          <div
            className="card breeder-report-header-card"
            style={{
              padding: '1.2rem 1.35rem',
              borderTop: '4px solid #1d4ed8',
            }}
          >
            <div style={{ textAlign: 'center', borderBottom: '1px solid #cbd5e1', paddingBottom: '0.8rem' }}>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>
                {selectedCompany?.name || header?.companyName}
              </div>
              <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#1e3a8a', marginTop: 2 }}>
                {header?.unitName || 'JAMANI BREEDER UNIT'}
              </div>
              <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#334155', marginTop: 4, letterSpacing: '0.04em' }}>
                {header?.reportTitle || 'BREEDER DAILY / PERIODIC REPORT'}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: '0.75rem',
                marginTop: '0.75rem',
                fontSize: '0.82rem',
                color: '#334155',
              }}
            >
              <div>
                <strong>Report Period:</strong> {header?.period?.label}
                {selectedBranch ? ` • Branch: ${selectedBranch.name}` : ' • Consolidated Branches'}
              </div>
              <div>
                <strong>Generated At:</strong> {formatTimestamp(header?.generatedAt)}
              </div>
            </div>
          </div>

          {/* Section A: Bird Stock Summary */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">A. Bird Stock Summary</h2>

            <div className="breeder-report-kpi-grid">
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Opening Birds</div>
                <div className="breeder-report-kpi-val">{formatInt(stock.openingBirds)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Additions</div>
                <div className="breeder-report-kpi-val">{formatInt(stock.additions)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Brooding Count</div>
                <div className="breeder-report-kpi-val" style={{ color: '#0369a1' }}>{formatInt(stock.broodingBirdCount)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Growing Count</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b45309' }}>{formatInt(stock.growingBirdCount)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Layering Count</div>
                <div className="breeder-report-kpi-val" style={{ color: '#047857' }}>{formatInt(stock.layeringBirdCount)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Mortality</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b91c1c' }}>{formatInt(stock.mortality)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Culling</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b45309' }}>{formatInt(stock.culling)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Sales / Transfers</div>
                <div className="breeder-report-kpi-val">{formatInt(stock.salesTransfers)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Closing Bird Balance</div>
                <div className="breeder-report-kpi-val" style={{ color: '#065f46' }}>{formatInt(stock.closingBirdBalance)}</div>
              </div>
            </div>

            <div style={{ overflowX: 'auto', marginTop: '0.85rem' }}>
              <table className="data-table breeder-report-table">
                <thead>
                  <tr>
                    <th>Bird Stage</th>
                    <th style={{ textAlign: 'right' }}>Flocks</th>
                    <th style={{ textAlign: 'right' }}>Opening</th>
                    <th style={{ textAlign: 'right' }}>Additions</th>
                    <th style={{ textAlign: 'right' }}>Mortality</th>
                    <th style={{ textAlign: 'right' }}>Culling</th>
                    <th style={{ textAlign: 'right' }}>Sales / Transfers</th>
                    <th style={{ textAlign: 'right' }}>Closing Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {(stock.stageWiseBreakdown || []).map((row) => (
                    <tr key={row.stage}>
                      <td style={{ fontWeight: 600 }}>{row.stage}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.flockCount)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.opening)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.additions)}</td>
                      <td style={{ textAlign: 'right', color: '#b91c1c' }}>{formatInt(row.mortality)}</td>
                      <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(row.culling)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.salesTransfers)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#065f46' }}>{formatInt(row.closing)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {Array.isArray(stock.culledSaleTraceability) && stock.culledSaleTraceability.length > 0 && (
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
                  Culled Birds Sales Traceability
                </div>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Daily Log</th>
                      <th>Date</th>
                      <th>Flock</th>
                      <th>Stage</th>
                      <th style={{ textAlign: 'right' }}>Culled Count</th>
                      <th>Sales / Voucher Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stock.culledSaleTraceability.map((c, idx) => (
                      <tr key={`${c.logNumber}-${idx}`}>
                        <td style={{ fontFamily: 'monospace' }}>{c.logNumber}</td>
                        <td>{c.logDateKey}</td>
                        <td>{c.flockName || c.flockCode}</td>
                        <td>{c.birdStage}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(c.culledCount)}</td>
                        <td>{c.voucherNumber || c.culledSaleRef || 'Not linked'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section B: Bird Weight and Performance */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">B. Bird Weight and Performance</h2>

            <div className="breeder-report-kpi-grid">
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Avg Bird Weight</div>
                <div className="breeder-report-kpi-val">
                  {perf.averageBirdWeightGrams !== null && perf.averageBirdWeightGrams !== undefined
                    ? formatDec(perf.averageBirdWeightGrams, ' g')
                    : 'Unavailable'}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Avg Female / Male Weight</div>
                <div className="breeder-report-kpi-val" style={{ fontSize: '0.96rem' }}>
                  {perf.weightAvailable
                    ? `${formatDec(perf.avgFemaleWeightGrams, ' g')} / ${formatDec(perf.avgMaleWeightGrams, ' g')}`
                    : 'Unavailable'}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">HDP %</div>
                <div className="breeder-report-kpi-val" style={{ color: '#1d4ed8' }}>
                  {perf.hdpPct !== null && perf.hdpPct !== undefined ? formatDec(perf.hdpPct, '%') : 'Unavailable'}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Mortality %</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b91c1c' }}>
                  {perf.mortalityPct !== null && perf.mortalityPct !== undefined ? formatDec(perf.mortalityPct, '%') : 'Unavailable'}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Culling %</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b45309' }}>
                  {perf.cullingPct !== null && perf.cullingPct !== undefined ? formatDec(perf.cullingPct, '%') : 'Unavailable'}
                </div>
              </div>
            </div>

            {Array.isArray(perf.weightDetails) && perf.weightDetails.length > 0 ? (
              <div style={{ overflowX: 'auto', marginTop: '0.8rem' }}>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Log #</th>
                      <th>Date</th>
                      <th>Shed</th>
                      <th>Flock</th>
                      <th>Stage</th>
                      <th style={{ textAlign: 'right' }}>Female Avg (g)</th>
                      <th style={{ textAlign: 'right' }}>Male Avg (g)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perf.weightDetails.map((w, idx) => (
                      <tr key={`${w.logNumber}-${idx}`}>
                        <td style={{ fontFamily: 'monospace' }}>{w.logNumber}</td>
                        <td>{w.logDateKey}</td>
                        <td>{w.shedCode || '-'}</td>
                        <td>{w.flockCode || '-'}</td>
                        <td>{w.birdStage}</td>
                        <td style={{ textAlign: 'right' }}>{formatDec(w.avgFemaleWeightGrams, ' g')}</td>
                        <td style={{ textAlign: 'right' }}>{formatDec(w.avgMaleWeightGrams, ' g')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.6rem' }}>
                Weight details: Unavailable (no bird weight measurements recorded on approved daily logs in this period).
              </div>
            )}
          </section>

          {/* Section C: Feed and Medicine Summary */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">C. Feed and Medicine Summary</h2>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', fontSize: '0.86rem', marginBottom: '0.7rem' }}>
              <span>
                Approved Feed Entries: <strong>{formatInt(feedMed.feedEntryCount || 0)}</strong>
              </span>
              {(feedMed.totalsByUnit || []).length > 0 ? (
                (feedMed.totalsByUnit || []).map((u) => (
                  <span key={u.unit}>
                    Total Feed ({u.unit}): <strong>{formatDec(u.totalQuantity)} {u.unit}</strong>
                  </span>
                ))
              ) : (
                <span style={{ color: '#64748b' }}>No approved feed consumption recorded in this period.</span>
              )}
            </div>

            {(feedMed.feedByItem || []).length > 0 && (
              <div style={{ overflowX: 'auto', marginBottom: '0.85rem' }}>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Feed Item Code</th>
                      <th>Feed Item Name</th>
                      <th style={{ textAlign: 'right' }}>Entries</th>
                      <th style={{ textAlign: 'right' }}>Total Consumed</th>
                      <th>Unit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(feedMed.feedByItem || []).map((item, idx) => (
                      <tr key={`${item.feedItemCode}-${item.unit}-${idx}`}>
                        <td style={{ fontFamily: 'monospace' }}>{item.feedItemCode}</td>
                        <td style={{ fontWeight: 600 }}>{item.feedItemName}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(item.entryCount)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatDec(item.totalQuantity)}</td>
                        <td>{item.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '0.4rem', color: '#334155' }}>
              Vaccination / Medicine Administrations ({formatInt(feedMed.vaccinationCount || 0)})
            </div>
            {(feedMed.vaccinationDetails || []).length > 0 ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Vacc Log ID</th>
                      <th>Date</th>
                      <th>Flock</th>
                      <th>Medicine / Vaccine</th>
                      <th style={{ textAlign: 'right' }}>Dose</th>
                      <th>Lot Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(feedMed.vaccinationDetails || []).map((v) => (
                      <tr key={v.vaccLogId}>
                        <td style={{ fontFamily: 'monospace' }}>{v.vaccLogId}</td>
                        <td>{v.administeredDateKey}</td>
                        <td>{v.flockName} ({v.flockCode})</td>
                        <td>{v.medicineName} ({v.medicineCode})</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>
                          {formatDec(v.doseQuantity)} {v.unit}
                        </td>
                        <td>{v.stockBatchLotId || 'Pending Integration'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                No approved vaccination or medicine administrations recorded in this period.
              </div>
            )}
          </section>

          {/* Section D: Egg Production and Grading */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">D. Egg Production and Grading</h2>

            <div className="breeder-report-kpi-grid">
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Total Eggs Collected / Graded</div>
                <div className="breeder-report-kpi-val">{formatInt(eggProd.totalEggsCollected || 0)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Hatching Eggs</div>
                <div className="breeder-report-kpi-val" style={{ color: '#047857' }}>
                  {formatInt(eggProd.hatchingEggs || 0)}
                  {eggProd.hatchingPct !== null && eggProd.hatchingPct !== undefined ? ` (${eggProd.hatchingPct}%)` : ''}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Commercial / Table Eggs</div>
                <div className="breeder-report-kpi-val" style={{ color: '#1d4ed8' }}>
                  {formatInt(eggProd.commercialTableEggs || 0)}
                  {eggProd.commercialPct !== null && eggProd.commercialPct !== undefined ? ` (${eggProd.commercialPct}%)` : ''}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Cracked Eggs</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b45309' }}>
                  {formatInt(eggProd.crackedEggs || 0)}
                </div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Waste Eggs</div>
                <div className="breeder-report-kpi-val" style={{ color: '#dc2626' }}>
                  {formatInt(eggProd.wasteEggs || 0)}
                </div>
              </div>
            </div>
          </section>

          {/* Section E: Hatching Egg Dispatch */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">E. Hatching Egg Dispatch</h2>

            <div className="breeder-report-kpi-grid">
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Total Eggs Dispatched</div>
                <div className="breeder-report-kpi-val" style={{ color: '#1d4ed8' }}>{formatInt(dispatchSec.totalDispatched || 0)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Quantity Received</div>
                <div className="breeder-report-kpi-val" style={{ color: '#047857' }}>{formatInt(dispatchSec.totalReceived || 0)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Breakage Count</div>
                <div className="breeder-report-kpi-val" style={{ color: '#b45309' }}>{formatInt(dispatchSec.totalBreakage || 0)}</div>
              </div>
              <div className="breeder-report-kpi">
                <div className="breeder-report-kpi-label">Pending Reconciliation</div>
                <div className="breeder-report-kpi-val">{formatInt(dispatchSec.pendingReconciliation || 0)}</div>
              </div>
            </div>

            {(dispatchSec.destinationWiseDispatch || []).length > 0 ? (
              <div style={{ overflowX: 'auto', marginTop: '0.85rem' }}>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Destination Hatchery / Branch</th>
                      <th style={{ textAlign: 'right' }}>Dispatches</th>
                      <th style={{ textAlign: 'right' }}>Dispatched</th>
                      <th style={{ textAlign: 'right' }}>Received</th>
                      <th style={{ textAlign: 'right' }}>Breakage Count</th>
                      <th style={{ textAlign: 'right' }}>Pending Reconciliation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dispatchSec.destinationWiseDispatch || []).map((row, idx) => (
                      <tr key={`${row.branchCode}-${idx}`}>
                        <td style={{ fontWeight: 600 }}>
                          {row.branchName} ({row.branchCode})
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.dispatchCount)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{formatInt(row.quantityDispatched)}</td>
                        <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(row.quantityReceived)}</td>
                        <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(row.breakageCount)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(row.pendingReconciliation)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.6rem' }}>
                No approved hatching egg dispatches recorded in this period.
              </div>
            )}
          </section>

          {/* Section F: Closing Stock / Balance */}
          <section className="card breeder-report-section" style={{ padding: '1rem 1.2rem' }}>
            <h2 className="breeder-report-section-title">F. Closing Stock / Balance</h2>

            {(closingSec.closingBirdsByStageAndFlock || []).length > 0 ? (
              <div style={{ overflowX: 'auto', marginBottom: '0.85rem' }}>
                <table className="data-table breeder-report-table">
                  <thead>
                    <tr>
                      <th>Flock Code</th>
                      <th>Flock Name</th>
                      <th>Shed</th>
                      <th>Bird Stage</th>
                      <th style={{ textAlign: 'right' }}>Closing Female</th>
                      <th style={{ textAlign: 'right' }}>Closing Male</th>
                      <th style={{ textAlign: 'right' }}>Total Closing Birds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(closingSec.closingBirdsByStageAndFlock || []).map((row) => (
                      <tr key={row.flockId}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{row.flockCode}</td>
                        <td>{row.flockName}</td>
                        <td>{row.shedCode || '-'}</td>
                        <td style={{ fontWeight: 600 }}>{row.birdStage}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.closingFemale)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.closingMale)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#065f46' }}>{formatInt(row.closingTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '0.75rem' }}>
                No active flocks matched for the selected period/filters.
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '0.85rem',
                fontSize: '0.83rem',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: 8,
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                  Egg Stock Balance
                </div>
                <div style={{ color: '#475569' }}>
                  Closing Balance: <strong>Unavailable</strong> (Graded Hatching Eggs in Period:{' '}
                  {formatInt(closingSec.eggBalance?.periodGradedHatchingEggs || 0)}; Dispatched:{' '}
                  {formatInt(closingSec.eggBalance?.periodDispatchedEggs || 0)})
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 4 }}>
                  {closingSec.eggBalance?.reason}
                </div>
              </div>

              <div
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: 8,
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                  Feed &amp; Medicine Stock Balance
                </div>
                <div style={{ color: '#475569' }}>
                  Closing Balance: <strong>Unavailable</strong>
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 4 }}>
                  {closingSec.feedAndMedicineStockBalance?.reason}
                </div>
              </div>
            </div>
          </section>
          </div>

          {/* Dedicated Formal A4 Table-Based Print Layout */}
          <div className="breeder-print-only">
            <div className="breeder-print-header">
              <div style={{ textAlign: 'center', borderBottom: '0.75pt solid #cbd5e1', paddingBottom: '5pt', marginBottom: '5pt' }}>
                <div style={{ fontSize: '12.5pt', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {selectedCompany?.name || header?.companyName}
                </div>
                <div style={{ fontSize: '10pt', fontWeight: 700, color: '#1e3a8a', marginTop: '1.5pt' }}>
                  {header?.unitName || 'JAMANI BREEDER UNIT'}
                </div>
                <div style={{ fontSize: '10pt', fontWeight: 700, marginTop: '2pt', letterSpacing: '0.04em' }}>
                  {header?.reportTitle || 'BREEDER DAILY / PERIODIC REPORT'}
                </div>
              </div>
              <table className="breeder-print-table" style={{ marginBottom: 0 }}>
                <tbody>
                  <tr>
                    <td style={{ width: '50%' }}>
                      <strong>Report Date / Period:</strong> {header?.period?.label || '-'}
                    </td>
                    <td style={{ width: '50%' }}>
                      <strong>Branch Scope:</strong> {selectedBranch ? `${selectedBranch.name} (${selectedBranch.code || ''})` : 'Consolidated (All Assigned Branches)'}
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Filters Applied:</strong>{' '}
                      Shed: {shedId ? (sheds.find((s) => s._id === shedId)?.shedCode || shedId) : 'All'} | Flock:{' '}
                      {flockId ? (flocks.find((f) => f._id === flockId)?.flockCode || flockId) : 'All'}
                    </td>
                    <td>
                      <strong>Generated At:</strong> {formatTimestamp(header?.generatedAt)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 1. Bird Stock Summary */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">1. Bird Stock Summary</h2>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th style={{ width: '36%' }}>Stock Parameter</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Count</th>
                    <th style={{ width: '36%' }}>Stage / Culling Parameter</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Count</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Opening Birds</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.openingBirds)}</td>
                    <td>Brooding Closing Count</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.broodingBirdCount)}</td>
                  </tr>
                  <tr>
                    <td>Additions</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.additions)}</td>
                    <td>Growing Closing Count</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.growingBirdCount)}</td>
                  </tr>
                  <tr>
                    <td>Mortality</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.mortality)}</td>
                    <td>Layering Closing Count</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.layeringBirdCount)}</td>
                  </tr>
                  <tr>
                    <td>Total Culling (Sold / Dead-Disposal / Other)</td>
                    <td style={{ textAlign: 'right' }}>
                      {formatInt(stock.culling)} (
                      {formatInt(stock.cullingDispositionTotals?.Sold || 0)} /{' '}
                      {formatInt(stock.cullingDispositionTotals?.Dead || 0)} /{' '}
                      {formatInt((stock.cullingDispositionTotals?.Other || 0) + (stock.cullingDispositionTotals?.Unspecified || 0))})
                    </td>
                    <td>Legacy Sales / Transfers Out</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.salesTransfers)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="breeder-print-total-row">
                    <td>Closing Bird Balance (Total Active)</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.closingBirdBalance)}</td>
                    <td>Reconciled Formula</td>
                    <td style={{ textAlign: 'right' }}>Open + Add - Mort - Cull</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 2. Stage-wise Bird Performance */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">2. Stage-Wise Bird Performance</h2>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Bird Stage</th>
                    <th style={{ textAlign: 'right' }}>Flocks</th>
                    <th style={{ textAlign: 'right' }}>Opening</th>
                    <th style={{ textAlign: 'right' }}>Additions</th>
                    <th style={{ textAlign: 'right' }}>Mortality</th>
                    <th style={{ textAlign: 'right' }}>Culling (F / M)</th>
                    <th style={{ textAlign: 'right' }}>Total Culling</th>
                    <th style={{ textAlign: 'right' }}>Closing Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {(stock.stageWiseBreakdown || []).map((row) => (
                    <tr key={row.stage}>
                      <td style={{ fontWeight: 700 }}>{row.stage}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.flockCount)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.opening)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.additions)}</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.mortality)}</td>
                      <td style={{ textAlign: 'right' }}>
                        {formatInt(row.cullingFemale || 0)} / {formatInt(row.cullingMale || 0)}
                      </td>
                      <td style={{ textAlign: 'right' }}>{formatInt(row.culling)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(row.closing)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="breeder-print-total-row">
                    <td>Total Across All Stages</td>
                    <td style={{ textAlign: 'right' }}>
                      {formatInt((stock.stageWiseBreakdown || []).reduce((s, r) => s + Number(r.flockCount || 0), 0))}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.openingBirds)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.additions)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.mortality)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {formatInt((stock.stageWiseBreakdown || []).reduce((s, r) => s + Number(r.cullingFemale || 0), 0))} /{' '}
                      {formatInt((stock.stageWiseBreakdown || []).reduce((s, r) => s + Number(r.cullingMale || 0), 0))}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.culling)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(stock.closingBirdBalance)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 3. Weight and Performance */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">3. Weight and Performance</h2>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th style={{ width: '36%' }}>Performance / Weight Metric</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Value</th>
                    <th style={{ width: '36%' }}>Metric</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Average Bird Weight (Overall)</td>
                    <td style={{ textAlign: 'right' }}>
                      {perf.averageBirdWeightGrams !== null && perf.averageBirdWeightGrams !== undefined
                        ? formatDec(perf.averageBirdWeightGrams, ' g')
                        : 'Unavailable'}
                    </td>
                    <td>Hen-Day Production (HDP %)</td>
                    <td style={{ textAlign: 'right' }}>
                      {perf.hdpPct !== null && perf.hdpPct !== undefined ? formatDec(perf.hdpPct, '%') : 'Unavailable'}
                    </td>
                  </tr>
                  <tr>
                    <td>Average Female / Male Weight</td>
                    <td style={{ textAlign: 'right' }}>
                      {perf.weightAvailable
                        ? `${formatDec(perf.avgFemaleWeightGrams, ' g')} / ${formatDec(perf.avgMaleWeightGrams, ' g')}`
                        : 'Unavailable'}
                    </td>
                    <td>Mortality % / Culling %</td>
                    <td style={{ textAlign: 'right' }}>
                      {`${perf.mortalityPct !== null && perf.mortalityPct !== undefined ? formatDec(perf.mortalityPct, '%') : 'Unavailable'} / ${
                        perf.cullingPct !== null && perf.cullingPct !== undefined ? formatDec(perf.cullingPct, '%') : 'Unavailable'
                      }`}
                    </td>
                  </tr>
                </tbody>
              </table>

              {Array.isArray(perf.weightDetails) && perf.weightDetails.length > 0 && (
                <>
                  <div className="breeder-print-subheading">Recorded Bird Weight Measurements</div>
                  <table className="breeder-print-table">
                    <thead>
                      <tr>
                        <th>Log #</th>
                        <th>Date</th>
                        <th>Shed</th>
                        <th>Flock</th>
                        <th>Stage</th>
                        <th style={{ textAlign: 'right' }}>Female Avg (g)</th>
                        <th style={{ textAlign: 'right' }}>Male Avg (g)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perf.weightDetails.map((w, idx) => (
                        <tr key={`prt-w-${w.logNumber}-${idx}`}>
                          <td>{w.logNumber}</td>
                          <td>{w.logDateKey}</td>
                          <td>{w.shedCode || '-'}</td>
                          <td>{w.flockCode || '-'}</td>
                          <td>{w.birdStage}</td>
                          <td style={{ textAlign: 'right' }}>{formatDec(w.avgFemaleWeightGrams, ' g')}</td>
                          <td style={{ textAlign: 'right' }}>{formatDec(w.avgMaleWeightGrams, ' g')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>

            {/* 4. Feed and Medicine Details */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">4. Feed and Medicine Details</h2>
              <div className="breeder-print-subheading">Feed Consumption by Item ({formatInt(feedMed.feedEntryCount || 0)} Approved Entries)</div>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Feed Item Code</th>
                    <th>Feed Item Name</th>
                    <th style={{ textAlign: 'right' }}>Entries</th>
                    <th style={{ textAlign: 'right' }}>Total Consumed</th>
                    <th>Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {(feedMed.feedByItem || []).length > 0 ? (
                    (feedMed.feedByItem || []).map((item, idx) => (
                      <tr key={`prt-feed-${item.feedItemCode}-${idx}`}>
                        <td>{item.feedItemCode}</td>
                        <td>{item.feedItemName}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(item.entryCount)}</td>
                        <td style={{ textAlign: 'right' }}>{formatDec(item.totalQuantity)}</td>
                        <td>{item.unit}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: '#475569' }}>
                        No approved feed consumption recorded in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
                {(feedMed.totalsByUnit || []).length > 0 && (
                  <tfoot>
                    <tr className="breeder-print-total-row">
                      <td colSpan={2}>Total Feed Consumed</td>
                      <td style={{ textAlign: 'right' }}>{formatInt(feedMed.feedEntryCount || 0)}</td>
                      <td colSpan={2} style={{ textAlign: 'right' }}>
                        {(feedMed.totalsByUnit || []).map((u) => `${formatDec(u.totalQuantity)} ${u.unit}`).join(' | ')}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>

              <div className="breeder-print-subheading">
                Vaccination &amp; Medicine Administrations ({formatInt(feedMed.vaccinationCount || 0)} Approved Entries)
              </div>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Vacc Log ID</th>
                    <th>Date</th>
                    <th>Flock</th>
                    <th>Medicine / Vaccine</th>
                    <th style={{ textAlign: 'right' }}>Dose Quantity</th>
                    <th>Stock Lot Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {(feedMed.vaccinationDetails || []).length > 0 ? (
                    (feedMed.vaccinationDetails || []).map((v) => (
                      <tr key={`prt-vacc-${v.vaccLogId}`}>
                        <td>{v.vaccLogId}</td>
                        <td>{v.administeredDateKey}</td>
                        <td>
                          {v.flockName} ({v.flockCode})
                        </td>
                        <td>
                          {v.medicineName} ({v.medicineCode})
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {formatDec(v.doseQuantity)} {v.unit}
                        </td>
                        <td>{v.stockBatchLotId || 'Pending Integration'}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#475569' }}>
                        No approved vaccination or medicine administrations recorded in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* 5. Egg Production and Grading */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">5. Egg Production and Grading</h2>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Egg Category</th>
                    <th style={{ textAlign: 'right' }}>Quantity (Eggs)</th>
                    <th style={{ textAlign: 'right' }}>Share (%)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Hatching Eggs</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(eggProd.hatchingEggs || 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {eggProd.hatchingPct !== null && eggProd.hatchingPct !== undefined ? `${eggProd.hatchingPct}%` : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td>Commercial / Table Eggs</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(eggProd.commercialTableEggs || 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {eggProd.commercialPct !== null && eggProd.commercialPct !== undefined ? `${eggProd.commercialPct}%` : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td>Cracked Eggs</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(eggProd.crackedEggs || 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {eggProd.crackedPct !== null && eggProd.crackedPct !== undefined ? `${eggProd.crackedPct}%` : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td>Waste Eggs</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(eggProd.wasteEggs || 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {eggProd.wastePct !== null && eggProd.wastePct !== undefined ? `${eggProd.wastePct}%` : '-'}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="breeder-print-total-row">
                    <td>Total Eggs Collected / Graded ({formatInt(eggProd.gradingCount || 0)} Approved Entries)</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(eggProd.totalEggsCollected || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{eggProd.totalEggsCollected > 0 ? '100%' : '-'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 6. Hatching Egg Dispatch */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">6. Hatching Egg Dispatch</h2>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Destination Hatchery / Branch</th>
                    <th style={{ textAlign: 'right' }}>Dispatches</th>
                    <th style={{ textAlign: 'right' }}>Quantity Dispatched</th>
                    <th style={{ textAlign: 'right' }}>Quantity Received</th>
                    <th style={{ textAlign: 'right' }}>Breakage Count</th>
                    <th style={{ textAlign: 'right' }}>Pending Reconciliation</th>
                  </tr>
                </thead>
                <tbody>
                  {(dispatchSec.destinationWiseDispatch || []).length > 0 ? (
                    (dispatchSec.destinationWiseDispatch || []).map((row, idx) => (
                      <tr key={`prt-dsp-${row.branchCode}-${idx}`}>
                        <td>
                          {row.branchName} ({row.branchCode})
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.dispatchCount)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.quantityDispatched)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.quantityReceived)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.breakageCount)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.pendingReconciliation)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#475569' }}>
                        No approved hatching egg dispatches recorded in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="breeder-print-total-row">
                    <td>Total Hatching Egg Dispatches</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(dispatchSec.dispatchCount || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(dispatchSec.totalDispatched || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(dispatchSec.totalReceived || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(dispatchSec.totalBreakage || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(dispatchSec.pendingReconciliation || 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 7. Closing Balances */}
            <div className="breeder-print-section">
              <h2 className="breeder-print-section-heading">7. Closing Balances</h2>
              <div className="breeder-print-subheading">Flock &amp; Stage-Wise Closing Live Bird Balance</div>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th>Flock Code</th>
                    <th>Flock Name</th>
                    <th>Shed</th>
                    <th>Bird Stage</th>
                    <th style={{ textAlign: 'right' }}>Closing Female</th>
                    <th style={{ textAlign: 'right' }}>Closing Male</th>
                    <th style={{ textAlign: 'right' }}>Total Closing Birds</th>
                  </tr>
                </thead>
                <tbody>
                  {(closingSec.closingBirdsByStageAndFlock || []).length > 0 ? (
                    (closingSec.closingBirdsByStageAndFlock || []).map((row) => (
                      <tr key={`prt-cls-${row.flockId}`}>
                        <td>{row.flockCode}</td>
                        <td>{row.flockName}</td>
                        <td>{row.shedCode || '-'}</td>
                        <td>{row.birdStage}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.closingFemale)}</td>
                        <td style={{ textAlign: 'right' }}>{formatInt(row.closingMale)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(row.closingTotal)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: '#475569' }}>
                        No active flocks matched for the selected period/filters.
                      </td>
                    </tr>
                  )}
                </tbody>
                {(closingSec.closingBirdsByStageAndFlock || []).length > 0 && (
                  <tfoot>
                    <tr className="breeder-print-total-row">
                      <td colSpan={4}>Total Closing Birds</td>
                      <td style={{ textAlign: 'right' }}>
                        {formatInt((closingSec.closingBirdsByStageAndFlock || []).reduce((s, r) => s + Number(r.closingFemale || 0), 0))}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {formatInt((closingSec.closingBirdsByStageAndFlock || []).reduce((s, r) => s + Number(r.closingMale || 0), 0))}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {formatInt((closingSec.closingBirdsByStageAndFlock || []).reduce((s, r) => s + Number(r.closingTotal || 0), 0))}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>

              <div className="breeder-print-subheading">Inventory Closing Balances (Eggs, Feed &amp; Medicine)</div>
              <table className="breeder-print-table">
                <thead>
                  <tr>
                    <th style={{ width: '28%' }}>Stock Category</th>
                    <th style={{ width: '24%' }}>Closing Balance Status</th>
                    <th style={{ width: '48%' }}>Operational Notes</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ fontWeight: 700 }}>Egg Stock Balance</td>
                    <td>Unavailable (Pending Inventory)</td>
                    <td>
                      Period Graded Hatching Eggs: {formatInt(closingSec.eggBalance?.periodGradedHatchingEggs || 0)}; Period Dispatched:{' '}
                      {formatInt(closingSec.eggBalance?.periodDispatchedEggs || 0)}. {closingSec.eggBalance?.reason}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 700 }}>Feed &amp; Medicine Stock Balance</td>
                    <td>Unavailable (Pending Inventory)</td>
                    <td>{closingSec.feedAndMedicineStockBalance?.reason}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
