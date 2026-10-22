import React, { useState, useEffect } from 'react';
import { Database, Server, RefreshCw, CheckCircle, AlertTriangle, ShieldCheck } from 'lucide-react';
import { healthApi } from '../api/health.js';
import { LoadingState } from '../components/common/Feedback.jsx';

export default function SettingsPage() {
  const [healthData, setHealthData] = useState(null);
  const [dbHealthData, setDbHealthData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchHealth = async () => {
    try {
      setRefreshing(true);
      const [health, db] = await Promise.all([
        healthApi.getHealth().catch((err) => ({ error: err.message, status: 'error' })),
        healthApi.getDbHealth().catch((err) => ({ error: err.message, database: 'disconnected' })),
      ]);
      setHealthData(health);
      setDbHealthData(db);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  if (loading) {
    return <LoadingState message="Checking system & database diagnostics..." />;
  }

  const isDbConnected = dbHealthData?.database === 'connected';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">System Settings & Health</h1>
          <p className="page-subtitle">
            Diagnostics, database connectivity verification, and deployment configurations.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={fetchHealth}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? 'loading-spinner' : ''} />
          <span>Run Health Check</span>
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        {/* Backend API Health Card */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
            <div
              style={{
                padding: '0.5rem',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                borderRadius: '8px',
              }}
            >
              <Server size={22} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Node.js API Server</h3>
              <p style={{ fontSize: '0.75rem', color: '#64748b' }}>Endpoint: /api/health</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <span style={{ color: '#64748b' }}>API Status:</span>
              <span style={{ fontWeight: 600, color: '#16a34a' }}>
                {healthData?.api === 'ok' ? 'Online & Healthy' : 'Degraded'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <span style={{ color: '#64748b' }}>Environment:</span>
              <span style={{ fontWeight: 600 }}>{healthData?.environment || 'development'}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <span style={{ color: '#64748b' }}>Uptime:</span>
              <span style={{ fontWeight: 600 }}>
                {healthData?.uptime ? `${Math.floor(healthData.uptime)} seconds` : '—'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Timestamp:</span>
              <span style={{ fontWeight: 500, fontSize: '0.78rem' }}>
                {healthData?.timestamp ? new Date(healthData.timestamp).toLocaleString() : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Database Connectivity Card */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
            <div
              style={{
                padding: '0.5rem',
                backgroundColor: isDbConnected ? '#ecfdf5' : '#fef2f2',
                color: isDbConnected ? '#059669' : '#dc2626',
                borderRadius: '8px',
              }}
            >
              <Database size={22} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>MongoDB Database</h3>
              <p style={{ fontSize: '0.75rem', color: '#64748b' }}>Endpoint: /api/health/db</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <span style={{ color: '#64748b' }}>Connection Status:</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {isDbConnected ? (
                  <>
                    <CheckCircle size={14} color="#16a34a" />
                    <span style={{ fontWeight: 700, color: '#16a34a' }}>Connected</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={14} color="#dc2626" />
                    <span style={{ fontWeight: 700, color: '#dc2626' }}>Disconnected</span>
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <span style={{ color: '#64748b' }}>Engine:</span>
              <span style={{ fontWeight: 600 }}>MongoDB Atlas / Community</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Credential Security:</span>
              <span style={{ fontWeight: 600, color: '#2563eb' }}>Masked & Sanitized</span>
            </div>
          </div>
        </div>
      </div>

      {/* Security & Configuration Architecture */}
      <div className="card" style={{ marginTop: '1.5rem' }}>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <ShieldCheck size={20} color="#2563eb" /> Security & Connectivity Architecture
        </h3>

        <div style={{ fontSize: '0.85rem', color: '#475569', lineHeight: 1.6 }}>
          <p style={{ marginBottom: '0.75rem' }}>
            FIDS Accounting ERP is strictly integrated with a real MongoDB backend. All company documents, branch relationships, user permissions, and transaction records persist directly in the configured MongoDB cluster.
          </p>

          <ul style={{ paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <li>
              <strong>MongoDB Atlas URI:</strong> Configured securely via <code>MONGODB_URI</code> in <code>server/.env</code>.
            </li>
            <li>
              <strong>Authentication:</strong> Cryptographic password hashing (bcrypt) with HTTP-only cookies and JWT headers.
            </li>
            <li>
              <strong>Server-Enforced Access Control:</strong> Requests are authorized at the router level by evaluating user role permissions and authorized company IDs.
            </li>
            <li>
              <strong>Data Isolation:</strong> Non-super-admin users are strictly quarantined to their assigned companies.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
