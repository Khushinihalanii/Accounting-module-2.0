import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { branchesApi } from '../api/branches.js';
import { useCompany } from './CompanyContext.jsx';
import { useAuth } from './AuthContext.jsx';

const BranchContext = createContext(null);

export function BranchProvider({ children }) {
  const { user, isSuperAdmin, isAuthenticated } = useAuth();
  const { selectedCompany } = useCompany();

  const [authorizedBranches, setAuthorizedBranches] = useState([]);
  const [selectedBranch, setSelectedBranchState] = useState(null);
  const [canAccessAllBranches, setCanAccessAllBranches] = useState(false);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [branchError, setBranchError] = useState('');

  const refreshBranches = useCallback(async () => {
    if (!isAuthenticated || !selectedCompany?._id) {
      setAuthorizedBranches([]);
      setSelectedBranchState(null);
      setCanAccessAllBranches(false);
      return;
    }

    try {
      setLoadingBranches(true);
      setBranchError('');

      const res = await branchesApi.listByCompany(selectedCompany._id);
      const branchList = res.branches || [];
      const hasAllAccess = Boolean(isSuperAdmin || res.canAccessAll || user?.allBranchesAccess);

      setAuthorizedBranches(branchList);
      setCanAccessAllBranches(hasAllAccess);

      const savedBranchId = localStorage.getItem('fids_active_branch_id');
      const defaultBranchId = user?.defaultBranch?._id || user?.defaultBranch;

      if (hasAllAccess) {
        // Admin user: Can choose Consolidated ('all' or null) or a specific branch
        if (savedBranchId && savedBranchId !== 'all') {
          const matched = branchList.find((b) => b._id === savedBranchId);
          if (matched) {
            setSelectedBranchState(matched);
            return;
          }
        }

        // Check if user has an explicit default branch configured
        if (defaultBranchId) {
          const defaultMatched = branchList.find((b) => b._id === defaultBranchId);
          if (defaultMatched && (!savedBranchId || savedBranchId === defaultBranchId)) {
            setSelectedBranchState(defaultMatched);
            localStorage.setItem('fids_active_branch_id', defaultMatched._id);
            return;
          }
        }

        // Default to Consolidated view for admins
        setSelectedBranchState(null);
        localStorage.setItem('fids_active_branch_id', 'all');
      } else {
        // Branch User: Must be authorized for their specific branches
        if (branchList.length === 0) {
          setSelectedBranchState(null);
          localStorage.removeItem('fids_active_branch_id');
          return;
        }

        // If saved branch belongs to authorized list, restore it
        if (savedBranchId && savedBranchId !== 'all') {
          const matched = branchList.find((b) => b._id === savedBranchId);
          if (matched) {
            setSelectedBranchState(matched);
            return;
          }
        }

        // If configured default branch is in authorized list, select it
        if (defaultBranchId) {
          const defaultMatched = branchList.find((b) => b._id === defaultBranchId);
          if (defaultMatched) {
            setSelectedBranchState(defaultMatched);
            localStorage.setItem('fids_active_branch_id', defaultMatched._id);
            return;
          }
        }

        // Strict rule: Never silently select the first branch without a valid user choice or configured default
        setSelectedBranchState(null);
        localStorage.removeItem('fids_active_branch_id');
      }
    } catch (err) {
      console.warn('[BranchContext] Failed to load authorized branches:', err.message);
      setBranchError(err.message || 'Failed to load branch access information.');
      setAuthorizedBranches([]);
      setSelectedBranchState(null);
    } finally {
      setLoadingBranches(false);
    }
  }, [isAuthenticated, selectedCompany?._id, isSuperAdmin, user]);

  useEffect(() => {
    refreshBranches();
  }, [refreshBranches]);

  const selectBranch = (branchOrIdOrNull) => {
    // Consolidated / All Branches request
    if (!branchOrIdOrNull || branchOrIdOrNull === 'all' || branchOrIdOrNull === '') {
      if (!canAccessAllBranches) {
        console.warn('[BranchContext] Branch users cannot select consolidated view.');
        return false;
      }
      setSelectedBranchState(null);
      localStorage.setItem('fids_active_branch_id', 'all');
      window.dispatchEvent(new CustomEvent('fids:branch-changed', { detail: { branch: null, isConsolidated: true } }));
      return true;
    }

    const branchId = typeof branchOrIdOrNull === 'object' ? branchOrIdOrNull._id : branchOrIdOrNull;
    const matched = authorizedBranches.find((b) => b._id === branchId);

    if (matched) {
      setSelectedBranchState(matched);
      localStorage.setItem('fids_active_branch_id', matched._id);
      window.dispatchEvent(new CustomEvent('fids:branch-changed', { detail: { branch: matched, isConsolidated: false } }));
      return true;
    } else {
      console.warn(`[BranchContext] Branch ${branchId} is not in authorized list.`);
      return false;
    }
  };

  const setConsolidatedView = () => {
    return selectBranch(null);
  };

  const isConsolidated = selectedBranch === null && canAccessAllBranches;
  const hasNoAssignedBranches = !canAccessAllBranches && authorizedBranches.length === 0;

  return (
    <BranchContext.Provider
      value={{
        authorizedBranches,
        selectedBranch,
        setSelectedBranch: selectBranch,
        setConsolidatedView,
        canAccessAllBranches,
        isConsolidated,
        hasNoAssignedBranches,
        loadingBranches,
        branchError,
        refreshBranches,
      }}
    >
      {children}
    </BranchContext.Provider>
  );
}

export function useBranch() {
  const context = useContext(BranchContext);
  if (!context) {
    throw new Error('useBranch must be used within a BranchProvider');
  }
  return context;
}
