import React from 'react';
import { X, History } from 'lucide-react';

export default function BroilerMemberTransferHistory({ isOpen, onClose, data }) {
  if (!isOpen || !data) return null;
  const entries = Array.isArray(data.history) ? data.history : [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px', width: '95%', maxHeight: '85vh', overflowY: 'auto', padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={17} color="#2563eb" /> Audit History — {data.documentNumber}
          </h3>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={18} /></button>
        </div>

        {entries.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '16px 0' }}>No audit entries recorded.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {entries.map((h, i) => (
              <div key={i} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px', fontSize: '0.83rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#0f172a' }}>
                  <span>{h.action}</span>
                  <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}>
                    {h.timestamp ? new Date(h.timestamp).toLocaleString('en-IN') : '—'}
                  </span>
                </div>
                <div style={{ color: '#475569', marginTop: '3px' }}>
                  {h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus}
                </div>
                {h.note && <div style={{ color: '#334155', marginTop: '4px' }}>{h.note}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
