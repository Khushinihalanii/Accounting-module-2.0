import React from 'react';
import { Building, Calendar, GitBranch, Layers, AlertCircle } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';

export default function Topbar() {
  const { companies, selectedCompany, setSelectedCompany } = useCompany();
  const {
    authorizedBranches,
    selectedBranch,
    setSelectedBranch,
    canAccessAllBranches,
    isConsolidated,
    hasNoAssignedBranches,
    loadingBranches,
  } = useBranch();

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
        {/* Company Selector */}
        <div className="company-selector-box" title="Selected Company">
          <Building size={16} color="#64748b" />
          {companies.length > 0 ? (
            <select
              className="company-select"
              value={selectedCompany?._id || ''}
              onChange={(e) => setSelectedCompany(e.target.value)}
              aria-label="Select Company"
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

        {/* Branch Selector */}
        {selectedCompany && (
          <div
            className={`branch-selector-box ${hasNoAssignedBranches ? 'branch-selector-empty' : ''}`}
            title="Operational Branch Context"
          >
            <GitBranch size={16} color={hasNoAssignedBranches ? '#ef4444' : '#64748b'} />
            {loadingBranches ? (
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Loading Branches...</span>
            ) : hasNoAssignedBranches ? (
              <span style={{ fontSize: '0.82rem', color: '#b91c1c', fontWeight: 600 }}>
                No Branch Assigned
              </span>
            ) : (
              <select
                className="branch-select"
                value={selectedBranch?._id || (isConsolidated ? 'all' : '')}
                onChange={(e) => setSelectedBranch(e.target.value)}
                aria-label="Select Branch"
              >
                {/* Consolidated View: ONLY available for authorized administrators */}
                {canAccessAllBranches && (
                  <option value="all">All Branches (Consolidated)</option>
                )}

                {/* Prompt option when a branch user hasn't made a choice yet */}
                {!canAccessAllBranches && !selectedBranch && (
                  <option value="" disabled>
                    Select Assigned Branch...
                  </option>
                )}

                {authorizedBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code || 'BR'})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Fiscal Year & Currency Badge */}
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

        {/* Active Branch Status Pill */}
        {selectedCompany && !loadingBranches && (
          isConsolidated ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#4338ca',
                background: '#e0e7ff',
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
              }}
              title="Consolidated Multi-Branch View"
            >
              <Layers size={13} />
              <span>Consolidated (All Branches)</span>
            </div>
          ) : selectedBranch ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#047857',
                background: '#d1fae5',
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
              }}
              title={`Active Branch: ${selectedBranch.name}`}
            >
              <GitBranch size={13} />
              <span>Branch: {selectedBranch.code || selectedBranch.name}</span>
            </div>
          ) : hasNoAssignedBranches ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#b91c1c',
                background: '#fee2e2',
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
              }}
            >
              <AlertCircle size={13} />
              <span>Unassigned User</span>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#b45309',
                background: '#fef3c7',
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
              }}
            >
              <AlertCircle size={13} />
              <span>Please Select Branch</span>
            </div>
          )
        )}
      </div>

      <div className="topbar-right">
        {/* Clean topbar */}
      </div>
    </header>
  );
}
