import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Target,
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  AlertTriangle,
  CheckCircle,
  X,
  Power,
  GitBranch,
  Tag,
  Layers,
} from 'lucide-react';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import CostCentreFormModal from './CostCentreFormModal.jsx';
import CostAllocationsReportModal from './CostAllocationsReportModal.jsx';

export default function CostCentresPage() {
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedCompany } = useCompany();

  const [centres, setCentres] = useState([]);
  const [categories, setCategories] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [searchParams] = useSearchParams();

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Handle category filter passed via URL query
  useEffect(() => {
    const catQuery = searchParams.get('category');
    if (catQuery) {
      setSelectedCategoryFilter(catQuery);
    }
  }, [searchParams]);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCentre, setSelectedCentre] = useState(null);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit' | 'view'
  const [allocationsModalOpen, setAllocationsModalOpen] = useState(false);

  // Delete State
  const [centreToDelete, setCentreToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const canCreate = isSuperAdmin || hasPermission('cost_centres.create') || hasPermission('ledgers.create');
  const canUpdate = isSuperAdmin || hasPermission('cost_centres.update') || hasPermission('ledgers.update');
  const canDelete = isSuperAdmin || hasPermission('cost_centres.delete') || hasPermission('ledgers.delete');

  // Load categories for filter dropdown
  useEffect(() => {
    if (selectedCompany?._id) {
      costCategoriesApi
        .list(selectedCompany._id)
        .then((res) => setCategories(res.categories || []))
        .catch(() => setCategories([]));
    }
  }, [selectedCompany]);

  const fetchCentres = useCallback(async () => {
    if (!selectedCompany?._id) {
      setCentres([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (selectedCategoryFilter) params.category = selectedCategoryFilter;
      if (statusFilter) params.status = statusFilter;

      const res = await costCentresApi.list(selectedCompany._id, params);
      setCentres(res.centres || []);
      if (res.stats) setStats(res.stats);
    } catch (err) {
      setError(err.message || 'Failed to fetch cost centres.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, search, selectedCategoryFilter, statusFilter]);

  useEffect(() => {
    fetchCentres();
  }, [fetchCentres]);

  const handleOpenCreate = () => {
    setSelectedCentre(null);
    setModalMode('create');
    setModalOpen(true);
  };

  const handleOpenEdit = (c) => {
    setSelectedCentre(c);
    setModalMode('edit');
    setModalOpen(true);
  };

  const handleOpenView = (c) => {
    setSelectedCentre(c);
    setModalMode('view');
    setModalOpen(true);
  };

  const handleToggleStatus = async (c) => {
    const nextStatus = c.status === 'active' ? 'inactive' : 'active';
    try {
      await costCentresApi.updateStatus(selectedCompany._id, c._id, nextStatus);
      setSuccessMessage(`Cost centre '${c.name}' is now ${nextStatus}.`);
      await fetchCentres();
    } catch (err) {
      setError(`Failed to update status: ${err.message}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!centreToDelete) return;
    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const res = await costCentresApi.delete(selectedCompany._id, centreToDelete._id);
      const centreName = centreToDelete.name;
      setCentreToDelete(null);
      setSuccessMessage(res.message || `Cost centre '${centreName}' was permanently deleted.`);
      await fetchCentres();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete cost centre.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeactivateInstead = async () => {
    if (!centreToDelete) return;
    try {
      await costCentresApi.updateStatus(selectedCompany._id, centreToDelete._id, 'inactive');
      setSuccessMessage(`Cost centre '${centreToDelete.name}' has been safely deactivated.`);
      setCentreToDelete(null);
      setDeleteError(null);
      await fetchCentres();
    } catch (err) {
      setDeleteError(`Failed to deactivate: ${err.message}`);
    }
  };

  if (!selectedCompany) {
    return (
      <EmptyState
        icon={Target}
        title="No Company Selected"
        description="Please select a company from the top navigation to view and manage its cost centres."
      />
    );
  }

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Cost Centres</h1>
          <p className="page-subtitle">
            Manage cost centres and multi-level expense allocation units for{' '}
            <strong style={{ color: '#0f172a' }}>{selectedCompany.name}</strong>.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Link
            to="/accounting/cost-categories"
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <Tag size={16} /> Cost Categories
          </Link>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
              <Plus size={16} /> Add New Cost Centre
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {successMessage && (
        <div
          style={{
            margin: '0 0 1.25rem 0',
            padding: '0.75rem 1rem',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '6px',
            color: '#15803d',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={16} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', color: '#15803d', cursor: 'pointer', padding: 0 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* KPI Stats Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div className="card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid #0284c7' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Cost Centres
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#e0f2fe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#0284c7',
              }}
            >
              <Target size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.35rem' }}>
            {stats.total}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>
            Departments, projects & operational units
          </div>
        </div>

        <div className="card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#166534', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Active Centres
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#dcfce7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#16a34a',
              }}
            >
              <CheckCircle size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#16a34a', marginTop: '0.35rem' }}>
            {stats.active}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#166534', marginTop: '0.25rem' }}>
            Ready for voucher allocations
          </div>
        </div>

        <div
          className="card"
          onClick={() => setAllocationsModalOpen(true)}
          style={{
            padding: '1.1rem 1.25rem',
            borderLeft: '4px solid #7c3aed',
            cursor: 'pointer',
            transition: 'transform 0.15s ease, box-shadow 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 4px 12px rgba(124, 58, 237, 0.15)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'none';
            e.currentTarget.style.boxShadow = 'none';
          }}
          title="Click to view detailed cost centre allocations report"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#6d28d9', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              View Allocations
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#ede9fe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7c3aed',
              }}
            >
              <Layers size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#7c3aed', marginTop: '0.35rem' }}>
            {stats.totalAllocatedAmount !== undefined ? `₹${stats.totalAllocatedAmount.toLocaleString('en-IN')}` : 'Allocations'}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#6d28d9', marginTop: '0.25rem' }}>
            Click to inspect posted voucher allocations &rarr;
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.25rem',
          padding: '0.85rem 1.25rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '2.5rem' }}
            placeholder="Search by name or code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>Category:</span>
            <select
              className="form-select"
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              style={{ width: '180px' }}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat._id} value={cat._id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>Status:</span>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: '130px' }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {(search || selectedCategoryFilter || statusFilter) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                setSelectedCategoryFilter('');
                setStatusFilter('');
              }}
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem' }}
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Cost Centres Table */}
      {loading ? (
        <LoadingState message="Loading cost centres..." />
      ) : centres.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No Cost Centres Found"
          description={
            search || selectedCategoryFilter || statusFilter
              ? 'No cost centres match your selected filters.'
              : 'Create cost centres to track project, unit, or departmental expenditure.'
          }
          action={
            canCreate && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Add First Cost Centre
              </button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Cost Centre Name</th>
                <th style={{ width: '12%' }}>Code</th>
                <th style={{ width: '18%' }}>Cost Category</th>
                <th style={{ width: '18%' }}>Parent Centre</th>
                <th style={{ width: '10%' }}>Status</th>
                <th style={{ width: '20%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {centres.map((c) => (
                <tr key={c._id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Target size={15} color="#0284c7" />
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>{c.name}</span>
                    </div>
                    {c.description && (
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                        {c.description}
                      </div>
                    )}
                  </td>
                  <td>
                    <code
                      style={{
                        backgroundColor: '#f1f5f9',
                        padding: '0.2rem 0.45rem',
                        borderRadius: '4px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: '#0284c7',
                      }}
                    >
                      {c.code}
                    </code>
                  </td>
                  <td>
                    {c.category ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          backgroundColor: '#eef2ff',
                          color: '#4338ca',
                          border: '1px solid #c7d2fe',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '12px',
                          fontSize: '0.78rem',
                          fontWeight: 500,
                        }}
                      >
                        <Tag size={12} color="#4f46e5" />
                        {c.category.name}
                      </span>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>—</span>
                    )}
                  </td>
                  <td>
                    {c.parent ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          fontSize: '0.8rem',
                          color: '#1e293b',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          padding: '0.2rem 0.55rem',
                          borderRadius: '6px',
                        }}
                      >
                        <GitBranch size={13} color="#64748b" />
                        <span>{c.parent.name}</span>
                      </div>
                    ) : (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: '#64748b',
                          backgroundColor: '#f1f5f9',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          fontWeight: 500,
                        }}
                      >
                        Primary (Top-level)
                      </span>
                    )}
                  </td>
                  <td>
                    <Badge status={c.status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.35rem 0.5rem', color: '#475569' }}
                        title="View Centre Details"
                        onClick={() => handleOpenView(c)}
                      >
                        <Eye size={14} />
                      </button>

                      {canUpdate && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.5rem', color: '#2563eb' }}
                            title="Edit Cost Centre"
                            onClick={() => handleOpenEdit(c)}
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.5rem',
                              color: c.status === 'active' ? '#d97706' : '#16a34a',
                            }}
                            title={c.status === 'active' ? 'Deactivate Cost Centre' : 'Activate Cost Centre'}
                            onClick={() => handleToggleStatus(c)}
                          >
                            <Power size={14} />
                          </button>
                        </>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{
                            padding: '0.35rem 0.5rem',
                            color: '#dc2626',
                          }}
                          title="Delete Cost Centre"
                          onClick={() => {
                            setCentreToDelete(c);
                            setDeleteError(null);
                          }}
                        >
                          <Trash2 size={14} />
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

      {/* Create / Edit / View Modal */}
      <CostCentreFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={selectedCompany._id}
        centre={selectedCentre}
        mode={modalMode}
        onSuccess={fetchCentres}
      />

      {/* Delete Confirmation Modal */}
      {centreToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertTriangle size={18} color="#dc2626" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                Delete Cost Centre
              </h4>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete the cost centre{' '}
                <strong style={{ color: '#0f172a' }}>"{centreToDelete.name}"</strong> (Code:{' '}
                <code>{centreToDelete.code}</code>)?
              </p>

              {deleteError && (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '6px',
                    color: '#b91c1c',
                    fontSize: '0.8rem',
                    marginBottom: '0.85rem',
                    lineHeight: 1.4,
                  }}
                >
                  <strong>Cannot Delete:</strong> {deleteError}
                </div>
              )}

              {centreToDelete.childCount > 0 ? (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    color: '#92400e',
                    fontSize: '0.8rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <p style={{ margin: '0 0 0.4rem 0', fontWeight: 600 }}>
                    Child Sub-Centres Exist ({centreToDelete.childCount})
                  </p>
                  <p style={{ margin: '0 0 0.5rem 0', lineHeight: 1.4 }}>
                    To preserve hierarchical integrity, cost centres with linked sub-centres cannot be permanently deleted. You can safely deactivate this centre instead.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleDeactivateInstead}
                    disabled={deleteLoading}
                    style={{
                      fontSize: '0.75rem',
                      padding: '0.35rem 0.65rem',
                      color: '#b45309',
                      borderColor: '#fcd34d',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    Deactivate Centre Instead
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '6px',
                    color: '#15803d',
                    fontSize: '0.8rem',
                  }}
                >
                  No sub-centres are linked under this centre. It can be safely deleted.
                </div>
              )}
            </div>

            <div
              style={{
                padding: '0.85rem 1.25rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.65rem',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCentreToDelete(null)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              {centreToDelete.childCount === 0 && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleConfirmDelete}
                  disabled={deleteLoading}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', minWidth: '110px' }}
                >
                  {deleteLoading ? <span className="loading-spinner" /> : 'Delete Centre'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cost Centre Allocations Report Modal */}
      {allocationsModalOpen && (
        <CostAllocationsReportModal
          isOpen={allocationsModalOpen}
          onClose={() => setAllocationsModalOpen(false)}
          companyId={selectedCompany?._id}
          selectedCompany={selectedCompany}
        />
      )}
    </div>
  );
}

