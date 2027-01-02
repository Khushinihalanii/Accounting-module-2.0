import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import BillAllocationMethodSelect from '../../components/common/BillAllocationMethodSelect.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { serviceProvidersApi } from '../../api/serviceProviders.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  PARENT_NAME_LABEL,
  PROVIDER_NAME_LABEL,
  parentName,
  providerName,
  providerNameDetail,
  providerNamePayload,
} from '../../utils/serviceProviderNames.js';
import { AlertCircle, Check, Eye, EyeOff, Lock, Search } from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const STEPS = [
  { id: 1, title: 'Account & Basic', subtitle: 'Type & SPO' },
  { id: 2, title: 'FPO & Village', subtitle: 'Location mapping' },
  { id: 3, title: 'Contact & ID', subtitle: 'PAN & Aadhaar' },
  { id: 4, title: 'Bank Details', subtitle: 'IFSC auto-fill' },
  { id: 5, title: 'Nominee', subtitle: 'Optional bank' },
  { id: 6, title: 'Placement & TDS', subtitle: 'Review & submit' },
];

const EMPTY = {
  accountType: 'Service Provider',
  accountSubType: 'Individual Service Provider',
  accountCode: '',
  // One field each; providerNamePayload() fills the two columns the record has for them
  accountName: '',
  fatherName: '',
  dateOfBirth: '',
  dateOfJoining: '',
  spoCode: '',
  fpoId: '',
  fpoName: '',
  address: '',
  country: 'India',
  state: '',
  district: '',
  villageId: '',
  villageCode: '',
  villageName: '',
  pinCode: '',
  mobile: '',
  officialEmail: '',
  personalEmail: '',
  pan: '',
  aadhaarNumber: '',
  bankName: '',
  bankAccountNumber: '',
  bankIfscCode: '',
  bankBranch: '',
  nomineeDetails: {
    name: '',
    relationship: '',
    aadhaarNumber: '',
    bankAccountName: '',
    bankAccountNumber: '',
    bankIfscCode: '',
    bankBranch: '',
    mobile: '',
  },
  membersAssigned: 0,
  totalPlacementCapacity: 0,
  tdsApplicable: 'No',
  tdsSection: '',
  billAllocationMethod: '',
};

function fmtDate(v) {
  if (!v) return '';
  try { return new Date(v).toISOString().slice(0, 10); } catch { return ''; }
}
function Err({ msg }) {
  return msg ? <div style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.2rem' }}>{msg}</div> : null;
}

