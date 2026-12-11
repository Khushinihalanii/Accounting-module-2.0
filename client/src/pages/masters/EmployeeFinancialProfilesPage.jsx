import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CreditCard,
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
  Landmark,
  DollarSign,
  UserCheck,
  ShieldCheck,
  Calendar,
  Filter,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { employeeFinancialProfilesApi } from '../../api/employeeFinancialProfiles.js';
import { listBranches } from '../../api/branches.js';
import EmployeeFinancialProfileFormModal from './EmployeeFinancialProfileFormModal.jsx';
import EmployeeFinancialProfileDisplayModal from './EmployeeFinancialProfileDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function EmployeeFinancialProfilesPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramEmployeeId = searchParams.get('employeeId');

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [profiles, setProfiles] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, totalNetSalary: 0 });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Financial Profiles Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');
  const [salaryTypeFilter, setSalaryTypeFilter] = useState('All');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [editingProfile, setEditingProfile] = useState(null);
  const [profileToDelete, setProfileToDelete] = useState(null);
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
        const list = Array.isArray(res) ? res : res?.branches || res?.data?.branches || res?.data || [];
        setBranches(Array.isArray(list) ? list : []);
      })
      .catch((err) => console.warn('Could not load branches:', err));
  }, [companyId]);

  // Fetch Profiles
  const fetchProfiles = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (branchFilter !== 'All') params.branchId = branchFilter;
      if (salaryTypeFilter !== 'All') params.salaryType = salaryTypeFilter;
      if (paramEmployeeId) params.employeeId = paramEmployeeId;
      params.limit = 100;

      const res = await employeeFinancialProfilesApi.list(companyId, params);
      const list = Array.isArray(res) ? res : res?.profiles || res?.data?.profiles || res?.data || [];
      setProfiles(Array.isArray(list) ? list : []);
      if (res?.stats) {
        setStats(res.stats);
      } else {
        setStats({
          total: list.length,
          active: list.filter((p) => p.status === 'Active').length,
          inactive: list.filter((p) => p.status === 'Inactive').length,
          totalMonthlySalary: list
            .filter((p) => p.status === 'Active')
            .reduce((sum, p) => sum + (Number(p.netSalary) || 0), 0),
        });
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching employee financial profiles.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, branchFilter, salaryTypeFilter, paramEmployeeId]);

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  // Handle Status Toggle
  const handleToggleStatus = async (profile) => {
    if (!canUpdate) return;
    const newStatus = profile.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await employeeFinancialProfilesApi.toggleStatus(companyId, profile._id, newStatus);
      setSuccessToast(`Profile "${profile.profileCode}" status updated to ${newStatus}.`);
      fetchProfiles();
    } catch (err) {
      alert(err?.message || 'Network error updating status.');
    }
  };

  // Handle Delete
  const confirmDelete = async () => {
    if (!profileToDelete || !canDelete) return;
    setDeleting(true);
    try {
      await employeeFinancialProfilesApi.delete(companyId, profileToDelete._id);
      setSuccessToast(`Financial Profile "${profileToDelete.profileCode}" was deleted.`);
      setProfileToDelete(null);
      fetchProfiles();
    } catch (err) {
      alert(err?.message || 'Network error deleting profile.');
    } finally {
      setDeleting(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!profiles.length) return;
    const headers = [
      'Profile Code',
      'Employee Code',
      'Employee Name',
      'Department',
      'Designation',
      'Salary Type',
      'Basic Salary',
      'HRA',
      'DA',
      'Gross Salary',
      'Total Deductions',
      'Net Salary',
      'CTC',
      'Bank Name',
      'Account Number (Masked)',
      'IFSC Code',
      'Payment Mode',
      'Status',
    ];

    const rows = profiles.map((p) => {
      const emp = p.employeeId || {};
      return [
        p.profileCode || '',
        emp.employeeCode || '',
        `"${(emp.fullName || '').replace(/"/g, '""')}"`,
        `"${(emp.department || '').replace(/"/g, '""')}"`,
        `"${(emp.designation || '').replace(/"/g, '""')}"`,
        p.salaryType || '',
        p.basicSalary || 0,
        p.hra || 0,
        p.da || 0,
        p.grossSalary || 0,
        p.totalDeductions || 0,
        p.netSalary || 0,
        p.ctc || 0,
        `"${(p.bankName || '').replace(/"/g, '""')}"`,
        p.maskedAccountNumber || (p.accountNumber ? `•••• ${p.accountNumber.slice(-4)}` : ''),
        p.ifscCode || '',
        p.paymentMode || '',
        p.status || 'Active',
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Employee_Financial_Profiles_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formatCurrency = (amt) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amt || 0);
  };

  return (
    <div className="employee-financial-profiles-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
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
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumb Navigation */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: '#64748b', marginBottom: '1rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Home</Link>
        <ChevronRight size={14} />
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
        <ChevronRight size={14} />
        <span style={{ color: '#1e293b', fontWeight: 600 }}>Employee Financial Profile</span>
      </div>

      {/* Param Filter Alert if filtered by Employee */}
      {paramEmployeeId && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            backgroundColor: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#1d4ed8', fontSize: '0.875rem' }}>
            <Filter size={16} />
            <span>Showing financial profile filtered for employee ID: <strong>{paramEmployeeId}</strong></span>
          </div>
          <button
            onClick={() => {
              searchParams.delete('employeeId');
              setSearchParams(searchParams);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              cursor: 'pointer',
              fontSize: '0.8125rem',
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            Clear Filter
          </button>
        </div>
      )}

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
        <div>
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
              <CreditCard size={24} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                Employee Financial Profile
              </h1>
              <p style={{ margin: '0.2rem 0 0 0', color: '#64748b', fontSize: '0.875rem' }}>
                Manage employee compensation structures, banking disbursement details, and accounting ledger mappings.
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={handleExportCSV}
            disabled={!profiles.length}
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
              cursor: profiles.length ? 'pointer' : 'not-allowed',
              opacity: profiles.length ? 1 : 0.6,
            }}
          >
            <Download size={16} />
            Export CSV
          </button>

          {canCreate && (
            <button
              onClick={() => {
                setEditingProfile(null);
                setIsFormModalOpen(true);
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
              Add Financial Profile
            </button>
          )}
        </div>
      </div>

      {/* KPI / Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Total Profiles</span>
            <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
              <CreditCard size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.5rem' }}>
            {stats.total || profiles.length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Active Profiles</span>
            <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#059669', marginTop: '0.5rem' }}>
            {stats.active || profiles.filter((p) => p.status === 'Active').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Inactive Profiles</span>
            <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
              <XCircle size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#dc2626', marginTop: '0.5rem' }}>
            {stats.inactive || profiles.filter((p) => p.status === 'Inactive').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Total Net Salary / Mth</span>
            <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>
              <DollarSign size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#16a34a', marginTop: '0.5rem' }}>
            {formatCurrency(stats.totalNetSalary || profiles.reduce((sum, p) => sum + (p.status === 'Active' ? p.netSalary || 0 : 0), 0))}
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
            placeholder="Search by Profile Code, Employee Name, Code or Bank..."
            value={search}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem 0.55rem 2.25rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              color: '#0f172a',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '0.55rem 0.75rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#fff',
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          {/* Salary Type Filter */}
          <select
            value={salaryTypeFilter}
            onChange={(e) => setSalaryTypeFilter(e.target.value)}
            style={{
              padding: '0.55rem 0.75rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#fff',
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <option value="All">All Salary Types</option>
            <option value="Monthly">Monthly</option>
            <option value="Annual">Annual</option>
          </select>

          {/* Branch Filter */}
          {branches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              style={{
                padding: '0.55rem 0.75rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.875rem',
                backgroundColor: '#fff',
                color: '#334155',
                cursor: 'pointer',
              }}
            >
              <option value="All">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
          )}

          {/* Reset Filters */}
          {(search || statusFilter !== 'All' || branchFilter !== 'All' || salaryTypeFilter !== 'All' || paramEmployeeId) && (
            <button
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('All');
                setBranchFilter('All');
                setSalaryTypeFilter('All');
                if (paramEmployeeId) {
                  searchParams.delete('employeeId');
                  setSearchParams(searchParams);
                }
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

      {/* Main Table Area */}
      <div style={{ backgroundColor: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <div className="spinner" style={{ margin: '0 auto 1rem auto', width: 36, height: 36, border: '3px solid #e2e8f0', borderTopColor: '#2563eb', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            <p style={{ margin: 0 }}>Loading Employee Financial Profiles...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600, margin: '0 0 0.5rem 0' }}>Error Loading Data</p>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: 0 }}>{error}</p>
            <button
              onClick={fetchProfiles}
              style={{
                marginTop: '1rem',
                padding: '0.5rem 1rem',
                borderRadius: 6,
                backgroundColor: '#2563eb',
                color: '#fff',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              Retry
            </button>
          </div>
        ) : profiles.length === 0 ? (
          <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                backgroundColor: '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem auto',
                color: '#94a3b8',
              }}
            >
              <CreditCard size={28} />
            </div>
            <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#1e293b', margin: '0 0 0.5rem 0' }}>
              No Financial Profiles Found
            </h3>
            <p style={{ fontSize: '0.875rem', color: '#64748b', maxWidth: 460, margin: '0 auto 1.5rem auto' }}>
              {paramEmployeeId
                ? 'This employee does not currently have a financial profile configured. Click below to create one now.'
                : search || statusFilter !== 'All'
                ? 'No financial profiles match your filter criteria. Try adjusting the search term or filters.'
                : 'Configure financial compensation structures, bank disbursement accounts, and ledger mappings for your employees.'}
            </p>
            {canCreate && (
              <button
                onClick={() => {
                  setEditingProfile(null);
                  setIsFormModalOpen(true);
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
                }}
              >
                <Plus size={18} />
                Configure Financial Profile
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Profile Code</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Employee</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Gross Pay</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Deductions</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Net Pay</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Bank & Mode</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Salary Ledger</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody style={{ divideY: '1px solid #f1f5f9' }}>
                {profiles.map((p) => {
                  const emp = p.employeeId || {};
                  return (
                    <tr
                      key={p._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* Profile Code */}
                      <td style={{ padding: '0.875rem 1rem', fontWeight: 600, color: '#1e293b' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '0.2rem 0.5rem',
                            backgroundColor: '#eff6ff',
                            color: '#2563eb',
                            borderRadius: 6,
                            fontFamily: 'monospace',
                            fontSize: '0.8125rem',
                            fontWeight: 700,
                            border: '1px solid #dbeafe',
                          }}
                        >
                          {p.profileCode}
                        </span>
                      </td>

                      {/* Employee */}
                      <td style={{ padding: '0.875rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{emp.fullName || '—'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', gap: '0.5rem', marginTop: '0.15rem' }}>
                          <span style={{ fontFamily: 'monospace' }}>{emp.employeeCode || '—'}</span>
                          {emp.department && <span>• {emp.department}</span>}
                          {emp.designation && <span>• {emp.designation}</span>}
                        </div>
                      </td>

                      {/* Gross Pay */}
                      <td style={{ padding: '0.875rem 1rem', fontWeight: 600, color: '#0f172a' }}>
                        {formatCurrency(p.grossSalary)}
                        <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 400 }}>
                          {p.salaryType || 'Monthly'}
                        </div>
                      </td>

                      {/* Deductions */}
                      <td style={{ padding: '0.875rem 1rem', color: '#dc2626' }}>
                        {formatCurrency(p.totalDeductions)}
                      </td>

                      {/* Net Pay */}
                      <td style={{ padding: '0.875rem 1rem', fontWeight: 700, color: '#16a34a' }}>
                        {formatCurrency(p.netSalary)}
                      </td>

                      {/* Bank Details */}
                      <td style={{ padding: '0.875rem 1rem' }}>
                        <div style={{ fontWeight: 500, color: '#1e293b' }}>{p.bankName || '—'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                          <span style={{ fontFamily: 'monospace' }}>
                            {p.maskedAccountNumber || (p.accountNumber ? `•••• ${p.accountNumber.slice(-4)}` : '—')}
                          </span>
                          <span>•</span>
                          <span>{p.paymentMode || 'Bank Transfer'}</span>
                        </div>
                      </td>

                      {/* Salary Ledger */}
                      <td style={{ padding: '0.875rem 1rem', color: '#475569', fontSize: '0.8125rem' }}>
                        <div style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.salaryPayableLedgerId?.name || 'Default Salary Payable'}
                        </div>
                        {p.costCentreId && (
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            CC: {p.costCentreId?.name || p.costCentreId}
                          </div>
                        )}
                      </td>

                      {/* Status */}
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
                            backgroundColor: p.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                            color: p.status === 'Active' ? '#059669' : '#dc2626',
                            border: `1px solid ${p.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                          }}
                        >
                          {p.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {p.status || 'Active'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.875rem 1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                          {/* View Detail */}
                          <button
                            title="View Financial Profile"
                            onClick={() => {
                              setSelectedProfile(p);
                              setIsDisplayModalOpen(true);
                            }}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#64748b',
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={15} />
                          </button>

                          {/* Edit */}
                          {canUpdate && (
                            <button
                              title="Edit Financial Profile"
                              onClick={() => {
                                setEditingProfile(p);
                                setIsFormModalOpen(true);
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

                          {/* Toggle Status */}
                          {canUpdate && (
                            <button
                              title={p.status === 'Active' ? 'Deactivate Profile' : 'Activate Profile'}
                              onClick={() => handleToggleStatus(p)}
                              style={{
                                padding: '0.35rem',
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                backgroundColor: '#fff',
                                color: p.status === 'Active' ? '#f59e0b' : '#059669',
                                cursor: 'pointer',
                              }}
                            >
                              {p.status === 'Active' ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                            </button>
                          )}

                          {/* Delete */}
                          {canDelete && (
                            <button
                              title="Delete Financial Profile"
                              onClick={() => setProfileToDelete(p)}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer / Count */}
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.8125rem',
            color: '#64748b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>Showing {profiles.length} financial profile{profiles.length === 1 ? '' : 's'}</span>
          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>FIDS Accounting ERP • Multi-Tenant Protected</span>
        </div>
      </div>

      {/* Form Modal (Add / Edit) */}
      {isFormModalOpen && (
        <EmployeeFinancialProfileFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setEditingProfile(null);
          }}
          companyId={companyId}
          selectedCompany={selectedCompany}
          initialProfile={editingProfile}
          preselectedEmployeeId={paramEmployeeId}
          onSuccess={(savedProfile) => {
            setIsFormModalOpen(false);
            setEditingProfile(null);
            setSuccessToast(
              editingProfile
                ? `Financial Profile ${savedProfile?.profileCode || editingProfile.profileCode || ''} updated successfully.`
                : `Financial Profile ${savedProfile?.profileCode || ''} configured successfully.`
            );
            fetchProfiles();
          }}
        />
      )}

      {/* Display Modal (View Details) */}
      {isDisplayModalOpen && selectedProfile && (
        <EmployeeFinancialProfileDisplayModal
          isOpen={isDisplayModalOpen}
          onClose={() => {
            setIsDisplayModalOpen(false);
            setSelectedProfile(null);
          }}
          profile={selectedProfile}
        />
      )}

      {/* Delete Confirmation Modal */}
      {profileToDelete && (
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
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', color: '#dc2626' }}>
              <AlertCircle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: '#0f172a' }}>
                Confirm Profile Deletion
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
              Are you sure you want to delete the financial profile for{' '}
              <strong>{profileToDelete.employeeId?.fullName || 'this employee'}</strong> ({profileToDelete.profileCode})?
              This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setProfileToDelete(null)}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#fff',
                  color: '#475569',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: deleting ? 'not-allowed' : 'pointer',
                  opacity: deleting ? 0.7 : 1,
                }}
              >
                {deleting ? 'Deleting...' : 'Delete Profile'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
