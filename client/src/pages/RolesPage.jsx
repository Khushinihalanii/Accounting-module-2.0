import React, { useState, useEffect } from 'react';
import { ShieldCheck, Key, Lock, Shield } from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { LoadingState, ErrorBanner } from '../components/common/Feedback.jsx';

export default function RolesPage() {
  const [roles, setRoles] = useState([]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadRoles() {
      try {
        setLoading(true);
        const res = await rolesApi.list();
        setRoles(res.roles || []);
        setAvailablePermissions(res.availablePermissions || []);
      } catch (err) {
        setError(err.message || 'Failed to load roles and permissions.');
      } finally {
        setLoading(false);
      }
    }
    loadRoles();
  }, []);

  if (loading) {
    return <LoadingState message="Loading roles and permissions..." />;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Role & Permission Management</h1>
          <p className="page-subtitle">
            System security profiles and access control policies for accounting modules.
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
        {roles.map((role) => (
          <div key={role._id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={20} color="#2563eb" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>{role.name}</h3>
              </div>
              {role.isSystem && (
                <span
                  style={{
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                  }}
                >
                  SYSTEM ROLE
                </span>
              )}
            </div>

            <p style={{ fontSize: '0.825rem', color: '#64748b', marginBottom: '1rem', minHeight: '38px' }}>
              {role.description || 'Standard role configuration'}
            </p>

            <div style={{ flex: 1, borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
              <h4 style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                Granted Permissions ({role.permissions?.length || 0})
              </h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {(role.permissions || []).map((perm) => (
                  <span
                    key={perm}
                    style={{
                      backgroundColor: '#f1f5f9',
                      color: '#334155',
                      padding: '0.15rem 0.45rem',
                      borderRadius: '4px',
                      fontSize: '0.725rem',
                      fontFamily: 'monospace',
                    }}
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Permission Catalog Reference */}
      <div className="card" style={{ marginTop: '2rem' }}>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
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
    </div>
  );
}
