import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Building,
  Plus,
  Search,
  RotateCcw,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Target,
  UserCheck,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { departmentsApi } from '../../api/departments.js';
import { listBranches } from '../../api/branches.js';
import DepartmentModal from './DepartmentModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function DepartmentsPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('companies.manage') || hasPermission('ledgers.create');
  const canUpdate = hasPermission('companies.manage') || hasPermission('ledgers.update');
  const canDelete = hasPermission('companies.manage') || hasPermission('ledgers.delete');

  const [departments, setDepartments] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Departments Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDept, setSelectedDept] = useState(null);
  const [deptToDelete, setDeptToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    if (!companyId) return;
    listBranches(companyId)
      .then((res) => {
        if (res?.success) setBranches(res.data || []);
      })
      .catch((err) => console.warn('Could not load branches:', err));
  }, [companyId]);

  const fetchDepartments = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (branchFilter !== 'All') params.branchId = branchFilter;
      params.limit = 100;

      const res = await departmentsApi.list(companyId, params);
      if (res?.success) {
        setDepartments(res.data || []);
        if (res.stats) setStats(res.stats);
      } else {
        setError(res?.error?.message || 'Failed to load departments.');
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching departments.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, branchFilter]);

  useEffect(() => {
    fetchDepartments();
  }, [fetchDepartments]);

  const handleToggleStatus = async (dept) => {
    if (!canUpdate) return;
    const newStatus = dept.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await departmentsApi.toggleStatus(companyId, dept._id, newStatus);
      if (res?.success) {
        setSuccessToast(`Department "${dept.departmentName}" updated to ${newStatus}.`);
        fetchDepartments();
      } else {
        alert(res?.error?.message || 'Failed to update status.');
      }
    } catch (err) {
      alert(err?.message || 'Network error updating status.');
    }
  };

  const confirmDelete = async () => {
    if (!deptToDelete || !canDelete) return;
    setDeleting(true);
    try {
      const res = await departmentsApi.delete(companyId, deptToDelete._id);
      if (res?.success) {
        setSuccessToast(`Department "${deptToDelete.departmentName}" was deleted.`);
        setDeptToDelete(null);
        fetchDepartments();
      } else {
        alert(res?.error?.message || 'Failed to delete department.');
      }
    } catch (err) {
      alert(err?.message || 'Network error deleting department.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    if (!departments.length) return;
    const headers = [
      'Department Code',
      'Department Name',
      'Department Head (HOD)',
      'Parent Department',
      'Cost Centre',
      'Branch',
      'Status',
      'Description',
    ];

    const rows = departments.map((d) => [
      d.departmentCode || '',
      `"${(d.departmentName || '').replace(/"/g, '""')}"`,
      `"${(d.departmentHead || '').replace(/"/g, '""')}"`,
      `"${(d.parentDepartmentId?.departmentName || '').replace(/"/g, '""')}"`,
      `"${(d.costCentreId?.name || '').replace(/"/g, '""')}"`,
      `"${(d.branchId?.name || 'All Branches').replace(/"/g, '""')}"`,
      d.status || 'Active',
      `"${(d.description || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Departments_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="departments-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
      {successToast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: '#10b981',
            color: '#fff',
            padding: '0.75rem 1.25rem',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: '#64748b', marginBottom: '1rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Home</Link>
        <ChevronRight size={14} />
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
        <ChevronRight size={14} />
        <span style={{ color: '#1e293b', fontWeight: 600 }}>Departments</span>
      </div>

      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 10,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Building size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Department Master
            </h1>
            <p style={{ margin: '0.2rem 0 0 0', color: '#64748b', fontSize: '0.875rem' }}>
              Operational departments, divisional hierarchies, expense cost centres, and HOD management.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={handleExportCSV}
            disabled={!departments.length}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              backgroundColor: '#fff',
              color: '#334155',
              fontWeight: 500,
              fontSize: '0.875rem',
              cursor: departments.length ? 'pointer' : 'not-allowed',
              opacity: departments.length ? 1 : 0.6,
            }}
          >
            <Download size={16} />
            Export CSV
          </button>

          {canCreate && (
            <button
              onClick={() => {
                setSelectedDept(null);
                setIsModalOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1.25rem',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.875rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(37,99,235,0.2)',
              }}
            >
              <Plus size={18} />
              Add Department
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Total Departments</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.35rem' }}>
            {stats.total || departments.length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Active Departments</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#059669', marginTop: '0.35rem' }}>
            {stats.active || departments.filter((d) => d.status === 'Active').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Inactive Departments</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#dc2626', marginTop: '0.35rem' }}>
            {stats.inactive || departments.filter((d) => d.status !== 'Active').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Linked to Cost Centres</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#2563eb', marginTop: '0.35rem' }}>
            {departments.filter((d) => Boolean(d.costCentreId)).length}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: 12,
          padding: '1rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flex: 1, minWidth: 260, position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by Department Name, Code, Head..."
            value={search}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem 0.55rem 2.25rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              color: '#0f172a',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#fff' }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Suspended">Suspended</option>
          </select>

          {branches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              style={{ padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#fff' }}
            >
              <option value="All">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
          )}

          {(search || statusFilter !== 'All' || branchFilter !== 'All') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('All');
                setBranchFilter('All');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.55rem 0.75rem',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                color: '#64748b',
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div style={{ backgroundColor: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <p>Loading Departments...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>Error Loading Data</p>
            <p style={{ fontSize: '0.875rem', color: '#64748b' }}>{error}</p>
          </div>
        ) : departments.length === 0 ? (
          <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
            <Building size={40} style={{ margin: '0 auto 1rem auto', color: '#94a3b8' }} />
            <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#1e293b', margin: '0 0 0.5rem 0' }}>
              No Departments Configured
            </h3>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1.5rem' }}>
              Create operational departments, assign heads of department (HODs), and link with cost centres.
            </p>
            {canCreate && (
              <button
                onClick={() => {
                  setSelectedDept(null);
                  setIsModalOpen(true);
                }}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: 8,
                  backgroundColor: '#2563eb',
                  color: '#fff',
                  fontWeight: 600,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Add Department
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Code</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Department Name</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Department Head (HOD)</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Parent Division</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Cost Centre</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Branch</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr
                    key={d._id}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 600 }}>
                      <span
                        style={{
                          padding: '0.2rem 0.5rem',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          borderRadius: 6,
                          fontFamily: 'monospace',
                          fontSize: '0.8125rem',
                        }}
                      >
                        {d.departmentCode}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{d.departmentName}</div>
                      {d.description && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                          {d.description}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#334155' }}>
                      {d.departmentHead || '—'}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#475569', fontSize: '0.8125rem' }}>
                      {d.parentDepartmentId ? (
                        <span>{d.parentDepartmentId.departmentName}</span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Top-Level</span>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      {d.costCentreId ? (
                        <span style={{ color: '#2563eb', fontWeight: 500, fontSize: '0.8125rem' }}>
                          {d.costCentreId.name}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#475569' }}>
                      {d.branchId?.name || 'All Branches'}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 12,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          backgroundColor: d.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                          color: d.status === 'Active' ? '#059669' : '#dc2626',
                          border: `1px solid ${d.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                        }}
                      >
                        {d.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {d.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        {canUpdate && (
                          <button
                            title="Edit Department"
                            onClick={() => {
                              setSelectedDept(d);
                              setIsModalOpen(true);
                            }}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#2563eb',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
                        {canUpdate && (
                          <button
                            title={d.status === 'Active' ? 'Deactivate' : 'Activate'}
                            onClick={() => handleToggleStatus(d)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: d.status === 'Active' ? '#f59e0b' : '#059669',
                              cursor: 'pointer',
                            }}
                          >
                            {d.status === 'Active' ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            title="Delete Department"
                            onClick={() => setDeptToDelete(d)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#dc2626',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={15} />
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
      </div>

      {isModalOpen && (
        <DepartmentModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedDept(null);
          }}
          companyId={companyId}
          branches={branches}
          existingDepartments={departments}
          department={selectedDept}
          onSuccess={(saved) => {
            setIsModalOpen(false);
            setSelectedDept(null);
            setSuccessToast(selectedDept ? `Department ${saved.departmentCode} updated.` : `Department ${saved.departmentCode} created.`);
            fetchDepartments();
          }}
        />
      )}

      {deptToDelete && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: 12,
              padding: '1.5rem',
              maxWidth: 420,
              width: '90%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', color: '#dc2626' }}>
              <AlertCircle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: '#0f172a' }}>
                Delete Department
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0 0 1.25rem 0' }}>
              Are you sure you want to delete department <strong>{deptToDelete.departmentName}</strong> ({deptToDelete.departmentCode})?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setDeptToDelete(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: 'none', backgroundColor: '#dc2626', color: '#fff' }}
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
