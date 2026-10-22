import React, { useState, useEffect } from 'react';
import { Building, Database, Calendar } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { healthApi } from '../../api/health.js';

export default function Topbar() {
  const { companies, selectedCompany, setSelectedCompany } = useCompany();
  const [dbStatus, setDbStatus] = useState('checking');

  useEffect(() => {
    let mounted = true;
    const checkDb = async () => {
      try {
        const res = await healthApi.getDbHealth();
        if (mounted) {
          setDbStatus(res.database === 'connected' ? 'connected' : 'disconnected');
        }
      } catch (err) {
        if (mounted) setDbStatus('disconnected');
      }
    };

    checkDb();
    const interval = setInterval(checkDb, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const fyDisplay = selectedCompany?.financialYearFrom
    ? `FY: ${new Date(selectedCompany.financialYearFrom).getFullYear()}-${(
        new Date(selectedCompany.financialYearFrom).getFullYear() + 1
      )
        .toString()
        .slice(-2)}`
    : null;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="company-selector-box">
          <Building size={16} color="#64748b" />
          {companies.length > 0 ? (
            <select
              className="company-select"
              value={selectedCompany?._id || ''}
              onChange={(e) => setSelectedCompany(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} {c.status === 'archived' ? '(Archived)' : ''}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>No Companies Assigned</span>
          )}
        </div>

        {fyDisplay && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#475569',
              background: '#f1f5f9',
              padding: '0.35rem 0.65rem',
              borderRadius: '6px',
            }}
          >
            <Calendar size={14} />
            <span>{fyDisplay}</span>
            <span style={{ color: '#94a3b8' }}>•</span>
            <span>{selectedCompany?.currencySymbol || '₹'} {selectedCompany?.currencyCode || 'INR'}</span>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {/* Live Database Status Indicator */}
        <div
          title={dbStatus === 'connected' ? 'MongoDB Atlas / Local DB Connected' : 'Database Offline'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            fontSize: '0.75rem',
            fontWeight: 600,
            padding: '0.35rem 0.65rem',
            borderRadius: '9999px',
            backgroundColor: dbStatus === 'connected' ? '#ecfdf5' : '#fef2f2',
            color: dbStatus === 'connected' ? '#047857' : '#b91c1c',
            border: `1px solid ${dbStatus === 'connected' ? '#a7f3d0' : '#fecaca'}`,
          }}
        >
          <Database size={13} />
          <span>{dbStatus === 'connected' ? 'MongoDB Connected' : 'DB Disconnected'}</span>
        </div>
      </div>
    </header>
  );
}
