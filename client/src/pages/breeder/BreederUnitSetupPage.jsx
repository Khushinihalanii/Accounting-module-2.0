import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Save, Building2, Warehouse as WarehouseIcon, BookOpen, Info } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import { LoadingState } from '../../components/common/Feedback.jsx';

const INITIAL_FORM = {
  unitCode: 'BRU-001',
  unitName: 'MPWPCL Central Breeder Unit',
  branch: '',
  costCategory: '',
  biosecurityLevel: 'High',
  defaultCurrency: 'INR',
  status: 'active',
  remarks: '',
  warehouses: {
    rawMaterial: '',
    finishedFeed: '',
    medicalStore: '',
    eggStorage: '',
  },
  defaultLedgers: {
    feedExpense: '',
    mortalityWriteoff: '',
    flockWipAsset: '',
    eggInventory: '',
    hatchingEggSales: '',
    commercialEggSales: '',
    cullBirdSales: '',
    grnClearing: '',
  },
};

function extractArray(res, keys) {
  if (!res) return [];
  for (const key of keys) {
    if (Array.isArray(res[key])) return res[key];
    if (Array.isArray(res.data?.[key])) return res.data[key];
  }
  if (Array.isArray(res.data)) return res.data;
  return Array.isArray(res) ? res : [];
}

