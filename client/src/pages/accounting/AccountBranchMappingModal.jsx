import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { accountBranchMappingsApi } from '../../api/accountBranchMappings.js';
import { listLedgers } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import GroupLedgerCascadingSelect from '../../components/common/GroupLedgerCascadingSelect.jsx';
import { companiesApi } from '../../api/companies.js';
import {
  GitFork,
  Building2,
  MapPin,
  Layers,
  Coins,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  Check,
  Search,
  RotateCcw,
} from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MAPPING_STEPS = [
  { id: 'general', title: 'Account & Scope', subtitle: 'Account, company, budget' },
  { id: 'branches', title: 'Branch Allocation', subtitle: 'Budget per branch' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function AccountBranchMappingModal({
  isOpen,
  onClose,
  companyId: propCompanyId,
  mapping = null,
  onSuccess,
}) {
  const { selectedCompany, companies: contextCompanies } = useCompany();
  const companyId = propCompanyId || selectedCompany?._id;
  const isEditing = !!mapping;

  const [loading, setLoading] = useState(false);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [error, setError] = useState('');

  // Dropdown options
  const [accounts, setAccounts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [zones, setZones] = useState([]);

  // Form Fields
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [selectedDivisionId, setSelectedDivisionId] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');

  // Budget
  const [budgetApplicableToAll, setBudgetApplicableToAll] = useState(false);
  const [globalBudget, setGlobalBudget] = useState('0');

  // Branch allocation table rows
  const [branches, setBranches] = useState([]);
  const [selectedBranchIds, setSelectedBranchIds] = useState(new Set());
  const [branchBudgets, setBranchBudgets] = useState({});
  const [branchStatuses, setBranchStatuses] = useState({});

  // Fetch accounts, companies, divisions, zones on open
  useEffect(() => {
    if (!isOpen) return;

    setError('');
    const targetCompId = selectedCompanyId || companyId;

    // Load Companies
    if (contextCompanies && contextCompanies.length > 0) {
      setCompanies(contextCompanies);
    } else {
      companiesApi.list({ limit: 100 })
        .then((res) => {
          if (res?.companies) setCompanies(res.companies);
        })
        .catch((err) => console.warn('Failed to load companies:', err.message));
    }

    if (targetCompId) {
      // Load Accounts
      listLedgers(targetCompId, { limit: 1000, isActive: true })
        .then((res) => {
          if (res?.ledgers) setAccounts(res.ledgers);
        })
        .catch((err) => console.warn('Failed to load ledgers:', err.message));

      // Load Groups
      accountingGroupsApi.list(targetCompId, { limit: 500 })
        .then((res) => {
          const list = res?.data?.groups || res?.groups || [];
          setGroups(list);
        })
        .catch((err) => console.warn('Failed to load groups:', err.message));

      // Load Divisions
      accountBranchMappingsApi.listDivisions(targetCompId)
        .then((res) => {
          if (res?.divisions) setDivisions(res.divisions);
        })
        .catch((err) => console.warn('Failed to load divisions:', err.message));

      // Load Zones
      accountBranchMappingsApi.listZones(targetCompId, { divisionId: selectedDivisionId })
        .then((res) => {
          if (res?.zones) setZones(res.zones);
        })
        .catch((err) => console.warn('Failed to load zones:', err.message));
    }
  }, [isOpen, companyId, selectedCompanyId, selectedDivisionId, contextCompanies]);

  // Initialize form state
  useEffect(() => {
    if (!isOpen) return;

    if (mapping) {
      const initAccId = mapping.account?._id || mapping.account || '';
      setSelectedAccountId(initAccId);
      const initAccDoc = accounts.find((a) => String(a._id) === String(initAccId)) || (typeof mapping.account === 'object' ? mapping.account : null);
      const initGid = initAccDoc ? (typeof initAccDoc.group === 'object' ? initAccDoc.group?._id : initAccDoc.group) : '';
      setSelectedGroupId(initGid ? String(initGid) : '');
      setSelectedCompanyId(mapping.company?._id || mapping.company || companyId);
      setSelectedDivisionId(mapping.division?._id || mapping.division || '');
      setSelectedZoneId(mapping.zone?._id || mapping.zone || '');
      setSelectedBranchId(mapping.branch?._id || mapping.branch || '');
      setBudgetApplicableToAll(Boolean(mapping.budgetApplicableToAll));
      setGlobalBudget(String(mapping.budget || 0));

      // Prefill single branch row
      if (mapping.branch) {
        const bId = mapping.branch._id || mapping.branch;
        setSelectedBranchIds(new Set([bId.toString()]));
        setBranchBudgets({ [bId.toString()]: String(mapping.budget || 0) });
        setBranchStatuses({ [bId.toString()]: mapping.status !== 'inactive' });
      }
    } else {
      setSelectedAccountId('');
      setSelectedGroupId('');
      setSelectedCompanyId(companyId || '');
      setSelectedDivisionId('');
      setSelectedZoneId('');
      setSelectedBranchId('');
      setBudgetApplicableToAll(false);
      setGlobalBudget('0');
      setBranches([]);
      setSelectedBranchIds(new Set());
      setBranchBudgets({});
      setBranchStatuses({});
    }
  }, [isOpen, mapping, companyId]);

  // Fetch eligible branches when user clicks "View Branches" or automatically when scope changes
  const handleViewBranches = async () => {
    const targetCompId = selectedCompanyId || companyId;
    if (!targetCompId) {
      setError('Please select a company first.');
      return;
    }

    setLoadingBranches(true);
    setError('');

    try {
      const res = await accountBranchMappingsApi.getEligibleBranches(targetCompId, {
        divisionId: selectedDivisionId,
        zoneId: selectedZoneId,
        accountId: selectedAccountId,
      });

      const list = res.branches || [];
      setBranches(list);

      // Pre-fill budgets & statuses from fetched existing data
      const initialSelected = new Set(selectedBranchIds);
      const initialBudgets = { ...branchBudgets };
      const initialStatuses = { ...branchStatuses };

      list.forEach((b) => {
        const idStr = b._id.toString();
        // If mapped, or specific branch selected, or budgetApplicableToAll, or none selected yet:
        if (
          b.isMapped ||
          (selectedBranchId && selectedBranchId === idStr) ||
          budgetApplicableToAll ||
          (!selectedBranchId && initialSelected.size === 0)
        ) {
          initialSelected.add(idStr);
        }
        if (initialBudgets[idStr] === undefined) {
          initialBudgets[idStr] = String(b.budget || (budgetApplicableToAll ? globalBudget : 0));
        }
        if (initialStatuses[idStr] === undefined) {
          initialStatuses[idStr] = b.status !== 'inactive';
        }
      });

      setSelectedBranchIds(initialSelected);
      setBranchBudgets(initialBudgets);
      setBranchStatuses(initialStatuses);
    } catch (err) {
      setError(err.message || 'Failed to load eligible branches.');
    } finally {
      setLoadingBranches(false);
    }
  };

  // Auto-fetch branches when modal opens or when company, division, zone, or account changes
  useEffect(() => {
    if (!isOpen) return;
    const targetCompId = selectedCompanyId || companyId;
    if (!targetCompId) return;

    let cancelled = false;
    setLoadingBranches(true);

    accountBranchMappingsApi
      .getEligibleBranches(targetCompId, {
        divisionId: selectedDivisionId,
        zoneId: selectedZoneId,
        accountId: selectedAccountId,
      })
      .then((res) => {
        if (cancelled) return;
        const list = res?.branches || [];
        setBranches(list);

        setSelectedBranchIds((prevSelected) => {
          const next = new Set(prevSelected);
          list.forEach((b) => {
            const idStr = b._id.toString();
            if (
              b.isMapped ||
              (selectedBranchId && selectedBranchId === idStr) ||
              budgetApplicableToAll ||
              (!selectedBranchId && next.size === 0)
            ) {
              next.add(idStr);
            }
          });
          return next;
        });

        setBranchBudgets((prev) => {
          const next = { ...prev };
          list.forEach((b) => {
            const idStr = b._id.toString();
            if (next[idStr] === undefined) {
              next[idStr] = String(b.budget || (budgetApplicableToAll ? globalBudget : 0));
            }
          });
          return next;
        });

        setBranchStatuses((prev) => {
          const next = { ...prev };
          list.forEach((b) => {
            const idStr = b._id.toString();
            if (next[idStr] === undefined) {
              next[idStr] = b.status !== 'inactive';
            }
          });
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled) console.warn('Failed to load eligible branches:', err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingBranches(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedCompanyId, companyId, selectedDivisionId, selectedZoneId, selectedAccountId]);

  // If budgetApplicableToAll is toggled, update all selected branch budgets
  const handleBudgetApplicableToAllToggle = (checked) => {
    setBudgetApplicableToAll(checked);
    if (checked) {
      const allIds = new Set(branches.map((b) => b._id.toString()));
      setSelectedBranchIds(allIds);
      const updated = { ...branchBudgets };
      allIds.forEach((id) => {
        updated[id] = globalBudget;
      });
      setBranchBudgets(updated);
    }
  };

  const handleGlobalBudgetChange = (newVal) => {
    setGlobalBudget(newVal);
    if (budgetApplicableToAll) {
      const updated = { ...branchBudgets };
      selectedBranchIds.forEach((bId) => {
        updated[bId] = newVal;
      });
      setBranchBudgets(updated);
    }
  };

  const handleToggleSelectAllBranches = (checked) => {
    if (checked) {
      const allIds = new Set(branches.map((b) => b._id.toString()));
      setSelectedBranchIds(allIds);
      if (budgetApplicableToAll) {
        const updated = { ...branchBudgets };
        allIds.forEach((id) => {
          updated[id] = globalBudget;
        });
        setBranchBudgets(updated);
      }
    } else {
      setSelectedBranchIds(new Set());
    }
  };

  const handleToggleBranchSelect = (branchIdStr) => {
    const updated = new Set(selectedBranchIds);
    if (updated.has(branchIdStr)) {
      updated.delete(branchIdStr);
    } else {
      updated.add(branchIdStr);
      if (budgetApplicableToAll && branchBudgets[branchIdStr] === undefined) {
        setBranchBudgets((prev) => ({ ...prev, [branchIdStr]: globalBudget }));
      }
    }
    setSelectedBranchIds(updated);
  };

  // Select Options formatting
  const accountOptions = useMemo(() => {
    return accounts.map((a) => ({
      value: a._id,
      label: `${a.name} [${a.code || 'NO-CODE'}] (${a.accountType || 'Ledger'})`,
    }));
  }, [accounts]);

  const companyOptions = useMemo(() => {
    return companies.map((c) => ({
      value: c._id,
      label: c.name,
    }));
  }, [companies]);

  const divisionOptions = useMemo(() => {
    return [
      { value: '', label: 'All Divisions' },
      ...divisions.map((d) => ({
        value: d._id,
        label: `${d.name} (${d.code})`,
      })),
    ];
  }, [divisions]);

  const zoneOptions = useMemo(() => {
    return [
      { value: '', label: 'All Zones' },
      ...zones.map((z) => ({
        value: z._id,
        label: `${z.name} (${z.code})`,
      })),
    ];
  }, [zones]);

  const branchDropdownOptions = useMemo(() => {
    return [
      { value: '', label: 'All Branches in Scope' },
      ...branches.map((b) => ({
        value: b._id,
        label: `${b.name} [${b.code}]${b.city ? ` - ${b.city}` : ''}`,
      })),
    ];
  }, [branches]);

  const collectErrors = () => {
    const errs = {};
    if (!selectedAccountId) errs.account = 'Please select an Account from Accounts Master.';
    if (!(selectedCompanyId || companyId)) errs.company = 'Please select a Company.';
    if (!isEditing && !loadingBranches && branches.length === 0) errs.branches = 'No eligible branches found for this company scope.';
    return errs;
  };

  // The save allocates to every listed branch when none is ticked
  const reviewBranches = () => {
    const picked = isEditing || selectedBranchIds.size === 0 ? branches : branches.filter((b) => selectedBranchIds.has(b._id.toString()));
    if (picked.length > 12) return `${picked.length} of ${branches.length} branches`;
    return picked
      .map((b) => `${b.name} (₹${(budgetApplicableToAll ? globalBudget : branchBudgets[b._id.toString()]) || 0})`)
      .join(', ');
  };

  // Form submit
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    const targetCompId = selectedCompanyId || companyId;

    if (!selectedAccountId) {
      setError('Please select an Account from Accounts Master.');
      return;
    }
    if (!targetCompId) {
      setError('Please select a Company.');
      return;
    }

    if (isEditing) {
      // Single mapping edit mode
      const numBudget = budgetApplicableToAll ? parseFloat(globalBudget) : parseFloat(branchBudgets[mapping.branch?._id || mapping.branch] || 0);
      if (isNaN(numBudget) || numBudget < 0) {
        setError('Budget amount must be a non-negative number.');
        return;
      }

      setLoading(true);
      setError('');
      try {
        await accountBranchMappingsApi.update(targetCompId, mapping._id, {
          budget: numBudget,
          budgetApplicableToAll,
          status: branchStatuses[mapping.branch?._id || mapping.branch] ? 'active' : 'inactive',
          division: selectedDivisionId || null,
          zone: selectedZoneId || null,
        });
        onSuccess?.();
        onClose();
      } catch (err) {
        setError(err.message || 'Failed to update mapping.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Create / Multi-branch allocation mode
    let branchIdsToAllocate = Array.from(selectedBranchIds);
    if (branchIdsToAllocate.length === 0) {
      if (selectedBranchId) {
        branchIdsToAllocate = [selectedBranchId];
      } else if (budgetApplicableToAll || branches.length > 0) {
        branchIdsToAllocate = branches.map((b) => b._id.toString());
      }
    }

    if (branchIdsToAllocate.length === 0) {
      setError(
        branches.length === 0
          ? 'No eligible branches found for this company scope.'
          : 'Please select at least one branch to allocate in the table.'
      );
      return;
    }

    const allocations = [];
    for (const bId of branchIdsToAllocate) {
      const bBudget = budgetApplicableToAll
        ? parseFloat(globalBudget) || 0
        : parseFloat(branchBudgets[bId] !== undefined ? branchBudgets[bId] : globalBudget || 0);

      if (isNaN(bBudget) || bBudget < 0) {
        setError(`Invalid budget specified for one or more selected branches.`);
        return;
      }

      allocations.push({
        branch: bId,
        budget: bBudget,
        status: branchStatuses[bId] !== false ? 'active' : 'inactive',
      });
    }

    setLoading(true);
    setError('');

    try {
      await accountBranchMappingsApi.createOrUpdate(targetCompId, {
        account: selectedAccountId,
        company: targetCompId,
        division: selectedDivisionId || null,
        zone: selectedZoneId || null,
        budgetApplicableToAll,
        budget: parseFloat(globalBudget) || 0,
        allocations,
      });

      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save account branch mapping.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <GitFork size={20} color="#2563eb" />
          <span>{isEditing ? 'Edit Account Branch Mapping' : 'Create Account Branch Mapping'}</span>
        </div>
      }
      maxWidth="860px"
    >
      <StepperForm steps={MAPPING_STEPS} getErrors={collectErrors} onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="modal-body">
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* ======================================================== */}
          {/* SECTION 1: GENERAL INFORMATION */}
          {/* ======================================================== */}
          <FormStep id="general">
          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.75rem', letterSpacing: '0.04em' }}>
              General Information
            </div>

            {/* Account Cascading Group -> Ledger Select */}
            <div className="form-group" data-field="account" style={{ marginBottom: '0.85rem' }}>
              <GroupLedgerCascadingSelect
                companyId={selectedCompanyId || companyId}
                groups={groups}
                ledgers={accounts}
                selectedGroupId={selectedGroupId}
                selectedLedgerId={selectedAccountId}
                onGroupChange={setSelectedGroupId}
                onLedgerChange={setSelectedAccountId}
                disabled={isEditing}
                required={true}
                layout="row"
                groupLabel="Account Group"
                ledgerLabel="Account (Ledger)"
                placeholder="Search & select Account (Code / Name)..."
              />
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                Select an Account Group and Ledger from Accounts Master to allocate branch-wise budgets.
              </div>
            </div>

            {/* Company, Division & Zone Dropdowns */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label required">Company *</label>
                <select
                  data-field="company"
                  className="form-input"
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  disabled={isEditing}
                >
                  {companyOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Division</label>
                <select
                  className="form-input"
                  value={selectedDivisionId}
                  onChange={(e) => setSelectedDivisionId(e.target.value)}
                >
                  {divisionOptions.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Zone</label>
                <select
                  className="form-input"
                  value={selectedZoneId}
                  onChange={(e) => setSelectedZoneId(e.target.value)}
                >
                  {zoneOptions.map((z) => (
                    <option key={z.value} value={z.value}>
                      {z.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Branch dropdown and View Branches Trigger */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem', marginBottom: '0.85rem', alignItems: 'flex-end' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Branch Scope</label>
                <select
                  className="form-input"
                  value={selectedBranchId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedBranchId(val);
                    if (val) {
                      setSelectedBranchIds(new Set([val]));
                    } else {
                      setSelectedBranchIds(new Set(branches.map((b) => b._id.toString())));
                    }
                  }}
                  disabled={isEditing}
                >
                  {branchDropdownOptions.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleViewBranches}
                  disabled={loadingBranches}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    fontWeight: 600,
                    borderColor: '#93c5fd',
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                  }}
                >
                  <Search size={15} />
                  {loadingBranches ? 'Loading...' : 'Refresh Branches'}
                </button>
              </div>
            </div>

            {/* Budget Applicable to All Checkbox & Global Budget Input */}
            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={budgetApplicableToAll}
                    onChange={(e) => handleBudgetApplicableToAllToggle(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                  />
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Budget Applicable to All
                  </span>
                </label>
                <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: 2, marginLeft: 24 }}>
                  Uniformly applies specified budget across all selected eligible branches.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                  {budgetApplicableToAll ? 'Uniform Budget (₹):' : 'Default / Scope Budget (₹):'}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-input"
                  value={globalBudget}
                  onChange={(e) => handleGlobalBudgetChange(e.target.value)}
                  style={{ width: '130px', padding: '4px 8px', height: '32px' }}
                />
              </div>
            </div>
          </div>

          </FormStep>

          {/* ======================================================== */}
          {/* SECTION 2: BRANCH ALLOCATION TABLE */}
          {/* ======================================================== */}
          <FormStep id="branches">
          <div data-field="branches" data-review-label="Branches" data-review-value={reviewBranches()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Branch Allocation Table ({branches.length} Eligible)
              </div>
              {branches.length > 0 && !isEditing && (
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  <strong>{selectedBranchIds.size}</strong> branch(es) selected for mapping
                </div>
              )}
            </div>

            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                overflow: 'hidden',
                maxHeight: '280px',
                overflowY: 'auto',
              }}
            >
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead style={{ position: 'sticky', top: 0, backgroundColor: '#f1f5f9', zIndex: 2 }}>
                  <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
                    {!isEditing && (
                      <th style={{ padding: '0.6rem 0.75rem', width: '40px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={branches.length > 0 && selectedBranchIds.size === branches.length}
                          onChange={(e) => handleToggleSelectAllBranches(e.target.checked)}
                          style={{ accentColor: '#2563eb' }}
                        />
                      </th>
                    )}
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 700, color: '#334155' }}>
                      Branch Code
                    </th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 700, color: '#334155' }}>
                      Branch Name
                    </th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 700, color: '#334155' }}>
                      Location
                    </th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 700, color: '#334155', width: '140px' }}>
                      Budget (₹)
                    </th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: 700, color: '#334155', width: '80px' }}>
                      Active
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {loadingBranches ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                        Loading eligible branches for allocation...
                      </td>
                    </tr>
                  ) : branches.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                        No branches found for this company scope. Click <strong>"Refresh Branches"</strong> or ensure branches exist in Branch Management.
                      </td>
                    </tr>
                  ) : (
                    branches.map((b) => {
                      const idStr = b._id.toString();
                      const isSelected = selectedBranchIds.has(idStr);

                      return (
                        <tr
                          key={idStr}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            backgroundColor: isSelected ? '#f8fafc' : '#ffffff',
                          }}
                        >
                          {!isEditing && (
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleBranchSelect(idStr)}
                                style={{ accentColor: '#2563eb' }}
                              />
                            </td>
                          )}

                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>
                            {b.code}
                          </td>

                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <div style={{ fontWeight: 600, color: '#1e293b' }}>{b.name}</div>
                            {b.isMapped && (
                              <span style={{ fontSize: '0.68rem', color: '#15803d', fontWeight: 600 }}>
                                ● Currently Mapped
                              </span>
                            )}
                          </td>

                          <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>
                            {[b.city, b.state].filter(Boolean).join(', ') || '—'}
                          </td>

                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isSelected || budgetApplicableToAll}
                              className="form-input"
                              value={branchBudgets[idStr] !== undefined ? branchBudgets[idStr] : '0'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBranchBudgets((prev) => ({ ...prev, [idStr]: val }));
                              }}
                              style={{
                                width: '110px',
                                textAlign: 'right',
                                padding: '3px 6px',
                                height: '28px',
                                fontSize: '0.8rem',
                              }}
                            />
                          </td>

                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              disabled={!isSelected}
                              checked={branchStatuses[idStr] !== false}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setBranchStatuses((prev) => ({ ...prev, [idStr]: checked }));
                              }}
                              style={{ width: 16, height: 16, accentColor: '#16a34a' }}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>

          <StepperActions disabled={loading}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{
                backgroundColor: '#2563eb',
                borderColor: '#2563eb',
                fontWeight: 600,
                minWidth: '140px',
              }}
            >
              {loading ? 'Saving...' : isEditing ? 'Update Mapping' : 'Save Allocations'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}

