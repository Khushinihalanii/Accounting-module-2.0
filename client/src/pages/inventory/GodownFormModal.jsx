import React, { useState, useEffect, useMemo } from 'react';
import { Building2, MapPin, FileText, Upload, AlertCircle, ExternalLink } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { inventoryMastersApi } from '../../api/inventory.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const GODOWN_STEPS = [
  { id: 'godown', title: 'Godown & Branch', subtitle: 'Name, type and FPO' },
  { id: 'address', title: 'Location & Address', subtitle: 'State, district, PIN' },
  { id: 'rent', title: 'Rent Agreement', subtitle: 'Only when rented' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const GODOWN_TYPE_OPTIONS = ['Main Godown', 'Sub Godown', 'Village Godown'];
const PIN_CODE_REGEX = /^\d{6}$/;
const MAX_AGREEMENT_BYTES = 1.5 * 1024 * 1024;
const ALLOWED_AGREEMENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);
const ALLOWED_AGREEMENT_EXT = /\.(pdf|png|jpe?g)$/i;

const EMPTY_FORM = {
  code: '',
  name: '',
  godownType: '',
  fpoId: '',
  fpoCode: '',
  fpoName: '',
  branchId: '',
  branchCode: '',
  branchName: '',
  address: '',
  country: 'India',
  state: '',
  district: '',
  pinCode: '',
  isRented: false,
  rentAgreement: null,
};

const READONLY_STYLE = {
  backgroundColor: '#f8fafc',
  color: '#334155',
  borderColor: '#e2e8f0',
  cursor: 'default',
};

