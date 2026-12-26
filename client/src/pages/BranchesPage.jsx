import React, { useState, useEffect, useCallback } from 'react';
import { GitBranch, Plus, Search, Edit2, Power, Trash2, AlertTriangle, CheckCircle, X, Hash, Layers } from 'lucide-react';
import { branchesApi } from '../api/branches.js';
import { branchGroupsApi } from '../api/branchGroups.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import BranchFormModal from './BranchFormModal.jsx';
import FpoLogoPreview from './fpo/FpoLogoPreview.jsx';
import BranchGroupFormModal from './BranchGroupFormModal.jsx';
import BranchNumberingModal from './accounting/BranchNumberingModal.jsx';

export default function BranchesPage() {
  const { hasPermission } = useAuth();
  const { selectedCompany, companies, setSelectedCompany } = useCompany();

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);

  // Branch Voucher Numbering Modal State
  const [numberingModalOpen, setNumberingModalOpen] = useState(false);
  const [numberingBranch, setNumberingBranch] = useState(null);

  // Branch Deletion Confirmation State
  const [branchToDelete, setBranchToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [deleteDetails, setDeleteDetails] = useState(null);
  const [canDeactivateInstead, setCanDeactivateInstead] = useState(false);
  const [canUnlinkInstead, setCanUnlinkInstead] = useState(false);

  // Tab State: 'branches' | 'groups'
  const [activeTab, setActiveTab] = useState('branches');

  // Branch Groups State
  const [branchGroups, setBranchGroups] = useState([]);
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupSearch, setGroupSearch] = useState('');
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [groupToDelete, setGroupToDelete] = useState(null);
  const [deleteGroupLoading, setDeleteGroupLoading] = useState(false);
  const [deleteGroupError, setDeleteGroupError] = useState(null);

  const fetchBranches = useCallback(async () => {
    if (!selectedCompany) {
      setBranches([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;

      const res = await branchesApi.listByCompany(selectedCompany._id, params);
      setBranches(res.branches || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch branches.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, search]);

  useEffect(() => {
    fetchBranches();
  }, [fetchBranches]);

  const fetchBranchGroups = useCallback(async () => {
    if (!selectedCompany) {
      setBranchGroups([]);
      return;
    }
    try {
      setGroupLoading(true);
      const params = {};
      if (groupSearch) params.search = groupSearch;
      const res = await branchGroupsApi.listByCompany(selectedCompany._id, params);
      setBranchGroups(res.groups || []);
    } catch (err) {
      console.error('Failed to fetch branch groups:', err);
    } finally {
      setGroupLoading(false);
    }
  }, [selectedCompany, groupSearch]);

  useEffect(() => {
    fetchBranchGroups();
  }, [fetchBranchGroups]);

  const handleOpenCreateGroup = () => {
    setEditingGroup(null);
    setGroupModalOpen(true);
  };

  const handleOpenEditGroup = (group) => {
    setEditingGroup(group);
    setGroupModalOpen(true);
  };

  const handleToggleGroupStatus = async (group) => {
    const nextStatus = group.status === 'active' ? 'inactive' : 'active';
    try {
      await branchGroupsApi.update(group._id, { status: nextStatus });
      setSuccessMessage(`Branch group '${group.name}' is now ${nextStatus}.`);
      await fetchBranchGroups();
      await fetchBranches();
    } catch (err) {
      setError(`Failed to update branch group status: ${err.message}`);
    }
  };

  const handleOpenDeleteGroup = (group) => {
    setGroupToDelete(group);
    setDeleteGroupError(null);
  };

  const handleConfirmDeleteGroup = async () => {
    if (!groupToDelete) return;
    try {
      setDeleteGroupLoading(true);
      setDeleteGroupError(null);
      await branchGroupsApi.delete(groupToDelete._id);
      const gName = groupToDelete.name;
      setGroupToDelete(null);
      setSuccessMessage(`Branch group '${gName}' was successfully deleted. Assigned branches remain intact.`);
      await fetchBranchGroups();
      await fetchBranches();
    } catch (err) {
      setDeleteGroupError(err.message || 'Failed to delete branch group.');
    } finally {
      setDeleteGroupLoading(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingBranch(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (branch) => {
    setEditingBranch(branch);
    setModalOpen(true);
  };

  const handleOpenNumbering = (branch) => {
    setNumberingBranch(branch);
    setNumberingModalOpen(true);
  };

  const handleToggleStatus = async (branch) => {
    const nextStatus = branch.status === 'active' ? 'inactive' : 'active';
    try {
      await branchesApi.updateStatus(branch._id, nextStatus);
      setSuccessMessage(`Branch '${branch.name}' is now ${nextStatus}.`);
      await fetchBranches();
    } catch (err) {
      setError(`Failed to update branch status: ${err.message}`);
    }
  };

  // Open delete confirmation modal
  const handleOpenDelete = (branch) => {
    setBranchToDelete(branch);
    setDeleteError(null);
    setDeleteDetails(null);
    setCanDeactivateInstead(false);
    setCanUnlinkInstead(false);
  };

  const handleConfirmDelete = async (unlink = false) => {
    if (!branchToDelete) return;
    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const res = await branchesApi.delete(branchToDelete._id, { unlink: unlink ? 'true' : 'false' });
      const branchName = branchToDelete.name;
      setBranchToDelete(null);
      setDeleteDetails(null);
      setCanDeactivateInstead(false);
      setCanUnlinkInstead(false);
      setSuccessMessage(res.message || `Branch '${branchName}' was successfully deleted.`);
      await fetchBranches();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete branch.');
      if (err.code === 'DEPENDENCY_EXISTS' || (err.details && err.details.canUnlink)) {
        setCanDeactivateInstead(true);
        setCanUnlinkInstead(true);
        setDeleteDetails(err.details || null);
      } else if (err.message && (err.message.includes('referenced') || err.message.includes('audit'))) {
        setCanDeactivateInstead(true);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeactivateFromModal = async () => {
    if (!branchToDelete) return;
    try {
      await branchesApi.updateStatus(branchToDelete._id, 'inactive');
      setSuccessMessage(`Branch '${branchToDelete.name}' has been safely deactivated.`);
      setBranchToDelete(null);
      setDeleteDetails(null);
      setCanDeactivateInstead(false);
      setCanUnlinkInstead(false);
      await fetchBranches();
    } catch (err) {
      setDeleteError(`Failed to deactivate branch: ${err.message}`);
    }
  };

  if (!selectedCompany) {
    return (
      <EmptyState
        icon={GitBranch}
        title="No Company Selected"
        description="Please select a company to view or manage its branches."
      />
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Branch Management</h1>
          <p className="page-subtitle">
            Branches for <strong style={{ color: '#0f172a' }}>{selectedCompany.name}</strong>.
          </p>
        </div>

        {hasPermission('branches.manage') && (
          activeTab === 'branches' ? (
            <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
              <Plus size={16} /> Create Branch
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={handleOpenCreateGroup}>
              <Plus size={16} /> Create Branch Group
            </button>
          )
        )}
      </div>

      {/* Sub-Tabs: Branches vs Branch Groups */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1.25rem',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('branches')}
          style={{
            padding: '0.45rem 1rem',
            borderRadius: '6px',
            fontWeight: activeTab === 'branches' ? 600 : 500,
            backgroundColor: activeTab === 'branches' ? '#2563eb' : 'transparent',
            color: activeTab === 'branches' ? '#ffffff' : '#475569',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
          }}
        >
          <GitBranch size={16} />
          <span>Branches</span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.1rem 0.45rem',
              borderRadius: '10px',
              backgroundColor: activeTab === 'branches' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
              color: activeTab === 'branches' ? '#ffffff' : '#475569',
              fontWeight: 600,
            }}
          >
            {branches.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('groups')}
          style={{
            padding: '0.45rem 1rem',
            borderRadius: '6px',
            fontWeight: activeTab === 'groups' ? 600 : 500,
            backgroundColor: activeTab === 'groups' ? '#2563eb' : 'transparent',
            color: activeTab === 'groups' ? '#ffffff' : '#475569',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
          }}
        >
          <Layers size={16} />
          <span>Branch Groups</span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.1rem 0.45rem',
              borderRadius: '10px',
              backgroundColor: activeTab === 'groups' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
              color: activeTab === 'groups' ? '#ffffff' : '#475569',
              fontWeight: 600,
            }}
          >
            {branchGroups.length}
          </span>
        </button>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {successMessage && (
        <div
          style={{
            margin: '0 0 1.25rem 0',
            padding: '0.75rem 1rem',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '6px',
            color: '#15803d',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={16} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', color: '#15803d', cursor: 'pointer', padding: 0 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Search and Company Selector */}
      {activeTab === 'branches' && (
        <>
          <div
            className="card"
            style={{
              display: 'flex',
              gap: '1rem',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1.25rem',
              padding: '0.85rem 1.25rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="Search branches by name, code, or city..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Search
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            {companies.length > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Company:</span>
                <select
                  className="form-select"
                  value={selectedCompany._id}
                  onChange={(e) => {
                    const found = companies.find((c) => c._id === e.target.value);
                    if (found) setSelectedCompany(found);
                  }}
                  style={{ width: '220px' }}
                >
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Branch Table */}
          {loading ? (
            <LoadingState message="Loading branches..." />
          ) : branches.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No Branches Found"
              description={
                search
                  ? 'No branches match your search criteria.'
                  : 'Create branches to track operations across different locations.'
              }
              action={
                hasPermission('branches.manage') && (
                  <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                    <Plus size={16} /> Create First Branch
                  </button>
                )
              }
            />
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Branch Name</th>
                    <th>Code</th>
                    <th>Location</th>
                    <th>Assigned Groups</th>
                    <th>GST / Statutory</th>
                    <th>Contact</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right', minWidth: '130px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => (
                    <tr key={branch._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          {branch.effectiveLogo?.startsWith('/api/') ? (
                            <FpoLogoPreview
                              logoUrl={branch.effectiveLogo}
                              alt={`${branch.name} logo`}
                              size={30}
                              rounded={6}
                            />
                          ) : (branch.effectiveLogo || branch.logo) && (
                            <img
                              src={branch.effectiveLogo || branch.logo}
                              alt={`${branch.name} logo`}
                              style={{
                                width: 30,
                                height: 30,
                                objectFit: 'contain',
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                backgroundColor: '#fff',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600, color: '#0f172a' }}>{branch.name}</span>
                              {branch.isPrimary && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                    padding: '0.1rem 0.35rem',
                                    borderRadius: '3px',
                                    backgroundColor: '#eff6ff',
                                    color: '#2563eb',
                                    border: '1px solid #bfdbfe',
                                  }}
                                >
                                  Primary
                                </span>
                              )}
                              {branch.fpoCode && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                    padding: '0.1rem 0.35rem',
                                    borderRadius: '3px',
                                    backgroundColor: '#f1f5f9',
                                    color: '#475569',
                                    fontFamily: 'monospace',
                                  }}
                                  title={branch.fpoName || 'Parent FPO'}
                                >
                                  {branch.fpoCode}
                                </span>
                              )}
                            </div>
                            {(branch.officeAddress || branch.address) && (
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                {branch.officeAddress || branch.address}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <code
                          style={{
                            backgroundColor: '#f1f5f9',
                            padding: '0.2rem 0.45rem',
                            borderRadius: '4px',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            color: '#2563eb',
                          }}
                        >
                          {branch.code}
                        </code>
                      </td>
                      <td style={{ fontSize: '0.85rem' }}>
                        {branch.district || branch.city
                          ? `${branch.district || branch.city}${branch.state ? `, ${branch.state}` : ''}${branch.pinCode ? ` - ${branch.pinCode}` : ''}`
                          : '—'}
                      </td>
                      <td>
                        {branch.branchGroups && branch.branchGroups.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                            {branch.branchGroups.map((bg) => (
                              <span
                                key={bg._id}
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                  backgroundColor: '#eff6ff',
                                  color: '#1d4ed8',
                                  border: '1px solid #bfdbfe',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                }}
                              >
                                <Layers size={10} />
                                {bg.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>—</span>
                        )}
                      </td>
                      <td style={{ fontSize: '0.85rem' }}>
                        {branch.gstin ? (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '4px',
                                  backgroundColor: branch.gstRegistrationType === 'Composition' ? '#fef3c7' : '#ecfdf5',
                                  color: branch.gstRegistrationType === 'Composition' ? '#92400e' : '#065f46',
                                  border: branch.gstRegistrationType === 'Composition' ? '1px solid #fde68a' : '1px solid #a7f3d0',
                                }}
                              >
                                {branch.gstRegistrationType || 'Regular'}
                              </span>
                              {branch.stateCode && (
                                <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>
                                  ({branch.stateCode})
                                </span>
                              )}
                            </div>
                            <code
                              style={{
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                letterSpacing: '0.04em',
                                color: '#1e293b',
                                backgroundColor: '#f8fafc',
                                padding: '0.1rem 0.3rem',
                                borderRadius: '3px',
                                border: '1px solid #e2e8f0',
                                display: 'inline-block',
                              }}
                            >
                              {branch.gstin}
                            </code>
                          </div>
                        ) : (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              color: '#64748b',
                              backgroundColor: '#f1f5f9',
                              padding: '0.15rem 0.45rem',
                              borderRadius: '4px',
                            }}
                          >
                            Unregistered
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '0.85rem' }}>
                        <div>{branch.mobile || branch.phone || '—'}</div>
                        {branch.email && (
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{branch.email}</div>
                        )}
                      </td>
                      <td>
                        <Badge status={branch.status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                          {hasPermission('branches.manage') && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.35rem 0.55rem', color: '#2563eb' }}
                                title="Configure Voucher Numbering"
                                onClick={() => handleOpenNumbering(branch)}
                              >
                                <Hash size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.35rem 0.55rem' }}
                                title="Edit Branch"
                                onClick={() => handleOpenEdit(branch)}
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.35rem 0.55rem',
                                  color: branch.status === 'active' ? '#d97706' : '#16a34a',
                                }}
                                title={branch.status === 'active' ? 'Deactivate Branch' : 'Activate Branch'}
                                onClick={() => handleToggleStatus(branch)}
                              >
                                <Power size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.35rem 0.55rem',
                                  color: '#dc2626',
                                  borderColor: '#fca5a5',
                                }}
                                title="Delete Branch"
                                onClick={() => handleOpenDelete(branch)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Branch Groups Tab Content */}
      {activeTab === 'groups' && (
        <>
          <div
            className="card"
            style={{
              display: 'flex',
              gap: '1rem',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1.25rem',
              padding: '0.85rem 1.25rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="Search branch groups by name, code, or description..."
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
              />
              <Search
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            {companies.length > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Company:</span>
                <select
                  className="form-select"
                  value={selectedCompany._id}
                  onChange={(e) => {
                    const found = companies.find((c) => c._id === e.target.value);
                    if (found) setSelectedCompany(found);
                  }}
                  style={{ width: '220px' }}
                >
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {groupLoading ? (
            <LoadingState message="Loading branch groups..." />
          ) : branchGroups.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No Branch Groups Found"
              description={
                groupSearch
                  ? 'No branch groups match your search criteria.'
                  : 'Branch groups allow you to organize and consolidate branches for operational reporting (e.g. Broiler Group, Breeder Group, Regional Groups).'
              }
              action={
                hasPermission('branches.manage') && (
                  <button type="button" className="btn btn-primary" onClick={handleOpenCreateGroup}>
                    <Plus size={16} /> Create First Branch Group
                  </button>
                )
              }
            />
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Group Name</th>
                    <th>Code</th>
                    <th>Description</th>
                    <th>Assigned Branches</th>
                    <th style={{ textAlign: 'center' }}>Branches Count</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right', minWidth: '110px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {branchGroups.map((group) => {
                    const assignedList = Array.isArray(group.branches) ? group.branches : [];
                    return (
                      <tr key={group._id}>
                        <td>
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{group.name}</span>
                        </td>
                        <td>
                          {group.code ? (
                            <code
                              style={{
                                backgroundColor: '#f1f5f9',
                                padding: '0.2rem 0.45rem',
                                borderRadius: '4px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                color: '#2563eb',
                              }}
                            >
                              {group.code}
                            </code>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>—</span>
                          )}
                        </td>
                        <td style={{ fontSize: '0.85rem', color: '#475569', maxWidth: '240px' }}>
                          {group.description || <span style={{ color: '#94a3b8' }}>—</span>}
                        </td>
                        <td>
                          {assignedList.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxWidth: '380px' }}>
                              {assignedList.map((b) => (
                                <span
                                  key={b._id || b}
                                  style={{
                                    fontSize: '0.73rem',
                                    fontWeight: 500,
                                    padding: '0.15rem 0.45rem',
                                    borderRadius: '4px',
                                    backgroundColor: '#f1f5f9',
                                    color: '#334155',
                                    border: '1px solid #e2e8f0',
                                  }}
                                >
                                  {b.name || b.code || 'Branch'} {b.code ? `(${b.code})` : ''}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic' }}>
                              No branches assigned
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span
                            style={{
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              padding: '0.2rem 0.55rem',
                              borderRadius: '12px',
                              backgroundColor: assignedList.length > 0 ? '#eff6ff' : '#f1f5f9',
                              color: assignedList.length > 0 ? '#1d4ed8' : '#64748b',
                              border: assignedList.length > 0 ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                            }}
                          >
                            {assignedList.length}
                          </span>
                        </td>
                        <td>
                          <Badge status={group.status} />
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                            {hasPermission('branches.manage') && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.35rem 0.55rem' }}
                                  title="Edit Branch Group"
                                  onClick={() => handleOpenEditGroup(group)}
                                >
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{
                                    padding: '0.35rem 0.55rem',
                                    color: group.status === 'active' ? '#d97706' : '#16a34a',
                                  }}
                                  title={group.status === 'active' ? 'Deactivate Group' : 'Activate Group'}
                                  onClick={() => handleToggleGroupStatus(group)}
                                >
                                  <Power size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{
                                    padding: '0.35rem 0.55rem',
                                    color: '#dc2626',
                                    borderColor: '#fca5a5',
                                  }}
                                  title="Delete Branch Group"
                                  onClick={() => handleOpenDeleteGroup(group)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Delete Branch Confirmation Modal */}
      {branchToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertTriangle size={18} color="#dc2626" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                Delete Branch
              </h4>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete the branch{' '}
                <strong style={{ color: '#0f172a' }}>"{branchToDelete.name}"</strong> (Code:{' '}
                <code>{branchToDelete.code}</code>)?
              </p>

              {deleteError && (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '6px',
                    color: '#b91c1c',
                    fontSize: '0.8rem',
                    marginBottom: '0.85rem',
                    lineHeight: 1.4,
                  }}
                >
                  <strong>Cannot Delete Directly:</strong> {deleteError}
                </div>
              )}

              {canUnlinkInstead && (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    color: '#92400e',
                    fontSize: '0.8rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <p style={{ margin: '0 0 0.4rem 0', fontWeight: 600 }}>
                    Select how you want to proceed:
                  </p>
                  <p style={{ margin: '0 0 0.6rem 0', lineHeight: 1.4 }}>
                    This branch is referenced by existing transactions/vouchers. Choose an action:
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={handleDeactivateFromModal}
                      disabled={deleteLoading}
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.4rem 0.75rem',
                        color: '#92400e',
                        borderColor: '#fcd34d',
                        backgroundColor: '#ffffff',
                        border: '1px solid #fcd34d',
                        fontWeight: 500,
                      }}
                    >
                      Deactivate Branch Instead
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => handleConfirmDelete(true)}
                      disabled={deleteLoading}
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.4rem 0.75rem',
                        color: '#ffffff',
                        backgroundColor: '#dc2626',
                        border: 'none',
                        fontWeight: 500,
                      }}
                    >
                      {deleteLoading ? 'Processing...' : 'Unlink Records & Delete'}
                    </button>
                  </div>
                </div>
              )}

              {!canUnlinkInstead && canDeactivateInstead && branchToDelete.status === 'active' && (
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    color: '#92400e',
                    fontSize: '0.8rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <p style={{ margin: '0 0 0.5rem 0' }}>
                    Tip: Because this branch has historical accounting activity, you can safely deactivate it instead. Inactive branches cannot be used for new transactions but maintain accounting audit compliance.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleDeactivateFromModal}
                    disabled={deleteLoading}
                    style={{
                      fontSize: '0.75rem',
                      padding: '0.35rem 0.65rem',
                      color: '#b45309',
                      borderColor: '#fcd34d',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    Deactivate Branch Instead
                  </button>
                </div>
              )}
            </div>

            <div
              style={{
                padding: '0.85rem 1.25rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.65rem',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setBranchToDelete(null);
                  setDeleteError(null);
                  setDeleteDetails(null);
                  setCanDeactivateInstead(false);
                  setCanUnlinkInstead(false);
                }}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              {!canUnlinkInstead && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => handleConfirmDelete(false)}
                  disabled={deleteLoading}
                  style={{
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    minWidth: '110px',
                  }}
                >
                  {deleteLoading ? <span className="loading-spinner" /> : 'Delete Branch'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Branch Group Confirmation Modal */}
      {groupToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              maxWidth: '480px',
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  backgroundColor: '#fee2e2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#dc2626',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>
                  Delete Branch Group
                </h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  Confirm deletion of group <strong>{groupToDelete.name}</strong>
                </p>
              </div>
            </div>

            {deleteGroupError && (
              <div
                style={{
                  padding: '0.75rem',
                  backgroundColor: '#fef2f2',
                  color: '#b91c1c',
                  border: '1px solid #fecaca',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  marginBottom: '1rem',
                }}
              >
                {deleteGroupError}
              </div>
            )}

            <div
              style={{
                fontSize: '0.875rem',
                color: '#334155',
                lineHeight: 1.5,
                backgroundColor: '#f8fafc',
                padding: '0.85rem',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                marginBottom: '1.25rem',
              }}
            >
              <p style={{ margin: '0 0 0.5rem 0', fontWeight: 600, color: '#0f172a' }}>
                Safe Deletion Guarantee:
              </p>
              <p style={{ margin: 0 }}>
                Deleting this group will <strong>NOT</strong> delete any branches. All{' '}
                <strong>{groupToDelete.branches?.length || 0}</strong> assigned branch(es) will remain
                completely intact and unaffected. Only this group definition and its membership mapping will be removed.
              </p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setGroupToDelete(null)}
                disabled={deleteGroupLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDeleteGroup}
                disabled={deleteGroupLoading}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  minWidth: '110px',
                }}
              >
                {deleteGroupLoading ? <span className="loading-spinner" /> : 'Delete Group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Branch Group Modal */}
      <BranchGroupFormModal
        isOpen={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        companyId={selectedCompany._id}
        group={editingGroup}
        allBranches={branches}
        onSuccess={() => {
          fetchBranchGroups();
          fetchBranches();
        }}
      />

      {/* Create / Edit Branch Modal */}
      <BranchFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={selectedCompany._id}
        branch={editingBranch}
        onSuccess={(savedBranch) => {
          const savedCompanyId = savedBranch?.company?._id || savedBranch?.company;
          if (savedCompanyId && savedCompanyId !== selectedCompany._id) {
            const matchedCompany = (companies || []).find((c) => c._id === savedCompanyId);
            if (matchedCompany) {
              setSelectedCompany(matchedCompany);
              setSuccessMessage(`Branch '${savedBranch.name}' (${savedBranch.code}) saved under ${matchedCompany.name}.`);
              return;
            }
          }
          if (savedBranch?.name) {
            setSuccessMessage(`Branch '${savedBranch.name}' (${savedBranch.code}) saved successfully.`);
          }
          fetchBranches();
        }}
      />

      {/* Configure Branch Voucher Numbering Modal */}
      <BranchNumberingModal
        isOpen={numberingModalOpen}
        onClose={() => setNumberingModalOpen(false)}
        companyId={selectedCompany._id}
        branch={numberingBranch}
        onSuccess={fetchBranches}
      />
    </div>
  );
}
