import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Building2, ShieldCheck, MapPin, Phone, Image as ImageIcon, Upload, RotateCcw } from 'lucide-react';
import Modal from '../components/common/Modal.jsx';
import AutoCodeField from '../components/common/AutoCodeField.jsx';
import SearchableSelect from '../components/common/SearchableSelect.jsx';
import { branchesApi } from '../api/branches.js';
import { getFpoById, getSelectableFpos } from '../api/fpos.js';
import FpoLogoPreview from './fpo/FpoLogoPreview.jsx';
import { normalizeIndianState } from '../utils/gstUtils.js';
import {
  EMPTY_FPO_FIELDS,
  applyFpoFields,
  formatDateInput,
  formatFpoOption,
  mapBranchToFpoFields,
  mapFpoToBranchFields,
} from '../utils/branchFpo.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../utils/geoMaster.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../components/common/StepperForm.jsx';

const BRANCH_STEPS = [
  { id: 'basic', title: 'Basic & FPO', subtitle: 'Name and FPO profile' },
  { id: 'statutory', title: 'Statutory', subtitle: 'PAN, GST and PF' },
  { id: 'address', title: 'Address', subtitle: 'Office and location' },
  { id: 'contact', title: 'Contact & Logo', subtitle: 'Mobile, email, logo' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PIN_REGEX = /^\d{6}$/;
const MOBILE_REGEX = /^\d{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const GST_REGISTRATION_TYPES = [
  { value: 'Unregistered', label: 'Unregistered (Not registered under GST)' },
  { value: 'Regular', label: 'Regular (Taxable Person)' },
  { value: 'Composition', label: 'Composition Scheme' },
  { value: 'Consumer', label: 'Consumer / End User' },
  { value: 'SEZ', label: 'Special Economic Zone (SEZ)' },
];

const INITIAL_FORM = {
  // 1. Branch Basic Information
  code: '',
  name: '',
  fpoId: '',
  // 2. Read-only details from the selected FPO Master record
  ...EMPTY_FPO_FIELDS,
  // 3. Statutory & Registration Details
  hasSeparateGstin: false,
  gstRegistrationType: 'Unregistered',
  gstin: '',
  stateCode: '',
  gstRegistrationDate: '',
  // 4. Address Details
  officeAddress: '',
  communicationAddress: '',
  country: 'India',
  state: '',
  district: '',
  pinCode: '',
  // 5. Contact Information
  mobile: '',
  email: '',
  personalEmail: '',
  // 6. Branch Logo
  logo: '',
  useFpoLogo: true,
};

const CHECKED_FIELDS = [
  'name',
  'fpoId',
  'officeAddress',
  'communicationAddress',
  'country',
  'state',
  'district',
  'pinCode',
  'mobile',
  'email',
  'personalEmail',
  'gstin',
];

function SectionHeading({ icon: Icon, title, subtitle }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        paddingBottom: '0.4rem',
        marginBottom: '0.75rem',
        borderBottom: '1px solid #e2e8f0',
      }}
    >
      {Icon && <Icon size={15} color="#2563eb" />}
      <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>{title}</span>
      {subtitle && <span style={{ fontSize: '0.74rem', color: '#64748b' }}>— {subtitle}</span>}
    </div>
  );
}

const STEP_STYLE = { display: 'flex', flexDirection: 'column', gap: '1.25rem' };

const READONLY_STYLE = {
  backgroundColor: '#f8fafc',
  color: '#334155',
  borderColor: '#e2e8f0',
  cursor: 'default',
};

