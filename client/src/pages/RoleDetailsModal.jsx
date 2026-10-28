import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import { ShieldCheck, Shield, Key, Users, Calendar, UserCheck, Copy, Edit2, Lock } from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { PERMISSION_MODULES } from '../data/permissionRegistry.js';
import { LoadingState } from '../components/common/Feedback.jsx';

export default function RoleDetailsModal({ isOpen, onClose, roleId, onEdit, onDuplicate }) {
  const [role, setRole] = useState(null);
  const [assignedUsers, setAssignedUsers] = useState([]);
  const [dynamicModules, setDynamicModules] = useState(PERMISSION_MODULES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('permissions'); // 'permissions' | 'users'

  useEffect(() => {
    if (isOpen && roleId) {
      setLoading(true);
      setError(null);
      Promise.all([
        rolesApi.get(roleId),
        rolesApi.getPermissionsRegistry().catch(() => ({ modules: [] })),
      ])
        .then(([roleRes, regRes]) => {
          setRole(roleRes.role);
          setAssignedUsers(roleRes.assignedUsers || []);

          if (regRes && Array.isArray(regRes.modules) && regRes.modules.length > 0) {
            const mapped = regRes.modules.map((m) => ({
              id: m.id,
              name: m.name,
              description: m.description,
              managePermission: m.managePermission || `${m.id}.manage`,
              permissions: m.actions.map((act) => ({
                id: act.permissionKey,
                name: act.name,
                action: act.key.charAt(0).toUpperCase() + act.key.slice(1),
                description: act.description,
              })),
            }));
            setDynamicModules(mapped);
          }
        })
        .catch((err) => {
          setError(err.message || 'Failed to load role details.');
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setRole(null);
      setAssignedUsers([]);
    }
  }, [isOpen, roleId]);

  if (!isOpen) return null;

  const permissions = role?.permissions || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={role ? `Role Details — ${role.name}` : 'Role Details'}
      maxWidth="780px"
    >
      <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
        {loading ? (
          <LoadingState message="Loading role profile and user assignments..." />
        ) : error ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: '#fef2f2',
              color: '#991b1b',
              borderRadius: '6px',
              border: '1px solid #fecaca',
              fontSize: '0.875rem',
            }}
          >
            {error}
          </div>
        ) : role ? (
          <div>
            {/* Header Profile Summary */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                  <ShieldCheck size={22} color={role.isSystem ? '#2563eb' : '#7c3aed'} />
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>{role.name}</h3>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.55rem',
                      borderRadius: '4px',
                      backgroundColor: role.isSystem ? '#eff6ff' : '#f5f3ff',
                      color: role.isSystem ? '#1d4ed8' : '#6d28d9',
                      border: `1px solid ${role.isSystem ? '#bfdbfe' : '#ddd6fe'}`,
                    }}
                  >
                    {role.isSystem ? 'SYSTEM ROLE' : 'CUSTOM ROLE'}
                  </span>
                  <Badge status={role.status || 'active'} />
                </div>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  {role.description || 'No description provided for this role.'}
                </p>
                <div style={{ marginTop: '0.5rem', display: 'flex', gap: '1rem', fontSize: '0.75rem', color: '#94a3b8' }}>
                  <span>
                    <strong>Key:</strong> <code>{role.key}</code>
                  </span>
                  {role.createdAt && (
                    <span>
                      <strong>Created:</strong> {new Date(role.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  )}
                  {role.createdBy?.name && (
                    <span>
                      <strong>By:</strong> {role.createdBy.name}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                  onClick={() => {
                    onClose();
                    if (onDuplicate) onDuplicate(role);
                  }}
                  title="Duplicate as new custom role"
                >
                  <Copy size={14} /> Duplicate
                </button>
                {!role.isSystem && onEdit && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onEdit(role);
                    }}
                    title="Edit custom role"
                  >
                    <Edit2 size={14} /> Edit Role
                  </button>
                )}
              </div>
            </div>

            {/* Tab navigation */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '1.25rem', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                style={{
                  padding: '0.55rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  border: 'none',
                  borderBottom: activeTab === 'permissions' ? '2px solid #2563eb' : '2px solid transparent',
                  color: activeTab === 'permissions' ? '#2563eb' : '#64748b',
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Key size={15} /> Granted Permissions ({permissions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                style={{
                  padding: '0.55rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  border: 'none',
                  borderBottom: activeTab === 'users' ? '2px solid #2563eb' : '2px solid transparent',
                  color: activeTab === 'users' ? '#2563eb' : '#64748b',
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Users size={15} /> Assigned Users ({assignedUsers.length})
              </button>
            </div>

            {/* Tab 1: Permissions Breakdown */}
            {activeTab === 'permissions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {dynamicModules.map((module) => {
                  const hasManage = permissions.includes(module.managePermission || `${module.id}.manage`);
                  const grantedInModule = module.permissions.filter((p) => hasManage || permissions.includes(p.id));
                  if (!hasManage && grantedInModule.length === 0) return null;

                  return (
                    <div
                      key={module.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '0.85rem 1rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '0.65rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#1e293b' }}>
                            {module.name}
                          </span>
                          {hasManage ? (
                            <span
                              style={{
                                fontSize: '0.7rem',
                                padding: '0.12rem 0.45rem',
                                borderRadius: '4px',
                                backgroundColor: '#dcfce7',
                                color: '#15803d',
                                fontWeight: 700,
                              }}
                            >
                              ✓ Full Manage Access
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              ({grantedInModule.length} of {module.permissions.length} granted)
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.4rem' }}>
                        {grantedInModule.map((p) => (
                          <div
                            key={p.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              padding: '0.35rem 0.55rem',
                              backgroundColor: '#f1f5f9',
                              border: '1px solid #e2e8f0',
                              borderRadius: '4px',
                              fontSize: '0.78rem',
                            }}
                          >
                            <Lock size={12} color="#2563eb" />
                            <div>
                              <div style={{ fontWeight: 600, color: '#334155' }}>{p.name}</div>
                              <code style={{ fontSize: '0.7rem', color: '#64748b' }}>{p.id}</code>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab 2: Assigned Users */}
            {activeTab === 'users' && (
              <div>
                {assignedUsers.length === 0 ? (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '2.5rem 1rem',
                      color: '#94a3b8',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px dashed #cbd5e1',
                    }}
                  >
                    <Users size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: '0.875rem' }}>No users are currently assigned to this role.</p>
                  </div>
                ) : (
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Status</th>
                          <th>Company Access</th>
                          <th>Last Login</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignedUsers.map((u) => (
                          <tr key={u._id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <div className="user-avatar" style={{ width: '26px', height: '26px', fontSize: '0.75rem' }}>
                                  {u.name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{u.name}</div>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <Badge status={u.status} />
                            </td>
                            <td style={{ fontSize: '0.8rem' }}>
                              {(u.assignedCompanies || []).length > 0
                                ? u.assignedCompanies.map((c) => c.name).join(', ')
                                : 'All Companies / Super'}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString('en-IN') : 'Never'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