export default function GodownFormModal({
  isOpen,
  onClose,
  companyId,
  godown = null,
  onSaved,
}) {
  const isEditing = Boolean(godown?._id);
  const isLegacyUnassigned = isEditing && !godown?.branch && !godown?.fpoId;

  const [form, setForm] = useState(EMPTY_FORM);
  const [codeLoading, setCodeLoading] = useState(false);
  const [lookupsLoading, setLookupsLoading] = useState(false);
  const [fpoList, setFpoList] = useState([]);
  const [branchesByFpo, setBranchesByFpo] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country || 'India'), [form.country]);
  const districtOptions = useMemo(
    () => getDistrictOptions(form.country || 'India', form.state),
    [form.country, form.state]
  );

  // Initialize 13 fields when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setError('');

    if (godown) {
      setForm({
        code: godown.code || '',
        name: godown.name || '',
        godownType: godown.godownType || '',
        fpoId: godown.fpoId?._id || godown.fpoId || '',
        fpoCode: godown.fpoId?.fpoCode || godown.fpoCode || '',
        fpoName: godown.fpoId?.fpoName || godown.fpoName || '',
        branchId: godown.branch?._id || godown.branch || '',
        branchCode: godown.branch?.code || '',
        branchName: godown.branch?.name || '',
        address: godown.address || '',
        country: godown.country || 'India',
        state: godown.state || '',
        district: godown.district || '',
        pinCode: godown.pinCode || '',
        isRented: Boolean(godown.isRented),
        rentAgreement: godown.rentAgreement || null,
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [isOpen, godown]);

  // Preview auto-generated GDN-0001 code on create
  useEffect(() => {
    if (!isOpen || isEditing || !companyId) return undefined;
    let active = true;
    setCodeLoading(true);

    inventoryMastersApi
      .getNextWarehouseCode(companyId)
      .then((res) => {
        if (active) {
          setForm((prev) => ({ ...prev, code: res.data?.nextCode || res.nextCode || '' }));
        }
      })
      .catch(() => {
        if (active) {
          setForm((prev) => ({ ...prev, code: '' }));
        }
      })
      .finally(() => {
        if (active) setCodeLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, isEditing, companyId]);

  // Load verified FPO Master list and FPO-filtered Branches
  useEffect(() => {
    if (!isOpen || !companyId) return undefined;
    let active = true;
    setLookupsLoading(true);

    inventoryMastersApi
      .getWarehouseFpoOptions(companyId)
      .then((res) => {
        if (!active) return;
        const payload = res.data || res;
        setFpoList(Array.isArray(payload.fpos) ? payload.fpos : []);
        setBranchesByFpo(payload.branchesByFpo && typeof payload.branchesByFpo === 'object' ? payload.branchesByFpo : {});
      })
      .catch(() => {
        if (!active) return;
        setFpoList([]);
        setBranchesByFpo({});
      })
      .finally(() => {
        if (active) setLookupsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, companyId]);

  const filteredBranches = useMemo(() => {
    if (!form.fpoId) return [];
    const mapped = branchesByFpo[String(form.fpoId)] || [];
    // Keep currently saved branch selectable on edit even if mapping changed later
    if (
      isEditing &&
      godown?.branch?._id &&
      String(form.fpoId) === String(godown.fpoId?._id || godown.fpoId || '') &&
      !mapped.some((b) => String(b._id) === String(godown.branch._id))
    ) {
      return [
        {
          _id: godown.branch._id,
          code: godown.branch.code,
          name: godown.branch.name,
          address: godown.branch.officeAddress || godown.branch.address || '',
          country: godown.branch.country || 'India',
          state: godown.branch.state || '',
          district: godown.branch.district || '',
          pinCode: godown.branch.pinCode || '',
        },
        ...mapped,
      ];
    }
    return mapped;
  }, [form.fpoId, branchesByFpo, isEditing, godown]);

  const selectedBranchObj = useMemo(
    () => filteredBranches.find((b) => String(b._id) === String(form.branchId)) || null,
    [filteredBranches, form.branchId]
  );

  // Include saved FPO option on edit if it was later marked inactive
  const fpoOptions = useMemo(() => {
    if (
      isEditing &&
      godown?.fpoId &&
      !fpoList.some((f) => String(f._id) === String(godown.fpoId?._id || godown.fpoId))
    ) {
      return [
        {
          _id: godown.fpoId?._id || godown.fpoId,
          fpoCode: godown.fpoId?.fpoCode || godown.fpoCode || '',
          fpoName: godown.fpoId?.fpoName || godown.fpoName || '',
        },
        ...fpoList,
      ];
    }
    return fpoList;
  }, [fpoList, isEditing, godown]);

  const handleFpoChange = (nextFpoId) => {
    setError('');
    const matchedFpo = fpoOptions.find((f) => String(f._id) === String(nextFpoId)) || null;
    setForm((prev) => ({
      ...prev,
      fpoId: nextFpoId,
      fpoCode: matchedFpo?.fpoCode || '',
      fpoName: matchedFpo?.fpoName || '',
      branchId: '',
      branchCode: '',
      branchName: '',
    }));
  };

  const handleBranchChange = (nextBranchId) => {
    setError('');
    const matchedBranch = filteredBranches.find((b) => String(b._id) === String(nextBranchId)) || null;
    setForm((prev) => ({
      ...prev,
      branchId: nextBranchId,
      branchCode: matchedBranch?.code || '',
      branchName: matchedBranch?.name || '',
      ...(!isEditing && matchedBranch
        ? {
            country: matchedBranch.country || 'India',
            state: matchedBranch.state || '',
            district: matchedBranch.district || '',
            pinCode: matchedBranch.pinCode || '',
          }
        : {}),
    }));
  };

  const handleCountryChange = (newCountry) => {
    setForm((prev) => ({
      ...prev,
      country: newCountry,
      state: '',
      district: '',
    }));
  };

  const handleStateChange = (newState) => {
    setForm((prev) => ({
      ...prev,
      state: newState,
      district: '',
    }));
  };

  const handleCopyBranchAddress = () => {
    if (!selectedBranchObj) return;
    setForm((prev) => ({
      ...prev,
      address: selectedBranchObj.address || prev.address,
      country: selectedBranchObj.country || prev.country || 'India',
      state: selectedBranchObj.state || prev.state,
      district: selectedBranchObj.district || prev.district,
      pinCode: selectedBranchObj.pinCode || prev.pinCode,
    }));
  };

  const handleAgreementUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    const mime = String(file.type || '').toLowerCase();
    if ((!mime || !ALLOWED_AGREEMENT_TYPES.has(mime)) && !ALLOWED_AGREEMENT_EXT.test(file.name || '')) {
      setError('Godown Rent Agreement must be a PDF, PNG, JPG, or JPEG file.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_AGREEMENT_BYTES) {
      setError('Godown Rent Agreement file size must not exceed 1.5 MB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        rentAgreement: {
          fileName: file.name,
          mimeType: mime || 'application/pdf',
          size: file.size,
          dataUrl: String(reader.result || ''),
          uploadedAt: new Date().toISOString(),
        },
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    const unassigned = isLegacyUnassigned && !form.fpoId && !form.branchId;
    if (!form.name.trim()) errs.name = 'Godown Name is required.';
    if (!form.godownType && !unassigned) errs.godownType = 'Godown Type is required.';
    if (!form.fpoId && !unassigned) errs.fpoId = 'FPO Code is required.';
    if (!form.branchId && !unassigned) errs.branchId = 'Branch Code is required.';
    if (!form.address.trim()) errs.address = 'Address is required.';
    const pin = (form.pinCode || '').trim();
    if (!unassigned || (form.state || '').trim() || (form.district || '').trim() || pin) {
      if (!(form.country || '').trim()) errs.country = 'Country is required.';
      if (!(form.state || '').trim()) errs.state = 'State Name is required.';
      if (!(form.district || '').trim()) errs.district = 'District is required.';
      if (!PIN_CODE_REGEX.test(pin)) errs.pinCode = 'Pin Code is required and must be exactly 6 numeric digits.';
    }
    if (form.isRented && !form.rentAgreement?.dataUrl) {
      errs.rentAgreement = 'Godown Rent Agreement is mandatory when the Godown is rented.';
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = form.name.trim();
    const trimmedAddress = form.address.trim();
    const trimmedCountry = (form.country || '').trim();
    const trimmedState = (form.state || '').trim();
    const trimmedDistrict = (form.district || '').trim();
    const trimmedPin = (form.pinCode || '').trim();
    const stayLegacyUnassigned = isLegacyUnassigned && !form.fpoId && !form.branchId;

    if (!trimmedName) {
      setError('Godown Name is required.');
      return;
    }
    if (!form.godownType && (!stayLegacyUnassigned || form.godownType)) {
      setError('Godown Type is required.');
      return;
    }
    if (!form.fpoId && !stayLegacyUnassigned) {
      setError('FPO Code is required.');
      return;
    }
    if (!form.branchId && !stayLegacyUnassigned) {
      setError('Branch Code is required.');
      return;
    }
    if (!trimmedAddress) {
      setError('Address is required.');
      return;
    }

    const requireGeo = !stayLegacyUnassigned || trimmedState || trimmedDistrict || trimmedPin;
    if (requireGeo) {
      if (!trimmedCountry) {
        setError('Country is required.');
        return;
      }
      if (!trimmedState) {
        setError('State Name is required.');
        return;
      }
      if (!trimmedDistrict) {
        setError('District is required.');
        return;
      }
      if (!trimmedPin || !PIN_CODE_REGEX.test(trimmedPin)) {
        setError('Pin Code is required and must be exactly 6 numeric digits.');
        return;
      }
    }

    if (form.isRented && (!form.rentAgreement || !form.rentAgreement.dataUrl)) {
      setError('Godown Rent Agreement is mandatory when the Godown is rented.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        strictGodownValidation: true,
        name: trimmedName,
        godownType: form.godownType,
        fpoId: form.fpoId || null,
        branch: form.branchId || null,
        address: trimmedAddress,
        country: trimmedCountry || 'India',
        state: trimmedState,
        district: trimmedDistrict,
        pinCode: trimmedPin,
        isRented: Boolean(form.isRented),
        rentAgreement: form.isRented ? form.rentAgreement : null,
      };

      if (isEditing) {
        await inventoryMastersApi.updateWarehouse(companyId, godown._id, payload);
      } else {
        await inventoryMastersApi.createWarehouse(companyId, payload);
      }
      onSaved(isEditing);
    } catch (err) {
      setError(err?.message || 'Failed to save Godown.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Godown — ${godown.code}` : 'Add Godown'}
      maxWidth="780px"
    >
      <StepperForm steps={GODOWN_STEPS} native={false} getErrors={collectErrors} onSubmit={handleSubmit}>
        <div
          className="modal-body"
          style={{
            padding: '1.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            maxHeight: '75vh',
            overflowY: 'auto',
          }}
        >
          {error && (
            <div
              role="alert"
              style={{
                padding: '0.7rem 0.9rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                color: '#b91c1c',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.84rem',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <FormStep id="godown" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* 1. Godown Code, 2. Godown Name, 3. Godown Type */}
          <div style={{ display: 'grid', gridTemplateColumns: '0.9fr 1.3fr 1fr', gap: '0.9rem' }}>
            <AutoCodeField
              label="Godown Code"
              value={form.code}
              loading={codeLoading}
              isEditing={isEditing}
              placeholder="GDN-0001"
              compactBadge
            />
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>
                Godown Name
              </label>
              <input
                type="text"
                className="form-input"
                maxLength={100}
                data-field="name"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Descriptive name of the godown"
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>
                Godown Type
              </label>
              <select
                className="form-select"
                data-field="godownType"
                value={form.godownType}
                onChange={(e) => setForm((prev) => ({ ...prev, godownType: e.target.value }))}
                required
              >
                <option value="">-- Select Godown Type --</option>
                {GODOWN_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. FPO Code, 5. FPO Name, 6. Branch Code, 7. Branch Name */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '0.9rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
              <Building2 size={15} color="#2563eb" />
              <span>FPO &amp; Branch Association</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '0.85rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  FPO Code
                </label>
                <select
                  className="form-select"
                  data-field="fpoId"
                  value={form.fpoId}
                  onChange={(e) => handleFpoChange(e.target.value)}
                  disabled={lookupsLoading}
                >
                  <option value="">
                    {lookupsLoading
                      ? 'Loading FPO Master...'
                      : fpoOptions.length === 0
                        ? 'No active FPO in FPO Master'
                        : '-- Select FPO Code --'}
                  </option>
                  {fpoOptions.map((f) => (
                    <option key={f._id} value={f._id}>
                      {f.fpoCode} ({f.fpoName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  FPO Name
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={form.fpoName || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '0.85rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  Branch Code
                </label>
                <select
                  className="form-select"
                  data-field="branchId"
                  value={form.branchId}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  disabled={!form.fpoId}
                >
                  <option value="">
                    {!form.fpoId
                      ? '-- Select FPO Code first --'
                      : filteredBranches.length === 0
                        ? 'No Branch linked to selected FPO'
                        : '-- Select Branch Code --'}
                  </option>
                  {filteredBranches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.code} ({b.name})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Branch Name
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={form.branchName || selectedBranchObj?.name || '—'}
                  readOnly
                  style={READONLY_STYLE}
                />
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="address">
          {/* 8. Address, 9. Country, 10. State Name, 11. District, 12. Pin Code */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '0.9rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                <MapPin size={15} color="#2563eb" />
                <span>Location &amp; Address</span>
              </div>
              {selectedBranchObj?.address && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={handleCopyBranchAddress}
                  style={{ fontSize: '0.74rem', padding: '0.2rem 0.55rem' }}
                >
                  Copy from Branch
                </button>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>
                Address
              </label>
              <textarea
                rows={2}
                maxLength={300}
                className="form-textarea"
                data-field="address"
                value={form.address}
                onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Physical street / landmark address of the godown"
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr 1.1fr 0.85fr', gap: '0.75rem' }}>
              <div data-field="country" className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  Country
                </label>
                <SearchableSelect
                  value={form.country}
                  onChange={handleCountryChange}
                  options={countryOptions}
                  placeholder="Select Country"
                  searchPlaceholder="Search country..."
                />
              </div>

              <div data-field="state" className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  State Name
                </label>
                <SearchableSelect
                  value={form.state}
                  onChange={handleStateChange}
                  options={stateOptions}
                  disabled={!form.country}
                  placeholder="Select State Name"
                  disabledPlaceholder="Select Country first"
                  searchPlaceholder="Search state..."
                />
              </div>

              <div data-field="district" className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  District
                </label>
                <SearchableSelect
                  value={form.district}
                  onChange={(newDistrict) => setForm((prev) => ({ ...prev, district: newDistrict }))}
                  options={districtOptions}
                  disabled={!form.state}
                  placeholder="Select District"
                  disabledPlaceholder="Select State first"
                  searchPlaceholder="Search district..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className={`form-label${!isLegacyUnassigned ? ' required' : ''}`} style={{ fontWeight: 600 }}>
                  Pin Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  className="form-input"
                  data-field="pinCode"
                  value={form.pinCode}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      pinCode: e.target.value.replace(/\D/g, '').slice(0, 6),
                    }))
                  }
                  placeholder="6-digit PIN"
                />
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="rent">
          {/* 13. Godown Rent Agreement (Mandatory only when Rented) */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '0.9rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                <FileText size={15} color="#2563eb" />
                <span>Godown Rent Agreement</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                  Is Godown Rented?
                </label>
                <select
                  className="form-select"
                  style={{ width: 'auto', minWidth: 110, padding: '0.3rem 0.65rem', fontSize: '0.82rem' }}
                  value={form.isRented ? 'yes' : 'no'}
                  onChange={(e) => {
                    const rented = e.target.value === 'yes';
                    setError('');
                    setForm((prev) => ({
                      ...prev,
                      isRented: rented,
                      rentAgreement: rented ? prev.rentAgreement : null,
                    }));
                  }}
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </div>
            </div>

            {form.isRented && (
              <div
                data-field="rentAgreement"
                data-review-label="Godown Rent Agreement"
                data-review-value={form.rentAgreement?.fileName || ''}
                style={{
                  border: '1px dashed #cbd5e1',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  padding: '0.75rem 0.9rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <label className="form-label required" style={{ marginBottom: 0, fontWeight: 600, fontSize: '0.82rem' }}>
                    Godown Rent Agreement (PDF / JPG / PNG, max 1.5 MB)
                  </label>
                  <label
                    className="btn btn-sm btn-secondary"
                    style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 0 }}
                  >
                    <Upload size={13} />
                    <span>{form.rentAgreement ? 'Replace Agreement' : 'Upload Agreement'}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={handleAgreementUpload}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>

                {form.rentAgreement && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#047857' }}>
                    <span>
                      Attached: <strong>{form.rentAgreement.fileName}</strong>
                      {form.rentAgreement.size ? ` (${Math.round(form.rentAgreement.size / 1024)} KB)` : ''}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      {form.rentAgreement.dataUrl && (
                        <a
                          href={form.rentAgreement.dataUrl}
                          download={form.rentAgreement.fileName || 'godown-rent-agreement'}
                          style={{ color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: 3, textDecoration: 'none' }}
                        >
                          <ExternalLink size={12} />
                          <span>Download</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, rentAgreement: null }))}
                        style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '0.76rem', fontWeight: 600 }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div className="modal-footer" style={{ padding: '0.9rem 1.5rem', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <StepperActions disabled={saving}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Godown'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
