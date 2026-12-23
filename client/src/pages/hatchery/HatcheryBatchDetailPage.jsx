import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  Layers,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';

const STAGES = [
  'Ready for Setting',
  'In Setter',
  'Candling Completed',
  'Ready for Transfer',
  'Transferred to Hatcher',
  'In Hatcher',
];

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function HatcheryBatchDetailPage() {
  const { id } = useParams();
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const canTransition =
    hasPermission('hatchery_incubation.update') || hasPermission('hatchery_incubation.approve');

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!companyId || !id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await hatcheryApi.batches.getDetail(companyId, id);
      setDetail(res);
    } catch (err) {
      setError(err?.message || 'Failed to load Incubation Batch details.');
    } finally {
      setLoading(false);
    }
  }, [companyId, id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleTransition = async (targetStatus) => {
    if (!companyId || !detail?.batch?._id || busy) return;
    setBusy(true);
    try {
      await hatcheryApi.batches.transitionLifecycle(companyId, detail.batch._id, targetStatus);
      notify.success(`Batch moved to ${targetStatus}.`);
      await loadDetail();
    } catch (err) {
      notify.error(err?.message || 'Failed to transition lifecycle stage.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading batch lifecycle & reconciliation..." />;

  if (error || !detail?.batch) {
    return (
      <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <Link to="/hatchery/batches" className="btn btn-secondary" style={{ width: 'fit-content', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <ArrowLeft size={15} /><span>Back to Batches</span>
        </Link>
        <ErrorBanner message={error || 'Batch not found.'} />
      </div>
    );
  }

  const {
    batch,
    setterLoadings = [],
    environmentLogs = [],
    candlingAudits = [],
    hatcherTransfers = [],
    fumigations = [],
    reconciliation = {},
  } = detail;

  const currentStageIdx = STAGES.indexOf(batch.lifecycleStatus);

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Link to="/hatchery/batches" className="btn btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowLeft size={15} /><span>Batches</span>
          </Link>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={20} color="var(--color-primary, #2563eb)" />
              <span>{batch.batchNumber} — {batch.batchName}</span>
            </h1>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Branch: {batch.branch ? `${batch.branch.name} (${batch.branch.code})` : '—'} | Setting: {batch.settingDateKey} {batch.settingTime} | Expected C / T / H: {batch.expectedCandlingDateKey} / {batch.expectedTransferDateKey} / {batch.expectedHatchDateKey}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={loadDetail}><RefreshCw size={15} /></button>
          {canTransition && batch.lifecycleStatus === 'Candling Completed' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => handleTransition('Ready for Transfer')}>
              <ArrowRight size={15} /> <span>Mark Ready for Transfer</span>
            </button>
          )}
          {canTransition && batch.lifecycleStatus === 'Transferred to Hatcher' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => handleTransition('In Hatcher')}>
              <ArrowRight size={15} /> <span>Start Hatcher Stage</span>
            </button>
          )}
        </div>
      </div>

      {/* Lifecycle Stepper */}
      <div className="card" style={{ padding: '1rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.75rem' }}>Incubation Lifecycle Progress</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
          {STAGES.map((stage, idx) => {
            const reached = idx <= currentStageIdx;
            const current = idx === currentStageIdx;
            return (
              <div
                key={stage}
                style={{
                  padding: '0.6rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${current ? '#2563eb' : reached ? '#a7f3d0' : '#e2e8f0'}`,
                  background: current ? '#eff6ff' : reached ? '#ecfdf5' : '#f8fafc',
                  color: current ? '#1d4ed8' : reached ? '#047857' : '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.8rem',
                  fontWeight: current ? 700 : 600,
                }}
              >
                <CheckCircle2 size={15} style={{ opacity: reached ? 1 : 0.3 }} />
                <span>{stage}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quantity Reconciliation & ERP Links */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
        {[
          { label: 'Total Eggs Set', val: formatInt(reconciliation.totalEggsSet), color: '#0f172a' },
          { label: 'Loaded in Setter', val: `${formatInt(reconciliation.eggsLoadedInSetter)} (${formatInt(reconciliation.remainingToLoadInSetter)} rem)`, color: '#1d4ed8' },
          { label: 'Candled / Inspected', val: formatInt(reconciliation.totalCandledEggs), color: '#7e22ce' },
          { label: 'Fertile Eggs (%)', val: `${formatInt(reconciliation.fertileEggs)} (${reconciliation.fertilityPct || 0}%)`, color: '#047857' },
          { label: 'Candling Losses', val: formatInt(reconciliation.candlingLosses), color: '#b45309' },
          { label: 'Transferred to Hatcher', val: `${formatInt(reconciliation.eggsTransferredToHatcher)} (${formatInt(reconciliation.remainingToTransferToHatcher)} rem)`, color: '#0369a1' },
        ].map((card) => (
          <div key={card.label} className="card" style={{ padding: '0.8rem 1rem' }}>
            <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>{card.label}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: card.color, marginTop: '0.2rem' }}>{card.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: '0.9rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '1.25rem', fontSize: '0.83rem' }}>
        <div><strong>Primary Setter:</strong> {batch.setterMachine ? `${batch.setterMachine.machineName} (${batch.setterMachine.machineCode})` : '—'}</div>
        <div><strong>Hatcher Machine:</strong> {batch.hatcherMachine ? `${batch.hatcherMachine.machineName} (${batch.hatcherMachine.machineCode})` : 'Pending Transfer'}</div>
        <div><strong>Incubation Setting:</strong> {batch.incubationSetting ? `${batch.incubationSetting.settingName} (${batch.incubationSetting.settingCode})` : 'Branch Default'}</div>
        <div><strong>Operational Batch:</strong> {batch.operationalBatch?.code || '—'}</div>
        <div><strong>Cost Centre:</strong> {batch.costCentre?.code || '—'}</div>
      </div>

      {/* Source Egg Gradings & Inwards */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <div style={{ padding: '0.85rem 1rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>Source Graded Egg Lots</div>
        <table className="data-table" style={{ width: '100%' }}>
          <thead>
            <tr><th>Grading #</th><th>Inward #</th><th>Source</th><th>Breed / Flock</th><th style={{ textAlign: 'right' }}>Allocated to Batch</th></tr>
          </thead>
          <tbody>
            {(batch.sources || []).map((s, idx) => (
              <tr key={idx}>
                <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{s.eggGrading?.gradingNumber || '—'}</td>
                <td style={{ fontFamily: 'monospace' }}>{s.eggInward?.inwardNumber || '—'}</td>
                <td>{s.eggInward?.sourceName || '—'}</td>
                <td>{[s.breed?.breedName, s.sourceFlock?.flockCode].filter(Boolean).join(' / ') || '—'}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(s.eggsAllocated)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Setter Loadings & Hatcher Transfers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ padding: '0.85rem 1rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>Setter Loadings ({setterLoadings.length})</div>
          {setterLoadings.length === 0 ? (
            <div style={{ padding: '1rem', fontSize: '0.84rem', color: '#64748b' }}>No setter loadings recorded yet.</div>
          ) : (
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Loading #</th><th>Date / Time</th><th>Setter</th><th>Trolley / Trays</th><th style={{ textAlign: 'right' }}>Eggs</th></tr></thead>
              <tbody>
                {setterLoadings.map((l) => (
                  <tr key={l._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{l.loadingNumber}</td>
                    <td>{l.loadingDateKey} {l.loadingTime}</td>
                    <td>{l.setterMachine?.machineCode}</td>
                    <td>{l.trolleyCode || '—'} / {l.traysLoaded || 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(l.eggsLoaded)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ padding: '0.85rem 1rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>Hatcher Transfers ({hatcherTransfers.length})</div>
          {hatcherTransfers.length === 0 ? (
            <div style={{ padding: '1rem', fontSize: '0.84rem', color: '#64748b' }}>No hatcher transfers recorded yet.</div>
          ) : (
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Transfer #</th><th>Date / Time</th><th>Setter → Hatcher</th><th style={{ textAlign: 'right' }}>Eggs</th></tr></thead>
              <tbody>
                {hatcherTransfers.map((t) => (
                  <tr key={t._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{t.transferNumber}</td>
                    <td>{t.transferDateKey} {t.transferTime}</td>
                    <td>{t.sourceSetterMachine?.machineCode} → <strong>{t.targetHatcherMachine?.machineCode}</strong></td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(t.eggsTransferred)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Candling & Environment Logs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ padding: '0.85rem 1rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>Candling & Fertility Audits ({candlingAudits.length})</div>
          {candlingAudits.length === 0 ? (
            <div style={{ padding: '1rem', fontSize: '0.84rem', color: '#64748b' }}>No candling audits recorded yet.</div>
          ) : (
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Audit #</th><th>Date</th><th style={{ textAlign: 'right' }}>Inspected</th><th style={{ textAlign: 'right' }}>Fertile (%)</th><th style={{ textAlign: 'right' }}>Losses (C / ED / R)</th></tr></thead>
              <tbody>
                {candlingAudits.map((c) => (
                  <tr key={c._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{c.auditNumber}</td>
                    <td>{c.candlingDateKey}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(c.eggsInspected)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(c.fertileEggs)} ({c.fertilityPct}%)</td>
                    <td style={{ textAlign: 'right' }}>{c.infertileClearEggs} / {c.earlyDeadEggs} / {c.rottenExplodedEggs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ padding: '0.85rem 1rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>Environment Logs ({environmentLogs.length})</div>
          {environmentLogs.length === 0 ? (
            <div style={{ padding: '1rem', fontSize: '0.84rem', color: '#64748b' }}>No environment logs recorded yet.</div>
          ) : (
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Date / Time</th><th>Machine</th><th>Temp</th><th>Humidity</th><th>Status</th></tr></thead>
              <tbody>
                {environmentLogs.slice(0, 10).map((e) => (
                  <tr key={e._id}>
                    <td>{e.logDateKey} {e.logTime}</td>
                    <td>{e.machine?.machineCode} ({e.machinePhase})</td>
                    <td>{e.dryBulbTemp}°{e.tempUnit}</td>
                    <td>{e.humidityPct}%</td>
                    <td>
                      {e.deviations?.hasDeviation ? (
                        <span style={{ color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
                          <AlertTriangle size={13} /> Deviation
                        </span>
                      ) : (
                        <span style={{ color: '#047857', fontSize: '0.78rem', fontWeight: 600 }}>Within Config</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Fumigations & Lifecycle Timeline */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '0.9rem 1rem' }}>
          <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>Related Fumigation Records ({fumigations.length})</div>
          {fumigations.length === 0 ? (
            <div style={{ fontSize: '0.84rem', color: '#64748b' }}>No fumigation records linked to source lots.</div>
          ) : (
            fumigations.map((f) => (
              <div key={f._id} style={{ padding: '0.45rem 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.83rem' }}>
                <strong>{f.fumigationNumber}</strong> — {f.fumigationDateKey} ({f.startTime}–{f.endTime}) | {f.chemicalItem?.name || f.chemicalNameSnapshot} ({f.quantity} {f.unit})
              </div>
            ))
          )}
        </div>

        <div className="card" style={{ padding: '0.9rem 1rem' }}>
          <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>Lifecycle History</div>
          {(batch.lifecycleHistory || []).map((ev, idx) => (
            <div key={idx} style={{ padding: '0.45rem 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.82rem' }}>
              <strong>{ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : ev.toStatus}</strong>
              <div style={{ color: '#64748b', fontSize: '0.76rem' }}>{ev.remarks} • {ev.changedAt ? new Date(ev.changedAt).toLocaleString('en-IN') : ''}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
