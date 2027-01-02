import React, { useEffect, useMemo, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import {
  createVillageMaster,
  updateVillageMaster,
  getNextVillageMasterCode,
} from '../../api/villageMasters.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const VILLAGE_STEPS = [
  { id: 'location', title: 'Village & Location', subtitle: 'State to PIN code' },
  { id: 'fpo', title: 'FPO & Capacity', subtitle: 'FPO, members, birds' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const GENERIC_PIN_REGEX = /^[A-Za-z0-9\-\s]{3,12}$/;

const QUANTITY_FIELDS = [
  { key: 'noOfMember', label: 'No. Of Member' },
  { key: 'totalProductionSpaceSqFt', label: 'Total Production Space (Sq. Ft.)', decimals: true },
  { key: 'totalPlacementCapacityBirds', label: 'Total Placement Capacity (Birds)' },
];

/** Keeps digits only (and up to two decimals where allowed). */
function cleanQuantity(value, decimals) {
  const text = decimals
    ? (value.replace(/[^\d.]/g, '').match(/^\d*(?:\.\d{0,2})?/) || [''])[0]
    : value.replace(/\D/g, '');
  return text.replace(/^0+(?=\d)/, '').slice(0, decimals ? 12 : 9);
}

const EMPTY_FORM = {
  countryName: 'India',
  stateName: '',
  district: '',
  tehsilName: '',
  blockName: '',
  villageName: '',
  pinCode: '',
  fpoId: '',
  fpoCode: '',
  fpoName: '',
  spAssigned: '',
  noOfMember: '',
  totalProductionSpaceSqFt: '',
  totalPlacementCapacityBirds: '',
};

export default function VillageMasterFormModal({ isOpen, onClose, initialData = null, fpos = [], onSaved }) {
  const isEdit = Boolean(initialData?.id || initialData?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [previewCode, setPreviewCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.countryName || 'India'), [form.countryName]);
  const districtOptions = useMemo(
    () => getDistrictOptions(form.countryName || 'India', form.stateName),
    [form.countryName, form.stateName]
  );

  // Active FPOs for selection; on edit also keep the currently linked FPO even if inactive
  const selectableFpos = useMemo(() => {
    const active = fpos.filter((f) => f.status === 'active');
    if (isEdit && initialData?.fpoId) {
      const hasCurrent = active.some((f) => String(f.id) === String(initialData.fpoId));
      if (!hasCurrent) {
        const current = fpos.find((f) => String(f.id) === String(initialData.fpoId));
        if (current) return [current, ...active];
      }
    }
    return active;
  }, [fpos, isEdit, initialData]);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setSubmitError('');

    if (isEdit && initialData) {
      setForm({
        countryName: initialData.countryName || 'India',
        stateName: initialData.stateName || '',
        district: initialData.district || '',
        tehsilName: initialData.tehsilName || '',
        blockName: initialData.blockName || '',
        villageName: initialData.villageName || '',
        pinCode: initialData.pinCode || '',
        fpoId: initialData.fpoId || '',
        fpoCode: initialData.fpoCode || '',
        fpoName: initialData.fpoName || '',
        spAssigned: initialData.spAssigned || '',
        noOfMember: String(initialData.noOfMember ?? 0),
        totalProductionSpaceSqFt: String(initialData.totalProductionSpaceSqFt ?? 0),
        totalPlacementCapacityBirds: String(initialData.totalPlacementCapacityBirds ?? 0),
      });
      setPreviewCode(initialData.villageCode || '');
    } else {
      setForm(EMPTY_FORM);
      setPreviewCode('Auto-generated');
      getNextVillageMasterCode()
        .then((res) => {
          if (res?.nextCode) setPreviewCode(res.nextCode);
        })
        .catch(() => {});
    }
  }, [isOpen, isEdit, initialData]);

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleCountryChange = (value) => {
    setForm((prev) => ({
      ...prev,
      countryName: value,
      stateName: '',
      district: '',
    }));
    clearFieldError('countryName');
    clearFieldError('stateName');
    clearFieldError('district');
    clearFieldError('pinCode');
  };

  const handleStateChange = (value) => {
    setForm((prev) => ({
      ...prev,
      stateName: value,
      district: '',
    }));
    clearFieldError('stateName');
    clearFieldError('district');
  };

  const handleFpoChange = (selectedFpoId) => {
    const matched = selectableFpos.find((f) => String(f.id) === String(selectedFpoId));
    setForm((prev) => ({
      ...prev,
      fpoId: matched ? matched.id : '',
      fpoCode: matched ? matched.fpoCode : '',
      fpoName: matched ? matched.fpoName : '',
    }));
    clearFieldError('fpoCode');
  };

  const handlePinChange = (value) => {
    const isIndia = String(form.countryName || 'India').trim().toLowerCase() === 'india';
    const sanitized = isIndia ? value.replace(/\D/g, '').slice(0, 6) : value.slice(0, 12);
    setForm((prev) => ({ ...prev, pinCode: sanitized }));
    clearFieldError('pinCode');
  };

  const collectErrors = () => {
    const errors = {};
    if (!String(form.countryName || '').trim()) errors.countryName = 'Country Name is required.';
    if (!String(form.stateName || '').trim()) errors.stateName = 'State Name is required.';
    if (!String(form.district || '').trim()) errors.district = 'District is required.';
    if (!String(form.tehsilName || '').trim()) errors.tehsilName = 'Tehsil Name is required.';
    if (!String(form.blockName || '').trim()) errors.blockName = 'Block Name is required.';
    if (!String(form.villageName || '').trim()) errors.villageName = 'Village Name is required.';

    const pin = String(form.pinCode || '').trim();
    const isIndia = String(form.countryName || 'India').trim().toLowerCase() === 'india';
    if (!pin) {
      errors.pinCode = 'Pin Code is required.';
    } else if (isIndia ? !INDIAN_PIN_REGEX.test(pin) : !GENERIC_PIN_REGEX.test(pin)) {
      errors.pinCode = isIndia
        ? 'Enter a valid 6-digit Indian PIN code (e.g., 466554).'
        : 'Enter a valid postal code (3–12 alphanumeric characters).';
    }

    if (!form.fpoId) {
      errors.fpoCode = 'FPO Code is required.';
    }

    return errors;
  };

  const validateClient = () => {
    const errors = collectErrors();
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateClient()) return;

    setSaving(true);
    try {
      const payload = {
        countryName: form.countryName.trim(),
        stateName: form.stateName.trim(),
        district: form.district.trim(),
        tehsilName: form.tehsilName.trim(),
        blockName: form.blockName.trim(),
        villageName: form.villageName.trim(),
        pinCode: form.pinCode.trim(),
        fpoId: form.fpoId,
        fpoCode: form.fpoCode,
        spAssigned: form.spAssigned.trim(),
        noOfMember: Number(form.noOfMember || 0),
        totalProductionSpaceSqFt: Number(form.totalProductionSpaceSqFt || 0),
        totalPlacementCapacityBirds: Number(form.totalPlacementCapacityBirds || 0),
      };

      const res = isEdit
        ? await updateVillageMaster(initialData.id || initialData._id, payload)
        : await createVillageMaster(payload);

      if (onSaved) onSaved(res?.village || null, isEdit);
      onClose();
    } catch (err) {
      const serverFieldErrors = err?.details?.fieldErrors;
      if (serverFieldErrors && typeof serverFieldErrors === 'object') {
        setFieldErrors(serverFieldErrors);
      }
      setSubmitError(err?.message || 'Failed to save Village Master record.');
    } finally {
      setSaving(false);
    }
  };

  const setValue = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    clearFieldError(key);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit Village — ${initialData?.villageCode || ''}` : 'Add New Village'}
      maxWidth="760px"
    >
      <StepperForm steps={VILLAGE_STEPS} native={false} getErrors={collectErrors} onErrors={setFieldErrors} errors={fieldErrors} onSubmit={handleSubmit}>
        <div style={{ padding: '1.25rem 1.5rem', maxHeight: '72vh', overflowY: 'auto' }}>
          {submitError && (
            <div style={{ marginBottom: '1rem' }}>
              <AlertBanner type="error" message={submitError} onDismiss={() => setSubmitError('')} />
            </div>
          )}

          <FormStep id="location">
          {/* Row 1: Auto-Generated Village Code + Mandatory Country & State */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.9rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Village Code <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}>(Auto-Generated)</span>
              </label>
              <input
                type="text"
                className="form-control"
                value={previewCode}
                readOnly
                disabled
                style={{ backgroundColor: '#f8fafc', fontWeight: 600, color: '#334155', fontFamily: 'monospace' }}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Country Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <select
                data-field="countryName" className={`form-control ${fieldErrors.countryName ? 'is-invalid' : ''}`}
                value={form.countryName}
                onChange={(e) => handleCountryChange(e.target.value)}
              >
                <option value="">Select Country</option>
                {countryOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {fieldErrors.countryName && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.countryName}</div>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                State Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              {stateOptions.length > 0 ? (
                <select
                  data-field="stateName" className={`form-control ${fieldErrors.stateName ? 'is-invalid' : ''}`}
                  value={form.stateName}
                  onChange={(e) => handleStateChange(e.target.value)}
                >
                  <option value="">Select State</option>
                  {stateOptions.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  data-field="stateName" className={`form-control ${fieldErrors.stateName ? 'is-invalid' : ''}`}
                  value={form.stateName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, stateName: e.target.value }));
                    clearFieldError('stateName');
                  }}
                  placeholder="Enter State Name"
                />
              )}
              {fieldErrors.stateName && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.stateName}</div>
              )}
            </div>
          </div>

          {/* Row 2: District, Tehsil Name, Block Name */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.9rem', marginTop: '0.95rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                District <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                list="vm-district-options"
                data-field="district" className={`form-control ${fieldErrors.district ? 'is-invalid' : ''}`}
                value={form.district}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, district: e.target.value }));
                  clearFieldError('district');
                }}
                placeholder="Select or enter District"
              />
              <datalist id="vm-district-options">
                {districtOptions.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
              {fieldErrors.district && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.district}</div>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Tehsil Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                data-field="tehsilName" className={`form-control ${fieldErrors.tehsilName ? 'is-invalid' : ''}`}
                value={form.tehsilName}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, tehsilName: e.target.value }));
                  clearFieldError('tehsilName');
                }}
                placeholder="Enter Tehsil Name"
              />
              {fieldErrors.tehsilName && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.tehsilName}</div>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Block Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                data-field="blockName" className={`form-control ${fieldErrors.blockName ? 'is-invalid' : ''}`}
                value={form.blockName}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, blockName: e.target.value }));
                  clearFieldError('blockName');
                }}
                placeholder="Enter Block Name"
              />
              {fieldErrors.blockName && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.blockName}</div>
              )}
            </div>
          </div>

          {/* Row 3: Village Name, Pin Code */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.9rem', marginTop: '0.95rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Village Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                data-field="villageName" className={`form-control ${fieldErrors.villageName ? 'is-invalid' : ''}`}
                value={form.villageName}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, villageName: e.target.value }));
                  clearFieldError('villageName');
                }}
                placeholder="Enter Village Name"
              />
              {fieldErrors.villageName && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.villageName}</div>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Pin Code <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                data-field="pinCode" className={`form-control ${fieldErrors.pinCode ? 'is-invalid' : ''}`}
                value={form.pinCode}
                onChange={(e) => handlePinChange(e.target.value)}
                placeholder={String(form.countryName || 'India').toLowerCase() === 'india' ? '6-digit PIN' : 'Postal Code'}
              />
              {fieldErrors.pinCode && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.pinCode}</div>
              )}
            </div>
          </div>
          </FormStep>

          <FormStep id="fpo">
          {/* Row 4: FPO Code (Mandatory dropdown) + FPO Name (Auto-Filled) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.9rem', marginTop: '0.95rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                FPO Code <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <select
                data-field="fpoCode" className={`form-control ${fieldErrors.fpoCode ? 'is-invalid' : ''}`}
                value={form.fpoId}
                onChange={(e) => handleFpoChange(e.target.value)}
              >
                <option value="">Select FPO Code</option>
                {selectableFpos.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fpoCode}{f.status !== 'active' ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.fpoCode && (
                <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.fpoCode}</div>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                FPO Name <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}>(Auto-Filled)</span>
              </label>
              <input
                type="text"
                className="form-control"
                value={form.fpoName}
                readOnly
                disabled
                placeholder="Auto-filled after selecting FPO Code"
                style={{ backgroundColor: '#f8fafc', color: '#334155' }}
              />
            </div>
          </div>

          {/* Row 5: Service Provider, Members & Capacity */}
          <div
            style={{
              marginTop: '1.1rem',
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
            }}
          >
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b', marginBottom: '0.6rem' }}>
              Service Provider, Members & Capacity (Optional)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.9rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="vm-spAssigned">SP Assigned</label>
                <input
                  id="vm-spAssigned"
                  type="text"
                  data-field="spAssigned" className={`form-control ${fieldErrors.spAssigned ? 'is-invalid' : ''}`}
                  value={form.spAssigned}
                  onChange={(e) => setValue('spAssigned', e.target.value)}
                  placeholder="Enter Service Provider name"
                  maxLength={150}
                />
                {fieldErrors.spAssigned && (
                  <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors.spAssigned}</div>
                )}
              </div>
              {QUANTITY_FIELDS.map(({ key, label, decimals }) => (
                <div key={key} className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor={`vm-${key}`}>{label}</label>
                  <input
                    id={`vm-${key}`}
                    type="text"
                    inputMode={decimals ? 'decimal' : 'numeric'}
                    data-field={key} className={`form-control ${fieldErrors[key] ? 'is-invalid' : ''}`}
                    value={form[key]}
                    onChange={(e) => setValue(key, cleanQuantity(e.target.value, decimals))}
                    placeholder="0"
                  />
                  {fieldErrors[key] && (
                    <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{fieldErrors[key]}</div>
                  )}
                </div>
              ))}
            </div>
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
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Update Village' : 'Save Village'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
