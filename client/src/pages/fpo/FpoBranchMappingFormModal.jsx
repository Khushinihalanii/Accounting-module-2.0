import React, { useEffect, useMemo, useState } from 'react';
import { Save, Star, Link2 } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import { createFpoBranchMapping, updateFpoBranchMapping } from '../../api/fpoBranchMappings.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MAPPING_STEPS = [
  { id: 'mapping', title: 'FPO & Branch', subtitle: 'What is linked' },
  { id: 'period', title: 'Period & Notes', subtitle: 'Dates and primary' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const MAPPING_FIELD_IDS = {
  fpo: 'fbmFpoSelect',
  company: 'fbmCompanySelect',
  branch: 'fbmBranchSelect',
  effectiveFrom: 'fbmEffectiveFrom',
  effectiveTo: 'fbmEffectiveTo',
};

const STEP_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.95rem 1.15rem' };

function toDateInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function FpoBranchMappingFormModal({
  isOpen,
  onClose,
  onSuccess,
  editingMapping = null,
  lookups = { fpos: [], companies: [], branches: [] },
}) {
  const { notify } = useNotification();
  const isEditing = Boolean(editingMapping?.id || editingMapping?._id);

  const [fpoId, setFpoId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [effectiveTo, setEffectiveTo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (isEditing && editingMapping) {
      setFpoId(editingMapping.fpo_id || '');
      setCompanyId(editingMapping.company_id || '');
      setBranchId(editingMapping.branch_id || '');
      setIsPrimary(Boolean(editingMapping.is_primary));
      setEffectiveFrom(toDateInput(editingMapping.effective_from));
      setEffectiveTo(toDateInput(editingMapping.effective_to));
      setNotes(editingMapping.notes || '');
    } else {
      const defaultCompany = lookups.companies.length === 1 ? lookups.companies[0]._id : '';
      setFpoId('');
      setCompanyId(defaultCompany);
      setBranchId('');
      setIsPrimary(true);
      setEffectiveFrom(new Date().toISOString().slice(0, 10));
      setEffectiveTo('');
      setNotes('');
    }
  }, [isOpen, isEditing, editingMapping, lookups.companies]);

  const selectedFpo = useMemo(
    () => lookups.fpos.find((f) => String(f._id) === String(fpoId)) || null,
    [lookups.fpos, fpoId]
  );

  // If the selected FPO is company-scoped, lock Company to that FPO's company
  const lockedCompanyId = selectedFpo?.company ? String(selectedFpo.company) : '';
  const effectiveCompanyId = isEditing ? companyId : (lockedCompanyId || companyId);

  const availableBranches = useMemo(() => {
    if (!effectiveCompanyId) return [];
    return lookups.branches.filter((b) => String(b.company) === String(effectiveCompanyId));
  }, [lookups.branches, effectiveCompanyId]);

  const requiresPrimaryOnCreate = !isEditing && Boolean(selectedFpo) && !selectedFpo.hasPrimaryBranch;
  const resolvedIsPrimary = requiresPrimaryOnCreate ? true : isPrimary;

  const handleFpoChange = (nextFpoId) => {
    setFpoId(nextFpoId);
    setError('');
    const fpoObj = lookups.fpos.find((f) => String(f._id) === String(nextFpoId));
    if (fpoObj) {
      if (fpoObj.company) {
        setCompanyId(String(fpoObj.company));
        setBranchId('');
      }
      if (!fpoObj.hasPrimaryBranch) {
        setIsPrimary(true);
      } else {
        setIsPrimary(false);
      }
    }
  };

  const handleCompanyChange = (nextCompanyId) => {
    setCompanyId(nextCompanyId);
    setBranchId('');
    setError('');
  };

  const collectErrors = () => {
    const errors = {};
    if (!isEditing) {
      if (!fpoId) errors.fpo = 'Please select an active FPO.';
      if (!effectiveCompanyId) errors.company = 'Please select an active Company.';
      if (!branchId) errors.branch = 'Please select an active Branch.';
    }
    if (!effectiveFrom) {
      errors.effectiveFrom = 'Effective From date is required.';
    } else if (effectiveTo && new Date(effectiveTo) < new Date(effectiveFrom)) {
      errors.effectiveTo = 'Effective To date must be on or after Effective From date.';
    }
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const [firstError] = Object.values(collectErrors());
    if (firstError) return setError(firstError);

    setSaving(true);
    setError('');

    try {
      if (isEditing) {
        await updateFpoBranchMapping(editingMapping.id || editingMapping._id, {
          effective_from: effectiveFrom,
          effective_to: effectiveTo || null,
          notes: notes.trim(),
        });
        notify.success(`Mapping ${editingMapping.mapping_id} updated successfully.`);
      } else {
        const res = await createFpoBranchMapping({
          fpo_id: fpoId,
          company_id: effectiveCompanyId,
          branch_id: branchId,
          is_primary: resolvedIsPrimary,
          effective_from: effectiveFrom,
          effective_to: effectiveTo || null,
          notes: notes.trim(),
        });
        notify.success(`Branch mapping ${res?.mapping?.mapping_id || ''} created successfully.`);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save FPO Branch Mapping.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEditing ? `Edit Mapping — ${editingMapping?.mapping_id || ''}` : 'Add FPO Branch Mapping'}
      maxWidth="660px"
      width="94vw"
    >
      <StepperForm steps={MAPPING_STEPS} getErrors={collectErrors} fieldIds={MAPPING_FIELD_IDS} onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
        <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && <AlertBanner error={error} showToast={false} />}

          <FormStep id="mapping" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {isEditing && (
            <AutoCodeField
              label="Mapping ID"
              value={editingMapping?.mapping_id || ''}
              isEditing
              compactBadge
              hint="Permanent business mapping reference"
            />
          )}

          <div style={STEP_GRID}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="fbmFpoSelect">
                FPO
              </label>
              {isEditing ? (
                <input
                  type="text"
                  className="form-input"
                  disabled
                  value={
                    editingMapping?.fpo
                      ? `${editingMapping.fpo.fpoCode} — ${editingMapping.fpo.fpoName}`
                      : editingMapping?.fpo_id || ''
                  }
                />
              ) : (
                <select
                  id="fbmFpoSelect"
                  className="form-input"
                  value={fpoId}
                  onChange={(e) => handleFpoChange(e.target.value)}
                >
                  <option value="">Select Active FPO</option>
                  {lookups.fpos.map((f) => (
                    <option key={f._id} value={f._id}>
                      {f.fpoCode} — {f.fpoName}
                      {!f.hasPrimaryBranch ? ' (Needs Primary)' : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="fbmCompanySelect">
                Company
              </label>
              {isEditing ? (
                <input
                  type="text"
                  className="form-input"
                  disabled
                  value={editingMapping?.company?.name || editingMapping?.company_id || ''}
                />
              ) : (
                <select
                  id="fbmCompanySelect"
                  className="form-input"
                  value={effectiveCompanyId}
                  disabled={Boolean(lockedCompanyId)}
                  onChange={(e) => handleCompanyChange(e.target.value)}
                >
                  <option value="">Select Active Company</option>
                  {lookups.companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}{c.code ? ` (${c.code})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
              <label className="form-label required" htmlFor="fbmBranchSelect">
                Branch
              </label>
              {isEditing ? (
                <input
                  type="text"
                  className="form-input"
                  disabled
                  value={
                    editingMapping?.branch
                      ? `${editingMapping.branch.code} — ${editingMapping.branch.name}`
                      : editingMapping?.branch_id || ''
                  }
                />
              ) : (
                <select
                  id="fbmBranchSelect"
                  className="form-input"
                  value={branchId}
                  disabled={!effectiveCompanyId}
                  onChange={(e) => {
                    setBranchId(e.target.value);
                    setError('');
                  }}
                >
                  <option value="">
                    {effectiveCompanyId ? 'Select Active Branch' : 'Select Company First'}
                  </option>
                  {availableBranches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.code} — {b.name}{b.city ? ` (${b.city}${b.state ? `, ${b.state}` : ''})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

          </div>
          </FormStep>

          <FormStep id="period" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={STEP_GRID}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="fbmEffectiveFrom">
                Effective From
              </label>
              <input
                id="fbmEffectiveFrom"
                type="date"
                className="form-input"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="fbmEffectiveTo">
                Effective To <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
              </label>
              <input
                id="fbmEffectiveTo"
                type="date"
                className="form-input"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
              />
            </div>
          </div>

          {!isEditing && (
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.75rem 0.9rem',
                borderRadius: '8px',
                border: `1px solid ${resolvedIsPrimary ? '#93c5fd' : '#e2e8f0'}`,
                backgroundColor: resolvedIsPrimary ? '#eff6ff' : '#f8fafc',
                cursor: requiresPrimaryOnCreate ? 'not-allowed' : 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={resolvedIsPrimary}
                disabled={requiresPrimaryOnCreate}
                onChange={(e) => setIsPrimary(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>
                  <Star size={14} color="#2563eb" />
                  <span>Set as Primary Branch for this FPO</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '0.15rem' }}>
                  {requiresPrimaryOnCreate
                    ? 'Required: The first active branch mapping for an active FPO must be its Primary Branch.'
                    : 'If enabled, the existing Primary Branch will be demoted atomically while keeping it active.'}
                </div>
              </div>
            </label>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="fbmNotes">
              Notes <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
            </label>
            <textarea
              id="fbmNotes"
              rows={2}
              className="form-input"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional governance or effective-date remarks"
            />
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            padding: '0.9rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <StepperActions disabled={saving}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              {isEditing ? <Save size={15} /> : <Link2 size={15} />}
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Mapping'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
