import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Power, X, Lock, Loader2, ChevronLeft, ChevronRight, Trash2, Check } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerApi from '../../api/broiler.js';
import { validateBankAccountName, validateBankAccountNumber, validateBankName } from '../../utils/bankValidation.js';

const STEPS = [
  { id: 1, title: 'General Info' },
  { id: 2, title: 'Farm & Location' },
  { id: 3, title: 'Shed Info' },
  { id: 4, title: 'KYC Info' },
  { id: 5, title: 'Bank / A/C' },
  { id: 6, title: 'SHG & Review' },
];

const EMPTY_MEMBER = {
  branchId: '', fpoId: '', villageId: '', shgId: '', supervisorId: '',
  accountType: 'Member / Didi',
  memberName: '', fatherName: '', husbandName: '', dob: '',
  dateOfMembership: '', agreementSigned: false,
  address: '', country: 'India', state: '', district: '', pinCode: '',
  mobile: '', officialEmail: '', email: '',
  farmType: 'Own', farmCapacitySqFt: 0, waterTanks: 0, farmStatus: 'Active',
  idCardType: '', idCardNumber: '',
  latitude: '', longitude: '', locationAddress: '', distanceFromBranchKm: '',
  isDirector: false, dinNumber: '',
  birdsRearedBy: '', caretakerDetails: { name: '', relation: '', mobile: '', address: '', notes: '' },
  pan: '', aadhaarNumber: '', kycStatus: 'Pending',
  bankAccountName: '', bankAccountNumber: '', bankIfscCode: '', bankName: '', bankBranch: '',
  shedNominee: { name: '', relationship: '', aadhaarNumber: '', bankAccountName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '', mobile: '' },
  insuranceNominee: { name: '', aadhaarNumber: '', bankAccountName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '', mobile: '' },
};

const EMPTY_SHED_DRAFT = {
  _id: null, shedName: '', roofType: '', floorType: '', ebPhase: '', waterSource: '',
  phValue: '', waterTanks: 0, shedType: 'Deep Litter', lengthFt: '', widthFt: '', maxBirdCapacity: '',
};

