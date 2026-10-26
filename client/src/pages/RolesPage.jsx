import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  Shield,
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
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import RoleFormModal from './RoleFormModal.jsx';
import RoleDetailsModal from './RoleDetailsModal.jsx';

export default function RolesPage() {
  const { user: currentUser, isSuperAdmin, hasPermission } = useAuth();

  const [roles, setRoles] = useState([]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [stats, setStats] = useState({
    totalRoles: 0,
    activeRoles: 0,
    inactiveRoles: 0,
    totalAssignedUsers: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleTypeFilter, setRoleTypeFilter] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [duplicateRole, setDuplicateRole] = useState(null);

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState(null);

  const fetchRoles = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (roleTypeFilter) params.roleType = roleTypeFilter;

      const res = await rolesApi.list(params);
      setRoles(res.roles || []);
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
  }, [search, statusFilter, roleTypeFilter]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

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
  const handleOpenDetails = (targetRole) => {
    setSelectedRoleId(targetRole._id);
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
      await fetchRoles();
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    }
  };

  // Delete Custom Role
  const handleDeleteRole = async (targetRole) => {
    if (targetRole.isSystem) {
      alert('System roles cannot be deleted.');
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to permanently delete the custom role "${targetRole.name}"? This action cannot be undone.`
      )
    ) {
      return;
    }

    try {
      await rolesApi.delete(targetRole._id);
      setSuccessMessage(`Custom role "${targetRole.name}" was permanently deleted.`);
      await fetchRoles();
    } catch (err) {
      alert(`Deletion failed: ${err.message}`);
    }
  };

  const canCreateRole = isSuperAdmin || hasPermission('roles.create');
  const canUpdateRole = isSuperAdmin || hasPermission('roles.update');
  const canDeleteRole = isSuperAdmin || hasPermission('roles.delete') || hasPermission('roles.update');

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
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Roles
            </span>
            <ShieldCheck size={18} color="#2563eb" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', marginTop: '0.35rem' }}>
            {stats.totalRoles}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>
            System & custom profiles
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Active Roles
            </span>
            <CheckCircle2 size={18} color="#16a34a" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#16a34a', marginTop: '0.35rem' }}>
            {stats.activeRoles}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>
            Currently granting access
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Inactive Roles
            </span>
            <AlertCircle size={18} color="#94a3b8" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#64748b', marginTop: '0.35rem' }}>
            {stats.inactiveRoles}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>
            Permissions suspended
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Assigned Staff
            </span>
            <Users size={18} color="#7c3aed" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#7c3aed', marginTop: '0.35rem' }}>
            {stats.totalAssignedUsers}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>
            Active user assignments
          </div>
        </div>
      </div>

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
            placeholder="Search roles by name, role code, or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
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

          <select
            className="form-select"
            style={{ width: '160px' }}
            value={roleTypeFilter}
            onChange={(e) => setRoleTypeFilter(e.target.value)}
          >
            <option value="">All Role Types</option>
            <option value="system">System Roles</option>
            <option value="custom">Custom Roles</option>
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
                  <th style={{ minWidth: '180px' }}>Role Name</th>
                  <th style={{ minWidth: '130px' }}>Role Code</th>
                  <th style={{ minWidth: '240px' }}>Description</th>
                  <th style={{ minWidth: '120px' }}>Role Type</th>
                  <th style={{ minWidth: '110px' }}>Permissions</th>
                  <th style={{ minWidth: '120px' }}>Assigned Users</th>
                  <th style={{ minWidth: '90px' }}>Status</th>
                  <th style={{ minWidth: '130px' }}>Last Updated</th>
                  <th style={{ minWidth: '150px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRoles.map((role) => {
                  const isSystem = !!role.isSystem;
                  const isInactive = role.status === 'inactive';
                  const permissionsCount = role.permissions?.length || 0;
                  const assignedCount = role.assignedUserCount || 0;
                  const lastUpdated = role.updatedAt || role.createdAt;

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
                            color={isSystem ? '#2563eb' : '#7c3aed'}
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
                          </div>
                        </div>
                      </td>

                      {/* Role Code */}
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
                          {role.key}
                        </code>
                      </td>

                      {/* Description */}
                      <td>
                        <div
                          style={{
                            fontSize: '0.825rem',
                            color: '#64748b',
                            lineHeight: 1.4,
                            maxWidth: '300px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={role.description}
                        >
                          {role.description || 'Standard role configuration for accounting operations.'}
                        </div>
                      </td>

                      {/* Role Type */}
                      <td>
                        <span
                          style={{
                            backgroundColor: isSystem ? '#eff6ff' : '#f5f3ff',
                            color: isSystem ? '#1d4ed8' : '#6d28d9',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            border: `1px solid ${isSystem ? '#bfdbfe' : '#ddd6fe'}`,
                            display: 'inline-block',
                          }}
                        >
                          {isSystem ? 'SYSTEM' : 'CUSTOM'}
                        </span>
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
                          {permissionsCount} perms
                        </span>
                      </td>

                      {/* Assigned Users */}
                      <td>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.825rem',
                            fontWeight: 600,
                            color: assignedCount > 0 ? '#0f172a' : '#94a3b8',
                          }}
                        >
                          <Users size={14} color={assignedCount > 0 ? '#7c3aed' : '#cbd5e1'} />
                          <span>{assignedCount} {assignedCount === 1 ? 'user' : 'users'}</span>
                        </div>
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
                            onClick={() => handleOpenDetails(role)}
                            title="View Details"
                          >
                            <Eye size={14} />
                          </button>

                          {canCreateRole && (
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

                          {!isSystem && canUpdateRole && (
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

                          {!isSystem && canDeleteRole && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.3rem 0.5rem',
                                fontSize: '0.78rem',
                                color: '#dc2626',
                              }}
                              onClick={() => handleDeleteRole(role)}
                              title="Delete Role"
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

      {/* Permission Catalog Reference (Preserved exactly from original page) */}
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
          <Key size={18} color="#2563eb" /> Extensible Security Permission Registry
        </h3>
        <p style={{ fontSize: '0.825rem', color: '#64748b', marginBottom: '1rem' }}>
          All active endpoint protections evaluate these granular permissions on the backend:
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.5rem' }}>
          {availablePermissions.map((perm) => (
            <div
              key={perm}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.45rem 0.65rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontFamily: 'monospace',
              }}
            >
              <Lock size={12} color="#64748b" />
              <span>{perm}</span>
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
        onSuccess={() => {
          setSuccessMessage(
            editingRole
              ? `Role "${editingRole.name}" was updated successfully.`
              : 'New role created and saved successfully.'
          );
          fetchRoles();
        }}
      />

      {/* Role Details Modal */}
      <RoleDetailsModal
        isOpen={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        roleId={selectedRoleId}
        onEdit={(targetRole) => handleOpenEdit(targetRole)}
        onDuplicate={(targetRole) => handleOpenDuplicate(targetRole)}
      />
    </div>
  );
}
