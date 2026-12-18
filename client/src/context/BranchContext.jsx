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
  const [hasBranchesInCompany, setHasBranchesInCompany] = useState(true);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [resolvedCompanyId, setResolvedCompanyId] = useState(null);
  const [branchError, setBranchError] = useState('');

  const refreshBranches = useCallback(async () => {
    if (!isAuthenticated || !selectedCompany?._id) {
      setAuthorizedBranches([]);
      setSelectedBranchState(null);
      setCanAccessAllBranches(false);
      setHasBranchesInCompany(false);
      setResolvedCompanyId(null);
      return;
    }

    const activeCompanyId = selectedCompany._id;
    if (isSuperAdmin) {
      setAuthorizedBranches([]);
      setSelectedBranchState(null);
      setCanAccessAllBranches(true);
      setHasBranchesInCompany(true);
      setResolvedCompanyId(activeCompanyId);
      setBranchError('');
      setLoadingBranches(false);
      return;
    }
    try {
      setLoadingBranches(true);
      setBranchError('');

      const res = await branchesApi.listByCompany(activeCompanyId);
      const branchList = res.branches || [];
      const hasAllAccess = Boolean(
        isSuperAdmin ||
          res.canAccessAll ||
          user?.allBranchesAccess ||
          user?.canAccessAllBranches ||
          user?.activeRoleContext === 'supervisor'
      );
      const companyHasAny =
        res.hasBranchesInCompany !== undefined
          ? Boolean(res.hasBranchesInCompany)
          : branchList.length > 0;

      setAuthorizedBranches(branchList);
      setCanAccessAllBranches(hasAllAccess);
      setHasBranchesInCompany(companyHasAny);

      const savedBranchId = localStorage.getItem('fids_active_branch_id');
      const rawDefaultBranch = res.defaultBranch || user?.defaultBranch;
      const defaultBranchId =
        typeof rawDefaultBranch === 'object' && rawDefaultBranch !== null
          ? rawDefaultBranch._id
          : rawDefaultBranch;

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
        // Branch User: Must operate within an authorized branch (never consolidated null)
        if (branchList.length === 0) {
          setSelectedBranchState(null);
          localStorage.removeItem('fids_active_branch_id');
          return;
        }

        // 1. Restore saved branch if it belongs to authorized list
        if (savedBranchId && savedBranchId !== 'all') {
          const matched = branchList.find((b) => b._id === savedBranchId);
          if (matched) {
            setSelectedBranchState(matched);
            return;
          }
        }

        // 2. Select configured default branch if present in authorized list
        if (defaultBranchId) {
          const defaultMatched = branchList.find((b) => b._id === defaultBranchId);
          if (defaultMatched) {
            setSelectedBranchState(defaultMatched);
            localStorage.setItem('fids_active_branch_id', defaultMatched._id);
            return;
          }
        }

        // 3. Auto-select primary or first authorized branch so non-consolidated users have a valid branch context
        const autoSelected = branchList.find((b) => b.isPrimary) || branchList[0];
        setSelectedBranchState(autoSelected);
        localStorage.setItem('fids_active_branch_id', autoSelected._id);
      }
    } catch (err) {
      console.warn('[BranchContext] Failed to load authorized branches:', err.message);
      setBranchError(err.message || 'Failed to load branch access information.');
      setAuthorizedBranches([]);
      setSelectedBranchState(null);
    } finally {
      setResolvedCompanyId(activeCompanyId);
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

  const effectiveLoadingBranches =
    loadingBranches ||
    (isAuthenticated && Boolean(selectedCompany?._id) && resolvedCompanyId !== selectedCompany._id);
  const isConsolidated = selectedBranch === null && canAccessAllBranches;
  const hasNoAssignedBranches =
    !effectiveLoadingBranches && !canAccessAllBranches && authorizedBranches.length === 0;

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
        hasBranchesInCompany,
        loadingBranches: effectiveLoadingBranches,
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
