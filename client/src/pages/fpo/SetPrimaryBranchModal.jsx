import React, { useEffect, useState } from 'react';
import { AlertTriangle, Power } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import { disableFpoBranchMapping, getFpoBranchMappings } from '../../api/fpoBranchMappings.js';
import { useNotification } from '../../context/NotificationContext.jsx';

export default function SetPrimaryBranchModal({ isOpen, onClose, onSuccess, targetMapping }) {
  const { notify } = useNotification();
  const isPrimary = Boolean(targetMapping?.is_primary);
  const fpoId = targetMapping?.fpo_id || '';
  const targetId = targetMapping?.id || targetMapping?._id || '';

  const [candidates, setCandidates] = useState([]);
  const [replacementId, setReplacementId] = useState('');
  const [effectiveTo, setEffectiveTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !targetMapping) return undefined;
    setError('');
    setReplacementId('');
    setEffectiveTo(new Date().toISOString().slice(0, 10));

    if (!isPrimary || !fpoId) {
      setCandidates([]);
      return undefined;
    }

    let active = true;
    setLoadingCandidates(true);
    getFpoBranchMappings({ fpoId, status: 'active', limit: 100 })
      .then((res) => {
        if (!active) return;
        const rows = (res?.mappings || []).filter((m) => String(m.id || m._id) !== String(targetId));
        setCandidates(rows);
      })
      .catch(() => {
        if (!active) return;
        setCandidates([]);
      })
      .finally(() => {
        if (active) setLoadingCandidates(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, targetMapping, isPrimary, fpoId, targetId]);

  const handleConfirm = async () => {
    if (!targetMapping || submitting) return;
    if (isPrimary && !replacementId) {
      setError('Select an active replacement Primary Branch before disabling the current Primary Branch.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await disableFpoBranchMapping(targetId, {
        effective_to: effectiveTo || undefined,
        ...(isPrimary ? { replacementMappingId: replacementId } : {}),
      });
      notify.success(
        isPrimary
          ? `Primary Branch replaced and mapping ${targetMapping.mapping_id} disabled.`
          : `Mapping ${targetMapping.mapping_id} disabled successfully.`
      );
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err?.message || 'Unable to disable mapping.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? undefined : onClose}
      title={isPrimary ? 'Replace Primary Branch & Disable Mapping' : 'Disable FPO Branch Mapping'}
      maxWidth="520px"
      width="94vw"
    >
      <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
        {error && <AlertBanner error={error} showToast={false} />}

        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.7rem', fontSize: '0.88rem', color: '#334155' }}>
          <AlertTriangle size={20} color={isPrimary ? '#d97706' : '#dc2626'} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 600, color: '#0f172a' }}>
              Disable {targetMapping?.mapping_id} ({targetMapping?.branch?.name || 'Branch'}) for{' '}
              {targetMapping?.fpo?.fpoName || 'FPO'}?
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.25rem' }}>
              Historical mapping records and audit logs are permanently preserved.
            </div>
          </div>
        </div>

        {isPrimary && (
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label required" htmlFor="replacementPrimarySelect">
              Replacement Primary Branch
            </label>
            {loadingCandidates ? (
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Loading active mappings for replacement...</div>
            ) : candidates.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: '#b91c1c', background: '#fef2f2', padding: '0.65rem 0.85rem', borderRadius: 6, border: '1px solid #fecaca' }}>
                No other active branch mapping exists for this FPO. Map another active branch first before disabling the current Primary Branch.
              </div>
            ) : (
              <select
                id="replacementPrimarySelect"
                className="form-input"
                value={replacementId}
                onChange={(e) => {
                  setReplacementId(e.target.value);
                  setError('');
                }}
              >
                <option value="">Select Replacement Primary Mapping</option>
                {candidates.map((c) => (
                  <option key={c.id || c._id} value={c.id || c._id}>
                    {c.mapping_id} — {c.branch?.code} {c.branch?.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="disableEffectiveToInput">
            Effective To Date
          </label>
          <input
            id="disableEffectiveToInput"
            type="date"
            className="form-input"
            value={effectiveTo}
            onChange={(e) => setEffectiveTo(e.target.value)}
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          disabled={submitting || (isPrimary && candidates.length === 0)}
          onClick={handleConfirm}
        >
          <Power size={14} />
          {submitting ? 'Processing...' : isPrimary ? 'Replace & Disable' : 'Confirm Disable'}
        </button>
      </div>
    </Modal>
  );
}
