import React from 'react';
import Modal from '../../components/common/Modal.jsx';
import Badge from '../../components/common/Badge.jsx';

function DetailField({ label, value, mono = false }) {
  return (
    <div>
      <div style={{ fontSize: '0.72rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', color: '#64748b', marginBottom: '0.2rem' }}>
        {label}
      </div>
      <div
        style={{
          fontSize: '0.88rem',
          fontWeight: 500,
          color: '#0f172a',
          fontFamily: mono ? 'monospace' : 'inherit',
          wordBreak: 'break-word',
        }}
      >
        {value !== null && value !== undefined && value !== '' ? value : '—'}
      </div>
    </div>
  );
}

export default function VillageMasterDetailsModal({ village, onClose }) {
  if (!village) return null;

  return (
    <Modal
      isOpen={Boolean(village)}
      onClose={onClose}
      title={`Village Details — ${village.villageCode || ''}`}
      maxWidth="680px"
    >
      <div style={{ padding: '1.25rem 1.5rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: '0.9rem',
            marginBottom: '1rem',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
              {village.villageName}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.15rem' }}>
              Code: <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{village.villageCode}</span>
            </div>
          </div>
          <Badge variant={village.status === 'active' ? 'success' : 'secondary'}>
            {village.status === 'active' ? 'Active' : 'Inactive'}
          </Badge>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '1rem 1.25rem' }}>
          <DetailField label="Village Code" value={village.villageCode} mono />
          <DetailField label="Country Name" value={village.countryName} />
          <DetailField label="State Name" value={village.stateName} />
          <DetailField label="District" value={village.district} />
          <DetailField label="Tehsil Name" value={village.tehsilName} />
          <DetailField label="Block Name" value={village.blockName} />
          <DetailField label="Village Name" value={village.villageName} />
          <DetailField label="Pin Code" value={village.pinCode} mono />
          <DetailField label="FPO Code" value={village.fpoCode} mono />
        </div>

        <div style={{ marginTop: '1rem' }}>
          <DetailField label="FPO Name" value={village.fpoName} />
        </div>

        <div
          style={{
            marginTop: '1.15rem',
            padding: '0.9rem 1rem',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
          }}
        >
          <DetailField label="SP Assigned" value={village.spAssigned || '—'} />
          <DetailField label="No. Of Member" value={String(village.noOfMember ?? 0)} />
          <DetailField
            label="Total Production Space (Sq. Ft.)"
            value={String(village.totalProductionSpaceSqFt ?? 0)}
          />
          <DetailField
            label="Total Placement Capacity (Birds)"
            value={String(village.totalPlacementCapacityBirds ?? 0)}
          />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '0.85rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
        }}
      >
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
