import React, { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import { createVillage, updateVillage, getNextVillageCode } from '../../api/villages.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const VILLAGE_STEPS = [
  { id: 'village', title: 'Village Details', subtitle: 'Name and location' },
  { id: 'mapping', title: 'FPO & Branch', subtitle: 'Mapping and remarks' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const VILLAGE_FIELD_IDS = {
  village_name: 'vilNameInput',
  lgd_village_code: 'vilLgdInput',
  state: 'vilStateInput',
  district: 'vilDistrictInput',
  tehsil: 'vilTehsilInput',
  pincode: 'vilPinInput',
  fpo_id: 'vilFpoSelect',
  branch_id: 'vilBranchSelect',
};

const STEP_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.95rem 1.15rem' };

const PIN_REGEX = /^[1-9][0-9]{5}$/;

export default function VillageFormModal({
  isOpen,
  onClose,
  onSuccess,
  editingVillage = null,
  lookups = { fpos: [], mappedBranchesByFpo: {} },
}) {
  const { notify } = useNotification();
  const isEditing = Boolean(editingVillage?.id || editingVillage?._id);
  const villageRecordId = editingVillage?.id || editingVillage?._id || '';

  const [villageCode, setVillageCode] = useState('');
  const [loadingCode, setLoadingCode] = useState(false);
  const [lgdCode, setLgdCode] = useState('');
  const [villageName, setVillageName] = useState('');
  const [state, setState] = useState('Madhya Pradesh');
  const [district, setDistrict] = useState('');
  const [tehsil, setTehsil] = useState('');
  const [pincode, setPincode] = useState('');
  const [fpoId, setFpoId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setErrors({});
    setSubmitError('');
    setRemarks('');

    if (isEditing && editingVillage) {
      setVillageCode(editingVillage.village_code || '');
      setLgdCode(editingVillage.lgd_village_code || '');
      setVillageName(editingVillage.village_name || '');
      setState(editingVillage.state || '');
      setDistrict(editingVillage.district || '');
      setTehsil(editingVillage.tehsil || '');
      setPincode(editingVillage.pincode || '');
      setFpoId(editingVillage.fpo_id || '');
      setBranchId(editingVillage.branch_id || '');
    } else {
      setVillageCode('');
      setLgdCode('');
      setVillageName('');
      setState('Madhya Pradesh');
      setDistrict('');
      setTehsil('');
      setPincode('');
      setFpoId('');
      setBranchId('');
      setLoadingCode(true);
      getNextVillageCode()
        .then((res) => {
          if (!active) return;
          setVillageCode(res?.nextCode || '');
        })
        .catch(() => {
          if (!active) return;
          setVillageCode('');
        })
        .finally(() => {
          if (active) setLoadingCode(false);
        });
    }

    return () => {
      active = false;
    };
  }, [isOpen, isEditing, editingVillage]);

  const mappedBranches = useMemo(() => {
    if (!fpoId) return [];
    return lookups.mappedBranchesByFpo?.[String(fpoId)] || [];
  }, [lookups.mappedBranchesByFpo, fpoId]);

  const handleFpoChange = (nextFpoId) => {
    setFpoId(nextFpoId);
    setBranchId('');
    setErrors((prev) => ({ ...prev, fpo_id: undefined, branch_id: undefined }));
  };

  const collectErrors = () => {
    const next = {};
    if (!villageName.trim() || villageName.trim().length < 2) next.village_name = 'Village Name is required (min 2 chars).';
    if (!state.trim()) next.state = 'State is required.';
    if (!district.trim()) next.district = 'District is required.';
    if (!tehsil.trim()) next.tehsil = 'Tehsil is required.';
    if (!PIN_REGEX.test(pincode.trim())) next.pincode = 'Enter a valid 6-digit Indian PIN Code.';
    if (lgdCode.trim() && !/^[A-Z0-9-]{2,30}$/i.test(lgdCode.trim())) {
      next.lgd_village_code = 'LGD Code must be 2–30 alphanumeric/hyphen characters.';
    }
    if (!fpoId) next.fpo_id = 'Select an active FPO.';
    if (!branchId) next.branch_id = 'Select an actively mapped Branch.';
    return next;
  };

  const validate = () => {
    const next = collectErrors();
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!validate()) {
      setSubmitError('Please fix the highlighted validation errors.');
      return;
    }

    setSaving(true);
    setSubmitError('');

    const payload = {
      village_name: villageName.trim(),
      lgd_village_code: lgdCode.trim().toUpperCase(),
      state: state.trim(),
      district: district.trim(),
      tehsil: tehsil.trim(),
      pincode: pincode.trim(),
      fpo_id: fpoId,
      branch_id: branchId,
      ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
    };

    try {
      if (isEditing) {
        const res = await updateVillage(villageRecordId, payload);
        notify.success(`Village "${res?.village?.village_name || payload.village_name}" updated.`);
      } else {
        const res = await createVillage(payload);
        notify.success(`Village "${res?.village?.village_name}" (${res?.village?.village_code}) created.`);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      if (err?.details && typeof err.details === 'object') {
        setErrors((prev) => ({ ...prev, ...err.details }));
      }
      setSubmitError(err?.message || 'Failed to save village.');
    } finally {
      setSaving(false);
    }
  };

  const errLine = (key) =>
    errors[key] ? (
      <div style={{ color: '#dc2626', fontSize: '0.74rem', marginTop: '0.2rem' }}>{errors[key]}</div>
    ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEditing ? `Edit Village — ${villageCode}` : 'Add New Village'}
      maxWidth="720px"
      width="94vw"
    >
      <StepperForm steps={VILLAGE_STEPS} getErrors={collectErrors} onErrors={setErrors} errors={errors} fieldIds={VILLAGE_FIELD_IDS} onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
        <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {submitError && <AlertBanner error={submitError} showToast={false} />}

          <FormStep id="village" style={STEP_GRID}>
            <AutoCodeField
              label="Village Code"
              value={villageCode}
              loading={loadingCode}
              isEditing={isEditing}
              compactBadge
              hint={isEditing ? 'Immutable internal Village ID' : 'Auto-assigned VIL-NNN format'}
            />

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="vilLgdInput">
                LGD Village Code <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
              </label>
              <input
                id="vilLgdInput"
                type="text"
                className="form-input"
                style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                value={lgdCode}
                onChange={(e) => setLgdCode(e.target.value.toUpperCase())}
                placeholder="Official govt. LGD code"
                maxLength={30}
              />
              {errLine('lgd_village_code')}
            </div>

            <div className="form-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
              <label className="form-label required" htmlFor="vilNameInput">
                Village Name
              </label>
              <input
                id="vilNameInput"
                type="text"
                className="form-input"
                value={villageName}
                onChange={(e) => setVillageName(e.target.value)}
                placeholder="e.g. Kolar Kalan"
                maxLength={120}
              />
              {errLine('village_name')}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilStateInput">
                State
              </label>
              <input
                id="vilStateInput"
                type="text"
                className="form-input"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="e.g. Madhya Pradesh"
              />
              {errLine('state')}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilDistrictInput">
                District
              </label>
              <input
                id="vilDistrictInput"
                type="text"
                className="form-input"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g. Sehore"
              />
              {errLine('district')}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilTehsilInput">
                Tehsil
              </label>
              <input
                id="vilTehsilInput"
                type="text"
                className="form-input"
                value={tehsil}
                onChange={(e) => setTehsil(e.target.value)}
                placeholder="e.g. Ashta"
              />
              {errLine('tehsil')}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilPinInput">
                PIN Code
              </label>
              <input
                id="vilPinInput"
                type="text"
                className="form-input"
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit Indian PIN"
                maxLength={6}
              />
              {errLine('pincode')}
            </div>

          </FormStep>

          <FormStep id="mapping" style={STEP_GRID}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilFpoSelect">
                FPO
              </label>
              <select
                id="vilFpoSelect"
                className="form-input"
                value={fpoId}
                onChange={(e) => handleFpoChange(e.target.value)}
              >
                <option value="">Select Active FPO</option>
                {lookups.fpos.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.fpoCode} — {f.fpoName}
                  </option>
                ))}
              </select>
              {errLine('fpo_id')}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" htmlFor="vilBranchSelect">
                Mapped Branch
              </label>
              <select
                id="vilBranchSelect"
                className="form-input"
                value={branchId}
                disabled={!fpoId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setErrors((prev) => ({ ...prev, branch_id: undefined }));
                }}
              >
                <option value="">
                  {!fpoId
                    ? 'Select FPO First'
                    : mappedBranches.length === 0
                      ? 'No active branches mapped in Phase 2'
                      : 'Select Mapped Branch'}
                </option>
                {mappedBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.code} — {b.name}{b.is_primary ? ' (Primary)' : ''}
                  </option>
                ))}
              </select>
              {errLine('branch_id')}
            </div>

            <div className="form-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
              <label className="form-label" htmlFor="vilRemarksInput">
                Remarks <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
              </label>
              <input
                id="vilRemarksInput"
                type="text"
                className="form-input"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional note recorded in mapping history"
                maxLength={300}
              />
            </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.9rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <StepperActions disabled={saving}>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Save size={15} />
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Village'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
