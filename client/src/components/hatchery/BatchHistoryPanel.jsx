import React, { useMemo } from 'react';
import { History } from 'lucide-react';

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

function calcPct(numerator, denominator) {
  const num = Number(numerator || 0);
  const den = Number(denominator || 0);
  if (!den || den <= 0) return '0%';
  return `${Number(((num / den) * 100).toFixed(2))}%`;
}

function dedupeById(items = []) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item) continue;
    const key = item._id ? String(item._id) : null;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(item);
  }
  return out;
}

const STATUS_BADGE_MAP = {
  approved: { label: 'Approved', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  pending_approval: { label: 'Pending Approval', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  draft: { label: 'Draft', bg: '#f8fafc', color: '#475569', border: '#cbd5e1' },
  rejected: { label: 'Rejected', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  recorded: { label: 'Recorded', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  loaded: { label: 'Loaded', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  normal: { label: 'Normal', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  deviation: { label: 'Deviation', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  completed: { label: 'Completed', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  transferred: { label: 'Transferred', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  dispatched: { label: 'Dispatched', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  in_transit: { label: 'In Transit', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  delivered: { label: 'Delivered', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
};

function renderStatusBadge(rawStatus) {
  const key = String(rawStatus || '').trim().toLowerCase();
  const cfg = STATUS_BADGE_MAP[key] || {
    label: rawStatus || 'Completed',
    bg: '#f8fafc',
    color: '#334155',
    border: '#cbd5e1',
  };
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '0.14rem 0.5rem',
        borderRadius: '999px',
        fontSize: '0.71rem',
        fontWeight: 600,
        background: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {cfg.label}
    </span>
  );
}

export default function BatchHistoryPanel({
  inwardRecord,
  inwardRecords = [],
  batchDetail,
  gradings = [],
  fumigations = [],
}) {
  const batch = batchDetail?.batch;
  const recon = batchDetail?.reconciliation;

  const inwardsList = useMemo(() => {
    const raw = inwardRecords.length > 0 ? [...inwardRecords] : inwardRecord ? [inwardRecord] : [];
    for (const s of batch?.sources || []) {
      if (s.eggInward && typeof s.eggInward === 'object' && s.eggInward._id) {
        raw.push(s.eggInward);
      }
    }
    return dedupeById(raw);
  }, [inwardRecords, inwardRecord, batch]);

  const gradingsList = useMemo(() => {
    const raw = [...gradings];
    for (const s of batch?.sources || []) {
      if (s.eggGrading && typeof s.eggGrading === 'object' && s.eggGrading._id) {
        raw.push(s.eggGrading);
      }
    }
    return dedupeById(raw);
  }, [gradings, batch]);

  const fumigationsList = useMemo(() => dedupeById(fumigations), [fumigations]);
  const setterLoadingsList = useMemo(
    () => dedupeById(batchDetail?.setterLoadings || []),
    [batchDetail?.setterLoadings]
  );
  const environmentLogsList = useMemo(
    () => dedupeById(batchDetail?.environmentLogs || []),
    [batchDetail?.environmentLogs]
  );
  const candlingAuditsList = useMemo(
    () => dedupeById(batchDetail?.candlingAudits || []),
    [batchDetail?.candlingAudits]
  );
  const hatcherTransfersList = useMemo(
    () => dedupeById(batchDetail?.hatcherTransfers || []),
    [batchDetail?.hatcherTransfers]
  );
  const pulloutsList = useMemo(
    () => dedupeById(batchDetail?.pullouts || []),
    [batchDetail?.pullouts]
  );
  const vaccinationPackingsList = useMemo(
    () => dedupeById(batchDetail?.vaccinationPackings || []),
    [batchDetail?.vaccinationPackings]
  );
  const docDispatchesList = useMemo(
    () => dedupeById(batchDetail?.docDispatches || []),
    [batchDetail?.docDispatches]
  );

  const summary = useMemo(() => {
    const inwardReceived = inwardsList.reduce((acc, i) => acc + Number(i.eggsReceived || 0), 0);
    const inwardAccepted = inwardsList.reduce((acc, i) => acc + Number(i.acceptedEggs || 0), 0);
    const inwardRejected = inwardsList.reduce(
      (acc, i) => acc + Number(i.transitBrokenEggs || 0) + Number(i.otherRejectedEggs || 0),
      0
    );

    const gradedProcessed = gradingsList.reduce(
      (acc, g) => acc + Number(g.totalEggsProcessed || 0),
      0
    );
    const gradedSettable = gradingsList.reduce((acc, g) => acc + Number(g.settableEggs || 0), 0);

    const totalEggsSet = Number(batch?.totalEggsSet ?? recon?.totalEggsSet ?? 0);
    const eggsLoadedInSetter =
      setterLoadingsList.length > 0
        ? setterLoadingsList.reduce((acc, l) => acc + Number(l.eggsLoaded || 0), 0)
        : Number(recon?.eggsLoadedInSetter || 0);

    const totalCandledEggs =
      candlingAuditsList.length > 0
        ? candlingAuditsList.reduce((acc, c) => acc + Number(c.eggsInspected || 0), 0)
        : Number(recon?.totalCandledEggs || 0);
    const fertileEggs =
      candlingAuditsList.length > 0
        ? candlingAuditsList.reduce((acc, c) => acc + Number(c.fertileEggs || 0), 0)
        : Number(recon?.fertileEggs || 0);
    const candlingLosses =
      candlingAuditsList.length > 0
        ? candlingAuditsList.reduce(
            (acc, c) =>
              acc +
              Number(c.infertileClearEggs || 0) +
              Number(c.earlyDeadEggs || 0) +
              Number(c.rottenExplodedEggs || 0),
            0
          )
        : Number(recon?.candlingLosses || 0);

    const eggsTransferredToHatcher =
      hatcherTransfersList.length > 0
        ? hatcherTransfersList.reduce((acc, t) => acc + Number(t.eggsTransferred || 0), 0)
        : Number(recon?.eggsTransferredToHatcher || 0);

    const completedPullout = pulloutsList[0] || null;
    const totalChicksHatched = completedPullout
      ? Number(completedPullout.totalChicksHathed || 0)
      : Number(recon?.totalChicksHathed || 0);
    const gradeASaleableDOCs = completedPullout
      ? Number(completedPullout.gradeASaleableDOCs || 0)
      : Number(recon?.gradeASaleableDOCs || 0);
    const pulloutTransferredBase = completedPullout
      ? Number(completedPullout.eggsTransferredToHatcher || eggsTransferredToHatcher)
      : eggsTransferredToHatcher;

    const completedVaccination = vaccinationPackingsList[0] || null;
    const chicksVaccinated = completedVaccination
      ? Number(completedVaccination.chicksVaccinated || 0)
      : Number(recon?.chicksVaccinated || 0);
    const boxesPacked = completedVaccination
      ? Number(completedVaccination.boxesPacked || 0)
      : Number(recon?.boxesPacked || 0);
    const chicksPerBox = completedVaccination
      ? Number(completedVaccination.chicksPerBox || 0)
      : Number(recon?.chicksPerBox || 0);
    const extraBufferChicks = completedVaccination
      ? Number(completedVaccination.extraBufferChicks || 0)
      : Number(recon?.extraBufferChicks || 0);
    const totalChicksPacked = completedVaccination
      ? Number(completedVaccination.totalChicksPacked || 0)
      : Number(recon?.totalChicksPacked || 0);

    const totalDocsDispatched = docDispatchesList.reduce(
      (acc, d) => acc + Number(d.dispatchQuantity || 0),
      0
    );
    const remainingPackedDocs = Math.max(0, totalChicksPacked - totalDocsDispatched);

    return {
      inwardReceived,
      inwardAccepted,
      inwardRejected,
      gradedProcessed,
      gradedSettable,
      totalEggsSet,
      eggsLoadedInSetter,
      totalCandledEggs,
      fertileEggs,
      candlingLosses,
      eggsTransferredToHatcher,
      pulloutTransferredBase,
      totalChicksHatched,
      gradeASaleableDOCs,
      chicksVaccinated,
      boxesPacked,
      chicksPerBox,
      extraBufferChicks,
      totalChicksPacked,
      totalDocsDispatched,
      remainingPackedDocs,
    };
  }, [
    inwardsList,
    gradingsList,
    batch,
    recon,
    setterLoadingsList,
    candlingAuditsList,
    hatcherTransfersList,
    pulloutsList,
    vaccinationPackingsList,
    docDispatchesList,
  ]);

  const activityRows = useMemo(() => {
    const rows = [];

    for (const i of inwardsList) {
      rows.push({
        id: `inward-${i._id || i.inwardNumber}`,
        stageOrder: 1,
        stage: '1. Egg Inward',
        refNumber: i.inwardNumber || '—',
        dateKey: i.inwardDateKey || '',
        timeKey: '',
        quantityLabel:
          i.eggsReceived !== undefined
            ? `${formatInt(i.acceptedEggs)} accepted / ${formatInt(i.eggsReceived)} received`
            : i.sourceName || 'Linked inward lot',
        status: i.status || 'approved',
        createdAt: i.createdAt || '',
      });
    }

    for (const g of gradingsList) {
      rows.push({
        id: `grading-${g._id || g.gradingNumber}`,
        stageOrder: 2,
        stage: '2. Egg Grading',
        refNumber: g.gradingNumber || '—',
        dateKey: g.gradingDateKey || '',
        timeKey: '',
        quantityLabel: `${formatInt(g.settableEggs)} settable / ${formatInt(g.totalEggsProcessed)} processed (${calcPct(g.settableEggs, g.totalEggsProcessed)})`,
        status: g.status || 'approved',
        createdAt: g.createdAt || '',
      });
    }

    for (const f of fumigationsList) {
      rows.push({
        id: `fum-${f._id}`,
        stageOrder: 3,
        stage: '3. Fumigation',
        refNumber: f.fumigationNumber || '—',
        dateKey: f.fumigationDateKey || '',
        timeKey: f.startTime || '',
        quantityLabel: `${f.quantity} ${f.unit || ''} — ${f.chemicalItem?.name || f.chemicalNameSnapshot || 'Fumigant'}`,
        status: 'recorded',
        createdAt: f.createdAt || '',
      });
    }

    for (const l of setterLoadingsList) {
      rows.push({
        id: `load-${l._id}`,
        stageOrder: 4,
        stage: '4. Setter Loading',
        refNumber: l.loadingNumber || '—',
        dateKey: l.loadingDateKey || '',
        timeKey: l.loadingTime || '',
        quantityLabel: `${formatInt(l.eggsLoaded)} eggs → ${l.setterMachine?.machineCode || 'Setter'}`,
        status: 'loaded',
        createdAt: l.createdAt || '',
      });
    }

    for (const e of environmentLogsList) {
      rows.push({
        id: `env-${e._id}`,
        stageOrder: 5,
        stage: '5. Incubation Monitoring',
        refNumber: e.logNumber || '—',
        dateKey: e.logDateKey || '',
        timeKey: e.logTime || '',
        quantityLabel: `${e.dryBulbTemp}°${e.tempUnit || 'C'} / ${e.humidityPct}% RH (${e.machine?.machineCode || e.machinePhase || 'Machine'})`,
        status: e.deviations?.hasDeviation ? 'deviation' : 'normal',
        createdAt: e.createdAt || '',
      });
    }

    for (const c of candlingAuditsList) {
      rows.push({
        id: `cand-${c._id}`,
        stageOrder: 6,
        stage: '6. Candling Audit',
        refNumber: c.auditNumber || '—',
        dateKey: c.candlingDateKey || '',
        timeKey: '',
        quantityLabel: `${formatInt(c.fertileEggs)} fertile / ${formatInt(c.eggsInspected)} candled (${calcPct(c.fertileEggs, c.eggsInspected)})`,
        status: 'completed',
        createdAt: c.createdAt || '',
      });
    }

    for (const t of hatcherTransfersList) {
      rows.push({
        id: `trf-${t._id}`,
        stageOrder: 7,
        stage: '7. Hatcher Transfer',
        refNumber: t.transferNumber || '—',
        dateKey: t.transferDateKey || '',
        timeKey: t.transferTime || '',
        quantityLabel: `${formatInt(t.eggsTransferred)} eggs (${t.sourceSetterMachine?.machineCode || 'Setter'} → ${t.targetHatcherMachine?.machineCode || 'Hatcher'})`,
        status: 'transferred',
        createdAt: t.createdAt || '',
      });
    }

    for (const p of pulloutsList) {
      rows.push({
        id: `pull-${p._id}`,
        stageOrder: 8,
        stage: '8. Chick Pullout & Grading',
        refNumber: p.pulloutNumber || '—',
        dateKey: p.pulloutDateKey || '',
        timeKey: p.pulloutTime || '',
        quantityLabel: `${formatInt(p.totalChicksHathed)} hatched (${calcPct(p.totalChicksHathed, p.eggsTransferredToHatcher)}) • ${formatInt(p.gradeASaleableDOCs)} Grade-A DOCs`,
        status: 'completed',
        createdAt: p.createdAt || '',
      });
    }

    for (const v of vaccinationPackingsList) {
      rows.push({
        id: `vp-${v._id}`,
        stageOrder: 9,
        stage: '9. Vaccination & Packing',
        refNumber: v.recordNumber || '—',
        dateKey: v.vaccinationDateKey || '',
        timeKey: v.vaccinationTime || '',
        quantityLabel: `${formatInt(v.chicksVaccinated)} vaccinated • ${formatInt(v.totalChicksPacked)} packed (${formatInt(v.boxesPacked)} boxes)`,
        status: 'completed',
        createdAt: v.createdAt || '',
      });
    }

    for (const d of docDispatchesList) {
      rows.push({
        id: `disp-${d._id}`,
        stageOrder: 10,
        stage: '10. DOC Dispatch',
        refNumber: d.dispatchNumber || '—',
        dateKey: d.dispatchDateKey || '',
        timeKey: d.dispatchTime || '',
        quantityLabel: `${formatInt(d.dispatchQuantity)} DOCs → ${d.receiverName || 'Receiver'}`,
        status: d.dispatchStatus || 'dispatched',
        createdAt: d.createdAt || '',
      });
    }

    rows.sort((a, b) => {
      if (a.stageOrder !== b.stageOrder) return a.stageOrder - b.stageOrder;
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      if (a.timeKey !== b.timeKey) return a.timeKey.localeCompare(b.timeKey);
      return String(a.createdAt).localeCompare(String(b.createdAt));
    });

    return rows;
  }, [
    inwardsList,
    gradingsList,
    fumigationsList,
    setterLoadingsList,
    environmentLogsList,
    candlingAuditsList,
    hatcherTransfersList,
    pulloutsList,
    vaccinationPackingsList,
    docDispatchesList,
  ]);

  const hasAnyData = Boolean(
    batch ||
      inwardsList.length ||
      gradingsList.length ||
      fumigationsList.length ||
      activityRows.length
  );
  if (!hasAnyData) {
    return null;
  }

  return (
    <div className="card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <History size={17} color="#2563eb" />
          <span>Production History & Quantity Reconciliation</span>
        </div>
        {batch && (
          <div style={{ fontSize: '0.78rem', color: '#475569', display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span><strong>Batch:</strong> {batch.batchNumber}</span>
            <span><strong>Operational Batch:</strong> {batch.operationalBatch?.code || '—'}</span>
            <span><strong>Cost Centre:</strong> {batch.costCentre?.code || '—'}</span>
          </div>
        )}
      </div>

      {/* Quantity Reconciliation Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.65rem' }}>
        {inwardsList.length > 0 && summary.inwardReceived > 0 && (
          <MetricCard
            label="Accepted Inward Eggs"
            value={`${formatInt(summary.inwardAccepted)} eggs`}
            sub={`Of ${formatInt(summary.inwardReceived)} received (${calcPct(summary.inwardAccepted, summary.inwardReceived)}) • Rejected/Broken: ${formatInt(summary.inwardRejected)}`}
            tone="slate"
          />
        )}

        {gradingsList.length > 0 && (
          <MetricCard
            label="Graded Settable Eggs"
            value={`${formatInt(summary.gradedSettable)} eggs`}
            sub={`Of ${formatInt(summary.gradedProcessed)} processed (${calcPct(summary.gradedSettable, summary.gradedProcessed)})`}
            tone="slate"
          />
        )}

        {batch && recon && (
          <>
            <MetricCard
              label="Total Eggs Set"
              value={`${formatInt(summary.totalEggsSet)} eggs`}
              sub={`Allocated across ${batch.sources?.length || 1} graded lot(s)`}
              tone="blue"
            />

            <MetricCard
              label="Loaded in Setter"
              value={`${formatInt(summary.eggsLoadedInSetter)} eggs`}
              sub={`${calcPct(summary.eggsLoadedInSetter, summary.totalEggsSet)} of ${formatInt(summary.totalEggsSet)} eggs set`}
              tone="slate"
            />

            <MetricCard
              label="Fertile Eggs (Candling)"
              value={`${formatInt(summary.fertileEggs)} eggs`}
              sub={
                summary.totalCandledEggs > 0
                  ? `Fertility: ${calcPct(summary.fertileEggs, summary.totalCandledEggs)} (${formatInt(summary.fertileEggs)} / ${formatInt(summary.totalCandledEggs)} candled) • Losses: ${formatInt(summary.candlingLosses)}`
                  : 'Candling pending'
              }
              tone={summary.totalCandledEggs > 0 ? 'green' : 'slate'}
            />

            <MetricCard
              label="Transferred to Hatcher"
              value={`${formatInt(summary.eggsTransferredToHatcher)} eggs`}
              sub={
                summary.fertileEggs > 0
                  ? `${calcPct(summary.eggsTransferredToHatcher, summary.fertileEggs)} of ${formatInt(summary.fertileEggs)} fertile eggs`
                  : 'Hatcher transfer pending'
              }
              tone={summary.eggsTransferredToHatcher > 0 ? 'blue' : 'slate'}
            />

            {pulloutsList.length > 0 && (
              <>
                <MetricCard
                  label="Total Chicks Hatched"
                  value={`${formatInt(summary.totalChicksHatched)} chicks`}
                  sub={`Hatchability: ${calcPct(summary.totalChicksHatched, summary.pulloutTransferredBase)} (${formatInt(summary.totalChicksHatched)} / ${formatInt(summary.pulloutTransferredBase)} transferred)`}
                  tone="green"
                />
                <MetricCard
                  label="Grade-A Saleable DOCs"
                  value={`${formatInt(summary.gradeASaleableDOCs)} DOCs`}
                  sub={`Saleable Yield: ${calcPct(summary.gradeASaleableDOCs, summary.totalEggsSet)} (${formatInt(summary.gradeASaleableDOCs)} / ${formatInt(summary.totalEggsSet)} set) • ${calcPct(summary.gradeASaleableDOCs, summary.totalChicksHatched)} of hatched`}
                  tone="green"
                />
              </>
            )}

            {vaccinationPackingsList.length > 0 && (
              <>
                <MetricCard
                  label="Chicks Vaccinated"
                  value={`${formatInt(summary.chicksVaccinated)} chicks`}
                  sub={`${calcPct(summary.chicksVaccinated, summary.gradeASaleableDOCs)} of ${formatInt(summary.gradeASaleableDOCs)} Grade-A DOCs`}
                  tone="blue"
                />
                <MetricCard
                  label="Total Chicks Packed"
                  value={`${formatInt(summary.totalChicksPacked)} DOCs`}
                  sub={`${formatInt(summary.boxesPacked)} boxes × ${formatInt(summary.chicksPerBox)} + ${formatInt(summary.extraBufferChicks)} buffer`}
                  tone="green"
                />
              </>
            )}

            {(vaccinationPackingsList.length > 0 || docDispatchesList.length > 0) && (
              <>
                <MetricCard
                  label="Total Dispatched DOCs"
                  value={`${formatInt(summary.totalDocsDispatched)} DOCs`}
                  sub={`${calcPct(summary.totalDocsDispatched, summary.totalChicksPacked)} of ${formatInt(summary.totalChicksPacked)} packed (${docDispatchesList.length} dispatch${docDispatchesList.length === 1 ? '' : 'es'})`}
                  tone="blue"
                />
                <MetricCard
                  label="Remaining Packed DOCs"
                  value={`${formatInt(summary.remainingPackedDocs)} DOCs`}
                  sub={`Packed (${formatInt(summary.totalChicksPacked)}) − Dispatched (${formatInt(summary.totalDocsDispatched)})`}
                  tone={summary.remainingPackedDocs > 0 ? 'amber' : 'green'}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Stage Activity Log (Structured Chronological Table) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>
            Chronological Stage Activity Log ({activityRows.length} event{activityRows.length === 1 ? '' : 's'})
          </strong>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Reference #</th>
                <th>Operational Date</th>
                <th>Quantity &amp; Reconciliation Details</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {activityRows.map((row) => (
                <tr key={row.id}>
                  <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.stage}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.refNumber}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {row.dateKey || '—'}
                    {row.timeKey ? ` ${row.timeKey}` : ''}
                  </td>
                  <td>{row.quantityLabel}</td>
                  <td>{renderStatusBadge(row.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lifecycle Transitions Table */}
      {batch?.lifecycleHistory?.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>Lifecycle Transitions</strong>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Transition</th>
                  <th>Timestamp</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {batch.lifecycleHistory.map((ev, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : ev.toStatus}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#475569' }}>
                      {ev.changedAt ? new Date(ev.changedAt).toLocaleString('en-IN') : '—'}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#334155' }}>{ev.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub, tone = 'slate' }) {
  const palette = {
    blue: { bg: '#eff6ff', border: '#bfdbfe', title: '#1d4ed8', val: '#1e3a8a' },
    green: { bg: '#ecfdf5', border: '#a7f3d0', title: '#047857', val: '#065f46' },
    amber: { bg: '#fffbeb', border: '#fde68a', title: '#92400e', val: '#78350f' },
    slate: { bg: '#f8fafc', border: '#e2e8f0', title: '#475569', val: '#0f172a' },
  }[tone] || { bg: '#f8fafc', border: '#e2e8f0', title: '#475569', val: '#0f172a' };

  return (
    <div
      style={{
        padding: '0.65rem 0.78rem',
        borderRadius: '8px',
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.18rem',
      }}
    >
      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: palette.title }}>{label}</div>
      <div style={{ fontWeight: 800, fontSize: '0.96rem', color: palette.val }}>{value}</div>
      {sub && <div style={{ fontSize: '0.71rem', color: '#475569', lineHeight: 1.35 }}>{sub}</div>}
    </div>
  );
}
