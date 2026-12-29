import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Edit2, Eye, Plus, Power, Scale, Trash2 } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, EmptyState, LoadingState } from '../../../components/common/Feedback.jsx';
import { notify } from '../../../utils/notificationStore.js';
import { uomLabel } from '../../../utils/uom.js';

export default function UomList({ companyId, rights, uomTypes, view, onViewChange }) {
  const { canCreate, canEdit, canDelete } = rights;
  const [data, setData] = useState({ uoms: [], pagination: { page: 1, total: 0, totalPages: 1 } });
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

  const load = useCallback(async () => {
    const run = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const params = Object.fromEntries(Object.entries({ ...view, limit: 20 }).filter(([, value]) => value !== ''));
      const res = await inventoryMastersApi.listUoms(companyId, params);
      if (run === latest.current) setData(res);
    } catch (err) {
      if (run === latest.current) setError(err.message || 'Units of measurement could not be loaded.');
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [companyId, view]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (uom, work) => {
    setBusyId(uom._id);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err.message || 'The unit could not be changed.');
    } finally {
      setBusyId('');
    }
  };

  const setStatus = async (uom, status) => {
    await inventoryMastersApi.updateUom(companyId, uom._id, { status });
    notify.success(`${uom.name} is ${status} now.`);
    await load();
  };

  const toggleStatus = (uom) => {
    const next = uom.status === 'inactive' ? 'active' : 'inactive';
    const question = `Mark "${uomLabel(uom)}" inactive? It can no longer be chosen for new items or as a base UOM. Items and units that already use it keep it.`;
    if (next === 'inactive' && !window.confirm(question)) return;
    run(uom, () => setStatus(uom, next));
  };

  const remove = (uom) => {
    if (!window.confirm(`Delete "${uomLabel(uom)}"? The code will not be used again.`)) return;
    run(uom, async () => {
      try {
        await inventoryMastersApi.deleteUom(companyId, uom._id);
        notify.success(`${uom.name} deleted.`);
        await load();
      } catch (err) {
        if (err.code !== 'MASTER_IN_USE' || uom.status === 'inactive' || !canEdit) throw err;
        if (window.confirm(`${err.message}\n\nMark it inactive now?`)) await setStatus(uom, 'inactive');
      }
    });
  };

  const { uoms, pagination } = data;
  const isFiltered = Boolean(view.search || view.uomType || view.status);

  return (
    <div className="im-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">UOM Master</h1>
          <p className="page-subtitle">Units of measurement and their standard conversions, shared by all divisions.</p>
        </div>
        {canCreate && (
          <Link to="?uom=new" className="btn btn-primary">
            <Plus size={16} /> Add New UOM
          </Link>
        )}
      </div>
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <div className="card im-grid im-filters">
        <div>
          <label className="form-label" htmlFor="im-search">Search</label>
          <input id="im-search" className="form-input" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="UOM code, name or symbol" />
        </div>
        <div>
          <label className="form-label" htmlFor="im-filter-type">UOM Type</label>
          <select id="im-filter-type" className="form-select" value={view.uomType} onChange={(e) => change('uomType', e.target.value)}>
            <option value="">All</option>
            {uomTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            <option value="none">Not set</option>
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
      </div>

      {loading ? (
        <LoadingState message="Loading units..." />
      ) : uoms.length === 0 ? (
        !error && (
          <EmptyState
            icon={Scale}
            title={isFiltered ? 'No unit matches these filters' : 'No unit of measurement yet'}
            description={isFiltered ? 'Change the search or the filters.' : 'Add the first unit, for example Gram (GM), then Kilogram (KG) with 1 KG = 1000 GM.'}
          />
        )
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>UOM Code</th>
                <th>UOM Name</th>
                <th>Symbol</th>
                <th>UOM Type</th>
                <th>Base UOM</th>
                <th className="num">Conversion Factor</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {uoms.map((uom) => (
                <tr key={uom._id}>
                  <td><Link to={`?uom=${uom._id}`} style={{ fontWeight: 600 }}>{uom.code || '—'}</Link></td>
                  <td>{uom.name}</td>
                  <td>{uom.symbol}</td>
                  <td>{uom.uomType || 'Not set'}</td>
                  <td>{uomLabel(uom.baseUom) || '—'}</td>
                  <td className="num">{uom.conversionFactor ?? '—'}</td>
                  <td><Badge status={uom.status} label={uom.status === 'inactive' ? 'Inactive' : 'Active'} /></td>
                  <td>
                    <div className="im-row-actions">
                      <Link to={`?uom=${uom._id}`} className="btn-icon" title="View" aria-label={`View ${uom.name}`}><Eye size={16} /></Link>
                      {canEdit && (
                        <>
                          <Link to={`?uom=${uom._id}&edit=1`} className="btn-icon" title="Edit" aria-label={`Edit ${uom.name}`}><Edit2 size={16} /></Link>
                          <button
                            type="button" className="btn-icon" disabled={busyId === uom._id} onClick={() => toggleStatus(uom)}
                            title={uom.status === 'inactive' ? 'Mark active' : 'Mark inactive'}
                            aria-label={`${uom.status === 'inactive' ? 'Activate' : 'Deactivate'} ${uom.name}`}
                          >
                            <Power size={16} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" disabled={busyId === uom._id} onClick={() => remove(uom)} title="Delete" aria-label={`Delete ${uom.name}`}>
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} units)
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