export default function BreederUnitSetupPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const canUpdate = hasPermission('breeder_masters.update');

  const [form, setForm] = useState(INITIAL_FORM);
  const [branches, setBranches] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [costCategories, setCostCategories] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const [unitRes, lookupRes] = await Promise.all([
        breederApi.getUnitConfig(companyId),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);

      const cfg = unitRes?.data || unitRes || {};
      const lookups = lookupRes?.data || lookupRes || {};
      setBranches(extractArray(lookups, ['branches', 'items']));
      setWarehouses(extractArray(lookups, ['warehouses', 'items']));
      setCostCategories(extractArray(lookups, ['costCategories', 'categories', 'items']));
      setLedgers(extractArray(lookups, ['ledgers', 'items']));

      setForm({
        unitCode: cfg.unitCode || 'BRU-001',
        unitName: cfg.unitName || 'MPWPCL Central Breeder Unit',
        branch: cfg.branch?._id || cfg.branch || '',
        costCategory: cfg.costCategory?._id || cfg.costCategory || '',
        biosecurityLevel: cfg.biosecurityLevel || 'High',
        defaultCurrency: cfg.defaultCurrency || 'INR',
        status: cfg.status || 'active',
        remarks: cfg.remarks || '',
        warehouses: {
          rawMaterial: cfg.warehouses?.rawMaterial?._id || cfg.warehouses?.rawMaterial || '',
          finishedFeed: cfg.warehouses?.finishedFeed?._id || cfg.warehouses?.finishedFeed || '',
          medicalStore: cfg.warehouses?.medicalStore?._id || cfg.warehouses?.medicalStore || '',
          eggStorage: cfg.warehouses?.eggStorage?._id || cfg.warehouses?.eggStorage || '',
        },
        defaultLedgers: {
          feedExpense: cfg.defaultLedgers?.feedExpense?._id || cfg.defaultLedgers?.feedExpense || '',
          mortalityWriteoff: cfg.defaultLedgers?.mortalityWriteoff?._id || cfg.defaultLedgers?.mortalityWriteoff || '',
          flockWipAsset: cfg.defaultLedgers?.flockWipAsset?._id || cfg.defaultLedgers?.flockWipAsset || '',
          eggInventory: cfg.defaultLedgers?.eggInventory?._id || cfg.defaultLedgers?.eggInventory || '',
          hatchingEggSales: cfg.defaultLedgers?.hatchingEggSales?._id || cfg.defaultLedgers?.hatchingEggSales || '',
          commercialEggSales: cfg.defaultLedgers?.commercialEggSales?._id || cfg.defaultLedgers?.commercialEggSales || '',
          cullBirdSales: cfg.defaultLedgers?.cullBirdSales?._id || cfg.defaultLedgers?.cullBirdSales || '',
          grnClearing: cfg.defaultLedgers?.grnClearing?._id || cfg.defaultLedgers?.grnClearing || '',
        },
      });
    } catch (err) {
      setError(err.message || 'Failed to load Breeder Unit configuration.');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canUpdate || !companyId) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        unitName: form.unitName,
        branch: form.branch || null,
        costCategory: form.costCategory || null,
        biosecurityLevel: form.biosecurityLevel,
        defaultCurrency: form.defaultCurrency,
        status: form.status,
        remarks: form.remarks,
        warehouses: {
          rawMaterial: form.warehouses.rawMaterial || null,
          finishedFeed: form.warehouses.finishedFeed || null,
          medicalStore: form.warehouses.medicalStore || null,
          eggStorage: form.warehouses.eggStorage || null,
        },
        defaultLedgers: {
          feedExpense: form.defaultLedgers.feedExpense || null,
          mortalityWriteoff: form.defaultLedgers.mortalityWriteoff || null,
          flockWipAsset: form.defaultLedgers.flockWipAsset || null,
          eggInventory: form.defaultLedgers.eggInventory || null,
          hatchingEggSales: form.defaultLedgers.hatchingEggSales || null,
          commercialEggSales: form.defaultLedgers.commercialEggSales || null,
          cullBirdSales: form.defaultLedgers.cullBirdSales || null,
          grnClearing: form.defaultLedgers.grnClearing || null,
        },
      };
      await breederApi.updateUnitConfig(companyId, payload);
      notify.success('Global Breeder Unit configuration saved.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to save Breeder Unit configuration.');
      notify.error(err.message || 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Select a company to configure the Global Breeder Unit.
      </div>
    );
  }

  if (loading) {
    return <LoadingState message="Loading Global Breeder Unit configuration..." />;
  }

  return (
    <div className="breeder-page">
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <ShieldCheck size={22} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breeder Unit Setup</span>
          </h1>
          <p className="breeder-page-subtitle">
            Singleton global farm unit configuration mapping ERP Branches, Godowns, Cost Category, and GL Ledgers.
          </p>
        </div>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            padding: '4px 12px',
            borderRadius: 999,
            backgroundColor: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
          }}
        >
          Single Global Unit: {form.unitCode}
        </span>
      </div>

      <div className="breeder-notice-banner">
        <Info size={16} style={{ color: '#2563eb', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
        <span>
          MPWPCL ERP operates strictly with <strong>one global Breeder Unit</strong>. All sheds, breeds, and flock batches operate under this unit without creating duplicate breeder unit masters.
        </span>
      </div>

      {error && (
        <div role="alert" className="breeder-error-banner" style={{ marginBottom: 0 }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* Identity & Structural Mapping */}
        <div className="card" style={{ padding: '24px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 18px', display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a' }}>
            <Building2 size={18} style={{ color: '#2563eb' }} aria-hidden="true" />
            <span>Unit Identity &amp; ERP Linkage</span>
          </h2>
          <div className="breeder-form-grid">
            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="unit-code-input">
                Unit Code (Fixed)
              </label>
              <input
                id="unit-code-input"
                className="form-input"
                value={form.unitCode}
                disabled
                readOnly
                style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 700, cursor: 'not-allowed' }}
              />
            </div>
            <div className="breeder-field">
              <label className="form-label required breeder-field-label" htmlFor="unit-name-input">
                Unit Name
              </label>
              <input
                id="unit-name-input"
                className="form-input"
                value={form.unitName}
                onChange={(e) => setForm((p) => ({ ...p, unitName: e.target.value }))}
                disabled={!canUpdate}
                required
              />
            </div>
            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="unit-branch-select">
                Primary Operational Branch
              </label>
              <select
                id="unit-branch-select"
                className="form-select"
                value={form.branch}
                onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}
                disabled={!canUpdate}
              >
                <option value="">-- Select Branch --</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="unit-costcat-select">
                Breeder Cost Category
              </label>
              <select
                id="unit-costcat-select"
                className="form-select"
                value={form.costCategory}
                onChange={(e) => setForm((p) => ({ ...p, costCategory: e.target.value }))}
                disabled={!canUpdate}
              >
                <option value="">-- Auto-provision Breeder Operations --</option>
                {costCategories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="unit-biosecurity-select">
                Biosecurity Level
              </label>
              <select
                id="unit-biosecurity-select"
                className="form-select"
                value={form.biosecurityLevel}
                onChange={(e) => setForm((p) => ({ ...p, biosecurityLevel: e.target.value }))}
                disabled={!canUpdate}
              >
                <option value="Standard">Standard</option>
                <option value="High">High</option>
                <option value="Strict">Strict</option>
              </select>
            </div>
            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="unit-status-select">
                Status
              </label>
              <select
                id="unit-status-select"
                className="form-select"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                disabled={!canUpdate}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="breeder-field breeder-field-full">
              <label className="form-label breeder-field-label" htmlFor="unit-remarks-input">
                Operational Notes / Remarks
              </label>
              <textarea
                id="unit-remarks-input"
                className="form-textarea"
                rows={3}
                value={form.remarks}
                onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                disabled={!canUpdate}
                placeholder="Farm location details, quarantine policy, veterinary notes..."
              />
            </div>
          </div>
        </div>

        {/* Warehouse / Godown Role Mapping */}
        <div className="card" style={{ padding: '24px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 18px', display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a' }}>
            <WarehouseIcon size={18} style={{ color: '#059669' }} aria-hidden="true" />
            <span>Default Breeder Godown / Warehouse Mapping</span>
          </h2>
          <div className="breeder-form-grid">
            {[
              { key: 'rawMaterial', label: 'Raw Material Feed Ingredients Godown' },
              { key: 'finishedFeed', label: 'Finished Breeder Feed Godown' },
              { key: 'medicalStore', label: 'Vaccine & Medicine Cold Store' },
              { key: 'eggStorage', label: 'Hatching & Commercial Egg Store' },
            ].map(({ key, label }) => (
              <div key={key} className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor={`unit-wh-${key}`}>{label}</label>
                <select
                  id={`unit-wh-${key}`}
                  className="form-select"
                  value={form.warehouses[key]}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      warehouses: { ...p.warehouses, [key]: e.target.value },
                    }))
                  }
                  disabled={!canUpdate}
                >
                  <option value="">-- Select Warehouse --</option>
                  {warehouses.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Financial Accounting Ledger Mapping */}
        <div className="card" style={{ padding: '24px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 18px', display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a' }}>
            <BookOpen size={18} style={{ color: '#7c3aed' }} aria-hidden="true" />
            <span>Default Accounting &amp; Flock Costing Ledgers</span>
          </h2>
          <div className="breeder-form-grid">
            {[
              { key: 'feedExpense', label: 'Feed Consumption Expense Ledger' },
              { key: 'mortalityWriteoff', label: 'Mortality / Culling Write-Off Ledger' },
              { key: 'flockWipAsset', label: 'Biological Flock WIP Asset Ledger' },
              { key: 'eggInventory', label: 'Egg Inventory Asset Ledger' },
              { key: 'hatchingEggSales', label: 'Hatching Egg Sales / Transfer Ledger' },
              { key: 'commercialEggSales', label: 'Commercial Egg Sales Ledger' },
              { key: 'cullBirdSales', label: 'Culled Bird Sales Ledger' },
              { key: 'grnClearing', label: 'GRN Unbilled Clearing Ledger' },
            ].map(({ key, label }) => (
              <div key={key} className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor={`unit-ledger-${key}`}>{label}</label>
                <select
                  id={`unit-ledger-${key}`}
                  className="form-select"
                  value={form.defaultLedgers[key]}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultLedgers: { ...p.defaultLedgers, [key]: e.target.value },
                    }))
                  }
                  disabled={!canUpdate}
                >
                  <option value="">-- Select Ledger --</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} {l.code ? `(${l.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {canUpdate && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary breeder-modal-btn" disabled={saving}>
              <Save size={16} aria-hidden="true" />
              <span>{saving ? 'Saving Configuration...' : 'Save Breeder Unit Setup'}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
