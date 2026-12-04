import { Link } from 'react-router-dom';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  Shield,
  ShieldAlert,
  Key,
  Lock,
  Plus,
  Search,
  Users,
  CheckCircle2,
  AlertCircle,
  Eye,
  Edit2,
  Copy,
  Power,
  Trash2,
  Filter,
  ChevronLeft,
  ChevronRight,
  Calendar,
  AlertTriangle,
  X,
  Info,
  ArrowRight,
  History,
  Layers,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import { useSystemSettings } from '../context/SystemSettingsContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import RoleFormModal from './RoleFormModal.jsx';
import RoleDetailsModal from './RoleDetailsModal.jsx';

export default function RolesPage() {
  const { user: currentUser, isSuperAdmin, hasPermission, refreshUser } = useAuth();
  const { selectedCompany } = useCompany();
  const { settings } = useSystemSettings();

  const [roles, setRoles] = useState([]);
  const [highLevelModules, setHighLevelModules] = useState([]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [stats, setStats] = useState({
    totalRoles: 0,
    activeRoles: 0,
    inactiveRoles: 0,
    customRoles: 0,
    highRiskRoles: 0,
    totalAssignedUsers: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [activeViewTab, setActiveViewTab] = useState('roles'); // 'roles' | 'audit'
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [duplicateRole, setDuplicateRole] = useState(null);

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [detailsInitialTab, setDetailsInitialTab] = useState('permissions');

  const fetchRoles = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (selectedCompany?._id) params.companyId = selectedCompany._id;

      const res = await rolesApi.list(params);
      setRoles(res.roles || []);
      setHighLevelModules(res.highLevelModules || []);
      setAvailablePermissions(res.availablePermissions || []);
      if (res.stats) {
        setStats(res.stats);
      }
      setCurrentPage(1); // Reset to first page on filter change
    } catch (err) {
      setError(err.message || 'Failed to load roles and permissions.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, selectedCompany?._id]);

  const fetchAuditLogs = useCallback(async () => {
    try {
      setLoadingAudit(true);
      const params = { limit: 100 };
      if (!isSuperAdmin && selectedCompany?._id) {
        params.companyId = selectedCompany._id;
      } else if (isSuperAdmin && selectedCompany?._id) {
        params.companyId = selectedCompany._id;
      }
      const res = await rolesApi.listAuditLogs(params);
      setAuditLogs(res.logs || []);
    } catch {
      setAuditLogs([]);
    } finally {
      setLoadingAudit(false);
    }
  }, [isSuperAdmin, selectedCompany?._id]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  useEffect(() => {
    if (activeViewTab === 'audit') {
      fetchAuditLogs();
    }
  }, [activeViewTab, fetchAuditLogs]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingRole(null);
    setDuplicateRole(null);
    setFormModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (targetRole) => {
    setEditingRole(targetRole);
    setDuplicateRole(null);
    setFormModalOpen(true);
  };

  // Open Duplicate Modal
  const handleOpenDuplicate = (targetRole) => {
    setEditingRole(null);
    setDuplicateRole(targetRole);
    setFormModalOpen(true);
  };

  // Open Details Modal
  const handleOpenDetails = (targetRole, tab = 'permissions') => {
    setSelectedRoleId(targetRole._id);
    setDetailsInitialTab(tab);
    setDetailsModalOpen(true);
  };

  // Toggle Status (Activate / Deactivate)
  const handleToggleStatus = async (targetRole) => {
    const isCurrentlyActive = (targetRole.status || 'active') === 'active';
    const nextStatus = isCurrentlyActive ? 'inactive' : 'active';
    const actionText = isCurrentlyActive ? 'deactivate' : 'activate';

    const warningText = isCurrentlyActive
      ? `Are you sure you want to deactivate the role "${targetRole.name}"?\n\nWarning: Inactive roles will NOT grant any permissions to assigned users.`
      : `Are you sure you want to activate the role "${targetRole.name}"?`;

    if (!window.confirm(warningText)) {
      return;
    }

    try {
      await rolesApi.updateStatus(targetRole._id, nextStatus);
      setSuccessMessage(`Role "${targetRole.name}" has been ${actionText}d successfully.`);
      await Promise.all([fetchRoles(), refreshUser?.()]);
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    }
  };

  // Role Deletion Confirmation State
  const [roleToDelete, setRoleToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [assignedUsersDetails, setAssignedUsersDetails] = useState([]);
  const [loadingAssignedUsers, setLoadingAssignedUsers] = useState(false);
  const [reassignToRoleId, setReassignToRoleId] = useState('');

  // Open Delete Confirmation Dialog
  const handleOpenDelete = async (targetRole) => {
    setRoleToDelete(targetRole);
    setDeleteError(null);
    setAssignedUsersDetails([]);
    setReassignToRoleId('');

    if (targetRole.assignedUserCount > 0) {
      setLoadingAssignedUsers(true);
      try {
        const res = await rolesApi.getUsers(targetRole._id);
        setAssignedUsersDetails(res.users || []);
      } catch (err) {
        console.warn('Failed to fetch assigned users:', err.message);
      } finally {
        setLoadingAssignedUsers(false);
      }
    }
  };

  // Confirm and Execute Safe Role Deletion (with mandatory reassignment if users exist)
  const handleConfirmDelete = async () => {
    if (!roleToDelete) return;
    const hasAssigned = (roleToDelete.assignedUserCount > 0 || assignedUsersDetails.length > 0);
    if (hasAssigned && !reassignToRoleId) {
      setDeleteError('Please select a replacement role to safely reassign active users before deletion.');
      return;
    }

    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const res = await rolesApi.delete(
        roleToDelete._id,
        hasAssigned ? { reassignToRoleId } : {}
      );
      const deletedName = roleToDelete.name;
      setRoleToDelete(null);
      setAssignedUsersDetails([]);
      setReassignToRoleId('');
      setSuccessMessage(res.message || `Role "${deletedName}" was permanently deleted.`);
      await Promise.all([fetchRoles(), refreshUser?.()]);
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete role.');
      if (err.details && err.details.assignedUsers) {
        setAssignedUsersDetails(err.details.assignedUsers);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const canCreateRole =
    hasPermission('roles.create') &&
    (isSuperAdmin || settings?.security?.allowCompanyAdminCreateRoles !== false);
  const canCloneRole =
    hasPermission('roles.create') &&
    (isSuperAdmin || settings?.security?.allowCompanyAdminCloneRoles !== false);
  const canUpdateRole = hasPermission('roles.update');
  const canDeleteRole = hasPermission('roles.delete') || hasPermission('roles.update');

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(roles.length / pageSize));
  const paginatedRoles = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return roles.slice(start, start + pageSize);
  }, [roles, currentPage, pageSize]);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Role & Permission Management</h1>
          <p className="page-subtitle">
            Configure role-based access control (RBAC), fine-grained module permissions, and user assignments.
          </p>
        </div>

        {canCreateRole && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create Role
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {!loading && !canCreateRole && (
        <div
          style={{
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
          }}
        >
          <Lock size={15} />
          <span>
            You have read-only access to Role Policies. Creating or cloning roles requires explicit{' '}
            <code>roles.create</code> permission.
          </span>
        </div>
      )}

      {successMessage && (
        <div
          style={{
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', color: '#166534', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Overview Stat Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '0.85rem',
          marginBottom: '1.25rem',
        }}
      >
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Total Roles
            </span>
            <ShieldCheck size={17} color="#2563eb" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '0.3rem' }}>
            {stats.totalRoles}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Configured access profiles</div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Active Roles
            </span>
            <CheckCircle2 size={17} color="#16a34a" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '0.3rem' }}>
            {stats.activeRoles}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Currently granting access</div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Inactive Roles
            </span>
            <AlertCircle size={17} color="#94a3b8" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#64748b', marginTop: '0.3rem' }}>
            {stats.inactiveRoles}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Permissions suspended</div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Assigned Users
            </span>
            <Users size={17} color="#7c3aed" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7c3aed', marginTop: '0.3rem' }}>
            {stats.totalAssignedUsers}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Active user assignments</div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              High-Risk Roles
            </span>
            <ShieldAlert size={17} color="#dc2626" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#dc2626', marginTop: '0.3rem' }}>
            {stats.highRiskRoles || 0}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>With critical operations</div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Custom Roles
            </span>
            <Layers size={17} color="#0284c7" />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0284c7', marginTop: '0.3rem' }}>
            {stats.customRoles ?? roles.filter((r) => !r.isSystem).length}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Company-scoped policies</div>
        </div>
      </div>

      {/* View Switcher: Role Directory vs Audit Trail */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', marginBottom: '1.15rem' }}>
        <button
          type="button"
          onClick={() => setActiveViewTab('roles')}
          style={{
            padding: '0.55rem 1rem',
            fontSize: '0.86rem',
            fontWeight: 700,
            border: 'none',
            borderBottom: activeViewTab === 'roles' ? '2px solid #2563eb' : '2px solid transparent',
            color: activeViewTab === 'roles' ? '#2563eb' : '#64748b',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <ShieldCheck size={15} /> Role Directory ({roles.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveViewTab('audit')}
          style={{
            padding: '0.55rem 1rem',
            fontSize: '0.86rem',
            fontWeight: 700,
            border: 'none',
            borderBottom: activeViewTab === 'audit' ? '2px solid #2563eb' : '2px solid transparent',
            color: activeViewTab === 'audit' ? '#2563eb' : '#64748b',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <History size={15} /> RBAC Audit Trail
        </button>
      </div>

      {activeViewTab === 'audit' ? (
        <div className="table-container" style={{ marginBottom: '2rem' }}>
          {loadingAudit ? (
            <LoadingState message="Loading immutable RBAC audit trail..." />
          ) : auditLogs.length === 0 ? (
            <EmptyState
              icon={History}
              title="No Audit Events Yet"
              description="Role creation, permission updates, user role assignments, and ceiling changes appear here."
            />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Performed By</th>
                    <th>Company</th>
                    <th>Reason / Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log._id}>
                      <td style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', backgroundColor: '#eff6ff', color: '#1d4ed8' }}>
                          {log.action}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, fontSize: '0.82rem' }}>{log.targetName || '—'}</td>
                      <td style={{ fontSize: '0.8rem' }}>{log.performedBy?.name || 'System'}</td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b' }}>{log.company?.name || 'Global'}</td>
                      <td style={{ fontSize: '0.78rem', color: '#475569' }}>
                        {log.reason || (log.details ? JSON.stringify(log.details) : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Filter and Search Bar */}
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
            placeholder="Search roles by name, role code, department, or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <select
            className="form-select"
            style={{ width: '150px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Role Management Table View */}
      {loading ? (
        <LoadingState message="Loading roles and permissions..." />
      ) : roles.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No Roles Found"
          description="No security roles matched your current search filters."
          action={
            canCreateRole && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create Custom Role
              </button>
            )
          }
        />
      ) : (
        <div className="table-container" style={{ marginBottom: '2rem' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '185px' }}>Role Name</th>
                  <th style={{ minWidth: '125px' }}>Code</th>
                  <th style={{ minWidth: '220px' }}>Description</th>
                  <th style={{ minWidth: '140px' }}>Data Scope</th>
                  <th style={{ minWidth: '110px' }}>Permissions</th>
                  <th style={{ minWidth: '125px' }}>Assigned Users</th>
                  <th style={{ minWidth: '90px' }}>Status</th>
                  <th style={{ minWidth: '125px' }}>Last Updated</th>
                  <th style={{ minWidth: '175px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRoles.map((role) => {
                  const isSystem = !!role.isSystem;
                  const isInactive = role.status === 'inactive';
                  const permissionsCount = role.permissions?.length || 0;
                  const assignedCount = role.assignedUserCount || 0;
                  const lastUpdated = role.updatedAt || role.createdAt;
                  const dataScopeLabel = (role.dataAccessScope?.type || 'own_branch')
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (c) => c.toUpperCase());

                  return (
                    <tr
                      key={role._id}
                      style={{
                        backgroundColor: isInactive ? '#fafafa' : '#ffffff',
                      }}
                    >
                      {/* Role Name */}
                      <td>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.55rem',
                          }}
                        >
                          <ShieldCheck
                            size={18}
                            color="#2563eb"
                            style={{ flexShrink: 0 }}
                          />
                          <div>
                            <span
                              onClick={() => handleOpenDetails(role)}
                              style={{
                                fontWeight: 700,
                                color: '#0f172a',
                                cursor: 'pointer',
                              }}
                              className="table-role-link"
                              title="Click to view role details"
                            >
                              {role.name}
                            </span>
                            {role.company?.name && (
                              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                {role.company.name}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role Code / Key */}
                      <td>
                        <code
                          style={{
                            fontSize: '0.75rem',
                            backgroundColor: '#f1f5f9',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            color: '#475569',
                            fontFamily: 'monospace',
                          }}
                        >
                          {role.code || role.key}
                        </code>
                      </td>

                      {/* Description & Dept */}
                      <td>
                        <div
                          style={{
                            fontSize: '0.825rem',
                            color: '#64748b',
                            lineHeight: 1.4,
                            maxWidth: '260px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={role.description}
                        >
                          {role.description || 'Role access configuration for accounting operations.'}
                        </div>
                        {role.department && (
                          <span style={{ fontSize: '0.68rem', color: '#475569', fontWeight: 600 }}>
                            Dept: {role.department}
                          </span>
                        )}
                      </td>

                      {/* Data Scope */}
                      <td style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 500 }}>
                        {dataScopeLabel}
                      </td>

                      {/* Permissions */}
                      <td>
                        <span
                          onClick={() => handleOpenDetails(role)}
                          style={{
                            fontWeight: 600,
                            fontSize: '0.825rem',
                            color: '#2563eb',
                            cursor: 'pointer',
                          }}
                          title="View granted permissions"
                        >
                          {permissionsCount} permissions
                        </span>
                      </td>

                      {/* Assigned Users */}
                      <td>
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(role, 'users')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.825rem',
                            fontWeight: 600,
                            color: assignedCount > 0 ? '#2563eb' : '#94a3b8',
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                          title="View assigned users"
                        >
                          <Users size={14} color={assignedCount > 0 ? '#2563eb' : '#cbd5e1'} />
                          <span>{assignedCount} {assignedCount === 1 ? 'user' : 'users'}</span>
                        </button>
                      </td>

                      {/* Status */}
                      <td>
                        <Badge status={role.status || 'active'} />
                      </td>

                      {/* Last Updated */}
                      <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {lastUpdated
                          ? new Date(lastUpdated).toLocaleDateString('en-IN', {
                              dateStyle: 'medium',
                            })
                          : '—'}
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            gap: '0.35rem',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                          }}
                        >
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                            onClick={() => handleOpenDetails(role, 'permissions')}
                            title="View Details"
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                            onClick={() => handleOpenDetails(role, 'history')}
                            title="Permission History"
                          >
                            <History size={14} />
                          </button>

                          {canCloneRole && (isSuperAdmin || role.key !== 'super_admin') && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                              onClick={() => handleOpenDuplicate(role)}
                              title="Duplicate Role"
                            >
                              <Copy size={14} />
                            </button>
                          )}

                          {!isSystem && role.key !== 'super_admin' && canUpdateRole && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                                onClick={() => handleOpenEdit(role)}
                                title="Edit Role"
                              >
                                <Edit2 size={14} />
                              </button>

                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.3rem 0.5rem',
                                  fontSize: '0.78rem',
                                  color: isInactive ? '#16a34a' : '#d97706',
                                }}
                                onClick={() => handleToggleStatus(role)}
                                title={isInactive ? 'Activate Role' : 'Deactivate Role'}
                              >
                                <Power size={14} />
                              </button>
                            </>
                          )}

                          {canDeleteRole && !isSystem && role.key !== 'super_admin' && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.3rem 0.5rem',
                                fontSize: '0.78rem',
                                color: '#dc2626',
                              }}
                              onClick={() => handleOpenDelete(role)}
                              title={`Delete Role "${role.name}"`}
                            >
                              <Trash2 size={14} />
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

          {/* Table Footer with Pagination */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.75rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              fontSize: '0.825rem',
              color: '#64748b',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div>
              Showing{' '}
              <strong>{(currentPage - 1) * pageSize + 1}</strong> to{' '}
              <strong>{Math.min(currentPage * pageSize, roles.length)}</strong> of{' '}
              <strong>{roles.length}</strong> roles
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>Rows:</span>
                <select
                  className="form-select"
                  style={{ width: '70px', padding: '0.2rem 0.4rem', height: '28px', fontSize: '0.78rem' }}
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ padding: '0 0.5rem', fontWeight: 600, color: '#334155' }}>
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* High-Level ERP Modules Reference */}
      <div className="card" style={{ marginTop: '2.5rem' }}>
        <h3
          style={{
            fontSize: '1.05rem',
            fontWeight: 700,
            marginBottom: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Key size={18} color="#2563eb" /> Authorized ERP Modules for This Company ({highLevelModules.length})
        </h3>
        <p style={{ fontSize: '0.825rem', color: '#64748b', marginBottom: '1rem' }}>
          Module-level permissions granted to roles are strictly enforced across API endpoints within company boundaries:
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.65rem' }}>
          {highLevelModules.map((mod) => (
            <div
              key={mod.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
                padding: '0.65rem 0.85rem',
                backgroundColor: 'var(--bg-subtle, #f8fafc)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderRadius: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.84rem' }}>
                <Lock size={13} color="#2563eb" />
                <span>{mod.name}</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                {mod.description}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Role Create / Edit Modal with Stepper */}
      <RoleFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        role={editingRole}
        duplicateFrom={duplicateRole}
        onSuccess={async () => {
          setSuccessMessage(
            editingRole
              ? `Role "${editingRole.name}" was updated successfully.`
              : 'New role created and saved successfully.'
          );
          await Promise.all([fetchRoles(), refreshUser?.()]);
        }}
      />

      {/* Role Details Modal */}
      <RoleDetailsModal
        isOpen={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        roleId={selectedRoleId}
        initialTab={detailsInitialTab}
        onEdit={(targetRole) => handleOpenEdit(targetRole)}
        onDuplicate={(targetRole) => handleOpenDuplicate(targetRole)}
      />

      {/* Role Delete Confirmation Dialog */}
      {roleToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
            backdropFilter: 'blur(2px)',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} color="#dc2626" />
                <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  Delete Role
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setRoleToDelete(null)}
                disabled={deleteLoading}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete the role{' '}
                <strong style={{ color: '#0f172a' }}>"{roleToDelete.name}"</strong>?
              </p>

              {/* Error Banner */}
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

              {/* Dependency Warning & Safe Reassignment Selector */}
              {(roleToDelete.assignedUserCount > 0 || assignedUsersDetails.length > 0) ? (
                <div
                  style={{
                    padding: '0.85rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    color: '#92400e',
                    fontSize: '0.825rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.4rem', fontWeight: 600 }}>
                    <AlertTriangle size={16} color="#d97706" />
                    <span>Assigned Users Detected ({roleToDelete.assignedUserCount || assignedUsersDetails.length})</span>
                  </div>
                  <p style={{ margin: '0 0 0.65rem 0', lineHeight: 1.4, fontSize: '0.8rem' }}>
                    This role cannot be deleted while users are assigned to it. Select a replacement role below to safely reassign all affected users before deleting:
                  </p>

                  {loadingAssignedUsers ? (
                    <div style={{ fontSize: '0.75rem', color: '#b45309' }}>Loading assigned user details...</div>
                  ) : assignedUsersDetails.length > 0 ? (
                    <ul style={{ margin: '0 0 0.85rem 1.25rem', padding: 0, fontSize: '0.78rem' }}>
                      {assignedUsersDetails.slice(0, 5).map((u) => (
                        <li key={u._id || u.id} style={{ marginBottom: '0.2rem' }}>
                          <strong>{u.name}</strong> ({u.email})
                        </li>
                      ))}
                      {assignedUsersDetails.length > 5 && (
                        <li style={{ fontStyle: 'italic' }}>
                          ...and {assignedUsersDetails.length - 5} more user(s)
                        </li>
                      )}
                    </ul>
                  ) : null}

                  <div style={{ marginTop: '0.5rem' }}>
                    <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#78350f', marginBottom: '0.3rem' }}>
                      Reassign Users To Replacement Role *
                    </label>
                    <select
                      className="form-select"
                      value={reassignToRoleId}
                      onChange={(e) => setReassignToRoleId(e.target.value)}
                      style={{ backgroundColor: '#ffffff', borderColor: '#f59e0b' }}
                    >
                      <option value="">-- Select Replacement Role --</option>
                      {roles
                        .filter(
                          (r) =>
                            r._id !== roleToDelete._id &&
                            r.status === 'active' &&
                            r.key !== 'super_admin' &&
                            (!roleToDelete.company?._id ||
                              r.company?._id === roleToDelete.company?._id ||
                              r.company === roleToDelete.company?._id)
                        )
                        .map((r) => (
                          <option key={r._id} value={r._id}>
                            {r.name}
                          </option>
                        ))}
                    </select>
                  </div>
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
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                  }}
                >
                  <CheckCircle2 size={16} color="#16a34a" />
                  <span>No active user assignments found. This role can be safely deleted.</span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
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
                onClick={() => setRoleToDelete(null)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDelete}
                disabled={
                  deleteLoading ||
                  ((roleToDelete.assignedUserCount > 0 || assignedUsersDetails.length > 0) && !reassignToRoleId)
                }
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  minWidth: '130px',
                  opacity:
                    (roleToDelete.assignedUserCount > 0 || assignedUsersDetails.length > 0) && !reassignToRoleId
                      ? 0.55
                      : 1,
                  cursor: deleteLoading ? 'wait' : 'pointer',
                }}
              >
                {deleteLoading
                  ? 'Deleting...'
                  : roleToDelete.assignedUserCount > 0 || assignedUsersDetails.length > 0
                  ? 'Reassign & Delete Role'
                  : 'Delete Role'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
