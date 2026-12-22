import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import { getVillageHistory } from '../../api/villages.js';

function fmtDateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function VillageHistoryModal({ isOpen, onClose, village }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const villageRecordId = village?.id || village?._id || '';

  useEffect(() => {
    if (!isOpen || !villageRecordId) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    getVillageHistory(villageRecordId)
      .then((res) => {
        if (!active) return;
        setHistory(Array.isArray(res?.history) ? res.history : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load village mapping history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, villageRecordId]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={village ? `Village Mapping History — ${village.village_code} (${village.village_name})` : 'Village Mapping History'}
      maxWidth="840px"
      width="94vw"
    >
      <div style={{ padding: '1.25rem 1.5rem', maxHeight: '75vh', overflowY: 'auto' }}>
        {error && (
          <div style={{ padding: '0.75rem 1rem', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', marginBottom: '0.75rem', fontSize: '0.84rem' }}>
            {error}
          </div>
        )}
        {loading ? (
          <LoadingState message="Loading village mapping history..." />
        ) : history.length === 0 ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontSize: '0.86rem' }}>
            No mapping history recorded for this village.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {history.map((h) => (
              <div
                key={h._id}
                style={{
                  padding: '0.8rem 1rem',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: '0.78rem', color: '#1d4ed8', fontFamily: 'monospace' }}>
                    <History size={13} /> {h.action}
                  </span>
                  <span style={{ fontSize: '0.74rem', color: '#64748b' }}>{fmtDateTime(h.createdAt)}</span>
                </div>
                <div style={{ fontSize: '0.84rem', color: '#0f172a' }}>
                  <strong>FPO:</strong> {h.fpo ? `${h.fpo.fpoCode} — ${h.fpo.fpoName}` : '—'} &nbsp;|&nbsp;{' '}
                  <strong>Branch:</strong> {h.branch ? `${h.branch.code} — ${h.branch.name}` : '—'}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                  {h.remarks || '—'}
                  {h.actor?.name ? ` • by ${h.actor.name}` : ''}
                </div>
              </div>
            ))}
          </div>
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
