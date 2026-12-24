import React from 'react';
import { History } from 'lucide-react';

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function BatchHistoryPanel({
  inwardRecord,
  batchDetail,
  gradings = [],
  fumigations = [],
}) {
  const batch = batchDetail?.batch;
  const recon = batchDetail?.reconciliation;
  const setterLoadings = batchDetail?.setterLoadings || [];
  const environmentLogs = batchDetail?.environmentLogs || [];
  const candlingAudits = batchDetail?.candlingAudits || [];
  const hatcherTransfers = batchDetail?.hatcherTransfers || [];
  const pullouts = batchDetail?.pullouts || [];
  const vaccinationPackings = batchDetail?.vaccinationPackings || [];
  const docDispatches = batchDetail?.docDispatches || [];

  const hasAnyData = Boolean(batch || inwardRecord || gradings.length || fumigations.length);
  if (!hasAnyData) {
    return null;
  }

  return (
    <div className="card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <History size={17} color="#2563eb" />
          <span>Production History & Quantity Reconciliation</span>
        </div>
        {batch && (
          <div style={{ fontSize: '0.78rem', color: '#475569', display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span><strong>Operational Batch:</strong> {batch.operationalBatch?.code || '—'}</span>
            <span><strong>Cost Centre:</strong> {batch.costCentre?.code || '—'}</span>
          </div>
        )}
      </div>

      {/* Quantity Reconciliation Summary Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.65rem' }}>
        {inwardRecord && (
          <>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Eggs Received / Accepted</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{formatInt(inwardRecord.eggsReceived)} / {formatInt(inwardRecord.acceptedEggs)}</div>
            </div>
          </>
        )}
        {gradings.length > 0 && (
          <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Graded Settable</div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>
              {formatInt(gradings.reduce((acc, g) => acc + Number(g.settableEggs || 0), 0))}
            </div>
          </div>
        )}
        {batch && recon && (
          <>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
              <div style={{ fontSize: '0.71rem', color: '#1d4ed8' }}>Total Eggs Set</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#1d4ed8' }}>{formatInt(recon.totalEggsSet)}</div>
            </div>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Loaded in Setter</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{formatInt(recon.eggsLoadedInSetter)}</div>
            </div>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Fertile (Fertility %)</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>{formatInt(recon.fertileEggs)} ({recon.fertilityPct || 0}%)</div>
            </div>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Candling Losses</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#b45309' }}>{formatInt(recon.candlingLosses)}</div>
            </div>
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: '0.71rem', color: '#047857' }}>Transferred to Hatcher</div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>{formatInt(recon.eggsTransferredToHatcher)}</div>
            </div>
            {pullouts.length > 0 && (
              <>
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                  <div style={{ fontSize: '0.71rem', color: '#047857' }}>Chicks Hatched / Hatchability</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>
                    {formatInt(recon.totalChicksHathed)} / {recon.hatchabilityPct || 0}%
                  </div>
                </div>
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                  <div style={{ fontSize: '0.71rem', color: '#047857' }}>Grade-A / Saleable DOC</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>
                    {formatInt(recon.gradeASaleableDOCs)} / {recon.saleableDocPct || 0}%
                  </div>
                </div>
              </>
            )}
            {vaccinationPackings.length > 0 && (
              <>
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.71rem', color: '#64748b' }}>Chicks Vaccinated</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#1d4ed8' }}>{formatInt(recon.chicksVaccinated)}</div>
                </div>
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                  <div style={{ fontSize: '0.71rem', color: '#047857' }}>Boxes / Total DOCs Packed</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>
                    {formatInt(recon.boxesPacked)} boxes / {formatInt(recon.totalChicksPacked)} DOCs
                  </div>
                </div>
              </>
            )}
            {docDispatches.length > 0 && (
              <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                <div style={{ fontSize: '0.71rem', color: '#1d4ed8' }}>DOCs Dispatched / Remaining</div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#1d4ed8' }}>
                  {formatInt(recon.totalDocsDispatched)} / {formatInt(recon.remainingPackedDocs)}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Activity Counts & Chronological Timeline */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <strong style={{ fontSize: '0.83rem' }}>Stage Activity Log</strong>
          {inwardRecord && (
            <div style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Inward:</strong> {inwardRecord.inwardNumber} ({inwardRecord.inwardDateKey}) — {inwardRecord.status}
            </div>
          )}
          {gradings.map((g) => (
            <div key={g._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Grading:</strong> {g.gradingNumber} ({g.gradingDateKey}) — {formatInt(g.settableEggs)} settable ({g.status})
            </div>
          ))}
          {fumigations.map((f) => (
            <div key={f._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Fumigation:</strong> {f.fumigationNumber} ({f.fumigationDateKey}) — {f.chemicalItem?.name || f.chemicalNameSnapshot} ({f.quantity} {f.unit})
            </div>
          ))}
          {setterLoadings.map((l) => (
            <div key={l._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Setter Loading:</strong> {l.loadingNumber} ({l.loadingDateKey} {l.loadingTime}) — {formatInt(l.eggsLoaded)} eggs in {l.setterMachine?.machineCode}
            </div>
          ))}
          {candlingAudits.map((c) => (
            <div key={c._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Candling:</strong> {c.auditNumber} ({c.candlingDateKey}) — {formatInt(c.fertileEggs)} fertile ({c.fertilityPct}%)
            </div>
          ))}
          {hatcherTransfers.map((t) => (
            <div key={t._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Transfer:</strong> {t.transferNumber} ({t.transferDateKey} {t.transferTime}) — {formatInt(t.eggsTransferred)} eggs ({t.sourceSetterMachine?.machineCode} → {t.targetHatcherMachine?.machineCode})
            </div>
          ))}
          {pullouts.map((p) => (
            <div key={p._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Pullout:</strong> {p.pulloutNumber} ({p.pulloutDateKey} {p.pulloutTime}) — {formatInt(p.totalChicksHathed)} chicks hatched, {formatInt(p.gradeASaleableDOCs)} Grade-A
            </div>
          ))}
          {vaccinationPackings.map((v) => (
            <div key={v._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>Vaccination & Packing:</strong> {v.recordNumber} ({v.vaccinationDateKey} {v.vaccinationTime}) — {formatInt(v.chicksVaccinated)} vaccinated, {formatInt(v.boxesPacked)} boxes ({formatInt(v.totalChicksPacked)} packed)
            </div>
          ))}
          {docDispatches.map((d) => (
            <div key={d._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <strong>DOC Dispatch:</strong> {d.dispatchNumber} ({d.dispatchDateKey} {d.dispatchTime}) — {formatInt(d.dispatchQuantity)} DOCs to {d.receiverName} ({d.dispatchStatus})
            </div>
          ))}
          {environmentLogs.length > 0 && (
            <div style={{ padding: '0.35rem 0', color: '#475569' }}>
              <strong>Environment Monitoring:</strong> {environmentLogs.length} reading(s) logged
            </div>
          )}
        </div>

        {batch?.lifecycleHistory?.length > 0 && (
          <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <strong style={{ fontSize: '0.83rem' }}>Lifecycle Transitions</strong>
            {batch.lifecycleHistory.map((ev, idx) => (
              <div key={idx} style={{ padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
                <strong>{ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : ev.toStatus}</strong>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {ev.remarks} • {ev.changedAt ? new Date(ev.changedAt).toLocaleString('en-IN') : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
