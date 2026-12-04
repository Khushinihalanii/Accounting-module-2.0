import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import {
  ShieldCheck,
  Key,
  Users,
  Copy,
  Edit2,
  Lock,
  History,
  ShieldAlert,
  GitBranch,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { LoadingState } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const RISK_BADGE = {
  HIGH: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  MEDIUM: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  LOW: { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' },
};

export default function RoleDetailsModal({
  isOpen,
  onClose,
  roleId,
  initialTab = 'permissions',
  onEdit,
  onDuplicate,
}) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const [role, setRole] = useState(null);
  const [assignedUsers, setAssignedUsers] = useState([]);
  const [moduleTree, setModuleTree] = useState([]);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    setActiveTab(initialTab || 'permissions');
  }, [initialTab, roleId, isOpen]);

  useEffect(() => {
    if (isOpen && roleId) {
      setLoading(true);
      setError(null);
      Promise.all([
        rolesApi.get(roleId),
        rolesApi.getPermissionsRegistry().catch(() => ({ moduleTree: [] })),
        rolesApi.getHistory(roleId).catch(() => ({ history: [] })),
      ])
        .then(([roleRes, regRes, histRes]) => {
          setRole(roleRes.role);
          setAssignedUsers(roleRes.assignedUsers || []);
          setModuleTree(regRes?.moduleTree || []);
          setHistoryLogs(histRes?.history || []);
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
      setHistoryLogs([]);
    }
  }, [isOpen, roleId]);

  if (!isOpen) return null;

  const permissions = role?.permissions || [];
  const permSet = new Set(permissions);
  const canEditThisRole =
    role &&
    hasPermission('roles.update') &&
    (!role.isSystem || (isSuperAdmin && role.key !== 'super_admin'));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={role ? `Role Profile — ${role.name}` : 'Role Details'}
      maxWidth="880px"
    >
      <div className="modal-body" style={{ maxHeight: '80vh', overflowY: 'auto' }}>
        {loading ? (
          <LoadingState message="Loading role profile, permissions, and audit history..." />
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
                marginBottom: '1.15rem',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                  <ShieldCheck size={22} color="#2563eb" />
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>{role.name}</h3>
                  {role.code && (
                    <code style={{ fontSize: '0.72rem', backgroundColor: '#e2e8f0', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                      {role.code}
                    </code>
                  )}
                  <Badge status={role.status || 'active'} />
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                  {role.description || 'No description provided for this role.'}
                </p>
                <div style={{ marginTop: '0.5rem', display: 'flex', gap: '1rem', fontSize: '0.75rem', color: '#64748b', flexWrap: 'wrap' }}>
                  <span>
                    <strong>Key:</strong> <code>{role.key}</code>
                  </span>
                  {role.department && (
                    <span>
                      <strong>Department:</strong> {role.department}
                    </span>
                  )}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <GitBranch size={12} /> <strong>Data Scope:</strong>{' '}
                    {(role.dataAccessScope?.type || 'own_branch').replace(/_/g, ' ')}
                  </span>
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
                  title="Clone as new custom role"
                >
                  <Copy size={14} /> Clone
                </button>
                {canEditThisRole && onEdit && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onEdit(role);
                    }}
                    title="Edit role permissions"
                  >
                    <Edit2 size={14} /> Edit Permissions
                  </button>
                )}
              </div>
            </div>

            {/* Tab navigation */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '1.1rem', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                style={{
                  padding: '0.55rem 1rem',
                  fontSize: '0.84rem',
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
                  fontSize: '0.84rem',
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
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                style={{
                  padding: '0.55rem 1rem',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  border: 'none',
                  borderBottom: activeTab === 'history' ? '2px solid #2563eb' : '2px solid transparent',
                  color: activeTab === 'history' ? '#2563eb' : '#64748b',
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <History size={15} /> Permission History ({historyLogs.length})
              </button>
            </div>

            {/* Tab 1: 4-Level Hierarchical Permissions */}
            {activeTab === 'permissions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {moduleTree.map((mod) => {
                  const grantedSubmodules = (mod.submodules || [])
                    .map((sub) => {
                      const matchedOps = [];
                      (sub.features || []).forEach((feat) => {
                        (feat.operations || []).forEach((o) => {
                          if (permSet.has('*') || permSet.has(o.permissionKey)) {
                            matchedOps.push({ ...o, featureName: feat.name });
                          }
                        });
                      });
                      return matchedOps.length > 0 ? { ...sub, matchedOps } : null;
                    })
                    .filter(Boolean);

                  if (grantedSubmodules.length === 0) return null;

                  return (
                    <div
                      key={mod.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <div style={{ padding: '0.65rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>
                        {mod.name}
                      </div>
                      <div style={{ padding: '0.7rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                        {grantedSubmodules.map((sub) => (
                          <div key={sub.id}>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                              ↳ {sub.name}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingLeft: '1rem' }}>
                              {(sub.features || [])
                                .map((feat) => {
                                  const ops = (feat.operations || []).filter(
                                    (o) => permSet.has('*') || permSet.has(o.permissionKey)
                                  );
                                  if (ops.length === 0) return null;
                                  return (
                                    <div key={feat.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }}>
                                      <span style={{ fontSize: '0.73rem', fontWeight: 600, color: '#475569', minWidth: '170px' }}>
                                        {feat.name}:
                                      </span>
                                      {ops.map((op) => (
                                        <span
                                          key={`${feat.id}-${op.permissionKey}`}
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.25rem',
                                            padding: '0.15rem 0.5rem',
                                            backgroundColor: '#eff6ff',
                                            border: '1px solid #bfdbfe',
                                            borderRadius: '4px',
                                            fontSize: '0.71rem',
                                            fontWeight: 600,
                                            color: '#1e40af',
                                          }}
                                          title={`${op.permissionKey}`}
                                        >
                                          {op.label}
                                        </span>
                                      ))}
                                    </div>
                                  );
                                })
                                .filter(Boolean)}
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

            {/* Tab 3: Permission Audit History */}
            {activeTab === 'history' && (
              <div>
                {historyLogs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8', backgroundColor: '#f8fafc', borderRadius: '6px' }}>
                    No permission audit events recorded yet for this role.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {historyLogs.map((log) => {
                      const added = log.newValues?.addedPermissions || (log.action === 'PERMISSION_GRANTED' ? log.details?.permissions : null);
                      const removed = log.oldValues?.revokedPermissions || (log.action === 'PERMISSION_REVOKED' ? log.details?.permissions : null);
                      const prevStatus = log.oldValues?.status;
                      const nextStatus = log.newValues?.status;
                      const prevScope = log.oldValues?.dataAccessScope?.type;
                      const nextScope = log.newValues?.dataAccessScope?.type;
                      return (
                        <div
                          key={log._id}
                          style={{
                            padding: '0.75rem 0.95rem',
                            border: '1px solid #e2e8f0',
                            borderRadius: '6px',
                            backgroundColor: '#ffffff',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '2px 7px', borderRadius: '4px' }}>
                              {log.action.replace(/_/g, ' ')}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                              {new Date(log.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#334155' }}>
                            Performed by <strong>{log.performedBy?.name || 'System'}</strong>
                            {log.performedBy?.email ? ` (${log.performedBy.email})` : ''}
                            {log.reason && (
                              <span style={{ color: '#475569' }}> — Note: &ldquo;{log.reason}&rdquo;</span>
                            )}
                          </div>
                          {Array.isArray(added) && added.length > 0 && (
                            <div style={{ marginTop: 6, fontSize: '0.74rem', color: '#15803d' }}>
                              <strong>Added Permissions:</strong> {added.join(', ')}
                            </div>
                          )}
                          {Array.isArray(removed) && removed.length > 0 && (
                            <div style={{ marginTop: 4, fontSize: '0.74rem', color: '#b91c1c' }}>
                              <strong>Removed Permissions:</strong> {removed.join(', ')}
                            </div>
                          )}
                          {(prevStatus || nextStatus) && prevStatus !== nextStatus && (
                            <div style={{ marginTop: 4, fontSize: '0.74rem', color: '#475569' }}>
                              <strong>Status:</strong> {prevStatus} → {nextStatus}
                            </div>
                          )}
                          {(prevScope || nextScope) && prevScope !== nextScope && (
                            <div style={{ marginTop: 4, fontSize: '0.74rem', color: '#475569' }}>
                              <strong>Data Scope:</strong> {prevScope?.replace(/_/g, ' ')} → {nextScope?.replace(/_/g, ' ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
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
