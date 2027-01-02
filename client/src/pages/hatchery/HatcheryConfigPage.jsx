import React, { useState, useEffect, useCallback } from 'react';
import { Settings, Save, GitBranch, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const CONFIG_STEPS = [
  { id: 'unit', title: 'Unit Details', subtitle: 'Code, name and status' },
  { id: 'defaults', title: 'Operational Defaults', subtitle: 'Days and capacities' },
  { id: 'stores', title: 'Warehouses', subtitle: 'Optional links' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY_FORM = {
  unitCode: '',
  unitName: '',
  costCategory: '',
  defaultIncubationDays: 21,
  defaultSetterDays: 18,
  defaultHatcherDays: 3,
  defaultTrayCapacityEggs: 150,
  defaultDocBoxCapacity: 100,
  defaultTempUnit: 'C',
  biosecurityLevel: 'High',
  allowExternalEggInward: true,
  remarks: '',
  status: 'active',
  warehouses: {
    eggColdRoom: '',
    vaccineStore: '',
    packingStore: '',
    docHoldingRoom: '',
  },
  defaultLedgers: {
    eggInwardClearing: '',
    hatcheryWip: '',
    vaccineExpense: '',
    packingExpense: '',
    docInventory: '',
    docSales: '',
    cullRejectionLoss: '',
  },
};

export default function HatcheryConfigPage() {
  const { selectedCompany } = useCompany();
  const {
    selectedBranch,
    authorizedBranches,
    canAccessAllBranches,
    loadingBranches,
    hasNoAssignedBranches,
  } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const canEdit = hasPermission('hatchery_masters.update') || hasPermission('hatchery_masters.create');

  const [targetBranchId, setTargetBranchId] = useState('');
  const [configured, setConfigured] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [lookups, setLookups] = useState({
    branches: [],
    costCategories: [],
    warehouses: [],
    ledgers: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (selectedBranch?._id) {
      setTargetBranchId(selectedBranch._id);
    } else if (authorizedBranches.length > 0 && !targetBranchId) {
      const hatcheryDefault =
        authorizedBranches.find((b) => /hatchery|anuppur/i.test(b.name)) || authorizedBranches[0];
      setTargetBranchId(hatcheryDefault._id);
    }
  }, [selectedBranch?._id, authorizedBranches, targetBranchId]);

  const loadConfig = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    const effectiveBranchId = selectedBranch?._id || targetBranchId;
    if (!effectiveBranchId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [cfgRes, lookupRes] = await Promise.all([
        hatcheryApi.getConfig(companyId, { branchId: effectiveBranchId }),
        hatcheryApi.getLookups(companyId, { branchId: effectiveBranchId }).catch(() => ({})),
      ]);

      const cfg = cfgRes?.config || {};
      setConfigured(Boolean(cfgRes?.configured));
      setLookups({
        branches: lookupRes?.branches || authorizedBranches || [],
        costCategories: lookupRes?.costCategories || [],
        warehouses: lookupRes?.warehouses || [],
        ledgers: lookupRes?.ledgers || [],
      });

      setForm({
        unitCode: cfg.unitCode || '',
        unitName: cfg.unitName || '',
        costCategory: cfg.costCategory?._id || cfg.costCategory || '',
        defaultIncubationDays: cfg.defaultIncubationDays ?? 21,
        defaultSetterDays: cfg.defaultSetterDays ?? 18,
        defaultHatcherDays: cfg.defaultHatcherDays ?? 3,
        defaultTrayCapacityEggs: cfg.defaultTrayCapacityEggs ?? 150,
        defaultDocBoxCapacity: cfg.defaultDocBoxCapacity ?? 100,
        defaultTempUnit: cfg.defaultTempUnit || 'C',
        biosecurityLevel: cfg.biosecurityLevel || 'High',
        allowExternalEggInward: cfg.allowExternalEggInward !== false,
        remarks: cfg.remarks || '',
        status: cfg.status || 'active',
        warehouses: {
          eggColdRoom: cfg.warehouses?.eggColdRoom?._id || cfg.warehouses?.eggColdRoom || '',
          vaccineStore: cfg.warehouses?.vaccineStore?._id || cfg.warehouses?.vaccineStore || '',
          packingStore: cfg.warehouses?.packingStore?._id || cfg.warehouses?.packingStore || '',
          docHoldingRoom: cfg.warehouses?.docHoldingRoom?._id || cfg.warehouses?.docHoldingRoom || '',
        },
        defaultLedgers: {
          eggInwardClearing: cfg.defaultLedgers?.eggInwardClearing?._id || cfg.defaultLedgers?.eggInwardClearing || '',
          hatcheryWip: cfg.defaultLedgers?.hatcheryWip?._id || cfg.defaultLedgers?.hatcheryWip || '',
          vaccineExpense: cfg.defaultLedgers?.vaccineExpense?._id || cfg.defaultLedgers?.vaccineExpense || '',
          packingExpense: cfg.defaultLedgers?.packingExpense?._id || cfg.defaultLedgers?.packingExpense || '',
          docInventory: cfg.defaultLedgers?.docInventory?._id || cfg.defaultLedgers?.docInventory || '',
          docSales: cfg.defaultLedgers?.docSales?._id || cfg.defaultLedgers?.docSales || '',
          cullRejectionLoss: cfg.defaultLedgers?.cullRejectionLoss?._id || cfg.defaultLedgers?.cullRejectionLoss || '',
        },
      });
    } catch (err) {
      setError(err?.message || 'Failed to load branch hatchery configuration.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, selectedBranch?._id, targetBranchId, authorizedBranches]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!form.unitCode.trim()) errs.unitCode = 'Unit code is required.';
    if (!form.unitName.trim()) errs.unitName = 'Unit name is required.';
    if (Number(form.defaultSetterDays) + Number(form.defaultHatcherDays) > Number(form.defaultIncubationDays)) {
      errs.defaultIncubationDays = 'Setter days + Hatcher days cannot exceed Total Incubation days.';
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || !companyId) return;
    const effectiveBranchId = selectedBranch?._id || targetBranchId;
    if (!effectiveBranchId) {
      setError('Please select a Hatchery branch before saving configuration.');
      return;
    }

    const setterDays = Number(form.defaultSetterDays);
    const hatcherDays = Number(form.defaultHatcherDays);
    const totalDays = Number(form.defaultIncubationDays);
    if (!form.unitCode.trim() || !form.unitName.trim()) {
      setError('Unit code and unit name are required.');
      return;
    }
    if (!Number.isInteger(setterDays) || setterDays < 1 || !Number.isInteger(hatcherDays) || hatcherDays < 1) {
      setError('Setter days and hatcher days must be positive whole numbers.');
      return;
    }
    if (!Number.isInteger(totalDays) || setterDays + hatcherDays > totalDays) {
      setError('Setter days + Hatcher days cannot exceed Total Incubation days.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        branchId: effectiveBranchId,
        unitCode: form.unitCode.trim().toUpperCase(),
        unitName: form.unitName.trim(),
        costCategory: form.costCategory || null,
        defaultIncubationDays: totalDays,
        defaultSetterDays: setterDays,
        defaultHatcherDays: hatcherDays,
        defaultTrayCapacityEggs: Number(form.defaultTrayCapacityEggs),
        defaultDocBoxCapacity: Number(form.defaultDocBoxCapacity),
        defaultTempUnit: form.defaultTempUnit,
        biosecurityLevel: form.biosecurityLevel,
        allowExternalEggInward: Boolean(form.allowExternalEggInward),
        remarks: form.remarks.trim(),
        status: form.status,
        warehouses: {
          eggColdRoom: form.warehouses.eggColdRoom || null,
          vaccineStore: form.warehouses.vaccineStore || null,
          packingStore: form.warehouses.packingStore || null,
          docHoldingRoom: form.warehouses.docHoldingRoom || null,
        },
        defaultLedgers: {
          eggInwardClearing: form.defaultLedgers.eggInwardClearing || null,
          hatcheryWip: form.defaultLedgers.hatcheryWip || null,
          vaccineExpense: form.defaultLedgers.vaccineExpense || null,
          packingExpense: form.defaultLedgers.packingExpense || null,
          docInventory: form.defaultLedgers.docInventory || null,
          docSales: form.defaultLedgers.docSales || null,
          cullRejectionLoss: form.defaultLedgers.cullRejectionLoss || null,
        },
      };
      const res = await hatcheryApi.saveConfig(companyId, payload);
      setConfigured(Boolean(res?.configured ?? true));
      notify.success('Hatchery branch configuration saved.');
      await loadConfig();
    } catch (err) {
      setError(err?.message || 'Failed to save Hatchery configuration.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingBranches || loading) {
    return <LoadingState message="Loading Hatchery branch configuration..." />;
  }

  const effectiveBranchId = selectedBranch?._id || targetBranchId;
  const activeBranchObj =
    selectedBranch || authorizedBranches.find((b) => b._id === effectiveBranchId) || null;

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1080px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--color-primary-light, #eff6ff)', color: 'var(--color-primary, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Settings size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Hatchery Configuration</h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted, #64748b)' }}>
              Branch-isolated operational defaults for {activeBranchObj ? `${activeBranchObj.name} (${activeBranchObj.code})` : 'selected branch'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {canAccessAllBranches && !selectedBranch && authorizedBranches.length > 0 && (
            <select
              className="form-control"
              value={targetBranchId}
              onChange={(e) => setTargetBranchId(e.target.value)}
              aria-label="Select Branch for Hatchery Configuration"
              style={{ minWidth: '220px' }}
            >
              {authorizedBranches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.7rem',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: configured ? '#ecfdf5' : '#fffbeb',
              color: configured ? '#047857' : '#b45309',
              border: `1px solid ${configured ? '#a7f3d0' : '#fde68a'}`,
            }}
          >
            {configured ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{configured ? 'Configured in MongoDB' : 'Not Yet Saved'}</span>
          </span>
          <button type="button" className="btn btn-secondary" onClick={loadConfig} title="Reload configuration">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <StepperForm steps={CONFIG_STEPS} plain={!canEdit} getErrors={collectErrors} onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <FormStep id="unit" className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.95rem', borderBottom: '1px solid var(--border-light, #e2e8f0)', paddingBottom: '0.5rem' }}>
            <GitBranch size={16} />
            <span>Branch Unit Identity</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
            <div className="form-group">
              <label className="form-label">Unit Code *</label>
              <input
                type="text"
                className="form-control"
                data-field="unitCode"
                value={form.unitCode}
                disabled={!canEdit || configured}
                onChange={(e) => setForm((p) => ({ ...p, unitCode: e.target.value.toUpperCase() }))}
                placeholder="e.g. ANU001-HAT"
                required
              />
              {configured && (
                <small style={{ color: 'var(--text-muted, #64748b)' }}>Unit code is locked after creation.</small>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Hatchery Unit Name *</label>
              <input
                type="text"
                className="form-control"
                data-field="unitName"
                value={form.unitName}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, unitName: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Biosecurity Level</label>
              <select
                className="form-control"
                value={form.biosecurityLevel}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, biosecurityLevel: e.target.value }))}
              >
                <option value="Standard">Standard</option>
                <option value="High">High</option>
                <option value="Strict">Strict</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Status</label>
              <select
                className="form-control"
                value={form.status}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Cost Category (Optional)</label>
              <select
                className="form-control"
                value={form.costCategory}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, costCategory: e.target.value }))}
              >
                <option value="">Auto-create Hatchery Operations</option>
                {lookups.costCategories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.6rem' }}>
              <input
                id="allowExternalEggInward"
                type="checkbox"
                checked={Boolean(form.allowExternalEggInward)}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, allowExternalEggInward: e.target.checked }))}
              />
              <label htmlFor="allowExternalEggInward" style={{ margin: 0, cursor: 'pointer', fontSize: '0.88rem' }}>
                Allow External Hatching Egg Inward
              </label>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Remarks</label>
            <textarea
              rows={2}
              className="form-control"
              value={form.remarks}
              disabled={!canEdit}
              onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
              placeholder="Optional branch hatchery operational notes..."
            />
          </div>
        </FormStep>

        <FormStep id="defaults" className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', borderBottom: '1px solid var(--border-light, #e2e8f0)', paddingBottom: '0.45rem' }}>
            Operational Defaults
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
            <div className="form-group">
              <label className="form-label">Default Setter Days *</label>
              <input
                type="number"
                min={1}
                max={50}
                className="form-control"
                value={form.defaultSetterDays}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultSetterDays: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Default Hatcher Days *</label>
              <input
                type="number"
                min={1}
                max={20}
                className="form-control"
                value={form.defaultHatcherDays}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultHatcherDays: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Total Incubation Days *</label>
              <input
                type="number"
                min={1}
                max={60}
                className="form-control"
                data-field="defaultIncubationDays"
                value={form.defaultIncubationDays}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultIncubationDays: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Temperature Unit</label>
              <select
                className="form-control"
                value={form.defaultTempUnit}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultTempUnit: e.target.value }))}
              >
                <option value="C">Celsius (°C)</option>
                <option value="F">Fahrenheit (°F)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Default Tray Capacity (Eggs) *</label>
              <input
                type="number"
                min={1}
                className="form-control"
                value={form.defaultTrayCapacityEggs}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultTrayCapacityEggs: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Default DOC Box Capacity (Chicks) *</label>
              <input
                type="number"
                min={1}
                className="form-control"
                value={form.defaultDocBoxCapacity}
                disabled={!canEdit}
                onChange={(e) => setForm((p) => ({ ...p, defaultDocBoxCapacity: e.target.value }))}
                required
              />
            </div>
          </div>
        </FormStep>

        <FormStep id="stores" className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', borderBottom: '1px solid var(--border-light, #e2e8f0)', paddingBottom: '0.45rem' }}>
            Future Integration Hooks (Optional — Warehouses & Ledgers)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
            {[
              ['eggColdRoom', 'Egg Cold Room Warehouse'],
              ['vaccineStore', 'Vaccine Store Warehouse'],
              ['packingStore', 'Packing Material Warehouse'],
              ['docHoldingRoom', 'DOC Holding Room'],
            ].map(([key, label]) => (
              <div key={key} className="form-group">
                <label className="form-label">{label}</label>
                <select
                  className="form-control"
                  value={form.warehouses[key]}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      warehouses: { ...p.warehouses, [key]: e.target.value },
                    }))
                  }
                >
                  <option value="">Not Linked (Decoupled)</option>
                  {lookups.warehouses.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </FormStep>

        {canEdit && (
          <FormStep id="review" className="card" style={{ padding: '1.25rem' }}>
            <FormReview />
          </FormStep>
        )}

        {canEdit && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Save size={16} />
                <span>{saving ? 'Saving Configuration...' : 'Save Hatchery Configuration'}</span>
              </button>
            </StepperActions>
          </div>
        )}
      </StepperForm>
    </div>
  );
}
