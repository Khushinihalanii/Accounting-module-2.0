import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ShieldCheck,
  MapPin,
  Image as ImageIcon,
  Upload,
  Trash2,
  Copy,
  Save,
} from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import FpoLogoPreview from './FpoLogoPreview.jsx';
import {
  createFpo,
  updateFpo,
  getNextFpoCode,
  getFpoById,
  uploadFpoLogo,
} from '../../api/fpos.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const FPO_STEPS = [
  { id: 'basic', title: 'Basic Information', subtitle: 'Name and registration' },
  { id: 'statutory', title: 'Statutory', subtitle: 'PAN, TAN, GST' },
  { id: 'address', title: 'Address & Contact', subtitle: 'Location and contact' },
  { id: 'branding', title: 'Logo & Status', subtitle: 'Branding' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const FPO_FIELD_IDS = {
  fpoName: 'fpoNameInput',
  registeredUnder: 'fpoRegUnderSelect',
  dateOfIncorporation: 'fpoIncorpDateInput',
  cinOrRegNo: 'fpoCinRegInput',
  faceValuePerShare: 'fpoFaceValueInput',
  pan: 'fpoPanInput',
  tan: 'fpoTanInput',
  gstin: 'fpoGstinInput',
  pfRegistrationCode: 'fpoPfInput',
  esicRegistrationCode: 'fpoEsicInput',
  professionalTaxNo: 'fpoPtInput',
  registeredAddress: 'fpoRegAddrInput',
  officeAddress: 'fpoOfficeAddrInput',
  communicationAddress: 'fpoCommAddrInput',
  country: 'fpoCountrySelect',
  state: 'fpoStateInput',
  district: 'fpoDistrictInput',
  pinCode: 'fpoPinCodeInput',
  mobile: 'fpoMobileInput',
  officialEmail: 'fpoOfficialEmailInput',
  personalEmail: 'fpoPersonalEmailInput',
};

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CIN_REGEX = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const GENERIC_PIN_REGEX = /^[A-Za-z0-9\-\s]{3,12}$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const EMAIL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]{0,62}[a-zA-Z0-9])?@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,24}$/;

const EMPTY_FORM = {
  fpoCode: '',
  fpoName: '',
  registeredUnder: '',
  dateOfIncorporation: '',
  cinOrRegNo: '',
  faceValuePerShare: '',
  pan: '',
  tan: '',
  gstin: '',
  pfRegistrationCode: '',
  esicRegistrationCode: '',
  professionalTaxNo: '',
  registeredAddress: '',
  officeAddress: '',
  communicationAddress: '',
  country: 'India',
  state: '',
  district: '',
  pinCode: '',
  mobile: '',
  officialEmail: '',
  personalEmail: '',
  logo: null,
  status: 'active',
};

function toDateInputValue(rawDate) {
  if (!rawDate) return '';
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** Finds the option for a saved value, also when it was saved under an earlier name. */
function findRegistrationType(value, registrationTypes) {
  const clean = String(value || '').trim().toLowerCase();
  if (!clean) return null;
  return (
    registrationTypes.find((item) =>
      [item.label, item.code, ...(item.aliases || [])].some((name) => String(name || '').toLowerCase() === clean)
    ) || null
  );
}

/** Keeps a saved value selectable when its spelling is not in the list. */
function withSavedValue(options, value) {
  return value && !options.includes(value) ? [value, ...options] : options;
}

const sectionHeaderStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.5rem',
  paddingBottom: '0.55rem',
  marginBottom: '0.9rem',
  borderBottom: '1px solid #e2e8f0',
  color: '#0f172a',
  fontSize: '0.82rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const grid2Style = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: '0.95rem 1.15rem',
};

