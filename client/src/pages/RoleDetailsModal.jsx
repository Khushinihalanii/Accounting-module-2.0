import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import { ShieldCheck, Shield, Key, Users, Calendar, UserCheck, Copy, Edit2, Lock } from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { LoadingState } from '../components/common/Feedback.jsx';

const ACTION_BUCKET_META = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve / Reject' },
  { key: 'export_import_print', label: 'Import / Export / Print' },
];

export default function RoleDetailsModal({ isOpen, onClose, roleId, onEdit, onDuplicate }) {
  const [role, setRole] = useState(null);
  const [assignedUsers, setAssignedUsers] = useState([]);
  const [highLevelModules, setHighLevelModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('permissions'); // 'permissions' | 'users'

  useEffect(() => {
    if (isOpen && roleId) {
      setLoading(true);
      setError(null);
      Promise.all([
        rolesApi.get(roleId),
        rolesApi.getPermissionsRegistry().catch(() => ({ highLevelModules: [] })),
      ])
        .then(([roleRes, regRes]) => {
          setRole(roleRes.role);
          setAssignedUsers(roleRes.assignedUsers || []);
          setHighLevelModules(regRes?.highLevelModules || []);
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

            {/* Tab 1: High-Level ERP Module Permissions */}
            {activeTab === 'permissions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {highLevelModules.map((module) => {
                  const grantedBuckets = ACTION_BUCKET_META.filter((b) =>
                    (module.actionBuckets?.[b.key] || []).some(
                      (p) => permissions.includes('*') || permissions.includes(p)
                    )
                  );
                  if (grantedBuckets.length === 0) return null;

                  const totalAvailableBuckets = ACTION_BUCKET_META.filter(
                    (b) => (module.actionBuckets?.[b.key] || []).length > 0
                  ).length;
                  const isFull = grantedBuckets.length === totalAvailableBuckets;
                  const isReadOnly =
                    grantedBuckets.length === 1 && grantedBuckets[0].key === 'view';

                  return (
                    <div
                      key={module.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '0.85rem 1rem',
                        backgroundColor: '#ffffff',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#1e293b' }}>
                          {module.name}
                        </span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.12rem 0.48rem',
                            borderRadius: '9999px',
                            backgroundColor: isFull ? '#dcfce7' : isReadOnly ? '#e0f2fe' : '#fef3c7',
                            color: isFull ? '#15803d' : isReadOnly ? '#0369a1' : '#b45309',
                            fontWeight: 700,
                          }}
                        >
                          {isFull ? 'Full Access' : isReadOnly ? 'Read Only' : 'Custom Access'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                        {grantedBuckets.map((b) => (
                          <span
                            key={b.key}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '0.2rem 0.55rem',
                              backgroundColor: '#eff6ff',
                              border: '1px solid #bfdbfe',
                              borderRadius: '4px',
                              fontSize: '0.74rem',
                              fontWeight: 600,
                              color: '#1d4ed8',
                            }}
                          >
                            <Lock size={11} color="#2563eb" />
                            {b.label}
                          </span>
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
