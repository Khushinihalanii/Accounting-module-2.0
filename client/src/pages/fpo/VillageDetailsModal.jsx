import React from 'react';
import { MapPin, Edit3 } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import Badge from '../../components/common/Badge.jsx';

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function Item({ label, value, mono = false }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>{label}</span>
      <span style={{ fontSize: '0.88rem', color: '#0f172a', fontWeight: 500, fontFamily: mono ? 'monospace' : 'inherit' }}>
        {value || '—'}
      </span>
    </div>
  );
}

export default function VillageDetailsModal({ isOpen, onClose, village, canEdit = false, onEdit }) {
  if (!village) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Village Master — Details" maxWidth="680px" width="94vw">
      <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '0.9rem 1rem', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div style={{ width: 42, height: 42, borderRadius: 8, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <MapPin size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem', color: '#1d4ed8', background: '#dbeafe', padding: '2px 7px', borderRadius: 5 }}>
                  {village.village_code}
                </span>
                <Badge status={village.status} label={village.status === 'active' ? 'Active' : 'Inactive'} />
              </div>
              <h3 style={{ margin: '0.25rem 0 0', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                {village.village_name}
              </h3>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onClose();
                if (onEdit) onEdit(village);
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Edit3 size={14} /> Edit Village
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.9rem 1.2rem' }}>
          <Item label="Village ID" value={village.village_id} mono />
          <Item label="Village Code" value={village.village_code} mono />
          <Item label="LGD Village Code" value={village.lgd_village_code || 'Not provided'} mono={Boolean(village.lgd_village_code)} />
          <Item label="PIN Code" value={village.pincode} mono />
          <Item label="State" value={village.state} />
          <Item label="District" value={village.district} />
          <Item label="Tehsil" value={village.tehsil} />
          <Item label="Company" value={village.company?.name} />
          <Item label="Mapped FPO" value={village.fpo ? `${village.fpo.fpoCode} — ${village.fpo.fpoName}` : '—'} />
          <Item label="Mapped Branch" value={village.branch ? `${village.branch.code} — ${village.branch.name}` : '—'} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b', borderTop: '1px solid #e2e8f0', paddingTop: '0.7rem' }}>
          <span>Created: {fmtDate(village.createdAt)}</span>
          <span>Last Updated: {fmtDate(village.updatedAt)}</span>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