export default function FpoFormModal({
  isOpen,
  onClose,
  onSuccess,
  editingFpo = null,
  registrationTypes = [],
}) {
  const { notify } = useNotification();
  const isEditing = Boolean(editingFpo?.id || editingFpo?._id);
  const fpoId = editingFpo?.id || editingFpo?._id || '';

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [loadingInit, setLoadingInit] = useState(false);
  const [loadingNextCode, setLoadingNextCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [localLogoBlobUrl, setLocalLogoBlobUrl] = useState('');
  const [previousRegisteredUnder, setPreviousRegisteredUnder] = useState('');
  const fileInputRef = useRef(null);

  const countryOptions = useMemo(() => withSavedValue(getCountryOptions(), form.country), [form.country]);
  const stateOptions = useMemo(() => getStateOptions(form.country), [form.country]);
  const districtOptions = useMemo(() => getDistrictOptions(form.country, form.state), [form.country, form.state]);
  const isIndia = form.country.trim().toLowerCase() === 'india';

  useEffect(() => {
    return () => {
      if (localLogoBlobUrl) URL.revokeObjectURL(localLogoBlobUrl);
    };
  }, [localLogoBlobUrl]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setErrors({});
    setSubmitError('');
    setPreviousRegisteredUnder('');

    if (localLogoBlobUrl) {
      URL.revokeObjectURL(localLogoBlobUrl);
      setLocalLogoBlobUrl('');
    }

    if (isEditing && fpoId) {
      setLoadingInit(true);
      getFpoById(fpoId)
        .then((res) => {
          if (!active) return;
          const doc = res?.fpo || editingFpo;
          const savedAct = doc.registeredUnder || '';
          const regType = findRegistrationType(savedAct, registrationTypes);
          // An Act that is no longer offered has to be chosen again; show what was saved.
          if (savedAct && !regType && registrationTypes.length > 0) setPreviousRegisteredUnder(savedAct);
          setForm({
            fpoCode: doc.fpoCode || '',
            fpoName: doc.fpoName || '',
            registeredUnder: regType?.label || (registrationTypes.length === 0 ? savedAct : ''),
            dateOfIncorporation: toDateInputValue(doc.dateOfIncorporation),
            cinOrRegNo: doc.cinOrRegNo || '',
            faceValuePerShare:
              doc.faceValuePerShare !== undefined && doc.faceValuePerShare !== null
                ? String(doc.faceValuePerShare)
                : '',
            pan: doc.pan || '',
            tan: doc.tan || '',
            gstin: doc.gstin || '',
            pfRegistrationCode: doc.pfRegistrationCode || '',
            esicRegistrationCode: doc.esicRegistrationCode || '',
            professionalTaxNo: doc.professionalTaxNo || '',
            registeredAddress: doc.registeredAddress || '',
            officeAddress: doc.officeAddress || '',
            communicationAddress: doc.communicationAddress || '',
            country: doc.country || 'India',
            state: doc.state || '',
            district: doc.district || '',
            pinCode: doc.pinCode || '',
            mobile: doc.mobile || '',
            officialEmail: doc.officialEmail || '',
            personalEmail: doc.personalEmail || '',
            logo: doc.logo || null,
            status: doc.status || 'active',
          });
        })
        .catch((err) => {
          if (!active) return;
          setSubmitError(err?.message || 'Failed to load FPO profile details.');
        })
        .finally(() => {
          if (active) setLoadingInit(false);
        });
    } else {
      setForm({
        ...EMPTY_FORM,
        registeredUnder: registrationTypes[0]?.label || '',
      });
      setLoadingNextCode(true);
      getNextFpoCode()
        .then((res) => {
          if (!active) return;
          setForm((prev) => ({ ...prev, fpoCode: res?.nextCode || '' }));
        })
        .catch(() => {
          if (!active) return;
          setForm((prev) => ({ ...prev, fpoCode: '' }));
        })
        .finally(() => {
          if (active) setLoadingNextCode(false);
        });
    }

    return () => {
      active = false;
    };
  }, [isOpen, isEditing, fpoId, registrationTypes]);

  const selectedRegSpec = findRegistrationType(form.registeredUnder, registrationTypes);
  const expectsCin =
    selectedRegSpec?.idType === 'CIN' ||
    (/companies act|producer company|section 8/i.test(form.registeredUnder || '') &&
      !/cooperative|society|trust/i.test(form.registeredUnder || ''));

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const setLocation = (changes) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(changes)) delete next[key];
      return next;
    });
    if (submitError) setSubmitError('');
  };

  const handleLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_MIME_TYPES.has((file.type || '').toLowerCase()) || !['png', 'jpg', 'jpeg'].includes(ext)) {
      setErrors((prev) => ({
        ...prev,
        logo: 'Only PNG, JPG, and JPEG files are allowed for the FPO logo.',
      }));
      e.target.value = '';
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrors((prev) => ({
        ...prev,
        logo: 'FPO logo file size must not exceed 2 MB.',
      }));
      e.target.value = '';
      return;
    }

    setUploadingLogo(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.logo;
      return next;
    });

    try {
      const previewUrl = URL.createObjectURL(file);
      if (localLogoBlobUrl) URL.revokeObjectURL(localLogoBlobUrl);
      setLocalLogoBlobUrl(previewUrl);

      const uploadRes = await uploadFpoLogo(file);
      setForm((prev) => ({ ...prev, logo: uploadRes?.logo || null }));
    } catch (err) {
      if (localLogoBlobUrl) {
        URL.revokeObjectURL(localLogoBlobUrl);
        setLocalLogoBlobUrl('');
      }
      setErrors((prev) => ({
        ...prev,
        logo: err?.message || 'Unable to upload FPO logo.',
      }));
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleRemoveLogo = () => {
    if (localLogoBlobUrl) {
      URL.revokeObjectURL(localLogoBlobUrl);
      setLocalLogoBlobUrl('');
    }
    setField('logo', null);
  };

  const collectErrors = () => {
    const nextErrors = {};

    const name = form.fpoName.trim();
    if (!name) nextErrors.fpoName = 'FPO Name is required.';
    else if (!/[a-zA-Z]/.test(name) || name.length < 3) {
      nextErrors.fpoName = 'FPO Name must be at least 3 characters and include letters.';
    }

    if (!form.registeredUnder.trim()) {
      nextErrors.registeredUnder = 'Registered Under type is required.';
    }

    if (!form.dateOfIncorporation) {
      nextErrors.dateOfIncorporation = 'Date of Incorporation / Registration is required.';
    } else {
      const dt = new Date(form.dateOfIncorporation);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      if (Number.isNaN(dt.getTime()) || dt > todayEnd || dt.getFullYear() < 1850) {
        nextErrors.dateOfIncorporation = 'Enter a valid incorporation/registration date (not in the future).';
      }
    }

    const cin = form.cinOrRegNo.trim().toUpperCase();
    if (!cin) {
      nextErrors.cinOrRegNo = 'CIN / Registration No. is required.';
    } else if (expectsCin && !CIN_REGEX.test(cin)) {
      nextErrors.cinOrRegNo = 'Must be a valid 21-character MCA CIN (e.g. U01110MP2020PTC051234).';
    } else if (!expectsCin && (cin.length < 3 || !/[A-Z0-9]{2}/.test(cin))) {
      nextErrors.cinOrRegNo = 'Enter a valid Registration Number (minimum 3 characters).';
    }

    if (form.faceValuePerShare === '' || form.faceValuePerShare === null) {
      nextErrors.faceValuePerShare = 'Face Value per Share (Rs.) is required.';
    } else {
      const fv = Number(form.faceValuePerShare);
      if (!Number.isFinite(fv) || fv < 0) {
        nextErrors.faceValuePerShare = 'Face Value per Share cannot be negative.';
      }
    }

    const pan = form.pan.trim().toUpperCase();
    if (!pan) nextErrors.pan = 'PAN No. is required.';
    else if (!PAN_REGEX.test(pan)) nextErrors.pan = 'PAN No. must match format AAAAA9999A.';

    const tan = form.tan.trim().toUpperCase();
    if (!tan) nextErrors.tan = 'TAN No. is required.';
    else if (!TAN_REGEX.test(tan)) nextErrors.tan = 'TAN No. must match format AAAA99999A.';

    const gstin = form.gstin.trim().toUpperCase();
    if (gstin) {
      if (!GSTIN_REGEX.test(gstin)) {
        nextErrors.gstin = 'GST No. must be a valid 15-character GSTIN.';
      } else if (PAN_REGEX.test(pan) && gstin.slice(2, 12) !== pan) {
        nextErrors.gstin = 'GST No. characters 3 to 12 must match PAN No.';
      }
    }

    if (!form.registeredAddress.trim() || form.registeredAddress.trim().length < 5) {
      nextErrors.registeredAddress = 'Registered Address is required (min 5 characters).';
    }
    if (!form.officeAddress.trim() || form.officeAddress.trim().length < 5) {
      nextErrors.officeAddress = 'Office Address is required (min 5 characters).';
    }
    if (!form.communicationAddress.trim() || form.communicationAddress.trim().length < 5) {
      nextErrors.communicationAddress = 'Communication Address is required (min 5 characters).';
    }

    if (!form.country.trim()) nextErrors.country = 'Country is required.';
    if (!form.state.trim()) nextErrors.state = 'State Name is required.';
    if (!form.district.trim()) nextErrors.district = 'District is required.';
    const pinCode = form.pinCode.trim();
    if (!pinCode) {
      nextErrors.pinCode = 'Pin Code is required.';
    } else if (isIndia ? !INDIAN_PIN_REGEX.test(pinCode) : !GENERIC_PIN_REGEX.test(pinCode)) {
      nextErrors.pinCode = isIndia
        ? 'Enter a valid 6-digit Pin Code (e.g. 466001).'
        : 'Enter a valid postal code (3 to 12 letters or digits).';
    }

    const cleanMobile = form.mobile.trim().replace(/[\s\-()]/g, '').replace(/^(?:\+?91|0)/, '');
    if (!cleanMobile) {
      nextErrors.mobile = 'Mobile No. is required.';
    } else if (!MOBILE_REGEX.test(cleanMobile)) {
      nextErrors.mobile = 'Mobile No. must be a valid 10-digit Indian mobile number starting with 6-9.';
    }

    const officialEmail = form.officialEmail.trim().toLowerCase();
    if (!officialEmail) {
      nextErrors.officialEmail = 'Official Email is required.';
    } else if (!EMAIL_REGEX.test(officialEmail)) {
      nextErrors.officialEmail = 'Enter a valid Official Email address.';
    }

    const personalEmail = form.personalEmail.trim().toLowerCase();
    if (personalEmail && !EMAIL_REGEX.test(personalEmail)) {
      nextErrors.personalEmail = 'Enter a valid Personal Email address.';
    }

    return nextErrors;
  };

  const validateClientForm = () => {
    const nextErrors = collectErrors();
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || uploadingLogo) return;

    if (!validateClientForm()) {
      setSubmitError('Please fix the highlighted validation errors before saving.');
      return;
    }

    setSaving(true);
    setSubmitError('');

    const payload = {
      fpoName: form.fpoName.trim(),
      registeredUnder: form.registeredUnder.trim(),
      dateOfIncorporation: form.dateOfIncorporation,
      cinOrRegNo: form.cinOrRegNo.trim().toUpperCase(),
      faceValuePerShare: Number(form.faceValuePerShare),
      pan: form.pan.trim().toUpperCase(),
      tan: form.tan.trim().toUpperCase(),
      gstin: form.gstin.trim().toUpperCase(),
      pfRegistrationCode: form.pfRegistrationCode.trim().toUpperCase(),
      esicRegistrationCode: form.esicRegistrationCode.trim().toUpperCase(),
      professionalTaxNo: form.professionalTaxNo.trim().toUpperCase(),
      registeredAddress: form.registeredAddress.trim(),
      officeAddress: form.officeAddress.trim(),
      communicationAddress: form.communicationAddress.trim(),
      country: form.country.trim(),
      state: form.state.trim(),
      district: form.district.trim(),
      pinCode: form.pinCode.trim(),
      mobile: form.mobile.trim().replace(/[\s\-()]/g, '').replace(/^(?:\+?91|0)/, ''),
      officialEmail: form.officialEmail.trim().toLowerCase(),
      personalEmail: form.personalEmail.trim().toLowerCase(),
      logo: form.logo || null,
      status: form.status || 'active',
    };

    try {
      const response = isEditing
        ? await updateFpo(fpoId, payload)
        : await createFpo(payload);
      notify.success(
        isEditing
          ? `FPO "${response?.fpo?.fpoName || payload.fpoName}" updated successfully.`
          : `FPO "${response?.fpo?.fpoName || payload.fpoName}" (${response?.fpo?.fpoCode || 'created'}) saved successfully.`
      );
      if (onSuccess) onSuccess(response?.fpo);
      onClose();
    } catch (err) {
      if (err?.details && typeof err.details === 'object') {
        setErrors((prev) => ({ ...prev, ...err.details }));
      }
      setSubmitError(err?.message || 'Failed to save FPO profile.');
    } finally {
      setSaving(false);
    }
  };

  const renderFieldError = (key) =>
    errors[key] ? (
      <div className="form-error" style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.25rem' }}>
        {errors[key]}
      </div>
    ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEditing ? `Edit FPO Profile — ${form.fpoCode || ''}` : 'Create New FPO Profile'}
      maxWidth="880px"
      width="94vw"
    >
      <StepperForm steps={FPO_STEPS} getErrors={collectErrors} onErrors={setErrors} errors={errors} fieldIds={FPO_FIELD_IDS} onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
        <div style={{ overflowY: 'auto', padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {submitError && <AlertBanner error={submitError} showToast={false} />}

          {loadingInit ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Loading FPO details...</div>
          ) : (
            <>
              <FormStep id="basic">
              {/* SECTION A – BASIC FPO INFORMATION */}
              <section>
                <div style={sectionHeaderStyle}>
                  <Building2 size={15} color="#2563eb" />
                  <span>Section A — Basic FPO Information</span>
                </div>
                <div style={grid2Style}>
                  <div>
                    <AutoCodeField
                      label="FPO Code"
                      value={form.fpoCode}
                      loading={loadingNextCode}
                      isEditing={isEditing}
                      compactBadge
                      hint={isEditing ? 'Unique immutable FPO code' : 'Auto-assigned unique code upon save'}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoNameInput">
                      FPO Name
                    </label>
                    <input
                      id="fpoNameInput"
                      type="text"
                      className={`form-input${errors.fpoName ? ' input-error' : ''}`}
                      value={form.fpoName}
                      onChange={(e) => setField('fpoName', e.target.value)}
                      placeholder="e.g. Narmada Farmers Producer Company Ltd."
                      maxLength={200}
                    />
                    {renderFieldError('fpoName')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoRegUnderSelect">
                      Registered Under
                    </label>
                    <select
                      id="fpoRegUnderSelect"
                      className={`form-input${errors.registeredUnder ? ' input-error' : ''}`}
                      value={form.registeredUnder}
                      onChange={(e) => setField('registeredUnder', e.target.value)}
                    >
                      <option value="">Select Registration Type</option>
                      {registrationTypes.map((rt) => (
                        <option key={rt.code || rt.label} value={rt.label}>
                          {rt.label}
                        </option>
                      ))}
                      {form.registeredUnder && registrationTypes.length === 0 && (
                        <option value={form.registeredUnder}>{form.registeredUnder}</option>
                      )}
                    </select>
                    {previousRegisteredUnder && (
                      <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.2rem' }}>
                        Saved earlier as “{previousRegisteredUnder}”. Please select one of the options above.
                      </div>
                    )}
                    {renderFieldError('registeredUnder')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoIncorpDateInput">
                      Date of Incorporation / Registration
                    </label>
                    <input
                      id="fpoIncorpDateInput"
                      type="date"
                      className={`form-input${errors.dateOfIncorporation ? ' input-error' : ''}`}
                      value={form.dateOfIncorporation}
                      onChange={(e) => setField('dateOfIncorporation', e.target.value)}
                    />
                    {renderFieldError('dateOfIncorporation')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoCinRegInput">
                      CIN / Registration No.
                    </label>
                    <input
                      id="fpoCinRegInput"
                      type="text"
                      className={`form-input${errors.cinOrRegNo ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                      value={form.cinOrRegNo}
                      onChange={(e) => setField('cinOrRegNo', e.target.value.toUpperCase())}
                      placeholder={expectsCin ? '21-char MCA CIN (e.g. U01110MP2020PTC051234)' : 'Society / Act Registration No.'}
                      maxLength={60}
                    />
                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.2rem' }}>
                      {expectsCin
                        ? 'Validated as 21-character MCA Corporate Identification Number (CIN).'
                        : 'Validated as statutory Act Registration Number.'}
                    </div>
                    {renderFieldError('cinOrRegNo')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoFaceValueInput">
                      Face Value per Share (Rs.)
                    </label>
                    <input
                      id="fpoFaceValueInput"
                      type="number"
                      min="0"
                      step="0.01"
                      className={`form-input${errors.faceValuePerShare ? ' input-error' : ''}`}
                      value={form.faceValuePerShare}
                      onChange={(e) => setField('faceValuePerShare', e.target.value)}
                      placeholder="e.g. 10.00"
                    />
                    {renderFieldError('faceValuePerShare')}
                  </div>
                </div>
              </section>
              </FormStep>

              <FormStep id="statutory">
              {/* SECTION B – STATUTORY INFORMATION */}
              <section>
                <div style={sectionHeaderStyle}>
                  <ShieldCheck size={15} color="#0d9488" />
                  <span>Section B — Statutory Information</span>
                </div>
                <div style={grid2Style}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoPanInput">
                      PAN No.
                    </label>
                    <input
                      id="fpoPanInput"
                      type="text"
                      className={`form-input${errors.pan ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                      value={form.pan}
                      onChange={(e) => setField('pan', e.target.value.toUpperCase())}
                      placeholder="AAAAA9999A"
                      maxLength={10}
                    />
                    {renderFieldError('pan')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoTanInput">
                      TAN No.
                    </label>
                    <input
                      id="fpoTanInput"
                      type="text"
                      className={`form-input${errors.tan ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                      value={form.tan}
                      onChange={(e) => setField('tan', e.target.value.toUpperCase())}
                      placeholder="AAAA99999A"
                      maxLength={10}
                    />
                    {renderFieldError('tan')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="fpoGstinInput">
                      GST No. <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
                    </label>
                    <input
                      id="fpoGstinInput"
                      type="text"
                      className={`form-input${errors.gstin ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                      value={form.gstin}
                      onChange={(e) => setField('gstin', e.target.value.toUpperCase())}
                      placeholder="15-digit GSTIN (e.g. 23AAAAA9999A1Z5)"
                      maxLength={15}
                    />
                    {renderFieldError('gstin')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="fpoPfInput">
                      PF Registration Code <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
                    </label>
                    <input
                      id="fpoPfInput"
                      type="text"
                      className={`form-input${errors.pfRegistrationCode ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase' }}
                      value={form.pfRegistrationCode}
                      onChange={(e) => setField('pfRegistrationCode', e.target.value.toUpperCase())}
                      placeholder="EPFO Establishment Code"
                      maxLength={40}
                    />
                    {renderFieldError('pfRegistrationCode')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="fpoEsicInput">
                      ESIC Registration Code <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
                    </label>
                    <input
                      id="fpoEsicInput"
                      type="text"
                      className={`form-input${errors.esicRegistrationCode ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase' }}
                      value={form.esicRegistrationCode}
                      onChange={(e) => setField('esicRegistrationCode', e.target.value.toUpperCase())}
                      placeholder="ESIC Employer Code"
                      maxLength={40}
                    />
                    {renderFieldError('esicRegistrationCode')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="fpoPtInput">
                      Professional Tax No. <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
                    </label>
                    <input
                      id="fpoPtInput"
                      type="text"
                      className={`form-input${errors.professionalTaxNo ? ' input-error' : ''}`}
                      style={{ textTransform: 'uppercase' }}
                      value={form.professionalTaxNo}
                      onChange={(e) => setField('professionalTaxNo', e.target.value.toUpperCase())}
                      placeholder="State PT Registration No."
                      maxLength={40}
                    />
                    {renderFieldError('professionalTaxNo')}
                  </div>
                </div>
              </section>
              </FormStep>

              <FormStep id="address">
              {/* SECTION C – ADDRESS & COMMUNICATION DETAILS */}
              <section>
                <div style={sectionHeaderStyle}>
                  <MapPin size={15} color="#4f46e5" />
                  <span>Section C — Address & Communication Details</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoRegAddrInput">
                      Registered Address
                    </label>
                    <textarea
                      id="fpoRegAddrInput"
                      rows={2}
                      className={`form-input${errors.registeredAddress ? ' input-error' : ''}`}
                      value={form.registeredAddress}
                      onChange={(e) => setField('registeredAddress', e.target.value)}
                      placeholder="Complete statutory registered address"
                      maxLength={500}
                    />
                    {renderFieldError('registeredAddress')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                      <label className="form-label required" htmlFor="fpoOfficeAddrInput" style={{ marginBottom: 0 }}>
                        Office Address
                      </label>
                      <button
                        type="button"
                        onClick={() => setField('officeAddress', form.registeredAddress)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '0.72rem',
                          color: '#2563eb',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <Copy size={12} /> Copy Registered Address
                      </button>
                    </div>
                    <textarea
                      id="fpoOfficeAddrInput"
                      rows={2}
                      className={`form-input${errors.officeAddress ? ' input-error' : ''}`}
                      value={form.officeAddress}
                      onChange={(e) => setField('officeAddress', e.target.value)}
                      placeholder="Administrative / operational office address"
                      maxLength={500}
                    />
                    {renderFieldError('officeAddress')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                      <label className="form-label required" htmlFor="fpoCommAddrInput" style={{ marginBottom: 0 }}>
                        Communication Address
                      </label>
                      <button
                        type="button"
                        onClick={() => setField('communicationAddress', form.officeAddress || form.registeredAddress)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '0.72rem',
                          color: '#2563eb',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <Copy size={12} /> Copy Office Address
                      </button>
                    </div>
                    <textarea
                      id="fpoCommAddrInput"
                      rows={2}
                      className={`form-input${errors.communicationAddress ? ' input-error' : ''}`}
                      value={form.communicationAddress}
                      onChange={(e) => setField('communicationAddress', e.target.value)}
                      placeholder="Postal / correspondence address"
                      maxLength={500}
                    />
                    {renderFieldError('communicationAddress')}
                  </div>

                  <div style={{ ...grid2Style, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoCountrySelect">
                        Country
                      </label>
                      <select
                        id="fpoCountrySelect"
                        className={`form-input${errors.country ? ' input-error' : ''}`}
                        value={form.country}
                        onChange={(e) => setLocation({ country: e.target.value, state: '', district: '', pinCode: '' })}
                      >
                        <option value="">Select Country</option>
                        {countryOptions.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                      {renderFieldError('country')}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoStateInput">
                        State Name
                      </label>
                      {stateOptions.length > 0 ? (
                        <select
                          id="fpoStateInput"
                          className={`form-input${errors.state ? ' input-error' : ''}`}
                          value={form.state}
                          onChange={(e) => setLocation({ state: e.target.value, district: '' })}
                        >
                          <option value="">Select State</option>
                          {withSavedValue(stateOptions, form.state).map((name) => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="fpoStateInput"
                          type="text"
                          className={`form-input${errors.state ? ' input-error' : ''}`}
                          value={form.state}
                          onChange={(e) => setLocation({ state: e.target.value })}
                          placeholder="Enter State Name"
                          maxLength={100}
                        />
                      )}
                      {renderFieldError('state')}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoDistrictInput">
                        District
                      </label>
                      <input
                        id="fpoDistrictInput"
                        type="text"
                        list="fpo-district-options"
                        className={`form-input${errors.district ? ' input-error' : ''}`}
                        value={form.district}
                        onChange={(e) => setLocation({ district: e.target.value })}
                        placeholder="Select or enter District"
                        maxLength={100}
                      />
                      <datalist id="fpo-district-options">
                        {districtOptions.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                      {renderFieldError('district')}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoPinCodeInput">
                        Pin Code
                      </label>
                      <input
                        id="fpoPinCodeInput"
                        type="text"
                        inputMode={isIndia ? 'numeric' : 'text'}
                        className={`form-input${errors.pinCode ? ' input-error' : ''}`}
                        value={form.pinCode}
                        onChange={(e) =>
                          setLocation({ pinCode: isIndia ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.slice(0, 12) })
                        }
                        placeholder={isIndia ? '6-digit Pin Code' : 'Postal code'}
                      />
                      {renderFieldError('pinCode')}
                    </div>
                  </div>

                  <div style={grid2Style}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoMobileInput">
                        Mobile No.
                      </label>
                      <input
                        id="fpoMobileInput"
                        type="tel"
                        className={`form-input${errors.mobile ? ' input-error' : ''}`}
                        value={form.mobile}
                        onChange={(e) => setField('mobile', e.target.value)}
                        placeholder="10-digit mobile number"
                        maxLength={14}
                      />
                      {renderFieldError('mobile')}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label required" htmlFor="fpoOfficialEmailInput">
                        Official Email
                      </label>
                      <input
                        id="fpoOfficialEmailInput"
                        type="email"
                        className={`form-input${errors.officialEmail ? ' input-error' : ''}`}
                        value={form.officialEmail}
                        onChange={(e) => setField('officialEmail', e.target.value)}
                        placeholder="office@fponame.org"
                        maxLength={150}
                      />
                      {renderFieldError('officialEmail')}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor="fpoPersonalEmailInput">
                        Personal Email <span style={{ color: '#64748b', fontWeight: 400 }}>(Optional)</span>
                      </label>
                      <input
                        id="fpoPersonalEmailInput"
                        type="email"
                        className={`form-input${errors.personalEmail ? ' input-error' : ''}`}
                        value={form.personalEmail}
                        onChange={(e) => setField('personalEmail', e.target.value)}
                        placeholder="contact.person@domain.com"
                        maxLength={150}
                      />
                      {renderFieldError('personalEmail')}
                    </div>
                  </div>
                </div>
              </section>
              </FormStep>

              <FormStep id="branding">
              {/* SECTION D – BRANDING & STATUS */}
              <section>
                <div style={sectionHeaderStyle}>
                  <ImageIcon size={15} color="#7c3aed" />
                  <span>Section D — Branding & Status</span>
                </div>
                <div style={grid2Style}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">FPO Logo (PNG, JPG, JPEG — Max 2 MB)</label>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.9rem',
                        padding: '0.75rem',
                        borderRadius: '8px',
                        border: `1px dashed ${errors.logo ? '#ef4444' : '#cbd5e1'}`,
                        backgroundColor: '#f8fafc',
                      }}
                    >
                      <FpoLogoPreview
                        logoUrl={localLogoBlobUrl || form.logo?.url || ''}
                        alt={form.fpoName || 'FPO Logo'}
                        size={56}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                          onChange={handleLogoFileChange}
                          style={{ display: 'none' }}
                        />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            disabled={uploadingLogo}
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload size={14} />
                            {uploadingLogo ? 'Uploading...' : form.logo ? 'Replace Logo' : 'Upload Logo'}
                          </button>
                          {form.logo && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', color: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                              onClick={handleRemoveLogo}
                            >
                              <Trash2 size={13} /> Remove
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.35rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {form.logo?.fileName
                            ? `${form.logo.fileName} (${Math.max(1, Math.round((form.logo.size || 0) / 1024))} KB)`
                            : 'No logo uploaded yet.'}
                        </div>
                      </div>
                    </div>
                    {renderFieldError('logo')}
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label required" htmlFor="fpoStatusSelect">
                      Status
                    </label>
                    <select
                      id="fpoStatusSelect"
                      className="form-input"
                      value={form.status}
                      onChange={(e) => setField('status', e.target.value)}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.3rem' }}>
                      Inactive FPO records preserve historical references while remaining disabled for new operations.
                    </div>
                  </div>
                </div>
              </section>
              </FormStep>

              <FormStep id="review">
                <FormReview />
              </FormStep>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.75rem',
            padding: '0.95rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <StepperActions disabled={saving || loadingInit}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || uploadingLogo || loadingInit}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Save size={15} />
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save FPO Profile'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
