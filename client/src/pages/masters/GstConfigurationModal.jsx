import React, { useState, useEffect, useId, useMemo, useRef } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { gstConfigurationsApi } from '../../api/gstConfigurations.js';
import { listLedgers } from '../../api/ledgers.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  extractLedgersFromResponse,
  filterEligibleGstLedgers,
  autoMapGstLedgers,
  syncSingleOptionGstMappings,
  resolveGstSlotMappingState,
} from '../../utils/gstLedgerMapping.js';
import {
  BadgePercent,
  Layers,
  AlertCircle,
  SlidersHorizontal,
  FileText,
  RotateCcw,
  Loader2,
  Sparkles,
  Check,
  CheckCircle2,
  Edit3,
} from 'lucide-react';
import { todayInput } from '../../utils/localDate.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const GST_STEPS = [
  { id: 'basic', title: 'Basic Details', subtitle: 'Slab, code and name' },
  { id: 'rates', title: 'Tax Rates', subtitle: 'CGST, SGST, IGST, cess' },
  { id: 'rules', title: 'Territory & Rules', subtitle: 'Dates, status, RCM' },
  { id: 'ledgers', title: 'Ledger Mapping', subtitle: 'Output and input tax' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const COMMON_SLABS = [
  { rate: 0, title: '0%', subtitle: 'Nil / Exempt' },
  { rate: 5, title: '5%', subtitle: 'Concessional' },
  { rate: 12, title: '12%', subtitle: 'Standard 1' },
  { rate: 18, title: '18%', subtitle: 'Standard 2' },
  { rate: 28, title: '28%', subtitle: 'Luxury / De-merit' },
];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function computeSplitForTerritory(rateVal, territory = 'Both') {
  const rate = Math.max(0, Math.min(100, round2(rateVal)));
  const half = round2(rate / 2);

  if (territory === 'Intrastate') {
    return { gstRate: rate, cgstRate: half, sgstRate: half, igstRate: 0 };
  }
  if (territory === 'Interstate') {
    return { gstRate: rate, cgstRate: 0, sgstRate: 0, igstRate: rate };
  }
  return { gstRate: rate, cgstRate: half, sgstRate: half, igstRate: rate };
}

function extractRefId(val) {
  if (!val) return '';
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
}

function buildInitialFormState(config = null) {
  if (config) {
    return {
      taxCode: config.taxCode || '',
      taxName: config.taxName || '',
      taxType: config.taxType || 'GST',
      gstRate: config.gstRate ?? 18,
      cgstRate: config.cgstRate ?? 9,
      sgstRate: config.sgstRate ?? 9,
      igstRate: config.igstRate ?? 18,
      cessRate: config.cessRate ?? 0,
      applicableFor: config.applicableFor || 'Both',
      hsnSacCode: config.hsnSacCode || '',
      isRcmApplicable: Boolean(config.isRcmApplicable),
      outputCgstLedgerId: extractRefId(config.outputCgstLedgerId),
      outputSgstLedgerId: extractRefId(config.outputSgstLedgerId),
      outputIgstLedgerId: extractRefId(config.outputIgstLedgerId),
      inputCgstLedgerId: extractRefId(config.inputCgstLedgerId),
      inputSgstLedgerId: extractRefId(config.inputSgstLedgerId),
      inputIgstLedgerId: extractRefId(config.inputIgstLedgerId),
      effectiveDate: config.effectiveDate
        ? new Date(config.effectiveDate).toISOString().slice(0, 10)
        : todayInput(),
      status: config.status || 'Active',
      description: config.description || '',
    };
  }

  return {
    taxCode: '',
    taxName: 'GST 18%',
    taxType: 'GST',
    gstRate: 18,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    cessRate: 0,
    applicableFor: 'Both',
    hsnSacCode: '',
    isRcmApplicable: false,
    outputCgstLedgerId: '',
    outputSgstLedgerId: '',
    outputIgstLedgerId: '',
    inputCgstLedgerId: '',
    inputSgstLedgerId: '',
    inputIgstLedgerId: '',
    effectiveDate: todayInput(),
    status: 'Active',
    description: '',
  };
}

export default function GstConfigurationModal({
  isOpen,
  onClose,
  companyId,
  config = null,
  onSuccess,
}) {
  const isEditing = Boolean(config?._id);
  const uid = useId();
  const taxNameInputRef = useRef(null);
  const { selectedBranch } = useBranch() || {};
  const activeBranchId =
    selectedBranch && selectedBranch !== 'all'
      ? String(selectedBranch._id || selectedBranch)
      : '';

  const [formData, setFormData] = useState(() => buildInitialFormState(config));
  const [allocatedCode, setAllocatedCode] = useState('');
  const [ledgers, setLedgers] = useState([]);
  const [ledgersLoading, setLedgersLoading] = useState(false);
  const [ledgersError, setLedgersError] = useState('');
  const [manualMappingOverride, setManualMappingOverride] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [touched, setTouched] = useState({});

  useSyncNotification(error, 'error', 'GST Configuration Validation');

  // Fetch Ledgers for Statutory Mapping
  useEffect(() => {
    if (!companyId || !isOpen) return;
    let mounted = true;
    setLedgersLoading(true);
    setLedgersError('');

    listLedgers(companyId, { limit: 1000 })
      .then((res) => {
        if (!mounted) return;
        const list = extractLedgersFromResponse(res);
        setLedgers(list);

        if (!config?._id) {
          const initialEligible = filterEligibleGstLedgers(list, { branchId: activeBranchId });
          if (initialEligible.length > 0) {
            setFormData((prev) => autoMapGstLedgers(initialEligible, prev, { overwrite: false }));
          }
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setLedgers([]);
        setLedgersError(err?.message || 'Unable to load ledgers from Account/Ledger Master.');
      })
      .finally(() => {
        if (mounted) setLedgersLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [companyId, isOpen, activeBranchId, config?._id]);

  // Synchronize form when opening for Create vs Edit
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setTouched({});
    setManualMappingOverride(false);

    if (config) {
      setFormData(buildInitialFormState(config));
    } else {
      const initial = buildInitialFormState(null);
      setFormData(initial);
      if (companyId) {
        gstConfigurationsApi
          .getNextCode(companyId)
          .then((res) => {
            const nextCode = res?.nextCode || res?.data?.nextCode;
            if (nextCode) {
              setAllocatedCode(nextCode);
              setFormData((prev) => ({
                ...prev,
                taxCode: prev.taxCode || nextCode,
              }));
            }
          })
          .catch((err) => console.warn('Could not allocate next tax code:', err));
      }
    }
  }, [config, isOpen, companyId]);

  // Eligible Duties & Taxes / GST ledgers for the active company and branch
  const eligibleLedgers = useMemo(() => {
    const preserveIds = [
      formData.outputCgstLedgerId,
      formData.outputSgstLedgerId,
      formData.outputIgstLedgerId,
      formData.inputCgstLedgerId,
      formData.inputSgstLedgerId,
      formData.inputIgstLedgerId,
    ];
    return filterEligibleGstLedgers(ledgers, {
      branchId: activeBranchId,
      preserveIds,
    });
  }, [
    ledgers,
    activeBranchId,
    formData.outputCgstLedgerId,
    formData.outputSgstLedgerId,
    formData.outputIgstLedgerId,
    formData.inputCgstLedgerId,
    formData.inputSgstLedgerId,
    formData.inputIgstLedgerId,
  ]);

  // Automatically select single-option GST ledgers whenever eligible ledgers load or reset
  useEffect(() => {
    if (!isOpen || ledgersLoading || eligibleLedgers.length === 0) return;
    setFormData((prev) => syncSingleOptionGstMappings(eligibleLedgers, prev));
  }, [isOpen, ledgersLoading, eligibleLedgers]);

  // Field-level validations
  const validationErrors = useMemo(() => {
    const errs = {};
    if (!String(formData.taxName || '').trim()) {
      errs.taxName = 'Tax configuration name is required (e.g. GST 18%).';
    }
    const checkPct = (val, label) => {
      const num = Number(val);
      if (val === '' || val === null || Number.isNaN(num)) return `${label} must be a valid number.`;
      if (num < 0 || num > 100) return `${label} must be between 0% and 100%.`;
      return null;
    };
    const gstErr = checkPct(formData.gstRate, 'GST Rate');
    const cgstErr = checkPct(formData.cgstRate, 'CGST');
    const sgstErr = checkPct(formData.sgstRate, 'SGST');
    const igstErr = checkPct(formData.igstRate, 'IGST');
    const cessErr = checkPct(formData.cessRate, 'Cess');
    if (gstErr) errs.gstRate = gstErr;
    if (cgstErr) errs.cgstRate = cgstErr;
    if (sgstErr) errs.sgstRate = sgstErr;
    if (igstErr) errs.igstRate = igstErr;
    if (cessErr) errs.cessRate = cessErr;
    const isSplitUnchanged =
      config &&
      ['taxType', 'gstRate', 'cgstRate', 'sgstRate', 'igstRate', 'applicableFor'].every(
        (field) => String(formData[field]) === String(config[field])
      );
    if (formData.taxType === 'GST' && !isSplitUnchanged && Object.keys(errs).length === 0) {
      const gst = Number(formData.gstRate);
      const cgst = Number(formData.cgstRate);
      const sgst = Number(formData.sgstRate);
      const igst = Number(formData.igstRate);
      const differs = (a, b) => Math.abs(a - b) > 0.011;
      const localUnused = formData.applicableFor === 'Interstate' && cgst === 0 && sgst === 0;
      const integratedUnused = formData.applicableFor === 'Intrastate' && igst === 0;
      if (!localUnused && (differs(cgst, sgst) || differs(cgst + sgst, gst))) {
        errs.cgstRate = `CGST and SGST must be equal and add up to the GST rate of ${gst}%.`;
      }
      if (!integratedUnused && differs(igst, gst)) {
        errs.igstRate = `IGST must equal the GST rate of ${gst}%.`;
      }
    }
    return errs;
  }, [formData, config]);

  const isFormValid = Object.keys(validationErrors).length === 0;

  const handleRateChange = (rateVal, territoryOverride = null) => {
    const territory = territoryOverride || formData.applicableFor || 'Both';
    const split = computeSplitForTerritory(rateVal, territory);

    setFormData((prev) => {
      const isDefaultAutoName =
        !prev.taxName ||
        /^GST\s*\d+(\.\d+)?%$/i.test(prev.taxName.trim());
      return {
        ...prev,
        ...split,
        taxName: isDefaultAutoName ? `GST ${split.gstRate}%` : prev.taxName,
      };
    });
    setTouched((prev) => ({ ...prev, gstRate: true }));
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (name === 'applicableFor') {
      const split = computeSplitForTerritory(formData.gstRate, value);
      setFormData((prev) => ({
        ...prev,
        applicableFor: value,
        ...split,
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
  };

  const handleAutoMapLedgers = () => {
    if (eligibleLedgers.length === 0) return;
    setFormData((prev) => autoMapGstLedgers(eligibleLedgers, prev, { overwrite: false }));
  };

  const handleReset = () => {
    setError(null);
    setTouched({});
    setManualMappingOverride(false);
    if (isEditing && config) {
      setFormData(syncSingleOptionGstMappings(eligibleLedgers, buildInitialFormState(config)));
    } else {
      const fresh = buildInitialFormState(null);
      fresh.taxCode = allocatedCode || '';
      setFormData(autoMapGstLedgers(eligibleLedgers, fresh, { overwrite: false }));
    }
  };

  const showFieldErrors = (found) =>
    setTouched((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(found).map((field) => [field, true])) }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched({
      taxName: true,
      gstRate: true,
      cgstRate: true,
      sgstRate: true,
      igstRate: true,
      cessRate: true,
    });

    if (!isFormValid) {
      const firstErr = Object.values(validationErrors)[0];
      setError(firstErr);
      if (validationErrors.taxName && taxNameInputRef.current) {
        taxNameInputRef.current.focus();
      }
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        taxCode: String(formData.taxCode || '').trim(),
        taxName: String(formData.taxName || '').trim(),
        gstRate: round2(formData.gstRate),
        cgstRate: round2(formData.cgstRate),
        sgstRate: round2(formData.sgstRate),
        igstRate: round2(formData.igstRate),
        cessRate: round2(formData.cessRate),
        outputCgstLedgerId: formData.outputCgstLedgerId || null,
        outputSgstLedgerId: formData.outputSgstLedgerId || null,
        outputIgstLedgerId: formData.outputIgstLedgerId || null,
        inputCgstLedgerId: formData.inputCgstLedgerId || null,
        inputSgstLedgerId: formData.inputSgstLedgerId || null,
        inputIgstLedgerId: formData.inputIgstLedgerId || null,
      };

      const res = isEditing
        ? await gstConfigurationsApi.update(companyId, config._id, payload)
        : await gstConfigurationsApi.create(companyId, payload);

      const saved = res?._id ? res : res?.data;
      if (saved?._id || res?.success) {
        const savedObj = saved || res?.data || res;
        notify.success(
          isEditing
            ? `GST configuration "${savedObj?.taxName || payload.taxName}" updated successfully.`
            : `GST configuration "${savedObj?.taxName || payload.taxName}" created successfully.`
        );
        onSuccess(savedObj);
      } else {
        setError(res?.error?.message || 'Failed to save GST configuration.');
      }
    } catch (err) {
      setError(err?.message || 'Network error saving GST configuration.');
    } finally {
      setLoading(false);
    }
  };

  const renderLedgerMappingField = (idSuffix, name, label, value, tone = 'output') => {
    const slotState = resolveGstSlotMappingState(eligibleLedgers, name, value, config?.[name]);
    const isInputTone = tone === 'input';
    const accentColor = isInputTone ? '#15803d' : '#2563eb';
    const badgeBg = isInputTone ? '#dcfce7' : '#dbeafe';
    const showDropdown =
      !ledgersLoading &&
      (slotState.mode === 'multiple' || (manualMappingOverride && slotState.options.length > 0));

    return (
      <div className="gst-field">
        <div className="gst-mapping-label-row">
          <label htmlFor={`${uid}-${idSuffix}`} className="gst-label" style={{ margin: 0 }}>
            {label}
          </label>
          {!ledgersLoading && slotState.mode === 'single' && slotState.selectedLedger && !manualMappingOverride && (
            <span
              className="gst-mapping-badge"
              style={{ backgroundColor: badgeBg, color: accentColor }}
            >
              Auto-mapped
            </span>
          )}
          {!ledgersLoading && slotState.mode === 'multiple' && (
            <span className="gst-mapping-badge gst-mapping-badge-multi">
              {slotState.options.length} options
            </span>
          )}
        </div>

        {ledgersLoading ? (
          <div className="gst-mapping-card gst-mapping-card-loading">
            <Loader2 size={14} className="spin" color="#64748b" />
            <span>Loading ledger...</span>
          </div>
        ) : showDropdown ? (
          <select
            id={`${uid}-${idSuffix}`}
            name={name}
            value={slotState.selectedId}
            onChange={handleChange}
            className="gst-select"
          >
            <option value="">Select Ledger</option>
            {slotState.options.map((l) => (
              <option key={l._id} value={String(l._id)}>
                {l.name} {l.code ? `(${l.code})` : ''}
              </option>
            ))}
          </select>
        ) : slotState.mode === 'single' && slotState.selectedLedger ? (
          <div className="gst-mapping-card" data-review-label={label} data-review-value={slotState.selectedLedger.name} title={`${slotState.selectedLedger.name}${slotState.selectedLedger.code ? ` (${slotState.selectedLedger.code})` : ''}`}>
            <div className="gst-mapping-card-main">
              <CheckCircle2 size={15} style={{ color: accentColor, flexShrink: 0 }} />
              <span className="gst-mapping-ledger-name">{slotState.selectedLedger.name}</span>
            </div>
            {slotState.selectedLedger.code && (
              <span className="gst-mapping-code">{slotState.selectedLedger.code}</span>
            )}
          </div>
        ) : (
          <div className="gst-mapping-empty" role="status">
            <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>No eligible GST ledger found. Please create or activate the required ledger.</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit GST Configuration: ${config.taxCode}` : 'Create GST / Tax Configuration'}
      maxWidth="940px"
      className="gst-modal-dialog"
    >
      <StepperForm steps={GST_STEPS} native={false} getErrors={() => validationErrors} onErrors={showFieldErrors} onSubmit={handleSubmit}>
        <div className="modal-body gst-modal-body">
          {error && (
            <div
              role="alert"
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: 8,
                fontSize: '0.86rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                fontWeight: 500,
              }}
            >
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <FormStep id="basic">
          {/* Section 1: Basic Configuration & Quick Slab Selection */}
          <section className="gst-section-card" aria-labelledby={`${uid}-sec-basic`}>
            <div className="gst-section-title">
              <div className="gst-section-title-left">
                <FileText size={16} color="#2563eb" />
                <span id={`${uid}-sec-basic`}>Basic Configuration</span>
              </div>
              {!isEditing && (
                <span className="gst-helper-text">
                  Select a standard slab below or customize manually
                </span>
              )}
            </div>

            {!isEditing && (
              <div style={{ marginBottom: '1rem' }}>
                <div className="gst-label" style={{ marginBottom: '0.45rem' }}>
                  Quick GST Slab Selection
                </div>
                <div className="gst-slab-grid">
                  {COMMON_SLABS.map((slab) => {
                    const isActive = Number(formData.gstRate) === slab.rate;
                    return (
                      <button
                        key={slab.rate}
                        type="button"
                        onClick={() => handleRateChange(slab.rate)}
                        className={`gst-slab-btn ${isActive ? 'active' : ''}`}
                        aria-pressed={isActive}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span className="gst-slab-rate">{slab.title}</span>
                          {isActive && <Check size={14} color="#2563eb" />}
                        </div>
                        <span className="gst-slab-caption">{slab.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="gst-grid-basic">
              <div className="gst-field">
                <label htmlFor={`${uid}-taxCode`} className="gst-label">
                  Config Code
                </label>
                <input
                  id={`${uid}-taxCode`}
                  type="text"
                  name="taxCode"
                  value={formData.taxCode}
                  onChange={handleChange}
                  readOnly={isEditing}
                  placeholder="Auto e.g. GST-0001"
                  className="gst-input"
                  style={{ fontFamily: 'monospace', fontWeight: 600 }}
                />
                <span className="gst-helper-text">
                  {isEditing ? 'Code cannot be altered after creation.' : 'Auto-allocated if left blank.'}
                </span>
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-taxName`} className="gst-label">
                  Tax Configuration Name <span style={{ color: '#dc2626' }} aria-hidden="true">*</span>
                </label>
                <input
                  ref={taxNameInputRef}
                  id={`${uid}-taxName`}
                  type="text"
                  name="taxName"
                  value={formData.taxName}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="e.g. GST 18%, GST 5% Poultry Feed, GST 12% Services"
                  required
                  aria-invalid={touched.taxName && Boolean(validationErrors.taxName)}
                  className={`gst-input ${touched.taxName && validationErrors.taxName ? 'gst-input-invalid' : ''}`}
                />
                {touched.taxName && validationErrors.taxName ? (
                  <span className="gst-error-text">
                    <AlertCircle size={13} />
                    {validationErrors.taxName}
                  </span>
                ) : (
                  <span className="gst-helper-text">
                    Appears in Sales Invoices, Vendor Bills, and Tax Reports.
                  </span>
                )}
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="rates">
          {/* Section 2: Tax Breakdown */}
          <section className="gst-section-card" aria-labelledby={`${uid}-sec-rates`}>
            <div className="gst-section-title">
              <div className="gst-section-title-left">
                <BadgePercent size={16} color="#2563eb" />
                <span id={`${uid}-sec-rates`}>Tax Breakdown (% Slabs)</span>
              </div>
              <span className="gst-helper-text">
                Auto-split reflects selected territory ({formData.applicableFor})
              </span>
            </div>

            <div className="gst-grid-rates">
              <div className="gst-field">
                <label htmlFor={`${uid}-gstRate`} className="gst-label">
                  GST Rate (%)
                </label>
                <input
                  id={`${uid}-gstRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="gstRate"
                  value={formData.gstRate}
                  onChange={(e) => handleRateChange(e.target.value)}
                  onBlur={handleBlur}
                  className={`gst-input ${touched.gstRate && validationErrors.gstRate ? 'gst-input-invalid' : ''}`}
                  style={{ fontWeight: 700, borderColor: '#94a3b8' }}
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-cgstRate`} className="gst-label">
                  CGST (%)
                </label>
                <input
                  id={`${uid}-cgstRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="cgstRate"
                  value={formData.cgstRate}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={`gst-input ${touched.cgstRate && validationErrors.cgstRate ? 'gst-input-invalid' : ''}`}
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-sgstRate`} className="gst-label">
                  SGST (%)
                </label>
                <input
                  id={`${uid}-sgstRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="sgstRate"
                  value={formData.sgstRate}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={`gst-input ${touched.sgstRate && validationErrors.sgstRate ? 'gst-input-invalid' : ''}`}
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-igstRate`} className="gst-label">
                  IGST (%)
                </label>
                <input
                  id={`${uid}-igstRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="igstRate"
                  value={formData.igstRate}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={`gst-input ${touched.igstRate && validationErrors.igstRate ? 'gst-input-invalid' : ''}`}
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-cessRate`} className="gst-label">
                  Cess (%)
                </label>
                <input
                  id={`${uid}-cessRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="cessRate"
                  value={formData.cessRate}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={`gst-input ${touched.cessRate && validationErrors.cessRate ? 'gst-input-invalid' : ''}`}
                />
              </div>
            </div>
            {(validationErrors.gstRate ||
              validationErrors.cgstRate ||
              validationErrors.sgstRate ||
              validationErrors.igstRate ||
              validationErrors.cessRate) && (
              <div className="gst-error-text" style={{ marginTop: '0.5rem' }}>
                <AlertCircle size={13} />
                <span>
                  {validationErrors.gstRate ||
                    validationErrors.cgstRate ||
                    validationErrors.sgstRate ||
                    validationErrors.igstRate ||
                    validationErrors.cessRate}
                </span>
              </div>
            )}
          </section>
          </FormStep>

          <FormStep id="rules">
          {/* Section 3: Territory & Tax Rules */}
          <section className="gst-section-card" aria-labelledby={`${uid}-sec-rules`}>
            <div className="gst-section-title">
              <div className="gst-section-title-left">
                <SlidersHorizontal size={16} color="#2563eb" />
                <span id={`${uid}-sec-rules`}>Territory &amp; Tax Rules</span>
              </div>
            </div>

            <div className="gst-grid-rules">
              <div className="gst-field">
                <label htmlFor={`${uid}-applicableFor`} className="gst-label">
                  Applicable Territory
                </label>
                <select
                  id={`${uid}-applicableFor`}
                  name="applicableFor"
                  value={formData.applicableFor}
                  onChange={handleChange}
                  className="gst-select"
                >
                  <option value="Both">Both (Intrastate &amp; Interstate)</option>
                  <option value="Intrastate">Intrastate Only (CGST+SGST)</option>
                  <option value="Interstate">Interstate Only (IGST)</option>
                </select>
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-hsnSacCode`} className="gst-label">
                  HSN / SAC Code
                </label>
                <input
                  id={`${uid}-hsnSacCode`}
                  type="text"
                  name="hsnSacCode"
                  value={formData.hsnSacCode}
                  onChange={handleChange}
                  placeholder="e.g. 998311, 2309"
                  className="gst-input"
                  style={{ fontFamily: 'monospace' }}
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-effectiveDate`} className="gst-label">
                  Effective Date
                </label>
                <input
                  id={`${uid}-effectiveDate`}
                  type="date"
                  name="effectiveDate"
                  value={formData.effectiveDate}
                  onChange={handleChange}
                  className="gst-input"
                />
              </div>

              <div className="gst-field">
                <label htmlFor={`${uid}-status`} className="gst-label">
                  Status
                </label>
                <select
                  id={`${uid}-status`}
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                  className="gst-select"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <label className="gst-rcm-toggle">
              <input
                type="checkbox"
                name="isRcmApplicable"
                checked={formData.isRcmApplicable}
                onChange={handleChange}
                style={{ width: 16, height: 16, accentColor: '#2563eb' }}
              />
              <span>Reverse Charge Mechanism (RCM) Applicable by Default</span>
            </label>

            <div className="gst-field" style={{ marginTop: '0.85rem' }}>
              <label htmlFor={`${uid}-description`} className="gst-label">
                Description / Statutory Notes
              </label>
              <textarea
                id={`${uid}-description`}
                name="description"
                rows={2}
                value={formData.description}
                onChange={handleChange}
                placeholder="Statutory notes, CBIC circular reference, exemption conditions..."
                className="gst-textarea"
                style={{ resize: 'vertical' }}
              />
            </div>
          </section>
          </FormStep>

          <FormStep id="ledgers">
          {/* Section 4: Accounting Ledger Mappings */}
          <section className="gst-section-card" aria-labelledby={`${uid}-sec-ledgers`}>
            <div className="gst-section-title">
              <div className="gst-section-title-left">
                <Layers size={16} color="#2563eb" />
                <span id={`${uid}-sec-ledgers`}>Accounting Ledger Mappings (Duties &amp; Taxes)</span>
              </div>
              {eligibleLedgers.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setManualMappingOverride((prev) => !prev)}
                    className="gst-btn gst-btn-secondary"
                    style={{ padding: '0.3rem 0.65rem', minHeight: '30px', fontSize: '0.76rem' }}
                  >
                    <Edit3 size={13} color="#475569" />
                    {manualMappingOverride ? 'Done Editing' : 'Edit Mapping'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoMapLedgers}
                    className="gst-btn gst-btn-secondary"
                    style={{ padding: '0.3rem 0.65rem', minHeight: '30px', fontSize: '0.76rem' }}
                  >
                    <Sparkles size={13} color="#2563eb" />
                    Auto-Map GST Ledgers
                  </button>
                </div>
              )}
            </div>

            {ledgersError && (
              <div
                role="alert"
                style={{
                  marginBottom: '0.85rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 8,
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{ledgersError}</span>
              </div>
            )}

            {!ledgersLoading && !ledgersError && eligibleLedgers.length === 0 && (
              <div
                role="status"
                style={{
                  marginBottom: '0.85rem',
                  padding: '0.7rem 0.9rem',
                  borderRadius: 8,
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  No eligible GST ledger found for the selected company
                  {activeBranchId ? ' and branch' : ''}. Please create or activate the required Input/Output
                  CGST, SGST, and IGST ledgers under the <strong>Duties &amp; Taxes</strong> group in Account/Ledger Master.
                </span>
              </div>
            )}

            <div className="gst-ledger-group">
              <div className="gst-ledger-group-title" style={{ color: '#2563eb' }}>
                Output Tax Ledgers (Sales / Liability)
              </div>
              <div className="gst-grid-ledgers">
                {renderLedgerMappingField('outputCgst', 'outputCgstLedgerId', 'Output CGST', formData.outputCgstLedgerId, 'output')}
                {renderLedgerMappingField('outputSgst', 'outputSgstLedgerId', 'Output SGST', formData.outputSgstLedgerId, 'output')}
                {renderLedgerMappingField('outputIgst', 'outputIgstLedgerId', 'Output IGST', formData.outputIgstLedgerId, 'output')}
              </div>
            </div>

            <div className="gst-ledger-group">
              <div className="gst-ledger-group-title" style={{ color: '#15803d' }}>
                Input Tax Credit (ITC) Ledgers (Purchase / Asset)
              </div>
              <div className="gst-grid-ledgers">
                {renderLedgerMappingField('inputCgst', 'inputCgstLedgerId', 'Input CGST', formData.inputCgstLedgerId, 'input')}
                {renderLedgerMappingField('inputSgst', 'inputSgstLedgerId', 'Input SGST', formData.inputSgstLedgerId, 'input')}
                {renderLedgerMappingField('inputIgst', 'inputIgstLedgerId', 'Input IGST', formData.inputIgstLedgerId, 'input')}
              </div>
            </div>
          </section>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        {/* Sticky / Pinned Footer — always visible regardless of scroll depth */}
        <div className="modal-footer gst-modal-footer">
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            {!isFormValid ? (
              <span style={{ color: '#dc2626', fontWeight: 500 }}>
                Complete all required fields correctly to save.
              </span>
            ) : (
              <span>
                Effective {formData.effectiveDate} &middot; {formData.applicableFor}
              </span>
            )}
          </div>

          <div className="gst-modal-footer-actions">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="gst-btn gst-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={loading}
              className="gst-btn gst-btn-secondary"
              title="Reset form fields"
            >
              <RotateCcw size={14} />
              Reset
            </button>
            <StepperActions disabled={loading}>
              <button
                type="submit"
                disabled={loading || !isFormValid}
                className="gst-btn gst-btn-primary"
              >
                {loading ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>{isEditing ? 'Updating...' : 'Creating...'}</span>
                  </>
                ) : (
                  <span>{isEditing ? 'Update Configuration' : 'Create GST Configuration'}</span>
                )}
              </button>
            </StepperActions>
          </div>
        </div>
      </StepperForm>
    </Modal>
  );
}
