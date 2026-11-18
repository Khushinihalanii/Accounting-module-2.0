import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Search, Edit2, ShieldAlert, Power } from 'lucide-react';
import { usersApi } from '../api/users.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import UserFormModal from './UserFormModal.jsx';

export default function UsersPage() {
  const { user: currentUser, isSuperAdmin, hasPermission } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;

      const res = await usersApi.list(params);
      setUsers(res.users || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch users.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="page-subtitle">
            Administer user access, roles, and explicit company permissions.
          </p>
        </div>

        {hasPermission('users.create') && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create User
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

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
                <th>User Details</th>
                <th>Assigned Roles</th>
                <th>Company Access</th>
                <th>Branch Access</th>
                <th>Last Login</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSuperAdminUser = (u.roles || []).some((r) => r.key === 'super_admin');
                const isSelf = currentUser?._id === u._id;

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
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {(u.roles || []).map((r) => (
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
                        ))}
                      </div>
                    </td>

                    <td>
                      {isSuperAdminUser ? (
                        <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 600 }}>
                          All Companies (Super Admin)
                        </span>
                      ) : (u.assignedCompanies || []).length > 0 ? (
                        <span style={{ fontSize: '0.85rem' }}>
                          {u.assignedCompanies.map((c) => c.name).join(', ')}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>None Assigned</span>
                      )}
                    </td>

                    <td>
                      {isSuperAdminUser || u.allBranchesAccess ? (
                        <span style={{ fontSize: '0.78rem', color: '#4338ca', fontWeight: 600, background: '#e0e7ff', padding: '0.15rem 0.45rem', borderRadius: '4px' }}>
                          All Branches
                        </span>
                      ) : (u.assignedBranches || []).length > 0 ? (
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {u.assignedBranches.map((b) => (
                            <span
                              key={b._id}
                              style={{
                                fontSize: '0.72rem',
                                color: '#065f46',
                                fontWeight: 600,
                                background: '#d1fae5',
                                padding: '0.12rem 0.4rem',
                                borderRadius: '4px',
                              }}
                              title={b.name}
                            >
                              {b.code || b.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 500 }}>
                          No Branches
                        </span>
                      )}
                    </td>

                    <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : 'Never'}
                    </td>

                    <td>
                      <Badge status={u.status} />
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                        {hasPermission('users.update') && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.55rem' }}
                            title="Edit User"
                            onClick={() => handleOpenEdit(u)}
                          >
                            <Edit2 size={14} />
                          </button>
                        )}

                        {hasPermission('users.disable') && !isSelf && (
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
    </div>
  );
}