export default function BroilerMemberPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_masters.create');
  const canUpdate = hasPermission('broiler_masters.update');
  const canDisable = hasPermission('broiler_masters.disable');

  const [lookups, setLookups] = useState({
    branches: [], fpos: [], villages: [], employees: [], shgs: [],
    farmTypes: ['Own', 'Leased', 'Family', 'Partnership', 'Other'],
    idCardTypes: ['Driving License', 'Voter ID', 'Passport', 'Ration Card', 'Aadhaar', 'PAN', 'Other'],
    roofTypes: ['Asbestos', 'GI Sheet', 'Thatched', 'RCC', 'Tile', 'Other'],
    floorTypes: ['Concrete', 'Mud', 'Brick', 'Slatted', 'Other'],
    ebPhases: ['Single Phase', 'Three Phase', 'Solar', 'None'],
    waterSources: ['Borewell', 'Open Well', 'Canal', 'Tap / Municipal', 'River', 'Other'],
  });
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [editing, setEditing] = useState(null);
  const [nextCode, setNextCode] = useState('');
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY_MEMBER);
  const [sheds, setSheds] = useState([]);
  const [shedDraft, setShedDraft] = useState(EMPTY_SHED_DRAFT);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [ifscBusy, setIfscBusy] = useState(false);

  const loadLookups = useCallback(async () => {
    if (!companyId) return;
    try {
      const r = await broilerApi.getLookups(companyId);
      if (r) setLookups((prev) => ({ ...prev, ...r }));
    } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const r = await broilerApi.listMembers(companyId, search.trim());
      const list = r?.items || [];
      setItems(statusFilter ? list.filter((x) => x.status === statusFilter) : list);
    } catch (e) { setError(e?.message || 'Failed to load members.'); }
    finally { setLoading(false); }
  }, [companyId, search, statusFilter]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const openAdd = () => {
    setEditing(null); setForm(EMPTY_MEMBER); setSheds([]); setShedDraft(EMPTY_SHED_DRAFT);
    setStep(1); setFieldErrors({}); setError(''); setNextCode(''); setModalOpen(true);
    if (companyId) {
      broilerApi.getNextMemberCode(companyId)
        .then((r) => setNextCode(r?.nextMemberCode || ''))
        .catch(() => {});
    }
  };

  const openEdit = async (row) => {
    setEditing(row); setFieldErrors({}); setError(''); setStep(1); setShedDraft(EMPTY_SHED_DRAFT);
    setForm({
      branchId: row.branchId?._id || row.branchId || '',
      fpoId: row.fpoId?._id || row.fpoId || '',
      villageId: row.villageId?._id || row.villageId || '',
      shgId: row.shgId?._id || row.shgId || '',
      supervisorId: row.supervisorId?._id || row.supervisorId || '',
      accountType: row.accountType || 'Member / Didi',
      memberName: row.memberName || '',
      fatherName: row.fatherName || '',
      husbandName: row.husbandName || '',
      dob: row.dob ? new Date(row.dob).toISOString().slice(0, 10) : '',
      dateOfMembership: row.dateOfMembership ? new Date(row.dateOfMembership).toISOString().slice(0, 10) : '',
      agreementSigned: Boolean(row.agreementSigned),
      address: row.address || '',
      country: row.country || 'India',
      state: row.state || '',
      district: row.district || '',
      pinCode: row.pinCode || '',
      mobile: row.mobile || '',
      officialEmail: row.officialEmail || '',
      email: row.email || '',
      isDirector: Boolean(row.isDirector),
      dinNumber: row.dinNumber || '',
      birdsRearedBy: row.birdsRearedBy || '',
      caretakerDetails: { name: '', relation: '', mobile: '', address: '', notes: '', ...(row.caretakerDetails || {}) },
      shedNominee: { name: '', relationship: '', aadhaarNumber: '', bankAccountName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '', mobile: '', ...(row.shedNominee || {}) },
      insuranceNominee: { name: '', aadhaarNumber: '', bankAccountName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '', mobile: '', ...(row.insuranceNominee || {}) },
      farmType: row.farmType || 'Own',
      farmCapacitySqFt: row.farmCapacitySqFt ?? 0,
      waterTanks: row.waterTanks ?? 0,
      farmStatus: row.farmStatus || 'Active',
      idCardType: row.idCardType || '',
      idCardNumber: row.idCardNumber || '',
      latitude: row.latitude ?? '',
      longitude: row.longitude ?? '',
      locationAddress: row.locationAddress || '',
      distanceFromBranchKm: row.distanceFromBranchKm ?? '',
      pan: row.pan || '',
      aadhaarNumber: row.aadhaarNumber || '',
      kycStatus: row.kycStatus || 'Pending',
      bankAccountName: row.bankAccountName || '',
      bankAccountNumber: row.bankAccountNumber || '',
      bankIfscCode: row.bankIfscCode || '',
      bankName: row.bankName || '',
      bankBranch: row.bankBranch || '',
    });
    setModalOpen(true);
    try {
      const sRes = await broilerApi.listMemberSheds(companyId, { memberId: row._id });
      setSheds(sRes?.items || []);
    } catch { setSheds([]); }
  };

  const setF = (k, v) => {
    setForm((p) => ({ ...p, [k]: v }));
    setFieldErrors((p) => { const n = { ...p }; delete n[k]; return n; });
  };

  const draftCapacity = (() => {
    const l = Number(shedDraft.lengthFt);
    const w = Number(shedDraft.widthFt);
    return l > 0 && w > 0 ? Math.round(l * w * 100) / 100 : 0;
  })();

  const addOrUpdateShedDraft = () => {
    const l = Number(shedDraft.lengthFt);
    const w = Number(shedDraft.widthFt);
    if (!shedDraft.shedName.trim()) { setError('Shed Name is required.'); return; }
    if (!Number.isFinite(l) || l <= 0 || !Number.isFinite(w) || w <= 0) { setError('Length and Width must be positive numbers.'); return; }
    if (shedDraft.phValue !== '' && (Number(shedDraft.phValue) < 0 || Number(shedDraft.phValue) > 14)) { setError('pH Value must be between 0 and 14.'); return; }
    if (Number(shedDraft.waterTanks) < 0) { setError('Water Tanks cannot be negative.'); return; }
    const cap = Math.round(l * w * 100) / 100;
    const entry = { ...shedDraft, lengthFt: l, widthFt: w, shedAreaSqFt: cap, maxBirdCapacity: Number(shedDraft.maxBirdCapacity) || Math.max(1, Math.floor(cap)), waterTanks: Number(shedDraft.waterTanks) || 0, phValue: shedDraft.phValue === '' ? null : Number(shedDraft.phValue) };
    setError('');
    if (entry._tempIdx !== undefined) {
      setSheds((prev) => prev.map((s, i) => (i === entry._tempIdx ? entry : s)));
    } else if (entry._id) {
      setSheds((prev) => prev.map((s) => (s._id === entry._id ? entry : s)));
    } else {
      setSheds((prev) => [...prev, entry]);
    }
    setShedDraft(EMPTY_SHED_DRAFT);
  };

  const lookupIfsc = async () => {
    const code = String(form.bankIfscCode || '').trim().toUpperCase();
    if (!code) return;
    setIfscBusy(true);
    try {
      const r = await broilerApi.lookupIfsc(companyId, code);
      const d = r || {};
      setForm((p) => ({ ...p, bankIfscCode: code, bankName: d.bankName || p.bankName, bankBranch: d.branch || p.bankBranch }));
    } catch (e) { setError(e?.message || 'IFSC lookup unavailable — enter manually.'); }
    finally { setIfscBusy(false); }
  };

  const validateStep = (s) => {
    const errs = {};
    if (s === 1) {
      if (!form.branchId) errs.branchId = 'Branch is required.';
      if (!form.fpoId) errs.fpoId = 'FPO is required.';
      if (!form.villageId) errs.villageId = 'Village is required.';
      if (!form.memberName.trim()) errs.memberName = 'Farmer / Member Name is required.';
      if (!/^[6-9]\d{9}$/.test(form.mobile.trim())) errs.mobile = 'Enter a valid 10-digit mobile number.';
      if (form.idCardType && !form.idCardNumber.trim()) errs.idCardNumber = 'ID Card Number is required.';
    }
    if (s === 2) {
      if (Number(form.farmCapacitySqFt) < 0) errs.farmCapacitySqFt = 'Cannot be negative.';
      if (Number(form.waterTanks) < 0) errs.waterTanks = 'Cannot be negative.';
      if (form.latitude !== '' && (Number(form.latitude) < -90 || Number(form.latitude) > 90)) errs.latitude = 'Latitude must be -90 to 90.';
      if (form.longitude !== '' && (Number(form.longitude) < -180 || Number(form.longitude) > 180)) errs.longitude = 'Longitude must be -180 to 180.';
      if (form.distanceFromBranchKm !== '' && Number(form.distanceFromBranchKm) < 0) errs.distanceFromBranchKm = 'Cannot be negative.';
    }
    if (s === 5) {
      const bn = validateBankAccountName(form.bankAccountName, { required: false });
      if (bn) errs.bankAccountName = bn;
      const bnum = validateBankAccountNumber(form.bankAccountNumber, { required: false });
      if (bnum) errs.bankAccountNumber = bnum;
      const bname = validateBankName(form.bankName, { required: false });
      if (bname) errs.bankName = bname;
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    for (let s = 1; s <= 5; s++) {
      if (!validateStep(s)) { setStep(s); return; }
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        dob: form.dob || null,
        shgId: form.shgId || null,
        supervisorId: form.supervisorId || null,
        farmCapacitySqFt: Number(form.farmCapacitySqFt) || 0,
        waterTanks: Number(form.waterTanks) || 0,
        latitude: form.latitude === '' ? null : Number(form.latitude),
        longitude: form.longitude === '' ? null : Number(form.longitude),
        distanceFromBranchKm: form.distanceFromBranchKm === '' ? null : Number(form.distanceFromBranchKm),
      };
      const savedRes = editing
        ? await broilerApi.updateMember(companyId, editing._id, payload)
        : await broilerApi.createMember(companyId, payload);
      const savedMemberId = savedRes?._id || editing?._id;

      // Persist sheds through existing Member Shed APIs (no duplicate collection!)
      if (savedMemberId) {
        for (const sh of sheds) {
          const shedPayload = {
            memberId: savedMemberId,
            branchId: payload.branchId,
            fpoId: payload.fpoId,
            villageId: payload.villageId,
            shedName: sh.shedName,
            shedType: sh.shedType || 'Deep Litter',
            roofType: sh.roofType || '',
            floorType: sh.floorType || '',
            ebPhase: sh.ebPhase || '',
            waterSource: sh.waterSource || '',
            phValue: sh.phValue === '' ? null : sh.phValue,
            waterTanks: Number(sh.waterTanks) || 0,
            lengthFt: Number(sh.lengthFt) || null,
            widthFt: Number(sh.widthFt) || null,
            shedAreaSqFt: sh.shedAreaSqFt,
            maxBirdCapacity: Number(sh.maxBirdCapacity) || Math.max(1, Math.floor(sh.shedAreaSqFt || 1)),
          };
          if (sh._id) await broilerApi.updateMemberShed(companyId, sh._id, shedPayload);
          else await broilerApi.createMemberShed(companyId, shedPayload);
        }
      }

      setModalOpen(false);
      loadRows();
      loadLookups();
    } catch (err) {
      setError(err?.message || 'Save failed.');
    } finally { setSaving(false); }
  };

  const toggleStatus = async (row) => {
    if (!window.confirm(`Mark Member ${row.memberCode} as ${row.status === 'Active' ? 'Inactive' : 'Active'}?`)) return;
    try { await broilerApi.toggleMemberStatus(companyId, row._id); loadRows(); }
    catch (err) { setError(err?.message || 'Status update failed.'); }
  };

  const errTxt = (k) => fieldErrors[k] ? <div style={{ color: '#dc2626', fontSize: '0.72rem', marginTop: '2px' }}>{fieldErrors[k]}</div> : null;

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Member / Didi Master</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Featz Soft Farm Master aligned — General Info, Farm &amp; Location, Repeatable Shed Info, KYC, Bank &amp; SHG mapping.
          </p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={openAdd}><Plus size={15} /> Add Member</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px 14px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input className="form-input" style={{ paddingLeft: '32px' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, name, mobile, PAN..." />
          </div>
          <select className="form-input" style={{ width: '150px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th>Code</th><th>Farmer / Member</th><th>Mobile</th><th>Farm Type</th><th>Capacity</th><th>Sheds</th><th>Supervisor</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading members...</td></tr>
                : items.length === 0 ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No members found.</td></tr>
                : items.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.memberCode}</strong></td>
                    <td>{r.memberName}</td>
                    <td>{r.mobile}</td>
                    <td>{r.farmType || 'Own'}</td>
                    <td>{r.farmCapacitySqFt ? `${r.farmCapacitySqFt} sq.ft` : '—'}</td>
                    <td><strong>{r.numberOfSheds ?? 0}</strong></td>
                    <td>{r.supervisorId?.fullName || '—'}</td>
                    <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: r.status === 'Active' ? '#dcfce7' : '#fee2e2', color: r.status === 'Active' ? '#166534' : '#991b1b' }}>{r.status}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={15} /></button>
                      {canUpdate && <button type="button" className="btn btn-icon" title="Edit" onClick={() => openEdit(r)}><Pencil size={15} /></button>}
                      {canDisable && <button type="button" className="btn btn-icon" title="Toggle Status" onClick={() => toggleStatus(r)}><Power size={15} /></button>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '920px', width: '96%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0 }}>{editing ? `Edit Member / Farm — ${editing.memberCode}` : 'Add Member / Didi (Farm Master)'}</h3>
              <button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '4px', padding: '10px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              {STEPS.map((st) => (
                <button key={st.id} type="button" onClick={() => { if (st.id < step || validateStep(step)) setStep(st.id); }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 8px', borderRadius: '6px', border: step === st.id ? '1.5px solid #2563eb' : '1px solid #e2e8f0', background: step === st.id ? '#eff6ff' : step > st.id ? '#f0fdf4' : '#fff', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  <span style={{ width: '18px', height: '18px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: step === st.id ? '#2563eb' : step > st.id ? '#16a34a' : '#e2e8f0', color: step >= st.id ? '#fff' : '#475569', fontSize: '0.66rem' }}>{step > st.id ? <Check size={10} /> : st.id}</span>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.title}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1 }}>
                {error && <div style={{ marginBottom: '10px', padding: '8px 10px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.8rem' }}>{error}</div>}

                {step === 1 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                    <div><label className="form-label">Account Type <Lock size={11} /></label><input className="form-input" value="Member / Didi" readOnly disabled style={{ background: '#f1f5f9', fontWeight: 600 }} /></div>
                    <div><label className="form-label">AC / Member Code <Lock size={11} /></label><input className="form-input" value={editing?.memberCode || nextCode || 'Loading...'} readOnly disabled style={{ background: '#f1f5f9', fontWeight: 700, fontFamily: 'monospace' }} /></div>
                    <div><label className="form-label">Branch Code *</label><select className="form-input" value={form.branchId} onChange={(e) => setF('branchId', e.target.value)}><option value="">Select Branch</option>{lookups.branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}</select>{errTxt('branchId')}</div>
                    <div><label className="form-label">FPO *</label><select className="form-input" value={form.fpoId} onChange={(e) => setF('fpoId', e.target.value)}><option value="">Select FPO</option>{lookups.fpos.map((fp) => <option key={fp._id} value={fp._id}>{fp.fpoName}</option>)}</select>{errTxt('fpoId')}</div>
                    <div><label className="form-label">Village Code *</label><select className="form-input" value={form.villageId} onChange={(e) => setF('villageId', e.target.value)}><option value="">Select Village</option>{lookups.villages.map((v) => <option key={v._id} value={v._id}>{v.villageName} ({v.villageCode})</option>)}</select>{errTxt('villageId')}</div>
                    <div><label className="form-label">Farmer / Member Name *</label><input className="form-input" value={form.memberName} onChange={(e) => setF('memberName', e.target.value)} />{errTxt('memberName')}</div>
                    <div><label className="form-label">Date of Birth</label><input className="form-input" type="date" value={form.dob} onChange={(e) => setF('dob', e.target.value)} /></div>
                    <div><label className="form-label">Date of Membership</label><input className="form-input" type="date" value={form.dateOfMembership} onChange={(e) => setF('dateOfMembership', e.target.value)} />{errTxt('dateOfMembership')}</div>
                    <div><label className="form-label">Agreement Signed</label><select className="form-input" value={form.agreementSigned ? 'Yes' : 'No'} onChange={(e) => setF('agreementSigned', e.target.value === 'Yes')}><option value="No">No</option><option value="Yes">Yes</option></select></div>
                    <div><label className="form-label">Mobile Number *</label><input className="form-input" maxLength={10} value={form.mobile} onChange={(e) => setF('mobile', e.target.value)} />{errTxt('mobile')}</div>
                    <div><label className="form-label">Personal Email</label><input className="form-input" type="email" value={form.email} onChange={(e) => setF('email', e.target.value)} /></div>
                    <div><label className="form-label">Official Email</label><input className="form-input" type="email" value={form.officialEmail} onChange={(e) => setF('officialEmail', e.target.value)} /></div>
                    <div><label className="form-label">Supervisor (Employee)</label><select className="form-input" value={form.supervisorId} onChange={(e) => setF('supervisorId', e.target.value)}><option value="">Select Supervisor</option>{lookups.employees.map((em) => <option key={em._id} value={em._id}>{em.fullName} ({em.employeeCode})</option>)}</select></div>
                    <div><label className="form-label">ID Card Type</label><select className="form-input" value={form.idCardType} onChange={(e) => setF('idCardType', e.target.value)}><option value="">None</option>{lookups.idCardTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                    {form.idCardType && <div><label className="form-label">ID Card No *</label><input className="form-input" value={form.idCardNumber} onChange={(e) => setF('idCardNumber', e.target.value.toUpperCase())} />{errTxt('idCardNumber')}</div>}
                  </div>
                )}

                {step === 2 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                    <div><label className="form-label">Farm Type</label><select className="form-input" value={form.farmType} onChange={(e) => setF('farmType', e.target.value)}>{lookups.farmTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                    <div><label className="form-label">Farm Capacity (Sq.Ft.)</label><input className="form-input" type="number" min={0} value={form.farmCapacitySqFt} onChange={(e) => setF('farmCapacitySqFt', e.target.value)} />{errTxt('farmCapacitySqFt')}</div>
                    <div><label className="form-label">Water Tanks</label><input className="form-input" type="number" min={0} value={form.waterTanks} onChange={(e) => setF('waterTanks', e.target.value)} />{errTxt('waterTanks')}</div>
                    <div><label className="form-label">Farm Status</label><select className="form-input" value={form.farmStatus} onChange={(e) => setF('farmStatus', e.target.value)}><option value="Active">Active</option><option value="Inactive">Inactive</option></select></div>
                    <div><label className="form-label">No. of Sheds (Derived) <Lock size={11} /></label><input className="form-input" value={sheds.length} disabled style={{ background: '#f1f5f9', fontWeight: 700 }} /></div>
                    <div><label className="form-label">Dist. From Branch (KM)</label><input className="form-input" type="number" min={0} step="0.1" value={form.distanceFromBranchKm} onChange={(e) => setF('distanceFromBranchKm', e.target.value)} />{errTxt('distanceFromBranchKm')}</div>
                    <div><label className="form-label">Latitude (-90 to 90)</label><input className="form-input" type="number" step="any" value={form.latitude} onChange={(e) => setF('latitude', e.target.value)} placeholder="e.g. 23.2599" />{errTxt('latitude')}</div>
                    <div><label className="form-label">Longitude (-180 to 180)</label><input className="form-input" type="number" step="any" value={form.longitude} onChange={(e) => setF('longitude', e.target.value)} placeholder="e.g. 77.4126" />{errTxt('longitude')}</div>
                    <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Location Address</label><input className="form-input" value={form.locationAddress} onChange={(e) => setF('locationAddress', e.target.value)} placeholder="Farm location address" /></div>
                  </div>
                )}

                {step === 3 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                      <div><label className="form-label">Shed Name *</label><input className="form-input" value={shedDraft.shedName} onChange={(e) => setShedDraft((p) => ({ ...p, shedName: e.target.value }))} /></div>
                      <div><label className="form-label">Roof Type</label><select className="form-input" value={shedDraft.roofType} onChange={(e) => setShedDraft((p) => ({ ...p, roofType: e.target.value }))}><option value="">Select</option>{lookups.roofTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                      <div><label className="form-label">Floor Type</label><select className="form-input" value={shedDraft.floorType} onChange={(e) => setShedDraft((p) => ({ ...p, floorType: e.target.value }))}><option value="">Select</option>{lookups.floorTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                      <div><label className="form-label">EB Phase</label><select className="form-input" value={shedDraft.ebPhase} onChange={(e) => setShedDraft((p) => ({ ...p, ebPhase: e.target.value }))}><option value="">Select</option>{lookups.ebPhases.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                      <div><label className="form-label">Water Source</label><select className="form-input" value={shedDraft.waterSource} onChange={(e) => setShedDraft((p) => ({ ...p, waterSource: e.target.value }))}><option value="">Select</option>{lookups.waterSources.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                      <div><label className="form-label">pH Value (0–14)</label><input className="form-input" type="number" step="0.1" min={0} max={14} value={shedDraft.phValue} onChange={(e) => setShedDraft((p) => ({ ...p, phValue: e.target.value }))} /></div>
                      <div><label className="form-label">Water Tanks</label><input className="form-input" type="number" min={0} value={shedDraft.waterTanks} onChange={(e) => setShedDraft((p) => ({ ...p, waterTanks: e.target.value }))} /></div>
                      <div><label className="form-label">Shed Type</label><select className="form-input" value={shedDraft.shedType} onChange={(e) => setShedDraft((p) => ({ ...p, shedType: e.target.value }))}><option value="Deep Litter">Deep Litter</option><option value="Semi-Closed">Semi-Closed</option><option value="EC">EC</option><option value="Other">Other</option></select></div>
                      <div><label className="form-label">Length [Ft] *</label><input className="form-input" type="number" min={0.1} step="0.1" value={shedDraft.lengthFt} onChange={(e) => setShedDraft((p) => ({ ...p, lengthFt: e.target.value }))} /></div>
                      <div><label className="form-label">Width [Ft] *</label><input className="form-input" type="number" min={0.1} step="0.1" value={shedDraft.widthFt} onChange={(e) => setShedDraft((p) => ({ ...p, widthFt: e.target.value }))} /></div>
                      <div><label className="form-label">Shed Capacity [Sq.Ft.] <Lock size={10} /></label><input className="form-input" value={draftCapacity} readOnly disabled style={{ background: '#e2e8f0', fontWeight: 700 }} /></div>
                      <div><label className="form-label">Max Bird Capacity</label><input className="form-input" type="number" min={1} value={shedDraft.maxBirdCapacity} onChange={(e) => setShedDraft((p) => ({ ...p, maxBirdCapacity: e.target.value }))} placeholder="Auto if blank" /></div>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
                        <button type="button" className="btn btn-primary" onClick={addOrUpdateShedDraft}>{shedDraft._id || shedDraft._tempIdx !== undefined ? 'Update' : 'Add'}</button>
                        <button type="button" className="btn btn-secondary" onClick={() => setShedDraft(EMPTY_SHED_DRAFT)}>Clear</button>
                      </div>
                    </div>
                    <table className="table" style={{ width: '100%', fontSize: '0.8rem' }}>
                      <thead><tr><th>Shed</th><th>Roof</th><th>Floor</th><th>EB Phase</th><th>Water Src</th><th>pH</th><th>Tanks</th><th>L × W</th><th>Sq.Ft</th><th></th></tr></thead>
                      <tbody>
                        {sheds.length === 0 ? <tr><td colSpan={10} style={{ textAlign: 'center', color: '#64748b', padding: '14px' }}>No sheds added yet.</td></tr> : sheds.map((s, idx) => (
                          <tr key={s._id || idx}>
                            <td><strong>{s.shedName}</strong></td><td>{s.roofType || '—'}</td><td>{s.floorType || '—'}</td><td>{s.ebPhase || '—'}</td>
                            <td>{s.waterSource || '—'}</td><td>{s.phValue ?? '—'}</td><td>{s.waterTanks ?? 0}</td>
                            <td>{s.lengthFt} × {s.widthFt}</td><td><strong>{s.shedAreaSqFt}</strong></td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <button type="button" className="btn btn-icon" title="Edit Shed" onClick={() => setShedDraft({ ...s, _tempIdx: s._id ? undefined : idx })}><Pencil size={13} /></button>
                              {!s._id && <button type="button" className="btn btn-icon" title="Remove" onClick={() => setSheds((p) => p.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {step === 4 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                    <div><label className="form-label">Father Name</label><input className="form-input" value={form.fatherName} onChange={(e) => setF('fatherName', e.target.value)} /></div>
                    <div><label className="form-label">Husband Name</label><input className="form-input" value={form.husbandName} onChange={(e) => setF('husbandName', e.target.value)} /></div>
                    <div><label className="form-label">Address</label><input className="form-input" value={form.address} onChange={(e) => setF('address', e.target.value)} /></div>
                    <div><label className="form-label">Country</label><input className="form-input" value={form.country} onChange={(e) => setF('country', e.target.value)} /></div>
                    <div><label className="form-label">State</label><input className="form-input" value={form.state} onChange={(e) => setF('state', e.target.value)} /></div>
                    <div><label className="form-label">District</label><input className="form-input" value={form.district} onChange={(e) => setF('district', e.target.value)} /></div>
                    <div><label className="form-label">PIN Code</label><input className="form-input" maxLength={6} value={form.pinCode} onChange={(e) => setF('pinCode', e.target.value)} /></div>
                    <div><label className="form-label">PAN Number</label><input className="form-input" maxLength={10} value={form.pan} onChange={(e) => setF('pan', e.target.value.toUpperCase())} /></div>
                    <div><label className="form-label">Aadhaar Number</label><input className="form-input" maxLength={12} value={form.aadhaarNumber} onChange={(e) => setF('aadhaarNumber', e.target.value)} /></div>
                    <div><label className="form-label">KYC Status</label><select className="form-input" value={form.kycStatus} onChange={(e) => setF('kycStatus', e.target.value)}><option value="Pending">Pending</option><option value="Verified">Verified</option><option value="Rejected">Rejected</option></select></div>
                    <div><label className="form-label">Is Director?</label><select className="form-input" value={form.isDirector ? 'Yes' : 'No'} onChange={(e) => setF('isDirector', e.target.value === 'Yes')}><option value="No">No</option><option value="Yes">Yes</option></select></div>
                    {form.isDirector && <div><label className="form-label">DIN Number (8 digits) *</label><input className="form-input" maxLength={8} value={form.dinNumber} onChange={(e) => setF('dinNumber', e.target.value)} />{errTxt('dinNumber')}</div>}
                    <div><label className="form-label">Birds Reared By</label><select className="form-input" value={form.birdsRearedBy} onChange={(e) => setF('birdsRearedBy', e.target.value)}><option value="">Select</option><option value="Caretaker">Caretaker</option><option value="Other">Other</option></select></div>
                    {form.birdsRearedBy && (
                      <>
                        <div><label className="form-label">{form.birdsRearedBy} Name</label><input className="form-input" value={form.caretakerDetails?.name || ''} onChange={(e) => setForm((p) => ({ ...p, caretakerDetails: { ...(p.caretakerDetails || {}), name: e.target.value } }))} /></div>
                        <div><label className="form-label">{form.birdsRearedBy} Mobile</label><input className="form-input" maxLength={10} value={form.caretakerDetails?.mobile || ''} onChange={(e) => setForm((p) => ({ ...p, caretakerDetails: { ...(p.caretakerDetails || {}), mobile: e.target.value } }))} /></div>
                      </>
                    )}
                  </div>
                )}

                {step === 5 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                      <div><label className="form-label">Bank Account Name</label><input className="form-input" value={form.bankAccountName} onChange={(e) => setF('bankAccountName', e.target.value)} />{errTxt('bankAccountName')}</div>
                      <div><label className="form-label">Bank Account Number</label><input className="form-input" value={form.bankAccountNumber} onChange={(e) => setF('bankAccountNumber', e.target.value)} placeholder="6–18 digits" />{errTxt('bankAccountNumber')}</div>
                      <div><label className="form-label">IFSC Code</label><div style={{ display: 'flex', gap: '6px' }}><input className="form-input" maxLength={11} value={form.bankIfscCode} onChange={(e) => setF('bankIfscCode', e.target.value.toUpperCase())} /><button type="button" className="btn btn-secondary" onClick={lookupIfsc} disabled={ifscBusy}>{ifscBusy ? <Loader2 size={14} className="spin" /> : 'Verify'}</button></div></div>
                      <div><label className="form-label">Bank Name</label><input className="form-input" value={form.bankName} onChange={(e) => setF('bankName', e.target.value)} />{errTxt('bankName')}</div>
                      <div><label className="form-label">Bank Branch</label><input className="form-input" value={form.bankBranch} onChange={(e) => setF('bankBranch', e.target.value)} /></div>
                    </div>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '8px' }}>Shed Nominee Details</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
                        <input className="form-input" placeholder="Nominee Name" value={form.shedNominee?.name || ''} onChange={(e) => setForm((p) => ({ ...p, shedNominee: { ...(p.shedNominee || {}), name: e.target.value } }))} />
                        <input className="form-input" placeholder="Relation" value={form.shedNominee?.relationship || ''} onChange={(e) => setForm((p) => ({ ...p, shedNominee: { ...(p.shedNominee || {}), relationship: e.target.value } }))} />
                        <input className="form-input" maxLength={12} placeholder="Aadhaar (12 digits)" value={form.shedNominee?.aadhaarNumber || ''} onChange={(e) => setForm((p) => ({ ...p, shedNominee: { ...(p.shedNominee || {}), aadhaarNumber: e.target.value } }))} />
                        <input className="form-input" maxLength={10} placeholder="Mobile" value={form.shedNominee?.mobile || ''} onChange={(e) => setForm((p) => ({ ...p, shedNominee: { ...(p.shedNominee || {}), mobile: e.target.value } }))} />
                      </div>
                    </div>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '8px' }}>Insurance Nominee Details</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
                        <input className="form-input" placeholder="Nominee Name" value={form.insuranceNominee?.name || ''} onChange={(e) => setForm((p) => ({ ...p, insuranceNominee: { ...(p.insuranceNominee || {}), name: e.target.value } }))} />
                        <input className="form-input" maxLength={12} placeholder="Aadhaar (12 digits)" value={form.insuranceNominee?.aadhaarNumber || ''} onChange={(e) => setForm((p) => ({ ...p, insuranceNominee: { ...(p.insuranceNominee || {}), aadhaarNumber: e.target.value } }))} />
                        <input className="form-input" maxLength={10} placeholder="Mobile" value={form.insuranceNominee?.mobile || ''} onChange={(e) => setForm((p) => ({ ...p, insuranceNominee: { ...(p.insuranceNominee || {}), mobile: e.target.value } }))} />
                      </div>
                    </div>
                  </div>
                )}

                {step === 6 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ maxWidth: '320px' }}><label className="form-label">SHG (optional)</label><select className="form-input" value={form.shgId} onChange={(e) => setF('shgId', e.target.value)}><option value="">None</option>{lookups.shgs.map((s) => <option key={s._id} value={s._id}>{s.shgName}</option>)}</select></div>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '0.84rem' }}>
                      <div><strong>Farmer:</strong> {form.memberName || '—'}</div>
                      <div><strong>Mobile:</strong> {form.mobile || '—'}</div>
                      <div><strong>Farm Type:</strong> {form.farmType}</div>
                      <div><strong>Farm Capacity:</strong> {form.farmCapacitySqFt} sq.ft</div>
                      <div><strong>Linked Sheds:</strong> {sheds.length}</div>
                      <div><strong>Location:</strong> {form.locationAddress || '—'}</div>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 20px', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <button type="button" className="btn btn-secondary" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}><ChevronLeft size={14} /> Previous</button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                  {step < 6 ? (
                    <button key="next" type="button" className="btn btn-primary" onClick={() => { if (validateStep(step)) setStep((s) => s + 1); }}>Next <ChevronRight size={14} /></button>
                  ) : (
                    <button key="save" type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Update Member & Sheds' : 'Save Member & Sheds'}</button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '620px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>{viewing.memberName} ({viewing.memberCode})</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.85rem' }}>
              <div><strong>Mobile:</strong> {viewing.mobile}</div><div><strong>Status:</strong> {viewing.status}</div>
              <div><strong>Farm Type:</strong> {viewing.farmType || 'Own'}</div><div><strong>Farm Status:</strong> {viewing.farmStatus || 'Active'}</div>
              <div><strong>Farm Capacity:</strong> {viewing.farmCapacitySqFt ?? 0} sq.ft</div><div><strong>No. of Sheds:</strong> {viewing.numberOfSheds ?? 0}</div>
              <div><strong>Water Tanks:</strong> {viewing.waterTanks ?? 0}</div><div><strong>Dist. from Branch:</strong> {viewing.distanceFromBranchKm ?? '—'} km</div>
              <div><strong>Lat / Long:</strong> {viewing.latitude ?? '—'}, {viewing.longitude ?? '—'}</div><div><strong>Supervisor:</strong> {viewing.supervisorId?.fullName || '—'}</div>
              <div><strong>ID Card:</strong> {viewing.idCardType ? `${viewing.idCardType} (${viewing.idCardNumber})` : '—'}</div><div><strong>KYC:</strong> {viewing.kycStatus}</div>
              <div><strong>PAN:</strong> {viewing.maskedPan || '—'}</div><div><strong>Aadhaar:</strong> {viewing.maskedAadhaar || '—'}</div>
              <div><strong>Bank A/C:</strong> {viewing.maskedBankAccountNumber || '—'}</div><div><strong>IFSC:</strong> {viewing.bankIfscCode || '—'}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '0.74rem', color: '#64748b' }}><Lock size={12} /> Sensitive fields are masked.</div>
          </div>
        </div>
      )}
    </div>
  );
}
