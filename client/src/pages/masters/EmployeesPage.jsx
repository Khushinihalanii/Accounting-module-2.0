import React, { useState, useEffect, useCallback } from 'react';
import { UserCheck, Plus, Search, Edit2, Trash2, Power, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { employeesApi } from '../../api/employees.js';
import { branchesApi } from '../../api/branches.js';
import EmployeeFormModal from './EmployeeFormModal.jsx';

export default function EmployeesPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission, isSuperAdmin } = useAuth();

  const canCreate = isSuperAdmin || hasPermission('ledgers.create') || hasPermission('companies.create');
  const canUpdate = isSuperAdmin || hasPermission('ledgers.update') || hasPermission('companies.update');
  const canDelete = isSuperAdmin || hasPermission('ledgers.delete') || hasPermission('companies.update');

  const [employees, setEmployees] = useState([]);
  const [branches, setBranches] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const [empRes, branchRes] = await Promise.all([
        employeesApi.list(companyId, { search, branchId: branchFilter, status: statusFilter }),
        branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
      ]);
      const data = empRes.data || empRes;
      setEmployees(data.employees || []);
      setStats(data.stats || { total: 0, active: 0, inactive: 0 });
      setBranches(branchRes.branches || []);
    } catch (err) {
      setError(err.message || 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, branchFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleToggleStatus = async (emp) => {
    try {
      await employeesApi.toggleStatus(companyId, emp._id);
      setToast(`Updated status for ${emp.fullName} (${emp.code}).`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (emp) => {
    if (!window.confirm(`Delete employee "${emp.fullName}" (${emp.code})? The code ${emp.code} will remain retired and will not be reused.`)) {
      return;
    }
    try {
      await employeesApi.delete(companyId, emp._id);
      setToast(`Deleted employee ${emp.fullName} (${emp.code}).`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
            <UserCheck size={22} />
          </div>
          <div>
            <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>Employee Master</h1>
            <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Unit-wise workforce directory with auto-generated immutable employee codes (e.g. JAM-EMP-001)
            </p>
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingEmployee(null);
              setModalOpen(true);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={16} />
            <span>Add Employee</span>
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#b91c1c', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>TOTAL EMPLOYEES</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>{stats.total}</div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACTIVE</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857' }}>{stats.active}</div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>INACTIVE</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#64748b' }}>{stats.inactive}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by employee code, name, department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>

        <select className="form-select" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} style={{ width: 220, height: 36 }}>
          <option value="all">All Units / Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 150, height: 36 }}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Table */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Employee Code</th>
                <th>Full Name</th>
                <th>Unit / Branch</th>
                <th>Designation</th>
                <th>Department</th>
                <th>Mobile</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading employees...</td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No employees found. Click "Add Employee" to create one.</td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp._id}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem' }}>
                        {emp.code}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{emp.fullName}</td>
                    <td>{emp.branch ? `${emp.branch.name} (${emp.branch.code})` : 'Central / Head Office'}</td>
                    <td>{emp.designation || '—'}</td>
                    <td>{emp.department || '—'}</td>
                    <td>{emp.mobile || '—'}</td>
                    <td>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 12,
                          backgroundColor: emp.status === 'active' ? '#dcfce7' : '#f1f5f9',
                          color: emp.status === 'active' ? '#15803d' : '#64748b',
                        }}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdate && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => {
                              setEditingEmployee(emp);
                              setModalOpen(true);
                            }}
                            title="Edit"
                            style={{ marginRight: 6 }}
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => handleToggleStatus(emp)}
                            title="Toggle Status"
                            style={{ marginRight: 6 }}
                          >
                            <Power size={14} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleDelete(emp)}
                          title="Delete"
                          style={{ color: '#dc2626' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <EmployeeFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={companyId}
        employee={editingEmployee}
        onSuccess={() => {
          setToast(editingEmployee ? 'Employee updated.' : 'Employee created with auto-generated code.');
          loadData();
        }}
      />
    </div>
  );
}
