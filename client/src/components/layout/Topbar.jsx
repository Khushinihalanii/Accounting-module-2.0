import React from 'react';
import { Building, Calendar, GitBranch, Layers, AlertCircle, Menu, X } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';

export default function Topbar({ mobileSidebarOpen = false, onToggleMobileSidebar }) {
  const { companies, selectedCompany, setSelectedCompany } = useCompany();
  const {
    authorizedBranches,
    selectedBranch,
    setSelectedBranch,
    canAccessAllBranches,
    isConsolidated,
    hasNoAssignedBranches,
    hasBranchesInCompany,
    loadingBranches,
  } = useBranch();

  const fyDisplay = selectedCompany?.financialYearFrom
    ? `FY ${new Date(selectedCompany.financialYearFrom).getFullYear()}-${(
        new Date(selectedCompany.financialYearFrom).getFullYear() + 1
      )
        .toString()
        .slice(-2)}`
    : null;

  return (
    <header className="topbar">
      <div className="topbar-left">
        {typeof onToggleMobileSidebar === 'function' && (
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onToggleMobileSidebar}
            aria-label={mobileSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileSidebarOpen}
          >
            {mobileSidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        )}

        {/* Company Selector */}
        <div className="company-selector-box" title={selectedCompany?.name || 'Selected Company'}>
          <Building size={15} className="topbar-icon" aria-hidden="true" />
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
            <span className="topbar-empty-label">No Companies Assigned</span>
          )}
        </div>

        {/* Branch Selector */}
        {selectedCompany && (
          <div
            className={`branch-selector-box ${hasNoAssignedBranches ? 'branch-selector-empty' : ''}`}
            title="Operational Branch Context"
          >
            <GitBranch
              size={15}
              className={hasNoAssignedBranches ? 'topbar-icon-danger' : 'topbar-icon'}
              aria-hidden="true"
            />
            {loadingBranches ? (
              <span className="topbar-empty-label">Loading Branches...</span>
            ) : hasNoAssignedBranches ? (
              <span
                className="topbar-error-label"
                title={
                  hasBranchesInCompany
                    ? 'Branches exist under this company, but none are assigned to your user profile. Ask an Administrator to assign a branch in User Management.'
                    : 'No branches have been created for this company yet.'
                }
              >
                {hasBranchesInCompany ? 'No Branch Assigned' : 'No Branches Configured'}
              </span>
            ) : (
              <select
                className="branch-select"
                value={selectedBranch?._id || (isConsolidated ? 'all' : '')}
                onChange={(e) => setSelectedBranch(e.target.value)}
                aria-label="Select Branch"
              >
                {canAccessAllBranches && (
                  <option value="all">
                    {authorizedBranches.length === 0
                      ? 'All Branches (No Branches Configured)'
                      : 'All Branches (Consolidated)'}
                  </option>
                )}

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
      </div>

      <div className="topbar-right">
        {/* Fiscal Year & Currency Badge */}
        {fyDisplay && (
          <div className="topbar-meta-pill" title="Active Financial Year & Base Currency">
            <Calendar size={14} aria-hidden="true" />
            <span>{fyDisplay}</span>
            <span className="topbar-meta-sep" aria-hidden="true">•</span>
            <span>{selectedCompany?.currencySymbol || '₹'} {selectedCompany?.currencyCode || 'INR'}</span>
          </div>
        )}

        {/* Active Branch Status Pill */}
        {selectedCompany && !loadingBranches && (
          isConsolidated ? (
            <div className="topbar-scope-pill is-consolidated" title="Consolidated Multi-Branch View">
              <Layers size={13} aria-hidden="true" />
              <span>Consolidated</span>
              <span className="topbar-scope-detail">(All Branches)</span>
            </div>
          ) : selectedBranch ? (
            <div className="topbar-scope-pill is-branch" title={`Active Branch: ${selectedBranch.name}`}>
              <GitBranch size={13} aria-hidden="true" />
              <span>Branch: {selectedBranch.code || selectedBranch.name}</span>
            </div>
          ) : hasNoAssignedBranches ? (
            <div className="topbar-scope-pill is-danger">
              <AlertCircle size={13} aria-hidden="true" />
              <span>{hasBranchesInCompany ? 'Unassigned User' : 'No Branches'}</span>
            </div>
          ) : (
            <div className="topbar-scope-pill is-warning">
              <AlertCircle size={13} aria-hidden="true" />
              <span>Select Branch</span>
            </div>
          )
        )}
      </div>
    </header>
  );
}
