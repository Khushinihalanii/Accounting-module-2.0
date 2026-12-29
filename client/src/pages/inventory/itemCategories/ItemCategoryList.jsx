import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Edit2, Eye, FolderTree, Plus, Power, Trash2 } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, EmptyState, LoadingState } from '../../../components/common/Feedback.jsx';
import SearchableSelect from '../../../components/common/SearchableSelect.jsx';
import { notify } from '../../../utils/notificationStore.js';

const nameAndCode = (category) => (category ? `${category.name} (${category.code || '—'})` : '—');

export default function ItemCategoryList({ companyId, rights, view, onViewChange }) {
  const { canCreate, canEdit, canDelete } = rights;
  const [data, setData] = useState({ categories: [], pagination: { page: 1, total: 0, totalPages: 1 } });
  const [allCategories, setAllCategories] = useState([]);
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
    inventoryMastersApi.listCategories(companyId).then((res) => setAllCategories(res.categories || []), () => setAllCategories([]));
  }, [companyId]);

  const parentFilter = useMemo(() => {
    const parentIds = new Set(allCategories.map((c) => c.parent?._id));
    return [
      { value: '', label: 'All categories' },
      { value: 'none', label: 'Main categories (no parent)' },
      ...allCategories.filter((c) => parentIds.has(c._id)).map((c) => ({ value: c._id, label: nameAndCode(c) })),
    ];
  }, [allCategories]);

  const load = useCallback(async () => {
    const run = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const params = Object.fromEntries(Object.entries({ ...view, limit: 20 }).filter(([, value]) => value !== ''));
      const res = await inventoryMastersApi.listCategories(companyId, params);
      if (run === latest.current) setData(res);
    } catch (err) {
      if (run === latest.current) setError(err.message || 'Item categories could not be loaded.');
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [companyId, view]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (category, work) => {
    setBusyId(category._id);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err.message || 'The category could not be changed.');
    } finally {
      setBusyId('');
    }
  };

  const setStatus = async (category, status) => {
    await inventoryMastersApi.updateCategory(companyId, category._id, { status });
    notify.success(`${category.name} is ${status} now.`);
    await load();
  };

  const toggleStatus = (category) => {
    const next = category.status === 'inactive' ? 'active' : 'inactive';
    const question = `Mark "${category.name}" (${category.code}) inactive? It can no longer be chosen for new items or as a parent. Items and sub-categories that already use it keep it.`;
    if (next === 'inactive' && !window.confirm(question)) return;
    run(category, () => setStatus(category, next));
  };

  const remove = (category) => {
    if (!window.confirm(`Delete "${category.name}" (${category.code})? The code will not be used again.`)) return;
    run(category, async () => {
      try {
        await inventoryMastersApi.deleteCategory(companyId, category._id);
        notify.success(`${category.name} deleted.`);
        await load();
      } catch (err) {
        if (err.code !== 'MASTER_IN_USE' || category.status === 'inactive' || !canEdit) throw err;
        if (window.confirm(`${err.message}\n\nMark it inactive now?`)) await setStatus(category, 'inactive');
      }
    });
  };

  const { categories, pagination } = data;
  const isFiltered = Boolean(view.search || view.parent || view.status);
  const addButton = canCreate && (
    <Link to="?category=new" className="btn btn-primary">
      <Plus size={16} /> Add New Category
    </Link>
  );

  return (
    <div className="im-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Item Category Master</h1>
          <p className="page-subtitle">Categories group the stock items: Grand Parent, Parent and Item Category.</p>
        </div>
        {addButton}
      </div>
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <div className="card im-grid im-filters">
        <div>
          <label className="form-label" htmlFor="im-search">Search</label>
          <input id="im-search" className="form-input" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Category code or name" />
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-parent">Parent Category</label>
          <SearchableSelect id="im-filter-parent" value={view.parent} onChange={(value) => change('parent', value)} options={parentFilter} searchPlaceholder="Name or code" />
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-status">Status</label>
          <select id="im-filter-status" className="form-select" value={view.status} onChange={(e) => change('status', e.target.value)}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading item categories..." />
      ) : categories.length === 0 ? (
        !error && (
          <EmptyState
            icon={FolderTree}
            title={isFiltered ? 'No category matches these filters' : 'No item category yet'}
            description={isFiltered ? 'Change the search or the filters.' : 'Add the first category to group the stock items.'}
          />
        )
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category Code</th>
                <th>Category Name</th>
                <th>Parent Category</th>
                <th>Grand Parent Category</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category._id}>
                  <td><Link to={`?category=${category._id}`} style={{ fontWeight: 600 }}>{category.code || '—'}</Link></td>
                  <td>{category.name}</td>
                  <td>{nameAndCode(category.parent)}</td>
                  <td>{nameAndCode(category.parent?.parent)}</td>
                  <td><Badge status={category.status} label={category.status === 'inactive' ? 'Inactive' : 'Active'} /></td>
                  <td>
                    <div className="im-row-actions">
                      <Link to={`?category=${category._id}`} className="btn-icon" title="View" aria-label={`View ${category.name}`}><Eye size={16} /></Link>
                      {canEdit && (
                        <>
                          <Link to={`?category=${category._id}&edit=1`} className="btn-icon" title="Edit" aria-label={`Edit ${category.name}`}><Edit2 size={16} /></Link>
                          <button
                            type="button" className="btn-icon" disabled={busyId === category._id} onClick={() => toggleStatus(category)}
                            title={category.status === 'inactive' ? 'Mark active' : 'Mark inactive'}
                            aria-label={`${category.status === 'inactive' ? 'Activate' : 'Deactivate'} ${category.name}`}
                          >
                            <Power size={16} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" disabled={busyId === category._id} onClick={() => remove(category)} title="Delete" aria-label={`Delete ${category.name}`}>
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} categories)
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
