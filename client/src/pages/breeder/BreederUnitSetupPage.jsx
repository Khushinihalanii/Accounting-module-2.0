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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
            <ShieldCheck size={22} style={{ color: '#2563eb' }} />
            Breeder Unit Setup
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Singleton global farm unit configuration mapping ERP Branches, Godowns, Cost Category, and GL Ledgers.
          </p>
        </div>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            padding: '4px 10px',
            borderRadius: 999,
            backgroundColor: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
          }}
        >
          Single Global Unit: {form.unitCode}
        </span>
      </div>

      <div
        className="card"
        style={{
          padding: '0.85rem 1rem',
          backgroundColor: '#f8fafc',
          borderLeft: '4px solid #2563eb',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          fontSize: '0.85rem',
          color: '#334155',
        }}
      >
        <Info size={18} style={{ color: '#2563eb', flexShrink: 0 }} />
        <span>
          MPWPCL ERP operates strictly with <strong>one global Breeder Unit</strong>. All sheds, breeds, and flock batches operate under this unit without creating duplicate breeder unit masters.
        </span>
      </div>

      {error && (
        <div className="card" style={{ padding: '0.85rem 1rem', backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.875rem' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Identity & Structural Mapping */}
        <div className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={18} style={{ color: '#2563eb' }} />
            Unit Identity & ERP Linkage
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div>
              <label className="form-label">Unit Code (Fixed)</label>
              <input className="form-input" value={form.unitCode} disabled style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 700 }} />
            </div>
            <div>
              <label className="form-label">Unit Name *</label>
              <input
                className="form-input"
                value={form.unitName}
                onChange={(e) => setForm((p) => ({ ...p, unitName: e.target.value }))}
                disabled={!canUpdate}
                required
              />
            </div>
            <div>
              <label className="form-label">Primary Operational Branch</label>
              <select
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
            <div>
              <label className="form-label">Breeder Cost Category</label>
              <select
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
            <div>
              <label className="form-label">Biosecurity Level</label>
              <select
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
            <div>
              <label className="form-label">Status</label>
              <select
                className="form-select"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                disabled={!canUpdate}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div style={{ marginTop: '1rem' }}>
            <label className="form-label">Operational Notes / Remarks</label>
            <textarea
              className="form-input"
              rows={2}
              value={form.remarks}
              onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
              disabled={!canUpdate}
              placeholder="Farm location details, quarantine policy, veterinary notes..."
            />
          </div>
        </div>

        {/* Warehouse / Godown Role Mapping */}
        <div className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <WarehouseIcon size={18} style={{ color: '#059669' }} />
            Default Breeder Godown / Warehouse Mapping
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            {[
              { key: 'rawMaterial', label: 'Raw Material Feed Ingredients Godown' },
              { key: 'finishedFeed', label: 'Finished Breeder Feed Godown' },
              { key: 'medicalStore', label: 'Vaccine & Medicine Cold Store' },
              { key: 'eggStorage', label: 'Hatching & Commercial Egg Store' },
            ].map(({ key, label }) => (
              <div key={key}>
                <label className="form-label">{label}</label>
                <select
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
        <div className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BookOpen size={18} style={{ color: '#7c3aed' }} />
            Default Accounting & Flock Costing Ledgers
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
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
              <div key={key}>
                <label className="form-label">{label}</label>
                <select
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
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Save size={16} />
              {saving ? 'Saving Configuration...' : 'Save Breeder Unit Setup'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
