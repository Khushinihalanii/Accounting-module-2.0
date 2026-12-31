import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Edit3, Building2, ShieldCheck, MapPin } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import Badge from '../../components/common/Badge.jsx';
import FpoLogoPreview from './FpoLogoPreview.jsx';
import { getFpoById } from '../../api/fpos.js';

function formatDisplayDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function DetailItem({ label, value, mono = false, extra = null }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
        {label}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#0f172a', fontSize: '0.88rem', fontWeight: 500, fontFamily: mono ? 'monospace' : 'inherit', wordBreak: 'break-word' }}>
        <span>{value !== undefined && value !== null && value !== '' ? value : '—'}</span>
        {extra}
      </div>
    </div>
  );
}

export default function FpoDetailsModal({
  isOpen,
  onClose,
  fpoId,
  initialSummary = null,
  canEdit = false,
  onEdit,
}) {
  const [fpo, setFpo] = useState(initialSummary);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showFullPan, setShowFullPan] = useState(false);

  useEffect(() => {
    if (!isOpen || !fpoId) return undefined;
    let active = true;
    setShowFullPan(false);
    setError('');
    setLoading(true);
    getFpoById(fpoId)
      .then((res) => {
        if (!active) return;
        setFpo(res?.fpo || initialSummary);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load full FPO details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, fpoId]);

  const record = fpo || initialSummary;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="FPO Master — Profile Details" maxWidth="840px" width="94vw">
      <div style={{ padding: '1.25rem 1.5rem', maxHeight: '78vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
        {error && (
          <div style={{ padding: '0.75rem 1rem', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}

        {loading && !record ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Loading FPO profile...</div>
        ) : record ? (
          <>
            {/* Top Summary Banner */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap',
                padding: '1rem',
                borderRadius: '10px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                <FpoLogoPreview logoUrl={record.logo?.url || ''} alt={record.fpoName} size={60} />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.84rem', color: '#1d4ed8', background: '#dbeafe', padding: '2px 8px', borderRadius: 6 }}>
                      {record.fpoCode}
                    </span>
                    <Badge status={record.status} label={record.status === 'active' ? 'Active' : 'Inactive'} />
                  </div>
                  <h3 style={{ margin: '0.35rem 0 0', fontSize: '1.08rem', fontWeight: 700, color: '#0f172a' }}>
                    {record.fpoName}
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.15rem' }}>
                    {record.registeredUnder}
                  </div>
                </div>
              </div>

              {canEdit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    onClose();
                    if (onEdit) onEdit(record);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Edit3 size={14} /> Edit Profile
                </button>
              )}
            </div>

            {/* Section A */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.8rem', color: '#1e293b', textTransform: 'uppercase', marginBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.4rem' }}>
                <Building2 size={14} color="#2563eb" /> Section A — Basic Information
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem 1.2rem' }}>
                <DetailItem label="FPO Code" value={record.fpoCode} mono />
                <DetailItem label="FPO Name" value={record.fpoName} />
                <DetailItem label="Registered Under" value={record.registeredUnder} />
                <DetailItem label="Date of Incorporation" value={formatDisplayDate(record.dateOfIncorporation)} />
                <DetailItem label="CIN / Registration No." value={record.cinOrRegNo} mono />
                <DetailItem
                  label="Face Value per Share"
                  value={
                    record.faceValuePerShare !== undefined && record.faceValuePerShare !== null
                      ? `Rs. ${Number(record.faceValuePerShare).toFixed(2)}`
                      : '—'
                  }
                />
              </div>
            </div>

            {/* Section B */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.8rem', color: '#1e293b', textTransform: 'uppercase', marginBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.4rem' }}>
                <ShieldCheck size={14} color="#0d9488" /> Section B — Statutory Information
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem 1.2rem' }}>
                <DetailItem
                  label="PAN No."
                  value={showFullPan && record.pan ? record.pan : record.panMasked || record.pan}
                  mono
                  extra={
                    record.pan && (
                      <button
                        type="button"
                        onClick={() => setShowFullPan((v) => !v)}
                        title={showFullPan ? 'Mask PAN' : 'Reveal Full PAN'}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#475569', padding: 2, display: 'inline-flex' }}
                      >
                        {showFullPan ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    )
                  }
                />
                <DetailItem label="TAN No." value={record.tan} mono />
                <DetailItem label="GST No." value={record.gstin || 'Not Registered'} mono={Boolean(record.gstin)} />
                <DetailItem label="PF Registration Code" value={record.pfRegistrationCode || '—'} mono={Boolean(record.pfRegistrationCode)} />
                <DetailItem label="ESIC Registration Code" value={record.esicRegistrationCode || '—'} mono={Boolean(record.esicRegistrationCode)} />
                <DetailItem label="Professional Tax No." value={record.professionalTaxNo || '—'} mono={Boolean(record.professionalTaxNo)} />
              </div>
            </div>

            {/* Section C */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.8rem', color: '#1e293b', textTransform: 'uppercase', marginBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.4rem' }}>
                <MapPin size={14} color="#4f46e5" /> Section C — Address & Communication Details
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.75rem', marginBottom: '0.9rem' }}>
                <DetailItem label="Registered Address" value={record.registeredAddress} />
                <DetailItem label="Office Address" value={record.officeAddress} />
                <DetailItem label="Communication Address" value={record.communicationAddress} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem 1.2rem' }}>
                <DetailItem label="Country" value={record.country} />
                <DetailItem label="State Name" value={record.state} />
                <DetailItem label="District" value={record.district} />
                <DetailItem label="Pin Code" value={record.pinCode} />
                <DetailItem label="Mobile No." value={record.mobile} />
                <DetailItem label="Official Email" value={record.officialEmail} />
                <DetailItem label="Personal Email" value={record.personalEmail || '—'} />
              </div>
            </div>

            <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
              <span>Created: {formatDisplayDate(record.createdAt)}</span>
              <span>Last Updated: {formatDisplayDate(record.updatedAt)}</span>
            </div>
          </>
        ) : null}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