export default function BranchFormModal({ isOpen, onClose, companyId, branch, onSuccess }) {
  const isEditing = !!branch;
  const formRef = useRef(null);
  const fpoRequestRef = useRef(0);

  const [form, setForm] = useState(INITIAL_FORM);
  const [fpoList, setFpoList] = useState([]);
  const [fpoListLoading, setFpoListLoading] = useState(false);
  const [fpoDetailLoading, setFpoDetailLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  const [sameAsOffice, setSameAsOffice] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country), [form.country]);
  const districtOptions = useMemo(
    () => getDistrictOptions(form.country, form.state),
    [form.country, form.state]
  );

  // The branch's own link stays selectable on edit, even if that FPO is inactive now or the
  // branch was saved before the FPO Master link (it then points to the company profile).
  const linkedFpoId = branch?.fpoId?._id || branch?.fpoId || '';
  const isCompanyProfileLink = Boolean(branch) && branch.fpoSource !== 'fpo_master';
  const showLinkedOption =
    Boolean(linkedFpoId) && !fpoListLoading && !fpoList.some((fpo) => fpo._id === linkedFpoId);

  // Loads the latest saved FPO record. Only the most recent selection may fill the form.
  const loadFpoDetails = async (fpoId) => {
    fpoRequestRef.current += 1;
    const requestId = fpoRequestRef.current;
    setFpoDetailLoading(true);
    try {
      const data = await getFpoById(fpoId);
      if (requestId !== fpoRequestRef.current) return;
      setForm((prev) => applyFpoFields(prev, mapFpoToBranchFields(data?.fpo)));
    } catch (err) {
      if (requestId !== fpoRequestRef.current) return;
      setForm((prev) => ({ ...applyFpoFields(prev, EMPTY_FPO_FIELDS), fpoId: '' }));
      setError(err.message || 'Failed to load the selected FPO details. Please select the FPO again.');
    } finally {
      if (requestId === fpoRequestRef.current) setFpoDetailLoading(false);
    }
  };

  // Load the company's FPO list & initialize modal state when opened
  useEffect(() => {
    if (!isOpen) return undefined;

    let active = true;
    setError('');
    setFieldErrors({});
    setSameAsOffice(false);
    setFpoList([]);
    setFpoDetailLoading(false);

    if (branch) {
      const branchOffice = branch.officeAddress || branch.address || '';
      const branchComm = branch.communicationAddress || '';
      const hasOverrideLogo = branch.useFpoLogo === false && Boolean(branch.logo);

      setForm({
        ...INITIAL_FORM,
        ...mapBranchToFpoFields(branch),
        code: branch.code || '',
        name: branch.name || '',
        fpoId: linkedFpoId,
        hasSeparateGstin: Boolean(branch.hasSeparateGstin),
        gstRegistrationType: branch.gstRegistrationType || 'Unregistered',
        gstin: branch.gstin || '',
        stateCode: branch.stateCode || '',
        gstRegistrationDate: formatDateInput(branch.gstRegistrationDate),
        officeAddress: branchOffice,
        communicationAddress: branchComm,
        country: branch.country || 'India',
        state: branch.state || '',
        district: branch.district || branch.city || '',
        pinCode: branch.pinCode || '',
        mobile: branch.mobile || branch.phone || '',
        email: branch.email || '',
        personalEmail: branch.personalEmail || '',
        logo: hasOverrideLogo ? branch.logo : '',
        useFpoLogo: !hasOverrideLogo,
      });
      setSameAsOffice(Boolean(branchOffice && branchComm && branchOffice === branchComm));
      if (linkedFpoId && !isCompanyProfileLink) loadFpoDetails(linkedFpoId);
    } else {
      setForm(INITIAL_FORM);
      setCodeLoading(true);
      branchesApi
        .getNextCode(companyId, { prefix: 'BRN' })
        .then((res) => {
          if (active && res?.nextCode) setForm((prev) => ({ ...prev, code: res.nextCode }));
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCodeLoading(false);
        });
    }

    setFpoListLoading(true);
    getSelectableFpos(companyId)
      .then((fpos) => {
        if (active) setFpoList(fpos);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load the FPO Master list.');
      })
      .finally(() => {
        if (active) setFpoListLoading(false);
      });

    return () => {
      active = false;
      fpoRequestRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, branch, companyId]);

  const handleFpoChange = (e) => {
    const selectedFpoId = e.target.value;
    clearFieldError('fpoId');
    clearFieldError('gstin');
    setError('');
    fpoRequestRef.current += 1;
    setFpoDetailLoading(false);

    if (selectedFpoId && selectedFpoId === linkedFpoId && isCompanyProfileLink) {
      setForm((prev) => ({ ...applyFpoFields(prev, mapBranchToFpoFields(branch)), fpoId: selectedFpoId }));
      return;
    }

    // Clear the previous FPO first so its details can never be shown for the new one
    setForm((prev) => ({ ...applyFpoFields(prev, EMPTY_FPO_FIELDS), fpoId: selectedFpoId }));
    if (selectedFpoId) loadFpoDetails(selectedFpoId);
  };

  const clearFieldError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validateSingleField = (fieldName, currentForm = form) => {
    const val = currentForm[fieldName];
    const trimmed = typeof val === 'string' ? val.trim() : val;

    switch (fieldName) {
      case 'name':
        return !trimmed ? 'Branch Name is mandatory.' : '';
      case 'fpoId':
        return !trimmed ? 'Please select an FPO.' : '';
      case 'officeAddress':
        return !trimmed ? 'Office Address is mandatory.' : '';
      case 'communicationAddress':
        return !trimmed ? 'Communication Address is mandatory.' : '';
      case 'country':
        return !trimmed ? 'Country is mandatory.' : '';
      case 'state':
        return !trimmed ? 'State Name is mandatory.' : '';
      case 'district':
        return !trimmed ? 'District is mandatory.' : '';
      case 'pinCode':
        if (!trimmed) return 'Pin Code is mandatory.';
        return PIN_REGEX.test(trimmed) ? '' : 'Pin Code must be exactly 6 numeric digits.';
      case 'mobile':
        if (!trimmed) return 'Mobile No. is mandatory.';
        return MOBILE_REGEX.test(trimmed) ? '' : 'Mobile No. must be exactly 10 numeric digits.';
      case 'email':
        if (!trimmed) return 'Official Email ID is mandatory.';
        return EMAIL_REGEX.test(trimmed) ? '' : 'Enter a valid official email address (e.g. branch@org.in).';
      case 'personalEmail':
        if (!trimmed) return '';
        return EMAIL_REGEX.test(trimmed) ? '' : 'Enter a valid personal email address.';
      case 'gstin': {
        if (!currentForm.hasSeparateGstin) return '';
        const cleanGstin = String(trimmed || '').toUpperCase();
        if (!cleanGstin) return 'Separate state-specific GSTIN is required when enabled.';
        if (!GSTIN_REGEX.test(cleanGstin)) return 'Invalid 15-character GSTIN format (e.g. 23ABCDE1234F1Z5).';
        const derivedState = normalizeIndianState(currentForm.state);
        if (currentForm.country === 'India' && derivedState.code && cleanGstin.slice(0, 2) !== derivedState.code) {
          return `GSTIN state code (${cleanGstin.slice(0, 2)}) must match ${currentForm.state} (${derivedState.code}).`;
        }
        if (currentForm.pan && cleanGstin.slice(2, 12) !== currentForm.pan.toUpperCase()) {
          return `GSTIN PAN (${cleanGstin.slice(2, 12)}) must match FPO PAN (${currentForm.pan.toUpperCase()}).`;
        }
        return '';
      }
      default:
        return '';
    }
  };

  const handleFieldBlur = (fieldName) => {
    const errMsg = validateSingleField(fieldName, form);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (errMsg) next[fieldName] = errMsg;
      else delete next[fieldName];
      return next;
    });
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    clearFieldError(name);
    if (error) setError('');

    setForm((prev) => {
      let nextValue = type === 'checkbox' ? checked : value;

      if (name === 'pinCode') {
        nextValue = String(nextValue).replace(/\D/g, '').slice(0, 6);
      } else if (name === 'mobile') {
        nextValue = String(nextValue).replace(/\D/g, '').slice(0, 10);
      } else if (name === 'gstin') {
        nextValue = String(nextValue).toUpperCase();
      }

      const next = { ...prev, [name]: nextValue };

      if (name === 'officeAddress' && sameAsOffice) {
        next.communicationAddress = nextValue;
        clearFieldError('communicationAddress');
      }

      if (name === 'gstin' && prev.hasSeparateGstin) {
        if (nextValue.length >= 2 && /^\d{2}$/.test(nextValue.slice(0, 2))) {
          next.stateCode = nextValue.slice(0, 2);
        }
      }

      return next;
    });
  };

  const handleCountryChange = (newCountry) => {
    clearFieldError('country');
    clearFieldError('state');
    clearFieldError('district');
    setForm((prev) => ({
      ...prev,
      country: newCountry || 'India',
      state: '',
      district: '',
      stateCode: newCountry === 'India' ? prev.stateCode : '',
    }));
  };

  const handleStateChange = (newState) => {
    clearFieldError('state');
    clearFieldError('district');
    setForm((prev) => {
      const derived = prev.country === 'India' ? normalizeIndianState(newState) : { code: '' };
      return {
        ...prev,
        state: newState,
        district: '',
        stateCode: prev.hasSeparateGstin && prev.gstin.length >= 2 ? prev.gstin.slice(0, 2) : derived.code || '',
      };
    });
  };

  const handleDistrictChange = (newDistrict) => {
    clearFieldError('district');
    setForm((prev) => ({ ...prev, district: newDistrict }));
  };

  const handleSeparateGstinToggle = (e) => {
    const checked = e.target.checked;
    clearFieldError('gstin');
    setForm((prev) => {
      if (checked) {
        return {
          ...prev,
          hasSeparateGstin: true,
          gstRegistrationType:
            prev.gstRegistrationType === 'Unregistered' ? 'Regular' : prev.gstRegistrationType,
          gstin: '',
          stateCode: prev.country === 'India' ? normalizeIndianState(prev.state).code || '' : '',
        };
      }
      return applyFpoFields({ ...prev, hasSeparateGstin: false }, { fpoGstin: prev.fpoGstin });
    });
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Unsupported file type. Upload a PNG, JPG/JPEG, or WEBP image.',
      }));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Branch logo exceeds maximum allowed size of 1.5 MB.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      clearFieldError('logo');
      setForm((prev) => ({
        ...prev,
        logo: String(reader.result || ''),
        useFpoLogo: false,
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRevertToFpoLogo = () => {
    clearFieldError('logo');
    setForm((prev) => ({
      ...prev,
      logo: '',
      useFpoLogo: true,
    }));
  };

  const collectErrors = () => {
    const nextErrors = {};
    for (const f of CHECKED_FIELDS) {
      const msg = validateSingleField(f, form);
      if (msg) nextErrors[f] = msg;
    }
    return nextErrors;
  };

  const validateAll = () => {
    const nextErrors = collectErrors();
    setFieldErrors(nextErrors);

    const firstInvalidKey = Object.keys(nextErrors)[0];
    if (firstInvalidKey && formRef.current) {
      const targetEl = formRef.current.querySelector(`[name="${firstInvalidKey}"], #branch-${firstInvalidKey}`);
      if (targetEl && typeof targetEl.focus === 'function') {
        targetEl.focus();
      }
      setError(nextErrors[firstInvalidKey]);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!validateAll()) return;

    setLoading(true);
    try {
      const payload = {
        strictProfileValidation: true,
        codeFormat: 'BRN',
        fpoId: form.fpoId,
        name: form.name.trim(),
        officeAddress: form.officeAddress.trim(),
        address: form.officeAddress.trim(),
        communicationAddress: form.communicationAddress.trim(),
        country: form.country.trim(),
        state: form.state.trim(),
        district: form.district.trim(),
        city: form.district.trim(),
        pinCode: form.pinCode.trim(),
        mobile: form.mobile.trim(),
        phone: form.mobile.trim(),
        email: form.email.trim().toLowerCase(),
        personalEmail: form.personalEmail.trim().toLowerCase(),
        hasSeparateGstin: Boolean(form.hasSeparateGstin),
        gstRegistrationType: form.hasSeparateGstin
          ? form.gstRegistrationType
          : form.gstin
            ? 'Regular'
            : 'Unregistered',
        gstin: form.gstin.trim().toUpperCase(),
        stateCode: form.stateCode.trim(),
        pan: form.pan.trim().toUpperCase(),
        gstRegistrationDate: form.hasSeparateGstin ? form.gstRegistrationDate || null : null,
        useFpoLogo: Boolean(form.useFpoLogo),
        logo: form.useFpoLogo ? '' : form.logo,
      };

      if (!isEditing) {
        payload.autoGenerateCode = true;
      } else if (!(isCompanyProfileLink && form.fpoId === linkedFpoId)) {
        // Save the FPO Master details that the form is showing
        payload.reSyncFpo = true;
      }

      const result = isEditing
        ? await branchesApi.update(branch._id, payload)
        : await branchesApi.createForCompany(companyId, payload);

      onSuccess(result?.branch || null);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save branch profile.');
    } finally {
      setLoading(false);
    }
  };

  const displayedLogo = !form.useFpoLogo && form.logo ? form.logo : form.fpoLogo;

  const showsCompanyProfile = isCompanyProfileLink && form.fpoId === linkedFpoId;
  let fpoHint = 'Auto-fills FPO statutory & registered profile';
  if (fpoDetailLoading) {
    fpoHint = 'Fetching FPO Master details...';
  } else if (showsCompanyProfile) {
    fpoHint = 'This branch uses the company profile. Select an FPO to use FPO Master details.';
  } else if (!fpoListLoading && !error && fpoList.length === 0) {
    fpoHint = 'No active FPO found for this company. Add it in FPO Master first.';
  }

  const renderFieldError = (fieldName, id) =>
    fieldErrors[fieldName] ? (
      <div id={id} role="alert" style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.25rem', fontWeight: 500 }}>
        Error: {fieldErrors[fieldName]}
      </div>
    ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Branch Profile — ${branch.code}` : 'Create Branch Profile'}
      maxWidth="880px"
    >
      <StepperForm formRef={formRef} steps={BRANCH_STEPS} native={false} getErrors={collectErrors} onErrors={setFieldErrors} onSubmit={handleSubmit}>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxHeight: '72vh', overflowY: 'auto' }}>
          {error && (
            <div
              role="alert"
              style={{
                padding: '0.7rem 0.9rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: '6px',
                fontSize: '0.84rem',
                fontWeight: 500,
              }}
            >
              {error}
            </div>
          )}

          <FormStep id="basic" style={STEP_STYLE}>
          {/* Section 1: Branch Basic Information */}
          <section>
            <SectionHeading
              icon={Building2}
              title="1. Branch Basic Information"
              subtitle="Unique branch code is generated automatically by backend"
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1.4fr', gap: '0.85rem' }}>
              <div>
                <AutoCodeField
                  label="Branch Code"
                  value={form.code}
                  loading={codeLoading}
                  placeholder="BRN-001"
                  hint="Auto-generated (BRN-001). Locked."
                />
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-name">
                  Branch Name
                </label>
                <input
                  id="branch-name"
                  type="text"
                  name="name"
                  className="form-input"
                  required
                  placeholder="e.g. Sehore Procurement Center"
                  value={form.name}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('name')}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'err-branch-name' : undefined}
                />
                {renderFieldError('name', 'err-branch-name')}
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-fpoId">
                  FPO Profile
                </label>
                <select
                  id="branch-fpoId"
                  name="fpoId"
                  className="form-select"
                  required
                  value={form.fpoId}
                  onChange={handleFpoChange}
                  onBlur={() => handleFieldBlur('fpoId')}
                  disabled={fpoListLoading}
                  aria-invalid={Boolean(fieldErrors.fpoId)}
                  aria-describedby={fieldErrors.fpoId ? 'err-branch-fpoId' : 'hint-branch-fpoId'}
                >
                  <option value="">
                    {fpoListLoading ? 'Loading FPO Master...' : 'Select FPO...'}
                  </option>
                  {showLinkedOption && (
                    <option value={linkedFpoId}>
                      {formatFpoOption(branch)}
                      {isCompanyProfileLink ? ' (company profile)' : branch.fpoStatus === 'inactive' ? ' (inactive)' : ''}
                    </option>
                  )}
                  {fpoList.map((fpo) => (
                    <option key={fpo._id} value={fpo._id}>
                      {formatFpoOption(fpo)}
                    </option>
                  ))}
                </select>
                <div id="hint-branch-fpoId" style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>
                  {fpoHint}
                </div>
                {renderFieldError('fpoId', 'err-branch-fpoId')}
              </div>
            </div>
          </section>

          {/* Section 2: FPO Profile Details (Auto-Filled) */}
          <section>
            <SectionHeading
              icon={ShieldCheck}
              title="2. FPO Profile Details"
              subtitle={
                fpoDetailLoading
                  ? 'Loading from FPO Master...'
                  : showsCompanyProfile
                    ? 'From the company profile (read-only)'
                    : 'Auto-filled from selected FPO Master (read-only)'
              }
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 0.9fr 1.1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-fpoName">FPO Name</label>
                <input
                  id="branch-fpoName"
                  type="text"
                  className="form-input"
                  value={form.fpoName || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-registeredUnder">Registered Under</label>
                <input
                  id="branch-registeredUnder"
                  type="text"
                  className="form-input"
                  value={form.registeredUnder || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-dateOfIncorporation">Date of Incorporation</label>
                <input
                  id="branch-dateOfIncorporation"
                  type="text"
                  className="form-input"
                  value={form.dateOfIncorporation || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-cinNumber">CIN / Registration No.</label>
                <input
                  id="branch-cinNumber"
                  type="text"
                  className="form-input"
                  value={form.cinNumber || '—'}
                  readOnly
                  style={{ ...READONLY_STYLE, fontFamily: 'monospace' }}
                />
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="statutory">
          {/* Section 3: Statutory & Registration Details */}
          <section>
            <SectionHeading
              icon={ShieldCheck}
              title="3. Statutory & Registration Details"
              subtitle="Inherited from FPO; unlock GST No. only for separate state GSTIN"
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.25fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-pan">PAN No.</label>
                <input
                  id="branch-pan"
                  type="text"
                  className="form-input"
                  value={form.pan || '—'}
                  readOnly
                  style={{ ...READONLY_STYLE, fontFamily: 'monospace' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="branch-tanNumber">TAN No.</label>
                <input
                  id="branch-tanNumber"
                  type="text"
                  className="form-input"
                  value={form.tanNumber || '—'}
                  readOnly
                  style={{ ...READONLY_STYLE, fontFamily: 'monospace' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="branch-gstin">
                  GST No. {form.hasSeparateGstin ? '(Separate Branch GSTIN)' : '(From FPO)'}
                </label>
                <input
                  id="branch-gstin"
                  type="text"
                  name="gstin"
                  maxLength={15}
                  className="form-input"
                  value={form.hasSeparateGstin ? form.gstin : form.gstin || '—'}
                  readOnly={!form.hasSeparateGstin}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('gstin')}
                  placeholder="e.g. 23ABCDE1234F1Z5"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(fieldErrors.gstin)}
                  aria-describedby={fieldErrors.gstin ? 'err-branch-gstin' : undefined}
                  style={form.hasSeparateGstin ? { fontFamily: 'monospace' } : { ...READONLY_STYLE, fontFamily: 'monospace' }}
                />
                {renderFieldError('gstin', 'err-branch-gstin')}
              </div>

              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: '0.35rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, color: '#1e293b' }}>
                  <input
                    type="checkbox"
                    name="hasSeparateGstin"
                    checked={form.hasSeparateGstin}
                    onChange={handleSeparateGstinToggle}
                    style={{ width: 15, height: 15 }}
                  />
                  <span>Separate State GSTIN</span>
                </label>
              </div>
            </div>

            {form.hasSeparateGstin && (
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.7fr 1fr', gap: '0.75rem', marginTop: '0.65rem', padding: '0.65rem 0.75rem', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="branch-gstRegistrationType">GST Registration Type</label>
                  <select
                    id="branch-gstRegistrationType"
                    name="gstRegistrationType"
                    className="form-select"
                    value={form.gstRegistrationType}
                    onChange={handleChange}
                  >
                    {GST_REGISTRATION_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="branch-stateCode">GST State Code</label>
                  <input
                    id="branch-stateCode"
                    type="text"
                    name="stateCode"
                    maxLength={2}
                    className="form-input"
                    value={form.stateCode}
                    onChange={handleChange}
                    placeholder="23"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="branch-gstRegistrationDate">GST Reg. Date</label>
                  <input
                    id="branch-gstRegistrationDate"
                    type="date"
                    name="gstRegistrationDate"
                    className="form-input"
                    value={form.gstRegistrationDate}
                    onChange={handleChange}
                  />
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginTop: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-pfRegistrationCode">PF Registration Code</label>
                <input
                  id="branch-pfRegistrationCode"
                  type="text"
                  className="form-input"
                  value={form.pfRegistrationCode || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-esicRegistrationCode">ESIC Registration Code</label>
                <input
                  id="branch-esicRegistrationCode"
                  type="text"
                  className="form-input"
                  value={form.esicRegistrationCode || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-ptOrganizationNo">PT No. (Organization)</label>
                <input
                  id="branch-ptOrganizationNo"
                  type="text"
                  className="form-input"
                  value={form.ptOrganizationNo || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="branch-ptEmployerNo">PT No. (Employer)</label>
                <input
                  id="branch-ptEmployerNo"
                  type="text"
                  className="form-input"
                  value={form.ptEmployerNo || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="address">
          {/* Section 4: Address Details */}
          <section>
            <SectionHeading
              icon={MapPin}
              title="4. Address Details"
              subtitle="Registered address comes from FPO; enter physical and correspondence addresses"
            />
            <div className="form-group" style={{ marginBottom: '0.7rem' }}>
              <label className="form-label" htmlFor="branch-registeredAddress">Registered Address (From FPO Master)</label>
              <textarea
                id="branch-registeredAddress"
                rows={2}
                className="form-textarea"
                value={form.registeredAddress || '—'}
                readOnly
                style={READONLY_STYLE}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label required" htmlFor="branch-officeAddress">
                  Office Address
                </label>
                <textarea
                  id="branch-officeAddress"
                  name="officeAddress"
                  rows={2}
                  className="form-textarea"
                  required
                  placeholder="Physical operational branch address"
                  value={form.officeAddress}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('officeAddress')}
                  aria-invalid={Boolean(fieldErrors.officeAddress)}
                  aria-describedby={fieldErrors.officeAddress ? 'err-branch-officeAddress' : undefined}
                />
                {renderFieldError('officeAddress', 'err-branch-officeAddress')}
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label required" htmlFor="branch-communicationAddress">
                    Communication Address
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', color: '#475569', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={sameAsOffice}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSameAsOffice(checked);
                        if (checked) {
                          clearFieldError('communicationAddress');
                          setForm((prev) => ({ ...prev, communicationAddress: prev.officeAddress }));
                        }
                      }}
                    />
                    <span>Same as Office</span>
                  </label>
                </div>
                <textarea
                  id="branch-communicationAddress"
                  name="communicationAddress"
                  rows={2}
                  className="form-textarea"
                  required
                  placeholder="Branch correspondence / mailing address"
                  value={form.communicationAddress}
                  onChange={(e) => {
                    if (sameAsOffice) setSameAsOffice(false);
                    handleChange(e);
                  }}
                  onBlur={() => handleFieldBlur('communicationAddress')}
                  aria-invalid={Boolean(fieldErrors.communicationAddress)}
                  aria-describedby={fieldErrors.communicationAddress ? 'err-branch-communicationAddress' : undefined}
                />
                {renderFieldError('communicationAddress', 'err-branch-communicationAddress')}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr 1.1fr 0.8fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label required" htmlFor="branch-country">
                  Country
                </label>
                <SearchableSelect
                  id="branch-country"
                  name="country"
                  value={form.country}
                  onChange={handleCountryChange}
                  options={countryOptions}
                  placeholder="Select Country"
                  searchPlaceholder="Search country..."
                />
                {renderFieldError('country', 'err-branch-country')}
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-state">
                  State Name
                </label>
                <SearchableSelect
                  id="branch-state"
                  name="state"
                  value={form.state}
                  onChange={handleStateChange}
                  options={stateOptions}
                  disabled={!form.country}
                  placeholder="Select State"
                  disabledPlaceholder="Select Country first"
                  searchPlaceholder="Search state..."
                />
                {renderFieldError('state', 'err-branch-state')}
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-district">
                  District
                </label>
                <SearchableSelect
                  id="branch-district"
                  name="district"
                  value={form.district}
                  onChange={handleDistrictChange}
                  options={districtOptions}
                  disabled={!form.state}
                  placeholder="Select District"
                  disabledPlaceholder="Select State first"
                  searchPlaceholder="Search district..."
                />
                {renderFieldError('district', 'err-branch-district')}
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-pinCode">
                  Pin Code
                </label>
                <input
                  id="branch-pinCode"
                  type="text"
                  inputMode="numeric"
                  name="pinCode"
                  maxLength={6}
                  pattern="\d{6}"
                  className="form-input"
                  required
                  placeholder="6 digits (e.g. 462001)"
                  value={form.pinCode}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('pinCode')}
                  aria-invalid={Boolean(fieldErrors.pinCode)}
                  aria-describedby={fieldErrors.pinCode ? 'err-branch-pinCode' : undefined}
                />
                {renderFieldError('pinCode', 'err-branch-pinCode')}
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="contact" style={STEP_STYLE}>
          {/* Section 5: Contact Information */}
          <section>
            <SectionHeading icon={Phone} title="5. Contact Information" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1.2fr', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label required" htmlFor="branch-mobile">
                  Mobile No.
                </label>
                <input
                  id="branch-mobile"
                  type="text"
                  inputMode="numeric"
                  name="mobile"
                  maxLength={10}
                  pattern="\d{10}"
                  className="form-input"
                  required
                  placeholder="10 digits (e.g. 9876543210)"
                  value={form.mobile}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('mobile')}
                  aria-invalid={Boolean(fieldErrors.mobile)}
                  aria-describedby={fieldErrors.mobile ? 'err-branch-mobile' : undefined}
                />
                {renderFieldError('mobile', 'err-branch-mobile')}
              </div>

              <div className="form-group">
                <label className="form-label required" htmlFor="branch-email">
                  Email ID (Official)
                </label>
                <input
                  id="branch-email"
                  type="email"
                  name="email"
                  className="form-input"
                  required
                  placeholder="branch@fpo.org"
                  value={form.email}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('email')}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'err-branch-email' : undefined}
                />
                {renderFieldError('email', 'err-branch-email')}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="branch-personalEmail">
                  Email ID (Personal — Optional)
                </label>
                <input
                  id="branch-personalEmail"
                  type="email"
                  name="personalEmail"
                  className="form-input"
                  placeholder="manager@example.com"
                  value={form.personalEmail}
                  onChange={handleChange}
                  onBlur={() => handleFieldBlur('personalEmail')}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(fieldErrors.personalEmail)}
                  aria-describedby={fieldErrors.personalEmail ? 'err-branch-personalEmail' : undefined}
                />
                {renderFieldError('personalEmail', 'err-branch-personalEmail')}
              </div>
            </div>
          </section>

          {/* Section 6: Branch Logo */}
          <section>
            <SectionHeading
              icon={ImageIcon}
              title="6. Branch Logo"
              subtitle="Defaults to selected FPO Logo; upload a branch logo only if overriding"
            />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
                padding: '0.75rem 0.9rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
              }}
            >
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {displayedLogo.startsWith('/api/') ? (
                  <FpoLogoPreview logoUrl={displayedLogo} alt="Inherited FPO Logo" size={66} rounded={8} />
                ) : displayedLogo ? (
                  <img
                    src={displayedLogo}
                    alt={form.useFpoLogo ? 'Inherited FPO Logo' : 'Branch Override Logo'}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <ImageIcon size={24} color="#94a3b8" />
                )}
              </div>

              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      backgroundColor: form.useFpoLogo ? '#dbeafe' : '#fef3c7',
                      color: form.useFpoLogo ? '#1d4ed8' : '#92400e',
                    }}
                  >
                    {form.useFpoLogo ? 'Inherited from FPO' : 'Branch Specific Override'}
                  </span>
                  {!displayedLogo && (
                    <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      No FPO logo configured yet
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <label
                    htmlFor="branch-logo-upload"
                    className="btn btn-secondary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', margin: 0 }}
                  >
                    <Upload size={13} />
                    <span>{form.useFpoLogo ? 'Upload Branch Logo Override' : 'Replace Branch Logo'}</span>
                  </label>
                  <input
                    id="branch-logo-upload"
                    type="file"
                    data-review-skip
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    style={{ display: 'none' }}
                  />

                  {!form.useFpoLogo && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleRevertToFpoLogo}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                      <RotateCcw size={13} />
                      <span>Use FPO Logo</span>
                    </button>
                  )}
                </div>

                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>
                  Supported formats: PNG, JPG/JPEG, WEBP (max 1.5 MB).
                </div>
                {renderFieldError('logo', 'err-branch-logo')}
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <StepperActions disabled={loading}>
            <button type="submit" className="btn btn-primary" disabled={loading || fpoDetailLoading}>
              {loading ? <span className="loading-spinner" /> : isEditing ? 'Update Branch Profile' : 'Create Branch'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
