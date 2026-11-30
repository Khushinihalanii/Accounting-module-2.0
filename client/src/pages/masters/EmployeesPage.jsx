import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  UserCheck,
  Plus,
  Search,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Building,
  MapPin,
  Briefcase,
  ShieldCheck,
  CreditCard,
  Users,
  Filter,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { employeesApi } from '../../api/employees.js';
import { listBranches } from '../../api/branches.js';
import EmployeeFormModal from './EmployeeFormModal.jsx';
import EmployeeDisplayModal from './EmployeeDisplayModal.jsx';

export default function EmployeesPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [employees, setEmployees] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, probation: 0, inactive: 0 });
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast, setSuccessToast] = useState(null);

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [employeeToDelete, setEmployeeToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load Branches
  useEffect(() => {
    if (!companyId) return;
    listBranches(companyId)
      .then((res) => {
        if (res?.success) setBranches(res.data || []);
      })
      .catch((err) => console.warn('Could not load branches:', err));
  }, [companyId]);

  // Fetch Employees
  const fetchEmployees = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (departmentFilter !== 'All') params.department = departmentFilter;
      if (branchFilter !== 'All') params.branchId = branchFilter;
      if (typeFilter !== 'All') params.employmentType = typeFilter;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await employeesApi.list(companyId, params);
      if (res?.success) {
        setEmployees(res.data || []);
        if (res.stats) setStats(res.stats);
        if (res.departments) setDepartments(res.departments);
      } else {
        setError(res?.error?.message || 'Failed to load employees.');
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching employees.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, departmentFilter, branchFilter, typeFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  // Handle Status Toggle
  const handleToggleStatus = async (employee) => {
    if (!canUpdate) return;
    const newStatus = employee.employmentStatus === 'Active' ? 'Suspended' : 'Active';
    try {
      const res = await employeesApi.toggleStatus(companyId, employee._id, newStatus);
      if (res?.success) {
        setSuccessToast(`Employee "${employee.fullName}" status updated to ${newStatus}.`);
        fetchEmployees();
      } else {
        alert(res?.error?.message || 'Failed to update status.');
      }
    } catch (err) {
      alert(err?.message || 'Network error updating status.');
    }
  };

  // Handle Delete
  const confirmDelete = async () => {
    if (!employeeToDelete || !canDelete) return;
    setDeleting(true);
    try {
      const res = await employeesApi.delete(companyId, employeeToDelete._id);
      if (res?.success) {
        setSuccessToast(`Employee "${employeeToDelete.fullName}" was deleted.`);
        setEmployeeToDelete(null);
        fetchEmployees();
      } else {
        alert(res?.error?.message || 'Failed to delete employee.');
      }
    } catch (err) {
      alert(err?.message || 'Network error deleting employee.');
    } finally {
      setDeleting(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!employees.length) return;
    const headers = [
      'Employee Code',
      'Full Name',
      'Department',
      'Designation',
      'Employment Type',
      'Employment Status',
      'Joining Date',
      'Official Email',
      'Mobile',
      'Branch',
      'Work Location',
      'City',
      'State',
      'PAN (Masked)',
      'Financial Profile Status',
    ];

    const rows = employees.map((e) => [
      e.employeeCode || '',
      `"${(e.fullName || '').replace(/"/g, '""')}"`,
      `"${(e.department || '').replace(/"/g, '""')}"`,
      `"${(e.designation || '').replace(/"/g, '""')}"`,
      e.employmentType || '',
      e.employmentStatus || '',
      e.joiningDate ? new Date(e.joiningDate).toISOString().slice(0, 10) : '',
      e.officialEmail || '',
      e.mobile || '',
      `"${(e.branchId?.name || 'All Branches').replace(/"/g, '""')}"`,
      e.workLocation || '',
      `"${(e.city || '').replace(/"/g, '""')}"`,
      `"${(typeof e.state === 'object' ? e.state?.name || e.state?.code || '' : e.state || '').replace(/"/g, '""')}"`,
      e.maskedPan || (e.pan ? `${e.pan.slice(0, 2)}••••••${e.pan.slice(8)}` : ''),
      e.financialProfileStatus || 'Pending',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Employees_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Active':
        return { bg: '#ecfdf5', text: '#059669', border: '#a7f3d0' };
      case 'Probation':
        return { bg: '#eff6ff', text: '#2563eb', border: '#bfdbfe' };
      case 'Suspended':
        return { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' };
      case 'Resigned':
      case 'Terminated':
        return { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' };
      default:
        return { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
    }
  };

  return (
    <div className="employees-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
      {/* Toast Notification */}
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
          {successToast}
        </div>
      )}

      {/* Header & Breadcrumbs */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#64748b', marginBottom: '0.5rem' }}>
          <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
          <ChevronRight size={14} />
          <span>Employee & Workforce</span>
          <ChevronRight size={14} />
          <span style={{ color: '#0f172a', fontWeight: 600 }}>Employee Master</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <UserCheck size={28} color="#7c3aed" /> Employee Master
            </h1>
            <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.9rem' }}>
              Staff personnel directory, department postings, statutory identifiers, and salary ledger configuration.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!employees.length}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.95rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#fff',
                color: '#334155',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: employees.length ? 'pointer' : 'not-allowed',
                opacity: employees.length ? 1 : 0.6,
              }}
            >
              <Download size={16} /> Export CSV
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployee(null);
                  setIsFormModalOpen(true);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 1.15rem',
                  backgroundColor: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(124, 58, 237, 0.3)',
                }}
              >
                <Plus size={18} /> Add Employee
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f5f3ff', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Users size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Total Staff</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>{stats.total}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Active Employees</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#059669' }}>{stats.active}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Briefcase size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>On Probation</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#2563eb' }}>{stats.probation || 0}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fef2f2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Inactive / Left</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#dc2626' }}>{stats.inactive || 0}</div>
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          backgroundColor: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1rem',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: 260, flex: 1, maxWidth: 360 }}>
            <Search size={16} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search by Name, Code, Email, Mobile, PAN..."
              value={search}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.75rem 0.45rem 2.1rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                fontSize: '0.85rem',
                outline: 'none',
              }}
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Probation">Probation</option>
            <option value="Suspended">Suspended</option>
            <option value="Resigned">Resigned</option>
            <option value="Terminated">Terminated</option>
          </select>

          {/* Department Filter */}
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>

          {/* Branch Filter */}
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Branches</option>
            {branches.map((b) => (
              <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
            ))}
          </select>

          {/* Employment Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Types</option>
            <option value="Full-time">Full-time</option>
            <option value="Part-time">Part-time</option>
            <option value="Contract">Contract</option>
            <option value="Intern">Intern</option>
          </select>
        </div>

        {/* Reset Filter Button */}
        <button
          type="button"
          onClick={() => {
            setSearchTerm('');
            setStatusFilter('All');
            setDepartmentFilter('All');
            setBranchFilter('All');
            setTypeFilter('All');
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.45rem 0.75rem',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 6,
            fontSize: '0.82rem',
            color: '#475569',
            cursor: 'pointer',
          }}
        >
          <RotateCcw size={14} /> Reset Filters
        </button>
      </div>

      {/* Main Table / State Render */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <div className="spinner" style={{ margin: '0 auto 1rem', width: 32, height: 32, border: '3px solid #f3f3f3', borderTop: '3px solid #7c3aed', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            Loading employees directory...
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.5rem', display: 'block' }} />
            <h4 style={{ margin: '0 0 0.5rem' }}>Error Loading Employees</h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.9rem' }}>{error}</p>
            <button
              type="button"
              onClick={fetchEmployees}
              style={{
                padding: '0.45rem 1rem',
                backgroundColor: '#7c3aed',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        ) : employees.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <UserCheck size={44} color="#94a3b8" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
            <h4 style={{ margin: '0 0 0.25rem', color: '#334155' }}>No Employees Found</h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.85rem' }}>
              {search || statusFilter !== 'All' || departmentFilter !== 'All' || branchFilter !== 'All' || typeFilter !== 'All'
                ? 'Try adjusting your search query or filter criteria.'
                : 'Get started by creating your first staff employee record.'}
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployee(null);
                  setIsFormModalOpen(true);
                }}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 4 }} />
                Add Employee
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Emp Code</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Employee Name & Role</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Department & Branch</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Contact</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Identifiers</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Financial Profile</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody style={{ divideY: '1px solid #f1f5f9' }}>
                {employees.map((emp) => {
                  const statusStyle = getStatusBadge(emp.employmentStatus);

                  return (
                    <tr
                      key={emp._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#faf5ff')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#fff')}
                    >
                      {/* Code */}
                      <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            backgroundColor: '#f1f5f9',
                            color: '#334155',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontFamily: 'monospace',
                          }}
                        >
                          {emp.employeeCode}
                        </span>
                      </td>

                      {/* Name & Role */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{emp.fullName}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                          {emp.designation || 'Staff'} • {emp.employmentType}
                        </div>
                      </td>

                      {/* Department & Branch */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ color: '#0f172a', fontWeight: 500 }}>{emp.department}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {emp.branchId?.name || 'All Branches'}
                        </div>
                      </td>

                      {/* Contact */}
                      <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ color: '#0f172a', fontWeight: 500 }}>{emp.mobile || '—'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{emp.officialEmail || '—'}</div>
                      </td>

                      {/* Identifiers (Masked) */}
                      <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#475569' }}>
                          PAN: {emp.maskedPan || (emp.pan ? `${emp.pan.slice(0, 2)}••••••${emp.pan.slice(8)}` : '—')}
                        </div>
                        {emp.uan && (
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                            UAN: {emp.maskedUan || `••••••••${emp.uan.slice(-4)}`}
                          </div>
                        )}
                      </td>

                      {/* Financial Profile Status */}
                      <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                        <Link
                          to={`/master-management/employee-financial-profile?employeeId=${emp._id}`}
                          title="Open Financial Profile"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 4,
                            textDecoration: 'none',
                            backgroundColor: emp.financialProfileStatus === 'Configured' ? '#ecfdf5' : '#f8fafc',
                            color: emp.financialProfileStatus === 'Configured' ? '#059669' : '#64748b',
                            border: `1px solid ${emp.financialProfileStatus === 'Configured' ? '#a7f3d0' : '#e2e8f0'}`,
                          }}
                        >
                          <CreditCard size={12} /> {emp.financialProfileStatus || 'Pending'}
                        </Link>
                      </td>

                      {/* Employment Status */}
                      <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(emp)}
                          disabled={!canUpdate}
                          title={canUpdate ? 'Click to toggle status (Active / Suspended)' : 'Permission required'}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            backgroundColor: statusStyle.bg,
                            color: statusStyle.text,
                            border: `1px solid ${statusStyle.border}`,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 12,
                            cursor: canUpdate ? 'pointer' : 'default',
                          }}
                        >
                          {emp.employmentStatus === 'Active' ? (
                            <>
                              <CheckCircle2 size={12} /> Active
                            </>
                          ) : emp.employmentStatus === 'Probation' ? (
                            <>
                              <Briefcase size={12} /> Probation
                            </>
                          ) : (
                            <>
                              <XCircle size={12} /> {emp.employmentStatus}
                            </>
                          )}
                        </button>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployee(emp);
                              setIsDisplayModalOpen(true);
                            }}
                            title="View Employee Profile"
                            style={{
                              padding: '0.35rem',
                              border: '1px solid #cbd5e1',
                              borderRadius: 4,
                              backgroundColor: '#fff',
                              color: '#2563eb',
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={15} />
                          </button>

                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEmployee(emp);
                                setIsFormModalOpen(true);
                              }}
                              title="Edit Employee Details"
                              style={{
                                padding: '0.35rem',
                                border: '1px solid #cbd5e1',
                                borderRadius: 4,
                                backgroundColor: '#fff',
                                color: '#0891b2',
                                cursor: 'pointer',
                              }}
                            >
                              <Edit2 size={15} />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setEmployeeToDelete(emp)}
                              title="Delete Employee"
                              style={{
                                padding: '0.35rem',
                                border: '1px solid #fecaca',
                                borderRadius: 4,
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stepper Form Modal (Add / Edit) */}
      <EmployeeFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setSelectedEmployee(null);
        }}
        employee={selectedEmployee}
        onSuccess={() => {
          setSuccessToast(
            selectedEmployee
              ? `Employee "${selectedEmployee.fullName}" updated successfully.`
              : 'New employee created successfully.'
          );
          fetchEmployees();
        }}
      />

      {/* Read-Only Profile Display Modal */}
      <EmployeeDisplayModal
        isOpen={isDisplayModalOpen}
        onClose={() => {
          setIsDisplayModalOpen(false);
          setSelectedEmployee(null);
        }}
        employee={selectedEmployee}
      />

      {/* Delete Confirmation Modal */}
      {employeeToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: 8,
              maxWidth: 440,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 8,
                  backgroundColor: '#fee2e2',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Trash2 size={20} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', color: '#0f172a' }}>
                  Delete Employee Record?
                </h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
                  Are you sure you want to delete <strong>{employeeToDelete.fullName}</strong> (
                  {employeeToDelete.employeeCode})? This action cannot be undone if the employee has no associated financial or subordinate records.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button
                type="button"
                onClick={() => setEmployeeToDelete(null)}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#fff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