export default function ServiceProviderFormModal({ isOpen, onClose, companyId, initialData = null, onSuccess }) {
  const { selectedCompany } = useCompany() || {};
  const isEditing = Boolean(initialData?._id);
  const effectiveCompanyId = companyId || selectedCompany?._id || '';

  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY);
  const [opts, setOpts] = useState({
    fpos: [],
    villages: [],
    tdsSections: [],
    accountSubTypes: ['Individual Service Provider', 'Cluster Coordinator', 'Field Supervisor', 'Community Resource Person', 'Other'],
    nomineeRelationships: ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other'],
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [showAcct, setShowAcct] = useState(false);
  const [showNomAcct, setShowNomAcct] = useState(false);
  const [ifscMsg, setIfscMsg] = useState({ type: '', text: '' });
  const [nomIfscMsg, setNomIfscMsg] = useState({ type: '', text: '' });
  const [ifscLoading, setIfscLoading] = useState(false);
  const [nomIfscLoading, setNomIfscLoading] = useState(false);

  useSyncNotification(submitError || null, 'error', 'Service Provider Validation');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country || 'India'), [form.country]);
  const districtOptions = useMemo(() => getDistrictOptions(form.country || 'India', form.state), [form.country, form.state]);

  const filteredVillages = useMemo(() => {
    if (!form.fpoId) return opts.villages;
    return opts.villages.filter((v) => String(v.fpoId) === String(form.fpoId));
  }, [opts.villages, form.fpoId]);

  const loadMeta = useCallback(async () => {
    if (!effectiveCompanyId) return;
    const [oRes, cRes] = await Promise.allSettled([
      serviceProvidersApi.getOptions(effectiveCompanyId),
      !isEditing ? serviceProvidersApi.getNextCode(effectiveCompanyId) : Promise.resolve(null),
    ]);
    if (oRes.status === 'fulfilled') {
      const d = oRes.value?.data || oRes.value || {};
      setOpts((prev) => ({
        fpos: d.fpos || [],
        villages: d.villages || [],
        tdsSections: d.tdsSections || [],
        accountSubTypes: d.accountSubTypes || prev.accountSubTypes,
        nomineeRelationships: d.nomineeRelationships || prev.nomineeRelationships,
      }));
    }
    if (!isEditing && cRes.status === 'fulfilled' && cRes.value) {
      const code = cRes.value?.nextAccountCode || cRes.value?.data?.nextAccountCode || '';
      if (code) setForm((prev) => ({ ...prev, accountCode: code }));
    }
  }, [effectiveCompanyId, isEditing]);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setErrors({});
    setSubmitError('');
    setIfscMsg({ type: '', text: '' });
    setNomIfscMsg({ type: '', text: '' });
    if (initialData) {
      setForm({
        ...EMPTY,
        ...initialData,
        accountType: 'Service Provider',
        accountName: providerName(initialData),
        fatherName: parentName(initialData),
        dateOfBirth: fmtDate(initialData.dateOfBirth),
        dateOfJoining: fmtDate(initialData.dateOfJoining),
        fpoId: initialData.fpoId ? String(initialData.fpoId?._id || initialData.fpoId) : '',
        villageId: initialData.villageId ? String(initialData.villageId?._id || initialData.villageId) : '',
        tdsApplicable: initialData.tdsApplicable ? 'Yes' : 'No',
        nomineeDetails: { ...EMPTY.nomineeDetails, ...(initialData.nomineeDetails || {}) },
      });
    } else {
      setForm(EMPTY);
    }
    loadMeta();
  }, [isOpen, initialData, loadMeta]);

  const setField = (k, v) => {
    setForm((prev) => {
      const n = { ...prev, [k]: v };
      if (k === 'country') { n.state = ''; n.district = ''; }
      if (k === 'state') { n.district = ''; }
      if (k === 'tdsApplicable' && v === 'No') n.tdsSection = '';
      return n;
    });
    setErrors((p) => { if (!p[k]) return p; const c = { ...p }; delete c[k]; return c; });
    setSubmitError('');
  };

  const setNom = (k, v) => {
    setForm((prev) => ({ ...prev, nomineeDetails: { ...prev.nomineeDetails, [k]: v } }));
    setErrors((p) => { const key = `nomineeDetails.${k}`; if (!p[key]) return p; const c = { ...p }; delete c[key]; return c; });
    setSubmitError('');
  };

  const handleVillageSelect = (villageId) => {
    const v = opts.villages.find((x) => String(x._id) === String(villageId));
    if (!v) {
      setForm((prev) => ({ ...prev, villageId: '', villageCode: '', villageName: '', membersAssigned: 0, totalPlacementCapacity: 0 }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      villageId: String(v._id),
      villageCode: v.villageCode,
      villageName: v.villageName,
      fpoId: v.fpoId ? String(v.fpoId) : prev.fpoId,
      fpoName: v.fpoName || prev.fpoName,
      state: v.stateName || prev.state,
      district: v.district || prev.district,
      pinCode: v.pinCode || prev.pinCode,
      membersAssigned: Number(v.noOfMember || 0),
      totalPlacementCapacity: Number(v.totalPlacementCapacityBirds || 0),
    }));
    setErrors((p) => { const c = { ...p }; delete c.villageCode; delete c.fpoId; return c; });
  };

  const handleFpoSelect = (fpoId) => {
    const f = opts.fpos.find((x) => String(x._id) === String(fpoId));
    setForm((prev) => ({
      ...prev,
      fpoId: f ? String(f._id) : '',
      fpoName: f ? f.fpoName : '',
      villageId: '',
      villageCode: '',
      villageName: '',
      membersAssigned: 0,
      totalPlacementCapacity: 0,
    }));
  };

  const verifyIfsc = async (target = 'bank') => {
    const raw = target === 'bank' ? form.bankIfscCode : form.nomineeDetails.bankIfscCode;
    const code = String(raw || '').trim().toUpperCase();
    const setMsg = target === 'bank' ? setIfscMsg : setNomIfscMsg;
    const setLoad = target === 'bank' ? setIfscLoading : setNomIfscLoading;
    if (!IFSC_REGEX.test(code)) {
      setMsg({ type: 'error', text: 'Enter a valid 11-character IFSC code.' });
      return;
    }
    setLoad(true);
    setMsg({ type: '', text: '' });
    try {
      const res = await serviceProvidersApi.lookupIfsc(effectiveCompanyId, code);
      const d = res?.data || res;
      if (target === 'bank') {
        setForm((prev) => ({ ...prev, bankIfscCode: d?.ifsc || code, bankName: d?.bankName || prev.bankName, bankBranch: d?.bankBranch || prev.bankBranch }));
      } else {
        setForm((prev) => ({ ...prev, nomineeDetails: { ...prev.nomineeDetails, bankIfscCode: d?.ifsc || code, bankBranch: d?.bankBranch || prev.nomineeDetails.bankBranch } }));
      }
      setMsg({ type: 'success', text: `Verified: ${d?.bankName || 'Bank'} — ${d?.bankBranch || 'Branch'}` });
    } catch (err) {
      setMsg({ type: 'warning', text: err?.message || 'IFSC lookup unavailable. Enter details manually.' });
    } finally {
      setLoad(false);
    }
  };

  const validateStep = (s) => {
    const e = {};
    if (s === 1) {
      if (!form.accountSubType) e.accountSubType = 'Account Sub-Type is required.';
      if (!form.accountName.trim()) e.accountName = `${PROVIDER_NAME_LABEL} is required.`;
      if (!form.fatherName.trim()) e.fatherName = `${PARENT_NAME_LABEL} is required.`;
      if (!form.dateOfBirth) e.dateOfBirth = 'Date of Birth is required.';
      if (!form.dateOfJoining) e.dateOfJoining = 'Date of Joining is required.';
      if (!form.spoCode.trim()) e.spoCode = 'SPO Code is required.';
    }
    if (s === 2) {
      if (!form.villageId) e.villageCode = 'Select a valid Village Code.';
      if (!form.address.trim()) e.address = 'Address is required.';
      if (!form.country.trim()) e.country = 'Country is required.';
      if (!form.state.trim()) e.state = 'State Name is required.';
      if (!form.district.trim()) e.district = 'District is required.';
      if (!form.pinCode.trim()) e.pinCode = 'PIN Code is required.';
      else if (form.country.toLowerCase() === 'india' && !INDIAN_PIN_REGEX.test(form.pinCode.trim())) e.pinCode = 'PIN must be 6 numeric digits.';
    }
    if (s === 3) {
      if (!form.mobile.trim()) e.mobile = 'Mobile Number is required.';
      else if (!MOBILE_REGEX.test(form.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (form.officialEmail && !EMAIL_REGEX.test(form.officialEmail.trim())) e.officialEmail = 'Invalid email format.';
      if (form.personalEmail && !EMAIL_REGEX.test(form.personalEmail.trim())) e.personalEmail = 'Invalid email format.';
      if (!form.pan.trim()) e.pan = 'PAN Number is required.';
      else if (!PAN_REGEX.test(form.pan.trim().toUpperCase())) e.pan = 'PAN must follow ABCDE1234F format.';
      if (!form.aadhaarNumber.trim()) e.aadhaarNumber = 'Aadhaar Number is required.';
      else if (!AADHAAR_REGEX.test(form.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 numeric digits.';
    }
    if (s === 4) {
      if (!form.bankAccountNumber.trim()) e.bankAccountNumber = 'Bank Account Number is required.';
      if (!form.bankIfscCode.trim()) e.bankIfscCode = 'Bank IFSC Code is required.';
      else if (!IFSC_REGEX.test(form.bankIfscCode.trim().toUpperCase())) e.bankIfscCode = 'Invalid IFSC format.';
    }
    if (s === 5) {
      if (!form.nomineeDetails.name.trim()) e['nomineeDetails.name'] = 'Nominee Name is required.';
      if (!form.nomineeDetails.relationship) e['nomineeDetails.relationship'] = 'Relation with SPO is required.';
      if (!form.nomineeDetails.aadhaarNumber.trim()) e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID is required.';
      else if (!AADHAAR_REGEX.test(form.nomineeDetails.aadhaarNumber.trim())) e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar must be 12 digits.';
      if (form.nomineeDetails.bankIfscCode && !IFSC_REGEX.test(form.nomineeDetails.bankIfscCode.trim().toUpperCase())) e['nomineeDetails.bankIfscCode'] = 'Invalid Nominee IFSC.';
      if (form.nomineeDetails.mobile && !MOBILE_REGEX.test(form.nomineeDetails.mobile.trim())) e['nomineeDetails.mobile'] = 'Invalid 10-digit mobile.';
    }
    if (s === 6) {
      if (form.tdsApplicable === 'Yes' && !form.tdsSection) e.tdsSection = 'Select TDS Section.';
      if (!form.billAllocationMethod) e.billAllocationMethod = 'Bill Allocation Method is required.';
    }
    setErrors((p) => ({ ...p, ...e }));
    if (Object.keys(e).length) { setSubmitError(Object.values(e)[0]); return false; }
    setSubmitError('');
    return true;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (submitting) return;
    for (let s = 1; s <= 6; s++) {
      if (!validateStep(s)) { setStep(s); return; }
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const values = { ...form };
      ['accountName', 'serviceProviderName', 'fatherName', 'husbandName'].forEach((key) => delete values[key]);
      const payload = {
        ...values,
        ...providerNamePayload({ name: form.accountName, parent: form.fatherName }, isEditing ? initialData : null),
        tdsApplicable: form.tdsApplicable === 'Yes',
        tdsSection: form.tdsApplicable === 'Yes' ? form.tdsSection : '',
        pan: form.pan.trim().toUpperCase(),
        bankIfscCode: form.bankIfscCode.trim().toUpperCase(),
        spoCode: form.spoCode.trim().toUpperCase(),
      };
      const res = isEditing
        ? await serviceProvidersApi.update(effectiveCompanyId, initialData._id, payload)
        : await serviceProvidersApi.create(effectiveCompanyId, payload);
      onSuccess?.(res?.data || res);
      onClose();
    } catch (err) {
      if (err?.details?.fieldErrors) setErrors(err.details.fieldErrors);
      setSubmitError(err?.message || 'Failed to save Service Provider Profile.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={() => !submitting && onClose()} title={isEditing ? `Edit Service Provider — ${providerName(initialData)}` : 'Add Service Provider Profile'} maxWidth="960px" style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(92vh, calc(100vh - 2rem))' }}>
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', overflowX: 'auto', flexShrink: 0 }}>
          {STEPS.map((st, idx) => {
            const active = step === st.id;
            const done = step > st.id;
            return (
              <React.Fragment key={st.id}>
                <button type="button" onClick={() => (st.id <= step || validateStep(step)) && setStep(st.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.32rem 0.55rem', borderRadius: 8, border: active ? '1px solid #bfdbfe' : '1px solid transparent', backgroundColor: active ? '#eff6ff' : 'transparent', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  <span style={{ width: 22, height: 22, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, backgroundColor: active ? '#2563eb' : done ? '#dbeafe' : '#e2e8f0', color: active ? '#fff' : done ? '#1d4ed8' : '#475569' }}>{done ? <Check size={12} /> : st.id}</span>
                  <span style={{ textAlign: 'left' }}>
                    <span style={{ display: 'block', fontSize: '0.74rem', fontWeight: active ? 700 : 600, color: active ? '#1d4ed8' : '#334155' }}>{st.title}</span>
                    <span style={{ display: 'block', fontSize: '0.63rem', color: '#64748b' }}>{st.subtitle}</span>
                  </span>
                </button>
                {idx < STEPS.length - 1 && <span style={{ flex: 1, minWidth: 8, height: 2, backgroundColor: done ? '#60a5fa' : '#e2e8f0' }} />}
              </React.Fragment>
            );
          })}
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {submitError && (
            <div style={{ padding: '0.65rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertCircle size={15} /> <span>{submitError}</span>
            </div>
          )}

          {step === 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Account Type <Lock size={11} /></label><input className="form-input" value="Service Provider" readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} /></div>
              <div>
                <label className="form-label">Account Sub-Type <span style={{ color: '#dc2626' }}>*</span></label>
                <select className="form-input" value={form.accountSubType} onChange={(e) => setField('accountSubType', e.target.value)}>{opts.accountSubTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select>
                <Err msg={errors.accountSubType} />
              </div>
              <div><label className="form-label">Account Code <Lock size={11} /></label><input className="form-input" value={form.accountCode || 'Auto-generated'} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 600 }} /></div>
              <div>
                <label className="form-label" htmlFor="sp-name">{PROVIDER_NAME_LABEL} <span style={{ color: '#dc2626' }}>*</span></label>
                <input id="sp-name" className="form-input" maxLength={150} value={form.accountName} onChange={(e) => setField('accountName', e.target.value)} />
                {isEditing && providerNameDetail(initialData) !== providerName(initialData) && (
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>Saved earlier with two names: {providerNameDetail(initialData)}. Both stay unless you change this field.</div>
                )}
                <Err msg={errors.accountName} />
              </div>
              <div>
                <label className="form-label" htmlFor="sp-parent-name">{PARENT_NAME_LABEL} <span style={{ color: '#dc2626' }}>*</span></label>
                <input id="sp-parent-name" className="form-input" maxLength={150} value={form.fatherName} onChange={(e) => setField('fatherName', e.target.value)} />
                <Err msg={errors.fatherName} />
              </div>
              <div><label className="form-label">Date of Birth <span style={{ color: '#dc2626' }}>*</span></label><input type="date" className="form-input" value={form.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} /><Err msg={errors.dateOfBirth} /></div>
              <div><label className="form-label">Date of Joining <span style={{ color: '#dc2626' }}>*</span></label><input type="date" className="form-input" value={form.dateOfJoining} onChange={(e) => setField('dateOfJoining', e.target.value)} /><Err msg={errors.dateOfJoining} /></div>
              <div><label className="form-label">SPO Code <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.spoCode} onChange={(e) => setField('spoCode', e.target.value.toUpperCase())} placeholder="e.g. SPO-001" style={{ fontFamily: 'monospace' }} /><Err msg={errors.spoCode} /></div>
            </div>
          )}

          {step === 2 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Filter by FPO</label>
                  <select className="form-input" value={form.fpoId} onChange={(e) => handleFpoSelect(e.target.value)}>
                    <option value="">All Active FPOs</option>
                    {opts.fpos.map((f) => <option key={f._id} value={f._id}>{f.fpoCode} — {f.fpoName}</option>)}
                  </select>
                </div>
                <div><label className="form-label">FPO Name <Lock size={11} /></label><input className="form-input" value={form.fpoName} readOnly disabled placeholder="Auto-filled from Village/FPO" style={{ backgroundColor: '#f1f5f9' }} /></div>
                <div>
                  <label className="form-label">Village Code <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.villageId} onChange={(e) => handleVillageSelect(e.target.value)}>
                    <option value="">Select Village Code</option>
                    {filteredVillages.map((v) => <option key={v._id} value={v._id}>{v.villageCode} — {v.villageName}</option>)}
                  </select>
                  <Err msg={errors.villageCode} />
                </div>
                <div><label className="form-label">Village Name <Lock size={11} /></label><input className="form-input" value={form.villageName} readOnly disabled placeholder="Auto-filled" style={{ backgroundColor: '#f1f5f9' }} /></div>
              </div>
              <div><label className="form-label">Address <span style={{ color: '#dc2626' }}>*</span></label><textarea rows={2} className="form-input" value={form.address} onChange={(e) => setField('address', e.target.value)} /><Err msg={errors.address} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
                <div><label className="form-label">Country <span style={{ color: '#dc2626' }}>*</span></label><select className="form-input" value={form.country} onChange={(e) => setField('country', e.target.value)}>{countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}</select><Err msg={errors.country} /></div>
                <div><label className="form-label">State Name <span style={{ color: '#dc2626' }}>*</span></label><select className="form-input" value={form.state} onChange={(e) => setField('state', e.target.value)}><option value="">Select State</option>{stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}</select><Err msg={errors.state} /></div>
                <div><label className="form-label">District <span style={{ color: '#dc2626' }}>*</span></label><input list="sp-district-list" className="form-input" value={form.district} onChange={(e) => setField('district', e.target.value)} /><datalist id="sp-district-list">{districtOptions.map((d) => <option key={d} value={d} />)}</datalist><Err msg={errors.district} /></div>
                <div><label className="form-label">PIN Code <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.pinCode} onChange={(e) => setField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))} /><Err msg={errors.pinCode} /></div>
              </div>
            </>
          )}

          {step === 3 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Mobile Number <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.mobile} onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} /><Err msg={errors.mobile} /></div>
              <div><label className="form-label">Official Email ID</label><input type="email" className="form-input" value={form.officialEmail} onChange={(e) => setField('officialEmail', e.target.value)} /><Err msg={errors.officialEmail} /></div>
              <div><label className="form-label">Personal Email ID</label><input type="email" className="form-input" value={form.personalEmail} onChange={(e) => setField('personalEmail', e.target.value)} /><Err msg={errors.personalEmail} /></div>
              <div><label className="form-label">PAN Number <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" style={{ fontFamily: 'monospace' }} /><Err msg={errors.pan} /></div>
              <div><label className="form-label">Aadhaar Number <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.aadhaarNumber} onChange={(e) => setField('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit Aadhaar" style={{ fontFamily: 'monospace' }} /><Err msg={errors.aadhaarNumber} /></div>
            </div>
          )}

          {step === 4 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label className="form-label">Bank IFSC Code <span style={{ color: '#dc2626' }}>*</span></label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input className="form-input" value={form.bankIfscCode} onChange={(e) => { setField('bankIfscCode', e.target.value.toUpperCase().slice(0, 11)); setIfscMsg({ type: '', text: '' }); }} placeholder="SBIN0001234" style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" onClick={() => verifyIfsc('bank')} disabled={ifscLoading} style={{ padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><Search size={13} /> {ifscLoading ? '...' : 'Verify'}</button>
                </div>
                <Err msg={errors.bankIfscCode} />
                {ifscMsg.text && <div style={{ fontSize: '0.72rem', marginTop: '0.2rem', color: ifscMsg.type === 'success' ? '#16a34a' : ifscMsg.type === 'error' ? '#dc2626' : '#b45309' }}>{ifscMsg.text}</div>}
              </div>
              <div>
                <label className="form-label">Bank Account Number <span style={{ color: '#dc2626' }}>*</span></label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input type={showAcct ? 'text' : 'password'} className="form-input" value={form.bankAccountNumber} onChange={(e) => setField('bankAccountNumber', e.target.value.replace(/\s+/g, ''))} style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowAcct((v) => !v)}>{showAcct ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
                <Err msg={errors.bankAccountNumber} />
              </div>
              <div><label className="form-label">Bank Name</label><input className="form-input" value={form.bankName} onChange={(e) => setField('bankName', e.target.value)} placeholder="Auto-filled or manual" /></div>
              <div><label className="form-label">Bank Branch</label><input className="form-input" value={form.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} placeholder="Auto-filled or manual" /></div>
            </div>
          )}

          {step === 5 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Nominee Name <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.nomineeDetails.name} onChange={(e) => setNom('name', e.target.value)} /><Err msg={errors['nomineeDetails.name']} /></div>
              <div><label className="form-label">Relation with SPO <span style={{ color: '#dc2626' }}>*</span></label><select className="form-input" value={form.nomineeDetails.relationship} onChange={(e) => setNom('relationship', e.target.value)}><option value="">Select Relation</option>{opts.nomineeRelationships.map((r) => <option key={r} value={r}>{r}</option>)}</select><Err msg={errors['nomineeDetails.relationship']} /></div>
              <div><label className="form-label">Nominee Aadhaar ID <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.nomineeDetails.aadhaarNumber} onChange={(e) => setNom('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} style={{ fontFamily: 'monospace' }} /><Err msg={errors['nomineeDetails.aadhaarNumber']} /></div>
              <div><label className="form-label">Nominee Mobile Number</label><input className="form-input" inputMode="numeric" value={form.nomineeDetails.mobile} onChange={(e) => setNom('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} /><Err msg={errors['nomineeDetails.mobile']} /></div>
              <div><label className="form-label">Nominee Bank Account Name</label><input className="form-input" value={form.nomineeDetails.bankAccountName} onChange={(e) => setNom('bankAccountName', e.target.value)} /></div>
              <div>
                <label className="form-label">Nominee Bank Account Number</label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input type={showNomAcct ? 'text' : 'password'} className="form-input" value={form.nomineeDetails.bankAccountNumber} onChange={(e) => setNom('bankAccountNumber', e.target.value.replace(/\s+/g, ''))} style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowNomAcct((v) => !v)}>{showNomAcct ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
              </div>
              <div>
                <label className="form-label">Nominee Bank IFSC</label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input className="form-input" value={form.nomineeDetails.bankIfscCode} onChange={(e) => { setNom('bankIfscCode', e.target.value.toUpperCase().slice(0, 11)); setNomIfscMsg({ type: '', text: '' }); }} style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" onClick={() => verifyIfsc('nominee')} disabled={nomIfscLoading} style={{ padding: '0 0.55rem' }}><Search size={13} /></button>
                </div>
                <Err msg={errors['nomineeDetails.bankIfscCode']} />
                {nomIfscMsg.text && <div style={{ fontSize: '0.72rem', marginTop: '0.2rem', color: nomIfscMsg.type === 'success' ? '#16a34a' : '#b45309' }}>{nomIfscMsg.text}</div>}
              </div>
              <div><label className="form-label">Nominee Bank Branch</label><input className="form-input" value={form.nomineeDetails.bankBranch} onChange={(e) => setNom('bankBranch', e.target.value)} /></div>
            </div>
          )}

          {step === 6 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div><label className="form-label">Number of Members Assigned <Lock size={11} /></label><input className="form-input" value={String(form.membersAssigned ?? 0)} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} /></div>
                <div><label className="form-label">Total Placement Capacity <Lock size={11} /></label><input className="form-input" value={String(form.totalPlacementCapacity ?? 0)} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} /></div>
                <div>
                  <label className="form-label">TDS Applicable <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.tdsApplicable} onChange={(e) => setField('tdsApplicable', e.target.value)}><option value="No">No</option><option value="Yes">Yes</option></select>
                </div>
                {form.tdsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TDS Under Section <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={form.tdsSection} onChange={(e) => setField('tdsSection', e.target.value)}>
                      <option value="">Select TDS Section</option>
                      {opts.tdsSections.map((t) => <option key={t._id} value={t.tdsNature}>{t.tdsNature} — {t.ruleName} ({t.tdsPercentage}%)</option>)}
                    </select>
                    <Err msg={errors.tdsSection} />
                  </div>
                )}
                <div>
                  <label className="form-label">Bill Allocation Method <span style={{ color: '#dc2626' }}>*</span></label>
                  <BillAllocationMethodSelect value={form.billAllocationMethod} onChange={(method) => setField('billAllocationMethod', method)} placeholder="Select Method" />
                  <Err msg={errors.billAllocationMethod} />
                </div>
              </div>
              <div style={{ padding: '0.75rem 0.9rem', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#334155' }}>
                <strong>Review Summary:</strong> {form.accountName || '—'} (SPO: {form.spoCode || '—'}) · FPO: {form.fpoName || '—'} · Village: {form.villageCode ? `${form.villageCode} (${form.villageName})` : '—'} · Mobile: {form.mobile || '—'} · Bank: {form.bankIfscCode || '—'} · Nominee: {form.nomineeDetails.name || '—'}
              </div>
            </>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', flexShrink: 0 }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Step {step} of {STEPS.length}</span>
          <div style={{ display: 'inline-flex', gap: '0.55rem' }}>
            <button type="button" className="btn btn-secondary" disabled={submitting} onClick={onClose}>Cancel</button>
            {step > 1 && <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => { setSubmitError(''); setStep((s) => s - 1); }}>Previous</button>}
            {step < STEPS.length ? (
              <button key="next" type="button" className="btn btn-primary" onClick={() => validateStep(step) && setStep((s) => s + 1)}>Next</button>
            ) : (
              <button key="save" type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : isEditing ? 'Update Service Provider' : 'Save Service Provider'}</button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
