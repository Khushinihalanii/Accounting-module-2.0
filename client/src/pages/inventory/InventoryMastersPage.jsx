import React, { useState, useEffect, useCallback } from 'react';
import { Boxes, Warehouse as WarehouseIcon, Tag, Scale, Plus, Edit2, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { inventoryMastersApi } from '../../api/inventory.js';
import { branchesApi } from '../../api/branches.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function InventoryMastersPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch } = useBranch();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('inventory_management.create') || hasPermission('ledgers.create') || hasPermission('vouchers.create');
  const canEdit = hasPermission('inventory_management.update') || hasPermission('ledgers.update') || hasPermission('vouchers.update');
  const canDelete = hasPermission('inventory_management.delete') || hasPermission('ledgers.delete') || hasPermission('vouchers.delete');

  const [activeTab, setActiveTab] = useState('items'); // items | warehouses | uoms | categories
  const [items, setItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [uoms, setUoms] = useState([]);
  const [categories, setCategories] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast] = useState('');
  const setToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Inventory Masters Error');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [code, setCode] = useState('');
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [address, setAddress] = useState('');
  const [symbol, setSymbol] = useState('');
  const [decimalPlaces, setDecimalPlaces] = useState('0');
  const [categoryId, setCategoryId] = useState('');
  const [uomId, setUomId] = useState('');
  const [defaultWarehouseId, setDefaultWarehouseId] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [purchaseRate, setPurchaseRate] = useState('0');
  const [sellingRate, setSellingRate] = useState('0');
  const [description, setDescription] = useState('');

  const loadAll = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const [itemRes, whRes, uomRes, catRes, brRes] = await Promise.all([
        inventoryMastersApi.listStockItems(companyId),
        inventoryMastersApi.listWarehouses(companyId),
        inventoryMastersApi.listUoms(companyId),
        inventoryMastersApi.listCategories(companyId),
        branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
      ]);
      setItems((itemRes.data || itemRes).items || []);
      setWarehouses((whRes.data || whRes).warehouses || []);
      setUoms((uomRes.data || uomRes).uoms || []);
      setCategories((catRes.data || catRes).categories || []);
      setBranches(brRes.branches || []);
    } catch (err) {
      setError(err.message || 'Failed to load inventory masters.');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const openCreateModal = () => {
    setEditingRecord(null);
    setName('');
    setCode('');
    setBranchId(selectedBranch?._id || '');
    setAddress('');
    setSymbol('');
    setDecimalPlaces('0');
    setCategoryId('');
    setUomId('');
    setDefaultWarehouseId('');
    setHsnCode('');
    setGstRate('18');
    setPurchaseRate('0');
    setSellingRate('0');
    setDescription('');
    setModalOpen(true);
  };

  const openEditModal = (rec) => {
    setEditingRecord(rec);
    setCode(rec.code || '');
    setName(rec.name || '');
    setBranchId(rec.branch?._id || rec.branch || '');
    setAddress(rec.address || '');
    setSymbol(rec.symbol || '');
    setDecimalPlaces(String(rec.decimalPlaces ?? 0));
    setCategoryId(rec.category?._id || rec.category || '');
    setUomId(rec.uom?._id || rec.uom || '');
    setDefaultWarehouseId(rec.defaultWarehouse?._id || rec.defaultWarehouse || '');
    setHsnCode(rec.hsnCode || '');
    setGstRate(String(rec.gstRate ?? 18));
    setPurchaseRate(String(rec.standardPurchaseRate ?? 0));
    setSellingRate(String(rec.standardSellingRate ?? 0));
    setDescription(rec.description || '');
    setModalOpen(true);
  };

  // Preview auto-generated code ONLY when creating
  useEffect(() => {
    if (!modalOpen || editingRecord || !companyId) return;
    let active = true;
    setLoadingCode(true);

    let promise;
    if (activeTab === 'warehouses') {
      promise = inventoryMastersApi.getNextWarehouseCode(companyId, branchId || null);
    } else if (activeTab === 'items') {
      promise = inventoryMastersApi.getNextStockItemCode(companyId);
    } else if (activeTab === 'uoms') {
      promise = inventoryMastersApi.getNextUomCode(companyId);
    } else {
      promise = inventoryMastersApi.getNextCategoryCode(companyId);
    }

    promise
      .then((res) => {
        if (active) setCode(res.data?.nextCode || res.nextCode || '');
      })
      .catch(() => {
        if (active) setCode('');
      })
      .finally(() => {
        if (active) setLoadingCode(false);
      });

    return () => {
      active = false;
    };
  }, [modalOpen, editingRecord, companyId, activeTab, branchId]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (activeTab === 'warehouses') {
        const payload = { name: name.trim(), branch: branchId || null, address: address.trim() };
        if (editingRecord) await inventoryMastersApi.updateWarehouse(companyId, editingRecord._id, payload);
        else await inventoryMastersApi.createWarehouse(companyId, payload);
      } else if (activeTab === 'items') {
        const payload = {
          name: name.trim(),
          category: categoryId || null,
          uom: uomId || null,
          defaultWarehouse: defaultWarehouseId || null,
          hsnCode: hsnCode.trim(),
          gstRate: Number(gstRate) || 0,
          standardPurchaseRate: Number(purchaseRate) || 0,
          standardSellingRate: Number(sellingRate) || 0,
        };
        if (editingRecord) await inventoryMastersApi.updateStockItem(companyId, editingRecord._id, payload);
        else await inventoryMastersApi.createStockItem(companyId, payload);
      } else if (activeTab === 'uoms') {
        const payload = { name: name.trim(), symbol: symbol.trim().toUpperCase(), decimalPlaces: Number(decimalPlaces) || 0 };
        if (editingRecord) await inventoryMastersApi.updateUom(companyId, editingRecord._id, payload);
        else await inventoryMastersApi.createUom(companyId, payload);
      } else {
        const payload = { name: name.trim(), description: description.trim() };
        if (editingRecord) await inventoryMastersApi.updateCategory(companyId, editingRecord._id, payload);
        else await inventoryMastersApi.createCategory(companyId, payload);
      }

      setModalOpen(false);
      setToast(editingRecord ? 'Record updated (code preserved).' : 'Created with auto-generated code.');
      loadAll();
    } catch (err) {
      setError(err.message || 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec) => {
    if (!window.confirm(`Delete "${rec.name}" (${rec.code || rec.symbol})? Code will not be reused.`)) return;
    try {
      if (activeTab === 'warehouses') await inventoryMastersApi.deleteWarehouse(companyId, rec._id);
      else if (activeTab === 'items') await inventoryMastersApi.deleteStockItem(companyId, rec._id);
      else if (activeTab === 'uoms') await inventoryMastersApi.deleteUom(companyId, rec._id);
      else await inventoryMastersApi.deleteCategory(companyId, rec._id);
      setToast('Deleted.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const tabMeta = {
    items: { label: 'Stock Items (Shared ITM)', icon: Boxes, addLabel: 'Add Stock Item', scopeNote: 'Common organization-level code shared across all units (e.g. ITM-001).' },
    warehouses: { label: 'Warehouses / Godowns (Unit WH)', icon: WarehouseIcon, addLabel: 'Add Warehouse', scopeNote: 'Unit-wise code per plant/branch/outlet (e.g. JAM-WH-001, ITS-WH-001).' },
    uoms: { label: 'Units of Measurement (UOM)', icon: Scale, addLabel: 'Add UOM', scopeNote: 'Common organization-level code (e.g. UOM-001).' },
    categories: { label: 'Item Categories (ICAT)', icon: Tag, addLabel: 'Add Category', scopeNote: 'Common organization-level code (e.g. ICAT-001).' },
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, backgroundColor: '#065f46', color: '#fff', padding: '0.75rem 1.25rem', borderRadius: 8, zIndex: 9999, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>Inventory Masters</h1>
          <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            {tabMeta[activeTab].scopeNote}
          </p>
        </div>

        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={16} />
            <span>{tabMeta[activeTab].addLabel}</span>
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#b91c1c', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {Object.entries(tabMeta).map(([key, cfg]) => {
          const Icon = cfg.icon;
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Icon size={15} />
              <span>{cfg.label}</span>
            </button>
          );
        })}
      </div>

      {/* Data Table */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          {activeTab === 'items' && (
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Item Name</th>
                  <th>Category</th>
                  <th>UOM</th>
                  <th>HSN</th>
                  <th>GST %</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem' }}>Loading...</td></tr> :
                  items.map((it) => (
                    <tr key={it._id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4 }}>{it.code}</span></td>
                      <td style={{ fontWeight: 600 }}>{it.name}</td>
                      <td>{it.category?.name || '—'}</td>
                      <td>{it.uom?.symbol || '—'}</td>
                      <td>{it.hsnCode || '—'}</td>
                      <td>{it.gstRate ?? 0}%</td>
                      <td style={{ textAlign: 'right' }}>
                        {canEdit && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(it)} style={{ marginRight: 6 }}><Edit2 size={14} /></button>}
                        {canDelete && <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(it)} style={{ color: '#dc2626' }}><Trash2 size={14} /></button>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeTab === 'warehouses' && (
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Warehouse Code</th>
                  <th>Name</th>
                  <th>Unit / Branch</th>
                  <th>Address</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem' }}>Loading...</td></tr> :
                  warehouses.map((w) => (
                    <tr key={w._id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4 }}>{w.code}</span></td>
                      <td style={{ fontWeight: 600 }}>{w.name}</td>
                      <td>{w.branch ? `${w.branch.name} (${w.branch.code})` : 'Central / All Units'}</td>
                      <td>{w.address || '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        {canEdit && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(w)} style={{ marginRight: 6 }}><Edit2 size={14} /></button>}
                        {canDelete && <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(w)} style={{ color: '#dc2626' }}><Trash2 size={14} /></button>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeTab === 'uoms' && (
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>UOM Code</th>
                  <th>Name</th>
                  <th>Symbol</th>
                  <th>Decimals</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem' }}>Loading...</td></tr> :
                  uoms.map((u) => (
                    <tr key={u._id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4 }}>{u.code || '—'}</span></td>
                      <td style={{ fontWeight: 600 }}>{u.name}</td>
                      <td>{u.symbol}</td>
                      <td>{u.decimalPlaces}</td>
                      <td style={{ textAlign: 'right' }}>
                        {canEdit && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(u)} style={{ marginRight: 6 }}><Edit2 size={14} /></button>}
                        {canDelete && <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(u)} style={{ color: '#dc2626' }}><Trash2 size={14} /></button>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeTab === 'categories' && (
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Category Code</th>
                  <th>Name</th>
                  <th>Description</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={4} style={{ textAlign: 'center', padding: '1.5rem' }}>Loading...</td></tr> :
                  categories.map((c) => (
                    <tr key={c._id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4 }}>{c.code || '—'}</span></td>
                      <td style={{ fontWeight: 600 }}>{c.name}</td>
                      <td>{c.description || '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        {canEdit && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(c)} style={{ marginRight: 6 }}><Edit2 size={14} /></button>}
                        {canDelete && <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(c)} style={{ color: '#dc2626' }}><Trash2 size={14} /></button>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRecord ? `Edit ${tabMeta[activeTab].label}` : tabMeta[activeTab].addLabel}
        maxWidth="560px"
      >
        <form onSubmit={handleSave}>
          <div className="modal-body" style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <AutoCodeField
              label="Auto-Generated Code"
              value={code}
              loading={loadingCode}
              isEditing={Boolean(editingRecord)}
            />

            {activeTab === 'warehouses' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Unit / Branch</label>
                <select className="form-select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  <option value="">Central Warehouse (WH-XXX)</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>Name</label>
              <input type="text" className="form-input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>

            {activeTab === 'warehouses' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Address</label>
                <input type="text" className="form-input" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            )}

            {activeTab === 'uoms' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label required" style={{ fontWeight: 600 }}>Symbol</label>
                  <input type="text" className="form-input" placeholder="e.g. KGS, PCS" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} required />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Decimal Places</label>
                  <input type="number" min="0" max="4" className="form-input" value={decimalPlaces} onChange={(e) => setDecimalPlaces(e.target.value)} />
                </div>
              </div>
            )}

            {activeTab === 'items' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>Category</label>
                    <select className="form-select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      <option value="">-- Optional --</option>
                      {categories.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.code})</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>Unit of Measurement</label>
                    <select className="form-select" value={uomId} onChange={(e) => setUomId(e.target.value)}>
                      <option value="">-- Optional --</option>
                      {uoms.map((u) => <option key={u._id} value={u._id}>{u.name} ({u.symbol})</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>HSN Code</label>
                    <input type="text" className="form-input" value={hsnCode} onChange={(e) => setHsnCode(e.target.value)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>GST %</label>
                    <input type="number" min="0" max="100" className="form-input" value={gstRate} onChange={(e) => setGstRate(e.target.value)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>Default Godown</label>
                    <select className="form-select" value={defaultWarehouseId} onChange={(e) => setDefaultWarehouseId(e.target.value)}>
                      <option value="">-- None --</option>
                      {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.code})</option>)}
                    </select>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'categories' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Description</label>
                <input type="text" className="form-input" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            )}
          </div>

          <div className="modal-footer" style={{ padding: '0.9rem 1.5rem', backgroundColor: '#f8fafc' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingRecord ? 'Save Changes' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
