import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Tag,
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  AlertTriangle,
  CheckCircle,
  X,
  Power,
  FolderTree,
  Target,
  Layers,
} from 'lucide-react';
import { costCategoriesApi } from '../../api/costCategories.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import CostCategoryFormModal from './CostCategoryFormModal.jsx';
import CostAllocationsReportModal from './CostAllocationsReportModal.jsx';

export default function CostCategoriesPage() {
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedCompany } = useCompany();

  const [categories, setCategories] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit' | 'view'
  const [allocationsModalOpen, setAllocationsModalOpen] = useState(false);

  // Delete State
  const [categoryToDelete, setCategoryToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const canCreate = isSuperAdmin || hasPermission('cost_categories.create') || hasPermission('ledgers.create');
  const canUpdate = isSuperAdmin || hasPermission('cost_categories.update') || hasPermission('ledgers.update');
  const canDelete = isSuperAdmin || hasPermission('cost_categories.delete') || hasPermission('ledgers.delete');

  const fetchCategories = useCallback(async () => {
    if (!selectedCompany?._id) {
      setCategories([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;

      const res = await costCategoriesApi.list(selectedCompany._id, params);
      setCategories(res.categories || []);
      if (res.stats) setStats(res.stats);
    } catch (err) {
      setError(err.message || 'Failed to fetch cost categories.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, search, statusFilter]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const handleOpenCreate = () => {
    setSelectedCategory(null);
    setModalMode('create');
    setModalOpen(true);
  };

  const handleOpenEdit = (cat) => {
    setSelectedCategory(cat);
    setModalMode('edit');
    setModalOpen(true);
  };

  const handleOpenView = (cat) => {
    setSelectedCategory(cat);
    setModalMode('view');
    setModalOpen(true);
  };

  const handleToggleStatus = async (cat) => {
    const nextStatus = cat.status === 'active' ? 'inactive' : 'active';
    try {
      await costCategoriesApi.updateStatus(selectedCompany._id, cat._id, nextStatus);
      setSuccessMessage(`Cost category '${cat.name}' is now ${nextStatus}.`);
      await fetchCategories();
    } catch (err) {
      setError(`Failed to update status: ${err.message}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!categoryToDelete) return;
    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const res = await costCategoriesApi.delete(selectedCompany._id, categoryToDelete._id);
      const catName = categoryToDelete.name;
      setCategoryToDelete(null);
      setSuccessMessage(res.message || `Cost category '${catName}' was permanently deleted.`);
      await fetchCategories();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete cost category.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeactivateInstead = async () => {
    if (!categoryToDelete) return;
    try {
      await costCategoriesApi.updateStatus(selectedCompany._id, categoryToDelete._id, 'inactive');
      setSuccessMessage(`Cost category '${categoryToDelete.name}' has been safely deactivated.`);
      setCategoryToDelete(null);
      setDeleteError(null);
      await fetchCategories();
    } catch (err) {
      setDeleteError(`Failed to deactivate: ${err.message}`);
    }
  };

  if (!selectedCompany) {
    return (
      <EmptyState
        icon={Tag}
        title="No Company Selected"
        description="Please select a company from the top navigation to view and manage its cost categories."
      />
    );
  }

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Cost Categories</h1>
          <p className="page-subtitle">
            Manage cost categories for revenue and expenditure tracking for{' '}
            <strong style={{ color: '#0f172a' }}>{selectedCompany.name}</strong>.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Link
            to="/accounting/cost-centres"
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <Target size={16} /> Cost Centres
          </Link>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
              <Plus size={16} /> Add New Category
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
        <div className="card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid #4f46e5' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Categories
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#eef2ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#4f46e5',
              }}
            >
              <Tag size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.35rem' }}>
            {stats.total}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>
            Expenditure & revenue classifications
          </div>
        </div>

        <div className="card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#166534', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Active Categories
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
            Available for cost centre assignment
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
            placeholder="Search by category name or code..."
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>Status:</span>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: '150px' }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {(search || statusFilter) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                setStatusFilter('');
              }}
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem' }}
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Categories Table */}
      {loading ? (
        <LoadingState message="Loading cost categories..." />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="No Cost Categories Found"
          description={
            search || statusFilter
              ? 'No cost categories match your selected filters.'
              : 'Create cost categories to group and track expenditures by departments, projects, or cost centres.'
          }
          action={
            canCreate && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Add First Category
              </button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Category Name</th>
                <th style={{ width: '14%' }}>Category Code</th>
                <th style={{ width: '26%' }}>Description</th>
                <th style={{ width: '14%', textAlign: 'center' }}>Cost Centres</th>
                <th style={{ width: '10%' }}>Status</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat._id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Tag size={15} color="#4f46e5" />
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>{cat.name}</span>
                    </div>
                  </td>
                  <td>
                    <code
                      style={{
                        backgroundColor: '#f1f5f9',
                        padding: '0.2rem 0.45rem',
                        borderRadius: '4px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: '#4f46e5',
                      }}
                    >
                      {cat.code}
                    </code>
                  </td>
                  <td style={{ fontSize: '0.85rem', color: '#475569' }}>
                    {cat.description || <span style={{ color: '#94a3b8' }}>—</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <Link
                      to={`/accounting/cost-centres?category=${cat._id}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: cat.costCentresCount > 0 ? '#eef2ff' : '#f8fafc',
                        border: cat.costCentresCount > 0 ? '1px solid #c7d2fe' : '1px solid #e2e8f0',
                        color: cat.costCentresCount > 0 ? '#4338ca' : '#94a3b8',
                        fontWeight: 600,
                        fontSize: '0.8rem',
                        padding: '0.2rem 0.65rem',
                        borderRadius: '12px',
                        textDecoration: 'none',
                      }}
                      title={cat.costCentresCount > 0 ? `View ${cat.costCentresCount} cost centres in this category` : 'No centres linked'}
                    >
                      {cat.costCentresCount} centre{cat.costCentresCount === 1 ? '' : 's'}
                    </Link>
                  </td>
                  <td>
                    <Badge status={cat.status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.35rem 0.5rem', color: '#475569' }}
                        title="View Category Details"
                        onClick={() => handleOpenView(cat)}
                      >
                        <Eye size={14} />
                      </button>

                      {canUpdate && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.5rem', color: '#2563eb' }}
                            title="Edit Category"
                            onClick={() => handleOpenEdit(cat)}
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.5rem',
                              color: cat.status === 'active' ? '#d97706' : '#16a34a',
                            }}
                            title={cat.status === 'active' ? 'Deactivate Category' : 'Activate Category'}
                            onClick={() => handleToggleStatus(cat)}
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
                          title="Delete Category"
                          onClick={() => {
                            setCategoryToDelete(cat);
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
      <CostCategoryFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={selectedCompany._id}
        category={selectedCategory}
        mode={modalMode}
        onSuccess={fetchCategories}
      />

      {/* Delete Confirmation Modal */}
      {categoryToDelete && (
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
                Delete Cost Category
              </h4>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete the cost category{' '}
                <strong style={{ color: '#0f172a' }}>"{categoryToDelete.name}"</strong> (Code:{' '}
                <code>{categoryToDelete.code}</code>)?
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

              {categoryToDelete.costCentresCount > 0 ? (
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
                    Associated Cost Centres Exist ({categoryToDelete.costCentresCount})
                  </p>
                  <p style={{ margin: '0 0 0.5rem 0', lineHeight: 1.4 }}>
                    To preserve data integrity, categories with existing cost centres cannot be permanently deleted. You can deactivate this category instead.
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
                    Deactivate Category Instead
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
                  No cost centres are associated with this category. It can be safely deleted.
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
                onClick={() => setCategoryToDelete(null)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              {categoryToDelete.costCentresCount === 0 && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleConfirmDelete}
                  disabled={deleteLoading}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', minWidth: '110px' }}
                >
                  {deleteLoading ? <span className="loading-spinner" /> : 'Delete Category'}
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

