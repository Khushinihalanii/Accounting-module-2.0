import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Search, Edit2, Power, KeyRound } from 'lucide-react';
import { usersApi } from '../api/users.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import { useSystemSettings } from '../context/SystemSettingsContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import UserFormModal from './UserFormModal.jsx';

export default function UsersPage() {
  const { user: currentUser, isSuperAdmin, hasPermission } = useAuth();
  const { selectedCompany } = useCompany();
  const { settings } = useSystemSettings();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [companyScope, setCompanyScope] = useState('selected'); // 'selected' | 'all' (Super Admin only)

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetSaving, setResetSaving] = useState(false);

  const canCreateUsers =
    isSuperAdmin ||
    (hasPermission('users.create') && settings?.security?.allowCompanyAdminCreateUsers !== false);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (!isSuperAdmin && selectedCompany?._id) {
        params.companyId = selectedCompany._id;
      } else if (isSuperAdmin && companyScope === 'selected' && selectedCompany?._id) {
        params.companyId = selectedCompany._id;
      } else if (isSuperAdmin && companyScope === 'all') {
        params.companyId = 'all';
      }

      const res = await usersApi.list(params);
      setUsers(res.users || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch users.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, isSuperAdmin, companyScope, selectedCompany?._id]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleOpenCreate = () => {
    setEditingUser(null);
    setModalOpen(true);
  };

  const handleOpenEdit = async (targetUser) => {
    try {
      const res = await usersApi.getById(targetUser._id);
      setEditingUser(res.user || targetUser);
    } catch {
      setEditingUser(targetUser);
    }
    setModalOpen(true);
  };

  const handleToggleStatus = async (targetUser) => {
    const nextStatus = targetUser.status === 'active' ? 'disabled' : 'active';
    const actionText = nextStatus === 'disabled' ? 'disable' : 'activate';

    if (!window.confirm(`Are you sure you want to ${actionText} the user account for ${targetUser.name}?`)) {
      return;
    }

    try {
      await usersApi.updateStatus(targetUser._id, nextStatus);
      await fetchUsers();
    } catch (err) {
      alert(`Error updating user status: ${err.message}`);
    }
  };

  const handleConfirmResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetSaving(true);
    setError(null);
    try {
      const res = await usersApi.resetPassword(resetTarget._id, newPassword);
      setSuccessMessage(res.message || `Password reset for ${resetTarget.name}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setResetSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="page-subtitle">
            {isSuperAdmin
              ? 'Administer global & company-isolated user accounts, role assignments, and branch access.'
              : `Manage users isolated within ${selectedCompany?.name || 'your assigned company'}.`}
          </p>
        </div>

        {canCreateUsers && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create User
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
            marginBottom: '1rem',
            display: 'flex',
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

      {/* Filter bar */}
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
            placeholder="Search users by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        {isSuperAdmin && (
          <select
            className="form-select"
            style={{ width: '210px' }}
            value={companyScope}
            onChange={(e) => setCompanyScope(e.target.value)}
            aria-label="User Company Directory Filter"
          >
            <option value="selected">
              Company: {selectedCompany?.name || 'Active Company'}
            </option>
            <option value="all">All Companies & Global Users</option>
          </select>
        )}

        <select
          className="form-select"
          style={{ width: '160px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="disabled">Disabled Only</option>
        </select>
      </div>

      {loading ? (
        <LoadingState message="Loading users..." />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No Users Found"
          description="Create accounts to collaborate with team members across authorized companies."
          action={
            hasPermission('users.create') && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create First User
              </button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>User Name</th>
                <th>Employee Code</th>
                <th>Department</th>
                <th>Assigned Roles</th>
                <th>Company & Branch</th>
                <th>Account Status</th>
                <th>Last Updated</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSuperAdminUser = (u.roles || []).some((r) => r.key === 'super_admin');
                const isSelf = currentUser?._id === u._id;
                const lastUpdated = u.updatedAt || u.lastLoginAt;

                return (
                  <tr key={u._id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <div className="user-avatar" style={{ width: '28px', height: '28px', fontSize: '0.75rem' }}>
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{u.name}</span>
                          {isSelf && (
                            <span style={{ marginLeft: '0.4rem', fontSize: '0.7rem', color: '#2563eb', fontWeight: 700 }}>
                              (You)
                            </span>
                          )}
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email}</div>
                        </div>
                      </div>
                    </td>

                    <td>
                      {u.employeeCode ? (
                        <code style={{ fontSize: '0.75rem', backgroundColor: '#f1f5f9', padding: '0.12rem 0.4rem', borderRadius: '4px' }}>
                          {u.employeeCode}
                        </code>
                      ) : (
                        <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>—</span>
                      )}
                    </td>

                    <td style={{ fontSize: '0.8rem', color: u.department ? '#334155' : '#94a3b8' }}>
                      {u.department || '—'}
                    </td>

                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {(u.roles || []).length === 0 ? (
                          <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>No Role Assigned</span>
                        ) : (
                          (u.roles || []).map((r) => (
                            <span
                              key={r._id}
                              style={{
                                backgroundColor: r.key === 'super_admin' ? '#eff6ff' : '#f1f5f9',
                                color: r.key === 'super_admin' ? '#1d4ed8' : '#475569',
                                border: `1px solid ${r.key === 'super_admin' ? '#bfdbfe' : '#e2e8f0'}`,
                                padding: '0.15rem 0.45rem',
                                borderRadius: '4px',
                                fontSize: '0.725rem',
                                fontWeight: 600,
                              }}
                            >
                              {r.name}
                            </span>
                          ))
                        )}
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 600 }}>
                          {isSuperAdminUser
                            ? 'All Companies'
                            : (u.assignedCompanies || []).length > 0
                            ? u.assignedCompanies.map((c) => c.name).join(', ')
                            : 'None'}
                        </div>
                        {isSuperAdminUser || u.allBranchesAccess ? (
                          <span style={{ fontSize: '0.7rem', color: '#4338ca', fontWeight: 600, background: '#e0e7ff', padding: '0.1rem 0.4rem', borderRadius: '4px', alignSelf: 'flex-start' }}>
                            All Branches
                          </span>
                        ) : (u.assignedBranches || []).length > 0 ? (
                          <div style={{ display: 'flex', gap: '0.22rem', flexWrap: 'wrap' }}>
                            {u.assignedBranches.map((b) => (
                              <span
                                key={b._id}
                                style={{
                                  fontSize: '0.68rem',
                                  color: '#065f46',
                                  fontWeight: 600,
                                  background: '#d1fae5',
                                  padding: '0.1rem 0.38rem',
                                  borderRadius: '4px',
                                }}
                                title={b.name}
                              >
                                {b.code || b.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 500 }}>
                            No Branches
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <Badge status={u.status} />
                    </td>

                    <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                      {lastUpdated
                        ? new Date(lastUpdated).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                        {hasPermission('users.update') && (!isSuperAdminUser || isSuperAdmin) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.35rem 0.55rem' }}
                              title="Edit User"
                              onClick={() => handleOpenEdit(u)}
                            >
                              <Edit2 size={14} />
                            </button>

                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.35rem 0.55rem', color: '#2563eb' }}
                              title="Reset Password"
                              onClick={() => {
                                setResetTarget(u);
                                setNewPassword('');
                              }}
                            >
                              <KeyRound size={14} />
                            </button>
                          </>
                        )}

                        {hasPermission('users.disable') && !isSelf && (!isSuperAdminUser || isSuperAdmin) && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.55rem',
                              color: u.status === 'active' ? '#dc2626' : '#16a34a',
                            }}
                            title={u.status === 'active' ? 'Disable Account' : 'Activate Account'}
                            onClick={() => handleToggleStatus(u)}
                          >
                            <Power size={14} />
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

      {/* User Edit / Create Modal */}
      <UserFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        user={editingUser}
        onSuccess={fetchUsers}
      />

      {/* Reset Password Dialog */}
      {resetTarget && (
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
          }}
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleConfirmResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="card"
            style={{ width: '100%', maxWidth: '420px', padding: '1.5rem' }}
          >
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700 }}>
              Reset Password — {resetTarget.name}
            </h3>
            <p style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '1rem' }}>
              Enter a new password (minimum {settings?.security?.enforcePasswordMinLength || 8} characters) for {resetTarget.email}.
            </p>
            <input
              type="password"
              className="form-input"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={settings?.security?.enforcePasswordMinLength || 8}
              required
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1.25rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setResetTarget(null)}
                disabled={resetSaving}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={resetSaving}>
                {resetSaving ? 'Resetting...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
