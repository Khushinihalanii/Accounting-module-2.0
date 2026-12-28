import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, ChevronLeft, ChevronRight, Edit2, Eye, Plus, Power, Trash2 } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, EmptyState, LoadingState } from '../../../components/common/Feedback.jsx';
import { notify } from '../../../utils/notificationStore.js';
import { itemFlag } from '../../../utils/stockItem.js';
import { useStockItemRights } from './stockItemView.js';
import './stockItems.css';

const usageOf = (item) =>
  [['isInventoryItem', 'Inventory'], ['isPurchaseItem', 'Purchase'], ['isSalesItem', 'Sales']]
    .filter(([field]) => itemFlag(item, field))
    .map(([, label]) => label)
    .join(', ');

/** `view` (filters and page) lives in the parent, so it is still there after an item was opened and closed. */
export default function StockItemList({ companyId, categories, view, onViewChange }) {
  const { canCreate, canEdit, canDelete } = useStockItemRights();
  const [data, setData] = useState({ items: [], pagination: { page: 1, total: 0, totalPages: 1 } });
  const [itemGroups, setItemGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [searchInput, setSearchInput] = useState(view.search);
  const latest = useRef(0);

  const change = useCallback((field, value) => onViewChange((prev) => (prev[field] === value ? prev : { ...prev, page: 1, [field]: value })), [onViewChange]);

  useEffect(() => {
    const timer = setTimeout(() => change('search', searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput, change]);

  useEffect(() => {
    inventoryMastersApi.getStockItemOptions(companyId).then((res) => setItemGroups(res.itemGroup || []), () => setItemGroups([]));
  }, [companyId]);

  const load = useCallback(async () => {
    const run = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const params = Object.fromEntries(Object.entries({ ...view, limit: 20 }).filter(([, value]) => value !== ''));
      const res = await inventoryMastersApi.listStockItems(companyId, params);
      if (run === latest.current) setData(res);
    } catch (err) {
      if (run === latest.current) setError(err.message || 'Stock items could not be loaded.');
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [companyId, view]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (item, work) => {
    setBusyId(item._id);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err.message || 'The item could not be changed.');
    } finally {
      setBusyId('');
    }
  };

  const setStatus = async (item, status) => {
    await inventoryMastersApi.updateStockItem(companyId, item._id, { status });
    notify.success(`${item.code} is ${status} now.`);
    await load();
  };

  const toggleStatus = (item) => {
    const next = item.status === 'inactive' ? 'active' : 'inactive';
    if (next === 'inactive' && !window.confirm(`Mark "${item.name}" (${item.code}) inactive? It can no longer be chosen in new transactions.`)) return;
    run(item, () => setStatus(item, next));
  };

  const remove = (item) => {
    if (!window.confirm(`Delete "${item.name}" (${item.code})? The code will not be used again.`)) return;
    run(item, async () => {
      try {
        await inventoryMastersApi.deleteStockItem(companyId, item._id);
        notify.success(`${item.code} deleted.`);
        await load();
      } catch (err) {
        if (err.code !== 'MASTER_IN_USE' || item.status === 'inactive' || !canEdit) throw err;
        if (window.confirm(`${err.message}\n\nMark it inactive now?`)) await setStatus(item, 'inactive');
      }
    });
  };

  const { items, pagination } = data;
  const isFiltered = Boolean(view.search || view.category || view.itemGroup || view.status);
  const addButton = canCreate && (
    <Link to="?item=new" className="btn btn-primary">
      <Plus size={16} /> Add New Item
    </Link>
  );

  return (
    <div className="im-page">
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <div className="card im-grid im-filters">
        <div>
          <label className="form-label" htmlFor="im-search">Search</label>
          <input id="im-search" className="form-input" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Item code, name or part no." />
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-category">Category</label>
          <select id="im-filter-category" className="form-select" value={view.category} onChange={(e) => change('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-group">Item Group</label>
          <select id="im-filter-group" className="form-select" value={view.itemGroup} onChange={(e) => change('itemGroup', e.target.value)} disabled={!itemGroups.length}>
            <option value="">{itemGroups.length ? 'All item groups' : 'Not set up yet'}</option>
            {itemGroups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-status">Status</label>
          <select id="im-filter-status" className="form-select" value={view.status} onChange={(e) => change('status', e.target.value)}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        {items.length > 0 && <div className="im-actions" style={{ alignSelf: 'end' }}>{addButton}</div>}
      </div>

      {loading ? (
        <LoadingState message="Loading stock items..." />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState
            icon={Boxes}
            title={isFiltered ? 'No item matches these filters' : 'No stock item yet'}
            description={isFiltered ? 'Change the search or the filters.' : 'Add the first item to use it in inventory transactions.'}
            action={addButton}
          />
        )
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item Code</th>
                <th>Item Name</th>
                <th>Part No.</th>
                <th>Category</th>
                <th>Item Group</th>
                <th>UOM Stock</th>
                <th>HSN/SAC</th>
                <th className="num">GST %</th>
                <th>Used for</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item._id}>
                  <td><Link to={`?item=${item._id}`} style={{ fontWeight: 600 }}>{item.code}</Link></td>
                  <td>{item.name}</td>
                  <td>{item.partNo || '—'}</td>
                  <td>{item.category?.name || '—'}</td>
                  <td>{item.itemGroup || '—'}</td>
                  <td>{item.uom?.symbol || '—'}</td>
                  <td>{item.hsnCode || '—'}</td>
                  <td className="num">{item.gstRate ?? 0}</td>
                  <td>{usageOf(item) || '—'}</td>
                  <td><Badge status={item.status} label={item.status === 'inactive' ? 'Inactive' : 'Active'} /></td>
                  <td>
                    <div className="im-row-actions">
                      <Link to={`?item=${item._id}`} className="btn-icon" title="View" aria-label={`View ${item.code}`}><Eye size={16} /></Link>
                      {canEdit && (
                        <>
                          <Link to={`?item=${item._id}&edit=1`} className="btn-icon" title="Edit" aria-label={`Edit ${item.code}`}><Edit2 size={16} /></Link>
                          <button
                            type="button" className="btn-icon" disabled={busyId === item._id} onClick={() => toggleStatus(item)}
                            title={item.status === 'inactive' ? 'Mark active' : 'Mark inactive'}
                            aria-label={`${item.status === 'inactive' ? 'Activate' : 'Deactivate'} ${item.code}`}
                          >
                            <Power size={16} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" disabled={busyId === item._id} onClick={() => remove(item)} title="Delete" aria-label={`Delete ${item.code}`}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && pagination.total > 0 && (
        <div className="im-actions" style={{ justifyContent: 'flex-end' }}>
          <span className="im-hint" style={{ margin: 0 }}>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} items)
          </span>
          <button type="button" className="btn btn-secondary" disabled={pagination.page <= 1} onClick={() => onViewChange((prev) => ({ ...prev, page: pagination.page - 1 }))} aria-label="Previous page">
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="btn btn-secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => onViewChange((prev) => ({ ...prev, page: pagination.page + 1 }))} aria-label="Next page">
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
