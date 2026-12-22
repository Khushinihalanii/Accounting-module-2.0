import React, { useEffect, useState } from 'react';
import { History, Star } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import { getFpoBranchMappingHistory } from '../../api/fpoBranchMappings.js';

function formatDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function FpoMappingHistoryModal({ isOpen, onClose, fpoId = '', fpoLabel = '' }) {
  const [history, setHistory] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    getFpoBranchMappingHistory({ fpoId: fpoId || '', limit: 100 })
      .then((res) => {
        if (!active) return;
        setHistory(Array.isArray(res?.history) ? res.history : []);
        setAuditLogs(Array.isArray(res?.auditLogs) ? res.auditLogs : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load mapping history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, fpoId]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={fpoLabel ? `Mapping History — ${fpoLabel}` : 'FPO Branch Mapping History'}
      maxWidth="920px"
      width="95vw"
    >
      <div style={{ padding: '1.25rem 1.5rem', maxHeight: '78vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && (
          <div style={{ padding: '0.75rem 1rem', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}

        {loading ? (
          <LoadingState message="Loading mapping history & audit trail..." />
        ) : (
          <>
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                <History size={15} color="#2563eb" />
                <span>Historical & Active Mappings ({history.length})</span>
              </div>
              {history.length === 0 ? (
                <div style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
                  No mapping records found.
                </div>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th>Mapping ID</th>
                        <th>FPO</th>
                        <th>Company</th>
                        <th>Branch</th>
                        <th>Role</th>
                        <th>Effective</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((row) => (
                        <tr key={row.id || row._id}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem' }}>{row.mapping_id}</td>
                          <td style={{ fontSize: '0.82rem' }}>{row.fpo ? `${row.fpo.fpoCode} — ${row.fpo.fpoName}` : '—'}</td>
                          <td style={{ fontSize: '0.82rem' }}>{row.company?.name || '—'}</td>
                          <td style={{ fontSize: '0.82rem' }}>{row.branch ? `${row.branch.code} — ${row.branch.name}` : '—'}</td>
                          <td style={{ fontSize: '0.8rem' }}>
                            {row.is_primary ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#1d4ed8', fontWeight: 600 }}>
                                <Star size={12} /> Primary
                              </span>
                            ) : (
                              'Secondary'
                            )}
                          </td>
                          <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                            {formatDate(row.effective_from)} → {row.effective_to ? formatDate(row.effective_to) : 'Present'}
                          </td>
                          <td>
                            <Badge status={row.status} label={row.status === 'active' ? 'Active' : 'Inactive'} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section>
              <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                Immutable Audit Trail ({auditLogs.length})
              </div>
              {auditLogs.length === 0 ? (
                <div style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
                  No audit events logged yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {auditLogs.map((log) => (
                    <div
                      key={log._id}
                      style={{
                        padding: '0.65rem 0.9rem',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#f8fafc',
                        fontSize: '0.8rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 700, color: '#1e293b', fontFamily: 'monospace' }}>{log.action}</span>
                        {log.details?.mapping_id && (
                          <span style={{ marginLeft: '0.5rem', color: '#475569' }}>({log.details.mapping_id})</span>
                        )}
                        {log.details?.previousPrimaryMappingId && log.details?.newPrimaryMappingId && (
                          <span style={{ marginLeft: '0.5rem', color: '#2563eb' }}>
                            {log.details.previousPrimaryMappingId} → {log.details.newPrimaryMappingId}
                          </span>
                        )}
                        {log.actor?.name && (
                          <span style={{ marginLeft: '0.5rem', color: '#64748b' }}>by {log.actor.name}</span>
                        )}
                      </div>
                      <span style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{formatDateTime(log.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
