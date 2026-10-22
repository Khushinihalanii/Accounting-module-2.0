import React from 'react';
import { Building, Calendar } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';

export default function Topbar() {
  const { companies, selectedCompany, setSelectedCompany } = useCompany();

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
        {/* Clean topbar without MongoDB status badge */}
      </div>
    </header>
  );
}
