import React from 'react';

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

function formatPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0%';
  return `${Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
}

function formatTimestamp(isoStr) {
  if (!isoStr) return new Date().toLocaleString('en-IN');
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

const REPORT_TITLES = {
  batch_summary: 'HATCHERY BATCH LIFECYCLE SUMMARY REPORT',
  egg_inward: 'HATCHERY EGG INWARD REPORT',
  grading_fumigation: 'HATCHERY EGG GRADING & FUMIGATION REPORT',
  incubation: 'HATCHERY INCUBATION & ENVIRONMENT MONITORING REPORT',
  candling: 'HATCHERY CANDLING & FERTILITY AUDIT REPORT',
  hatcher_transfer: 'HATCHERY HATCHER TRANSFER REPORT',
  chick_production: 'HATCHERY CHICK PULLOUT & PRODUCTION REPORT',
  vaccination_packing: 'HATCHERY VACCINATION & DOC PACKING REPORT',
  doc_dispatch: 'HATCHERY DOC DISPATCH REPORT',
};

export default function HatcheryReportPrintLayout({
  companyName,
  branchLabel,
  activeReport,
  filters,
  filterLabels,
  reportData,
}) {
  const r = reportData?.reports || {};
  const generatedAt = formatTimestamp(reportData?.generatedAt);
  const dateRangeLabel =
    filters.fromDate || filters.toDate
      ? `${filters.fromDate || 'Start'} to ${filters.toDate || 'Present'}`
      : 'All Dates';

  return (
    <div className="hatchery-print-only" aria-hidden="true">
      {/* Formal MPWPCL / Company A4 Header */}
      <div className="hatchery-print-header">
        <div
          style={{
            textAlign: 'center',
            borderBottom: '0.75pt solid #cbd5e1',
            paddingBottom: '5pt',
            marginBottom: '5pt',
          }}
        >
          <div
            style={{
              fontSize: '12pt',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            {companyName || 'MPWPCL FIDS ERP'}
          </div>
          <div style={{ fontSize: '9.5pt', fontWeight: 700, color: '#1e3a8a', marginTop: '1.5pt' }}>
            Hatchery Branch: {branchLabel}
          </div>
          <div style={{ fontSize: '9.5pt', fontWeight: 700, marginTop: '2pt', letterSpacing: '0.04em' }}>
            {REPORT_TITLES[activeReport] || 'HATCHERY OPERATIONAL REPORT'}
          </div>
        </div>

        <table className="hatchery-print-table" style={{ marginBottom: 0 }}>
          <tbody>
            <tr>
              <td style={{ width: '34%' }}>
                <strong>Date Range:</strong> {dateRangeLabel}
              </td>
              <td style={{ width: '33%' }}>
                <strong>Batch Filter:</strong> {filterLabels.batch || 'All Batches'}
              </td>
              <td style={{ width: '33%' }}>
                <strong>Generated At:</strong> {generatedAt}
              </td>
            </tr>
            <tr>
              <td>
                <strong>Lifecycle Stage:</strong> {filters.lifecycleStatus || 'All Stages'}
              </td>
              <td>
                <strong>Dispatch Status:</strong> {filters.dispatchStatus || 'All'}
              </td>
              <td>
                <strong>Search Query:</strong> {filters.search || 'None'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 1. Batch Summary Report */}
      {activeReport === 'batch_summary' && (
        <div>
          <h2 className="hatchery-print-section-title">Batch-Wise Lifecycle Summary (Stages 1–9)</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Batch #</th>
                <th>Branch</th>
                <th>Set Date</th>
                <th style={{ textAlign: 'right' }}>Eggs Set</th>
                <th style={{ textAlign: 'right' }}>Loaded</th>
                <th style={{ textAlign: 'right' }}>Fertile</th>
                <th style={{ textAlign: 'right' }}>Fert %</th>
                <th style={{ textAlign: 'right' }}>Transfer</th>
                <th style={{ textAlign: 'right' }}>Hatched</th>
                <th style={{ textAlign: 'right' }}>Hatch %</th>
                <th style={{ textAlign: 'right' }}>Grade-A</th>
                <th style={{ textAlign: 'right' }}>Packed</th>
                <th style={{ textAlign: 'right' }}>Dispatched</th>
                <th style={{ textAlign: 'right' }}>Remaining</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(r.batchSummary?.rows || []).length === 0 ? (
                <tr>
                  <td colSpan={15} style={{ textAlign: 'center' }}>
                    No batch records match selected filters.
                  </td>
                </tr>
              ) : (
                r.batchSummary.rows.map((b) => (
                  <tr key={b._id}>
                    <td style={{ fontWeight: 700 }}>{b.batchNumber}</td>
                    <td>{b.branch?.name || '—'}</td>
                    <td>{b.settingDateKey}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.totalEggsSet)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.eggsLoadedInSetter)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.fertileEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatPct(b.fertilityPct)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.eggsTransferredToHatcher)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.totalChicksHatched)}</td>
                    <td style={{ textAlign: 'right' }}>{formatPct(b.hatchabilityPct)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(b.gradeASaleableDOCs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(b.totalChicksPacked)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(b.totalDocsDispatched)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(b.remainingPackedDocs)}</td>
                    <td>{b.lifecycleStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={3}>Total ({formatInt(r.batchSummary?.summary?.count)} Batches)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalEggsSet)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.eggsLoadedInSetter)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.fertileEggs)}</td>
                <td style={{ textAlign: 'right' }}>
                  {r.batchSummary?.summary?.totalCandledEggs > 0
                    ? formatPct((r.batchSummary.summary.fertileEggs / r.batchSummary.summary.totalCandledEggs) * 100)
                    : '—'}
                </td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.eggsTransferredToHatcher)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalChicksHatched)}</td>
                <td style={{ textAlign: 'right' }}>
                  {r.batchSummary?.summary?.eggsTransferredToHatcher > 0
                    ? formatPct((r.batchSummary.summary.totalChicksHatched / r.batchSummary.summary.eggsTransferredToHatcher) * 100)
                    : '—'}
                </td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.gradeASaleableDOCs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalChicksPacked)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.totalDocsDispatched)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.batchSummary?.summary?.remainingPackedDocs)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 2. Egg Inward Report */}
      {activeReport === 'egg_inward' && (
        <div>
          <h2 className="hatchery-print-section-title">Egg Inward Register</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Inward #</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Source / Supplier</th>
                <th>Vehicle #</th>
                <th style={{ textAlign: 'right' }}>Received</th>
                <th style={{ textAlign: 'right' }}>Transit Broken</th>
                <th style={{ textAlign: 'right' }}>Other Rejected</th>
                <th style={{ textAlign: 'right' }}>Accepted Eggs</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(r.eggInward?.rows || []).length === 0 ? (
                <tr><td colSpan={10} style={{ textAlign: 'center' }}>No inward records match selected filters.</td></tr>
              ) : (
                r.eggInward.rows.map((x) => (
                  <tr key={x._id}>
                    <td style={{ fontWeight: 700 }}>{x.inwardNumber}</td>
                    <td>{x.inwardDateKey}</td>
                    <td>{x.branch?.name || '—'}</td>
                    <td>{x.sourceName || '—'}</td>
                    <td>{x.vehicleNumber || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(x.eggsReceived)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(x.transitBrokenEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(x.otherRejectedEggs)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(x.acceptedEggs)}</td>
                    <td>{x.status}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={5}>Total ({formatInt(r.eggInward?.summary?.count)} Entries, excl. rejected lots)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.eggInward?.summary?.eggsReceived)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.eggInward?.summary?.transitBrokenEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.eggInward?.summary?.otherRejectedEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.eggInward?.summary?.acceptedEggs)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 3. Grading & Fumigation Report */}
      {activeReport === 'grading_fumigation' && (
        <div>
          <h2 className="hatchery-print-section-title">Egg Grading Register</h2>
          <table className="hatchery-print-table">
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
                <th style={{ textAlign: 'right' }}>Other Rej</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(r.gradingFumigation?.gradings || []).length === 0 ? (
                <tr><td colSpan={11} style={{ textAlign: 'center' }}>No grading records match selected filters.</td></tr>
              ) : (
                r.gradingFumigation.gradings.map((g) => (
                  <tr key={g._id}>
                    <td style={{ fontWeight: 700 }}>{g.gradingNumber}</td>
                    <td>{g.gradingDateKey}</td>
                    <td>{g.branch?.name || '—'}</td>
                    <td>{g.eggInward?.inwardNumber || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(g.totalEggsProcessed)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(g.settableEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(g.crackedEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(g.dirtyEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(g.misshapenEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(g.otherRejectedEggs)}</td>
                    <td>{g.status}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={4}>Total ({formatInt(r.gradingFumigation?.summary?.count)} Grading Lots)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.totalEggsProcessed)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.settableEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.crackedEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.dirtyEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.misshapenEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.gradingFumigation?.summary?.otherRejectedEggs)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>

          <h2 className="hatchery-print-section-title">Fumigation Records</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Fumigation #</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Linked Ref</th>
                <th>Chemical (Temp. Master)</th>
                <th style={{ textAlign: 'right' }}>Quantity</th>
                <th>Time Window</th>
              </tr>
            </thead>
            <tbody>
              {(r.gradingFumigation?.fumigations || []).length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center' }}>No fumigation logs match selected filters.</td></tr>
              ) : (
                r.gradingFumigation.fumigations.map((f) => (
                  <tr key={f._id}>
                    <td style={{ fontWeight: 700 }}>{f.fumigationNumber}</td>
                    <td>{f.fumigationDateKey}</td>
                    <td>{f.branch?.name || '—'}</td>
                    <td>{f.eggGrading?.gradingNumber || f.eggInward?.inwardNumber || '—'}</td>
                    <td>{f.chemicalItem?.name || f.chemicalNameSnapshot || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{f.quantity} {f.unit}</td>
                    <td>{f.startTime} – {f.endTime}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. Incubation & Monitoring Report */}
      {activeReport === 'incubation' && (
        <div>
          <h2 className="hatchery-print-section-title">Setter Loading Summary</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Loading #</th>
                <th>Date / Time</th>
                <th>Branch</th>
                <th>Batch #</th>
                <th>Setter Machine</th>
                <th style={{ textAlign: 'right' }}>Trays</th>
                <th style={{ textAlign: 'right' }}>Eggs Loaded</th>
              </tr>
            </thead>
            <tbody>
              {(r.incubation?.setterLoadings || []).length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center' }}>No setter loadings match selected filters.</td></tr>
              ) : (
                r.incubation.setterLoadings.map((l) => (
                  <tr key={l._id}>
                    <td style={{ fontWeight: 700 }}>{l.loadingNumber}</td>
                    <td>{l.loadingDateKey} {l.loadingTime}</td>
                    <td>{l.branch?.name || '—'}</td>
                    <td>{l.batch?.batchNumber || '—'}</td>
                    <td>{l.setterMachine ? `${l.setterMachine.machineName} (${l.setterMachine.machineCode})` : '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(l.traysLoaded)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(l.eggsLoaded)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={5}>Total ({formatInt(r.incubation?.summary?.loadingCount)} Loadings)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.incubation?.summary?.totalTraysLoaded)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.incubation?.summary?.totalEggsLoaded)}</td>
              </tr>
            </tfoot>
          </table>

          <h2 className="hatchery-print-section-title">Machine Environment Monitoring Logs</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Log #</th>
                <th>Date / Time</th>
                <th>Branch</th>
                <th>Batch #</th>
                <th>Machine (Phase)</th>
                <th style={{ textAlign: 'right' }}>Dry Temp</th>
                <th style={{ textAlign: 'right' }}>Humidity %</th>
                <th>Turning</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(r.incubation?.environmentLogs || []).length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center' }}>No environment logs match selected filters.</td></tr>
              ) : (
                r.incubation.environmentLogs.map((e) => (
                  <tr key={e._id}>
                    <td style={{ fontWeight: 700 }}>{e.logNumber}</td>
                    <td>{e.logDateKey} {e.logTime}</td>
                    <td>{e.branch?.name || '—'}</td>
                    <td>{e.batch?.batchNumber || '—'}</td>
                    <td>{e.machine ? `${e.machine.machineCode} (${e.machinePhase})` : '—'}</td>
                    <td style={{ textAlign: 'right' }}>{e.dryBulbTemp}°{e.tempUnit}</td>
                    <td style={{ textAlign: 'right' }}>{e.humidityPct}%</td>
                    <td>{e.turningStatus}</td>
                    <td>{e.deviations?.hasDeviation ? 'Deviation' : 'Normal'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Candling Report */}
      {activeReport === 'candling' && (
        <div>
          <h2 className="hatchery-print-section-title">Candling &amp; Fertility Audit Register</h2>
          <table className="hatchery-print-table">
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
                <th style={{ textAlign: 'right' }}>Rotten / Exploded</th>
                <th style={{ textAlign: 'right' }}>Fertility %</th>
              </tr>
            </thead>
            <tbody>
              {(r.candling?.rows || []).length === 0 ? (
                <tr><td colSpan={10} style={{ textAlign: 'center' }}>No candling audits match selected filters.</td></tr>
              ) : (
                r.candling.rows.map((c) => (
                  <tr key={c._id}>
                    <td style={{ fontWeight: 700 }}>{c.auditNumber}</td>
                    <td>{c.candlingDateKey}</td>
                    <td>{c.branch?.name || '—'}</td>
                    <td>{c.batch?.batchNumber || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(c.eggsInspected)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(c.fertileEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(c.infertileClearEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(c.earlyDeadEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(c.rottenExplodedEggs)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatPct(c.fertilityPct)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={4}>Total ({formatInt(r.candling?.summary?.count)} Audits)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.eggsInspected)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.fertileEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.infertileClearEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.earlyDeadEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.candling?.summary?.rottenExplodedEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatPct(r.candling?.summary?.fertilityPct)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 6. Hatcher Transfer Report */}
      {activeReport === 'hatcher_transfer' && (
        <div>
          <h2 className="hatchery-print-section-title">Hatcher Transfer Register</h2>
          <table className="hatchery-print-table">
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
              {(r.hatcherTransfer?.rows || []).length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center' }}>No hatcher transfers match selected filters.</td></tr>
              ) : (
                r.hatcherTransfer.rows.map((t) => (
                  <tr key={t._id}>
                    <td style={{ fontWeight: 700 }}>{t.transferNumber}</td>
                    <td>{t.transferDateKey} {t.transferTime}</td>
                    <td>{t.branch?.name || '—'}</td>
                    <td>{t.batch?.batchNumber || '—'}</td>
                    <td>{t.sourceSetterMachine?.machineCode || '—'}</td>
                    <td>{t.targetHatcherMachine?.machineCode || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(t.basketsUsed)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(t.eggsTransferred)}</td>
                    <td>{t.batch?.lifecycleStatus || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={6}>Total ({formatInt(r.hatcherTransfer?.summary?.count)} Transfers)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.hatcherTransfer?.summary?.basketsUsed)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.hatcherTransfer?.summary?.eggsTransferred)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 7. Chick Production Report */}
      {activeReport === 'chick_production' && (
        <div>
          <h2 className="hatchery-print-section-title">Chick Pullout &amp; Grading Production Register</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Pullout #</th>
                <th>Date / Time</th>
                <th>Branch</th>
                <th>Batch #</th>
                <th style={{ textAlign: 'right' }}>Eggs Transferred</th>
                <th style={{ textAlign: 'right' }}>Total Hatched</th>
                <th style={{ textAlign: 'right' }}>Grade-A DOC</th>
                <th style={{ textAlign: 'right' }}>Weak</th>
                <th style={{ textAlign: 'right' }}>Deformed</th>
                <th style={{ textAlign: 'right' }}>Unhatched</th>
                <th style={{ textAlign: 'right' }}>Waste</th>
                <th style={{ textAlign: 'right' }}>Hatch %</th>
              </tr>
            </thead>
            <tbody>
              {(r.chickProduction?.rows || []).length === 0 ? (
                <tr><td colSpan={12} style={{ textAlign: 'center' }}>No chick pullout records match selected filters.</td></tr>
              ) : (
                r.chickProduction.rows.map((p) => (
                  <tr key={p._id}>
                    <td style={{ fontWeight: 700 }}>{p.pulloutNumber}</td>
                    <td>{p.pulloutDateKey} {p.pulloutTime}</td>
                    <td>{p.branch?.name || '—'}</td>
                    <td>{p.batch?.batchNumber || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(p.eggsTransferredToHatcher)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(p.totalChicksHathed)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(p.gradeASaleableDOCs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(p.weakChicks)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(p.deformedChicks)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(p.unhatchedEggs)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(p.rottenOrOtherWaste)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatPct(p.hatchabilityPct)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={4}>Total ({formatInt(r.chickProduction?.summary?.count)} Pullout Lots)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.eggsTransferredToHatcher)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.totalChicksHatched)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.gradeASaleableDOCs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.weakChicks)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.deformedChicks)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.unhatchedEggs)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.chickProduction?.summary?.rottenOrOtherWaste)}</td>
                <td style={{ textAlign: 'right' }}>{formatPct(r.chickProduction?.summary?.hatchabilityPct)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 8. Vaccination & Packing Report */}
      {activeReport === 'vaccination_packing' && (
        <div>
          <h2 className="hatchery-print-section-title">Vaccination &amp; DOC Packing Register</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Record #</th>
                <th>Date / Time</th>
                <th>Branch</th>
                <th>Batch #</th>
                <th>Vaccine</th>
                <th style={{ textAlign: 'right' }}>Vaccinated</th>
                <th>Packing Box</th>
                <th style={{ textAlign: 'right' }}>Boxes</th>
                <th style={{ textAlign: 'right' }}>Per Box</th>
                <th style={{ textAlign: 'right' }}>Buffer</th>
                <th style={{ textAlign: 'right' }}>Total Packed</th>
              </tr>
            </thead>
            <tbody>
              {(r.vaccinationPacking?.rows || []).length === 0 ? (
                <tr><td colSpan={11} style={{ textAlign: 'center' }}>No vaccination &amp; packing records match selected filters.</td></tr>
              ) : (
                r.vaccinationPacking.rows.map((v) => (
                  <tr key={v._id}>
                    <td style={{ fontWeight: 700 }}>{v.recordNumber}</td>
                    <td>{v.vaccinationDateKey} {v.vaccinationTime}</td>
                    <td>{v.branch?.name || '—'}</td>
                    <td>{v.batch?.batchNumber || '—'}</td>
                    <td>{v.vaccineItem?.name || v.vaccineNameSnapshot || '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(v.chicksVaccinated)}</td>
                    <td>{v.packingBoxItem?.name || v.packingBoxNameSnapshot || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(v.boxesPacked)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(v.chicksPerBox)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(v.extraBufferChicks)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(v.totalChicksPacked)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={5}>Total ({formatInt(r.vaccinationPacking?.summary?.count)} Batches)</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.chicksVaccinated)}</td>
                <td>—</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.boxesPacked)}</td>
                <td>—</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.extraBufferChicks)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.vaccinationPacking?.summary?.totalChicksPacked)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 9. DOC Dispatch Report */}
      {activeReport === 'doc_dispatch' && (
        <div>
          <h2 className="hatchery-print-section-title">DOC Dispatch Register</h2>
          <table className="hatchery-print-table">
            <thead>
              <tr>
                <th>Dispatch #</th>
                <th>Date / Time</th>
                <th>Branch</th>
                <th>Batch #</th>
                <th>Type</th>
                <th>Receiver / Customer</th>
                <th>Destination</th>
                <th>Vehicle / Challan</th>
                <th style={{ textAlign: 'right' }}>Dispatched</th>
                <th style={{ textAlign: 'right' }}>Remaining After</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(r.docDispatch?.rows || []).length === 0 ? (
                <tr><td colSpan={11} style={{ textAlign: 'center' }}>No DOC dispatch records match selected filters.</td></tr>
              ) : (
                r.docDispatch.rows.map((d) => (
                  <tr key={d._id}>
                    <td style={{ fontWeight: 700 }}>{d.dispatchNumber}</td>
                    <td>{d.dispatchDateKey} {d.dispatchTime}</td>
                    <td>{d.branch?.name || '—'}</td>
                    <td>{d.batch?.batchNumber || '—'}</td>
                    <td>{d.dispatchType === 'village_cooperative_indent' ? 'Village/Coop' : 'Commercial'}</td>
                    <td>{d.receiverName}</td>
                    <td>{d.destinationLocation || '—'}</td>
                    <td>{d.vehicleNumber || '—'}{d.deliveryChallanNumber ? ` / ${d.deliveryChallanNumber}` : ''}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(d.dispatchQuantity)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(d.remainingPackedAfterDispatch)}</td>
                    <td>{d.dispatchStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="hatchery-print-total-row">
                <td colSpan={8}>
                  Total ({formatInt(r.docDispatch?.summary?.count)} Dispatches • Packed Pool: {formatInt(r.docDispatch?.summary?.distinctPackedChicksInBatches)})
                </td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.docDispatch?.summary?.totalDispatchedQty)}</td>
                <td style={{ textAlign: 'right' }}>{formatInt(r.docDispatch?.summary?.remainingPackedQty)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="hatchery-print-footer">
        <span>Generated from MPWPCL FIDS ERP — Hatchery Operations Module</span>
        <span>Authorized Signatory / Hatchery Manager: ________________________</span>
      </div>
    </div>
  );
}
