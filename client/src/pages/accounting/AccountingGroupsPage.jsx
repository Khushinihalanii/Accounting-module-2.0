import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import GroupHierarchyTree from '../../components/accounting/GroupHierarchyTree.jsx';
import GroupFormModal from './GroupFormModal.jsx';
import GroupDisplayModal from './GroupDisplayModal.jsx';
import MultipleGroupModal from './MultipleGroupModal.jsx';
import CopySingleGroupModal from './CopySingleGroupModal.jsx';
import CopyMultipleGroupsModal from './CopyMultipleGroupsModal.jsx';
import { LoadingState, EmptyState } from '../../components/common/Feedback.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import { ACCOUNT_GROUP_COLUMNS } from '../../config/masterExportColumns.js';
import {
  FolderTree,
  List,
  Plus,
  Search,
  Layers,
  Copy,
  Shield,
  Eye,
  Edit2,
  Trash2,
  Building2,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  ArrowUpDown,
  Filter,
  Check,
  X,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

function filterGroups(groups, { searchTerm = '', selectedNature = 'ALL', selectedParentFilter = 'ALL', selectedStatus = 'ALL' }) {
  return groups.filter((g) => {
    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchesName = g.name.toLowerCase().includes(term);
      const matchesAlias = g.alias && g.alias.toLowerCase().includes(term);
      const matchesCode = g.code && g.code.toLowerCase().includes(term);
      const pName = g.parent && (typeof g.parent === 'object' ? g.parent.name : '');
      const matchesParent = pName && pName.toLowerCase().includes(term);
      if (!matchesName && !matchesAlias && !matchesCode && !matchesParent) return false;
    }

    // Nature filter
    if (selectedNature !== 'ALL') {
      if (selectedNature === 'Direct Expenses') {
        if (g.nature !== 'Expenses' || !g.affectsGrossProfit) return false;
      } else if (selectedNature === 'Indirect Expenses') {
        if (g.nature !== 'Expenses' || g.affectsGrossProfit) return false;
      } else if (selectedNature === 'Direct Income') {
        if (g.nature !== 'Income' || !g.affectsGrossProfit) return false;
      } else if (selectedNature === 'Indirect Income') {
        if (g.nature !== 'Income' || g.affectsGrossProfit) return false;
      } else if (g.nature !== selectedNature) {
        return false;
      }
    }

    // Parent filter
    if (selectedParentFilter === 'PRIMARY') {
      if (g.parent) return false;
    } else if (selectedParentFilter !== 'ALL') {
      const pId = g.parent ? (typeof g.parent === 'object' ? g.parent._id : g.parent) : null;
      if (pId !== selectedParentFilter) return false;
    }

    // Status filter
    if (selectedStatus !== 'ALL') {
      const itemStatus = g.status || 'active';
      if (itemStatus !== selectedStatus) return false;
    }

    return true;
  });
}

function sortGroups(groups, sortField, sortOrder) {
  return [...groups].sort((a, b) => {
    let valA = '';
    let valB = '';

    if (sortField === 'code') {
      valA = a.code || '';
      valB = b.code || '';
    } else if (sortField === 'name') {
      valA = a.name || '';
      valB = b.name || '';
    } else if (sortField === 'parent') {
      valA = a.parent ? (typeof a.parent === 'object' ? a.parent.name : a.parent) : 'Primary';
      valB = b.parent ? (typeof b.parent === 'object' ? b.parent.name : b.parent) : 'Primary';
    } else if (sortField === 'nature') {
      valA = a.nature || '';
      valB = b.nature || '';
    } else if (sortField === 'status') {
      valA = a.status || 'active';
      valB = b.status || 'active';
    }

    const cmp = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
    return sortOrder === 'asc' ? cmp : -cmp;
  });
}

export default function AccountingGroupsPage() {
  const { selectedCompany, companies } = useCompany();
  const { isSuperAdmin, hasPermission } = useAuth();

  const [viewMode, setViewMode] = useState('tree'); // 'tree' | 'table'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNature, setSelectedNature] = useState('ALL');
  const [selectedParentFilter, setSelectedParentFilter] = useState('ALL'); // 'ALL' | 'PRIMARY' | parentId
  const [selectedStatus, setSelectedStatus] = useState('ALL'); // 'ALL' | 'active' | 'inactive'

  // Pagination & Sorting
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' | 'desc'

  const [groups, setGroups] = useState([]);
  const [treeRoots, setTreeRoots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useSyncNotification(error, 'error', 'Accounting Groups Error');

  // Modal states
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [initialParentId, setInitialParentId] = useState('');

  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [displayGroup, setDisplayGroup] = useState(null);

  const [multipleModalOpen, setMultipleModalOpen] = useState(false);
  const [copySingleModalOpen, setCopySingleModalOpen] = useState(false);
  const [copyMultipleModalOpen, setCopyMultipleModalOpen] = useState(false);

  // Delete confirm state
  const [deleteConfirmGroup, setDeleteConfirmGroup] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = isSuperAdmin || hasPermission('accounting_groups.create');
  const canUpdate = isSuperAdmin || hasPermission('accounting_groups.update');
  const canDelete = isSuperAdmin || hasPermission('accounting_groups.delete');

  const fetchGroups = useCallback(async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError('');

    try {
      const [listRes, treeRes] = await Promise.all([
        accountingGroupsApi.list(selectedCompany._id),
        accountingGroupsApi.getTree(selectedCompany._id),
      ]);

      setGroups(listRes.groups || []);
      setTreeRoots(treeRes.roots || []);
    } catch (err) {
      setError(err.message || 'Failed to load accounting groups.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id]);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const showNotification = (msg, type = 'success') => {
    if (!msg) return;
    if (type === 'error') {
      notify.error(msg);
    } else if (type === 'warning') {
      notify.warning(msg);
    } else {
      notify.success(msg);
    }
  };

  const resolveFullGroup = (group) => {
    if (!group?._id) return group;
    return groups.find((g) => g._id === group._id) || group;
  };

  const handleCreateOpen = (parentId = '') => {
    setEditingGroup(null);
    setInitialParentId(parentId);
    setFormModalOpen(true);
  };

  const handleAlterOpen = (group) => {
    setInitialParentId('');
    setEditingGroup(resolveFullGroup(group));
    setFormModalOpen(true);
  };

  const handleDisplayOpen = (group) => {
    setDisplayGroup(resolveFullGroup(group));
    setDisplayModalOpen(true);
  };

  const handleFormSuccess = (savedGroup, metadata) => {
    if (metadata?.deletedId) {
      showNotification('Accounting group deleted successfully.');
    } else if (editingGroup) {
      showNotification(`Group "${savedGroup?.name || 'Group'}" updated successfully.`);
    } else {
      showNotification(`Group "${savedGroup?.name || 'Group'}" created successfully.`);
    }
    fetchGroups();
  };

  const handleMultipleSuccess = (createdList) => {
    showNotification(`${createdList.length} groups created successfully.`);
    fetchGroups();
  };

  // Toggle group status (Active / Inactive)
  const handleToggleStatus = async (group) => {
    if (!canUpdate) {
      showNotification('You do not have permission to modify group status.', 'error');
      return;
    }
    const nextStatus = group.status === 'inactive' ? 'active' : 'inactive';
    try {
      await accountingGroupsApi.update(selectedCompany._id, group._id, { status: nextStatus });
      showNotification(`Group "${group.name}" is now ${nextStatus}.`);
      setGroups((prev) =>
        prev.map((g) => (g._id === group._id ? { ...g, status: nextStatus } : g))
      );
    } catch (err) {
      showNotification(err.message || 'Failed to update group status.', 'error');
    }
  };

  // Delete group
  const handleExecuteDelete = async () => {
    if (!deleteConfirmGroup) return;
    setDeleting(true);
    try {
      await accountingGroupsApi.delete(selectedCompany._id, deleteConfirmGroup._id);
      showNotification(`Group "${deleteConfirmGroup.name}" deleted successfully.`);
      setDeleteConfirmGroup(null);
      fetchGroups();
    } catch (err) {
      showNotification(err.message || 'Failed to delete accounting group.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  // KPI Statistics
  const kpis = useMemo(() => {
    const total = groups.length;
    const primary = groups.filter((g) => !g.parent).length;
    const subGroups = groups.filter((g) => Boolean(g.parent)).length;
    const active = groups.filter((g) => g.status !== 'inactive').length;
    return { total, primary, subGroups, active };
  }, [groups]);

  // Unique parents for filter dropdown
  const parentFilterOptions = useMemo(() => {
    const map = new Map();
    groups.forEach((g) => {
      if (g.parent) {
        const pId = typeof g.parent === 'object' ? g.parent._id : g.parent;
        const pName = typeof g.parent === 'object' ? g.parent.name : null;
        if (pId && !map.has(pId)) {
          const match = groups.find((item) => item._id === pId);
          map.set(pId, match?.name || pName || 'Parent Group');
        }
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [groups]);

  // Filtered groups
  const filteredGroups = useMemo(
    () => filterGroups(groups, { searchTerm, selectedNature, selectedParentFilter, selectedStatus }),
    [groups, searchTerm, selectedNature, selectedParentFilter, selectedStatus]
  );

  // Sorted groups
  const sortedGroups = useMemo(() => sortGroups(filteredGroups, sortField, sortOrder), [filteredGroups, sortField, sortOrder]);

  // Export CSV: fresh records with the filters visible in the current view (the tree has only the nature filter)
  const loadGroupsForExport = async () => {
    const res = await accountingGroupsApi.list(selectedCompany._id);
    const filters = viewMode === 'tree' ? { selectedNature } : { searchTerm, selectedNature, selectedParentFilter, selectedStatus };
    return sortGroups(filterGroups(res.groups || [], filters), sortField, sortOrder);
  };

  // Paginated groups
  const paginatedGroups = useMemo(() => {
    if (pageSize === 'ALL') return sortedGroups;
    const start = (currentPage - 1) * pageSize;
    return sortedGroups.slice(start, start + pageSize);
  }, [sortedGroups, currentPage, pageSize]);

  const totalPages = pageSize === 'ALL' ? 1 : Math.ceil(sortedGroups.length / pageSize) || 1;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  if (!selectedCompany) {
    return (
      <div className="page-container">
        <EmptyState
          icon={Building2}
          title="No Company Selected"
          description="Please choose an active company from the top selector bar to access and manage its Group Master."
        />
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* Delete Confirmation Modal */}
      {deleteConfirmGroup && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: '1.5rem',
              maxWidth: 440,
              width: '90%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.75rem' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: '#fee2e2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#dc2626',
                }}
              >
                <Trash2 size={18} />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#1e293b', fontWeight: 700 }}>
                Delete Accounting Group
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#475569', margin: '0 0 1.25rem' }}>
              Are you sure you want to permanently delete <strong>{deleteConfirmGroup.name}</strong>?
              Groups containing child sub-groups or linked to ledger accounts cannot be deleted.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeleteConfirmGroup(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleExecuteDelete}
                disabled={deleting}
              >
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 className="page-title">Accounting Groups</h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#dbeafe',
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Masters → Chart of Accounts
            </span>
          </div>
          <p className="page-subtitle" style={{ marginTop: 2 }}>
            Accounting Group Hierarchy &amp; Custom Multi-Tier Groups for{' '}
            <strong>{selectedCompany?.name || 'Company'}</strong>
          </p>
        </div>

        <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* View Mode Toggle */}
          <div
            style={{
              display: 'flex',
              backgroundColor: '#f1f5f9',
              borderRadius: 6,
              padding: 2,
              border: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.35rem 0.65rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                border: 'none',
                borderRadius: 4,
                cursor: 'pointer',
                backgroundColor: viewMode === 'tree' ? '#ffffff' : 'transparent',
                color: viewMode === 'tree' ? '#1e293b' : '#64748b',
                boxShadow: viewMode === 'tree' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <FolderTree size={14} /> Tree View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.35rem 0.65rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                border: 'none',
                borderRadius: 4,
                cursor: 'pointer',
                backgroundColor: viewMode === 'table' ? '#ffffff' : 'transparent',
                color: viewMode === 'table' ? '#1e293b' : '#64748b',
                boxShadow: viewMode === 'table' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <List size={14} /> Table View
            </button>
          </div>

          <ExportCsvButton
            filename="Account_Group_Master_Export.csv"
            columns={ACCOUNT_GROUP_COLUMNS}
            recordLabel="account groups"
            companyId={selectedCompany?._id || ''}
            load={loadGroupsForExport}
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.825rem' }}
            iconSize={14}
          />

          {canCreate && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCopySingleModalOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
                title="Copy an accounting group"
              >
                <Copy size={14} /> Copy Group
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCopyMultipleModalOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
                title="Copy multiple groups"
              >
                <Layers size={14} /> Copy Multiple
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setMultipleModalOpen(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0.45rem 0.8rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
                title="Create multiple groups at once"
              >
                Multiple Groups
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleCreateOpen()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0.45rem 0.9rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                }}
              >
                <Plus size={15} /> Create Group
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #4f46e5' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Total Groups
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#1e293b', marginTop: 4 }}>
            {kpis.total}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
            Complete Chart of Groups
          </div>
        </div>

        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #0284c7' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Primary Groups
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0284c7', marginTop: 4 }}>
            {kpis.primary}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
            Top-level Balance Sheet & P&L Heads
          </div>
        </div>

        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #8b5cf6' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Sub Groups
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#8b5cf6', marginTop: 4 }}>
            {kpis.subGroups}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
            Categorized under parent groups
          </div>
        </div>

        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Active Groups
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#10b981', marginTop: 4 }}>
            {kpis.active}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
            Available for ledger creation
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'tree' ? (
        <div className="card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
              Accounting Groups Hierarchy
            </h3>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {['ALL', 'Assets', 'Liabilities', 'Income', 'Expenses'].map((nat) => (
                <button
                  key={nat}
                  type="button"
                  onClick={() => setSelectedNature(nat)}
                  style={{
                    padding: '0.25rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    borderRadius: 4,
                    border: '1px solid #e2e8f0',
                    backgroundColor: selectedNature === nat ? '#4f46e5' : '#ffffff',
                    color: selectedNature === nat ? '#ffffff' : '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  {nat}
                </button>
              ))}
            </div>
          </div>
          <GroupHierarchyTree
            roots={selectedNature === 'ALL' ? treeRoots : treeRoots.filter((r) => r.nature === selectedNature)}
            onDisplay={handleDisplayOpen}
            onAlter={canUpdate ? handleAlterOpen : undefined}
            onAddSubgroup={canCreate ? (parentGroup) => handleCreateOpen(parentGroup._id) : undefined}
          />
        </div>
      ) : (
        <div className="card" style={{ padding: '1.25rem' }}>
          {/* Filters Bar */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.75rem',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1rem',
            }}
          >
            {/* Search Input */}
            <div style={{ position: 'relative', minWidth: 260, flex: '1 1 260px' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                type="text"
                className="form-input"
                placeholder="Search by Group Name, Code, or Alias..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ paddingLeft: '2rem' }}
              />
            </div>

            {/* Filter Dropdowns */}
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {/* Nature Filter */}
              <select
                className="form-select"
                value={selectedNature}
                onChange={(e) => {
                  setSelectedNature(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ width: 'auto', fontSize: '0.825rem' }}
              >
                <option value="ALL">All Natures</option>
                <option value="Assets">Assets</option>
                <option value="Liabilities">Liabilities</option>
                <option value="Direct Expenses">Direct Expenses</option>
                <option value="Indirect Expenses">Indirect Expenses</option>
                <option value="Direct Income">Direct Income</option>
                <option value="Indirect Income">Indirect Income</option>
              </select>

              {/* Parent Filter */}
              <select
                className="form-select"
                value={selectedParentFilter}
                onChange={(e) => {
                  setSelectedParentFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ width: 'auto', fontSize: '0.825rem' }}
              >
                <option value="ALL">All Parents</option>
                <option value="PRIMARY">Primary Groups Only</option>
                {parentFilterOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Under: {opt.name}
                  </option>
                ))}
              </select>

              {/* Status Filter */}
              <select
                className="form-select"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ width: 'auto', fontSize: '0.825rem' }}
              >
                <option value="ALL">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <LoadingState message="Loading accounting groups..." />
          ) : sortedGroups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
              <Layers size={36} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
              <p style={{ margin: 0, fontWeight: 600 }}>No accounting groups found matching the filters.</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th
                      style={{ cursor: 'pointer', width: '12%' }}
                      onClick={() => handleSort('code')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        Group Code <ArrowUpDown size={12} />
                      </div>
                    </th>
                    <th
                      style={{ cursor: 'pointer', width: '25%' }}
                      onClick={() => handleSort('name')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        Group Name <ArrowUpDown size={12} />
                      </div>
                    </th>
                    <th
                      style={{ cursor: 'pointer', width: '20%' }}
                      onClick={() => handleSort('parent')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        Parent Group <ArrowUpDown size={12} />
                      </div>
                    </th>
                    <th
                      style={{ cursor: 'pointer', width: '12%' }}
                      onClick={() => handleSort('nature')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        Nature of Group <ArrowUpDown size={12} />
                      </div>
                    </th>
                    <th style={{ width: '12%' }}>Schedule No.</th>
                    <th
                      style={{ cursor: 'pointer', width: '10%' }}
                      onClick={() => handleSort('status')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        Status <ArrowUpDown size={12} />
                      </div>
                    </th>
                    <th style={{ textAlign: 'right', width: '9%' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedGroups.map((g) => {
                    const natColor = NATURE_COLORS[g.nature] || NATURE_COLORS.Assets;
                    const isActive = g.status !== 'inactive';
                    const parentName = g.parent
                      ? typeof g.parent === 'object'
                        ? g.parent.name
                        : g.parent
                      : 'Primary';

                    return (
                      <tr key={g._id}>
                        {/* Group Code */}
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#334155' }}>
                            {g.code || '—'}
                          </span>
                        </td>

                        {/* Group Name */}
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{g.name}</span>
                            {g.alias && (
                              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>({g.alias})</span>
                            )}
                            {g.isSystem && (
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  backgroundColor: '#dbeafe',
                                  color: '#1e40af',
                                }}
                                title="Predefined System Group"
                              >
                                System
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Parent Group */}
                        <td>
                          <span
                            style={{
                              color: g.parent ? '#334155' : '#0284c7',
                              fontWeight: g.parent ? 400 : 600,
                            }}
                          >
                            {parentName}
                          </span>
                        </td>

                        {/* Nature of Group */}
                        <td>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 12,
                              backgroundColor: natColor.bg,
                              color: natColor.text,
                              border: `1px solid ${natColor.border}`,
                            }}
                          >
                            {g.nature === 'Expenses'
                              ? g.affectsGrossProfit
                                ? 'Direct Expenses'
                                : 'Indirect Expenses'
                              : g.nature === 'Income'
                              ? g.affectsGrossProfit
                                ? 'Direct Income'
                                : 'Indirect Income'
                              : g.nature}
                          </span>
                        </td>

                        {/* Schedule No */}
                        <td>
                          {g.scheduleNumber ? (
                            <span style={{ fontSize: '0.8rem', color: '#0369a1', fontWeight: 600 }}>
                              {g.scheduleNumber}
                            </span>
                          ) : g.scheduleRequired ? (
                            <span style={{ fontSize: '0.8rem', color: '#0369a1', fontWeight: 600 }}>
                              Yes
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(g)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              padding: 0,
                              cursor: canUpdate ? 'pointer' : 'default',
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                            title={canUpdate ? 'Click to toggle status' : undefined}
                          >
                            <span
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 12,
                                backgroundColor: isActive ? '#ecfdf5' : '#fef2f2',
                                color: isActive ? '#047857' : '#b91c1c',
                                border: `1px solid ${isActive ? '#a7f3d0' : '#fecaca'}`,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                              }}
                            >
                              {isActive ? 'Active' : 'Inactive'}
                            </span>
                          </button>
                        </td>

                        {/* Actions */}
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.25rem 0.45rem', border: 'none', background: 'transparent' }}
                              onClick={() => handleDisplayOpen(g)}
                              title="View details"
                            >
                              <Eye size={15} style={{ color: '#475569' }} />
                            </button>

                            {canUpdate && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.25rem 0.45rem', border: 'none', background: 'transparent' }}
                                onClick={() => handleAlterOpen(g)}
                                title="Edit group"
                              >
                                <Edit2 size={15} style={{ color: '#2563eb' }} />
                              </button>
                            )}

                            {canDelete && !g.isSystem && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.25rem 0.45rem', border: 'none', background: 'transparent' }}
                                onClick={() => setDeleteConfirmGroup(g)}
                                title="Delete group"
                              >
                                <Trash2 size={15} style={{ color: '#dc2626' }} />
                              </button>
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

          {/* Pagination Controls */}
          {sortedGroups.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: '1.25rem',
                paddingTop: '0.75rem',
                borderTop: '1px solid #f1f5f9',
                fontSize: '0.825rem',
                color: '#64748b',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div>
                Showing{' '}
                <strong>
                  {pageSize === 'ALL'
                    ? sortedGroups.length
                    : Math.min((currentPage - 1) * pageSize + 1, sortedGroups.length)}
                </strong>{' '}
                to{' '}
                <strong>
                  {pageSize === 'ALL'
                    ? sortedGroups.length
                    : Math.min(currentPage * pageSize, sortedGroups.length)}
                </strong>{' '}
                of <strong>{sortedGroups.length}</strong> groups
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>Rows:</span>
                  <select
                    className="form-select"
                    value={pageSize}
                    onChange={(e) => {
                      const val = e.target.value === 'ALL' ? 'ALL' : Number(e.target.value);
                      setPageSize(val);
                      setCurrentPage(1);
                    }}
                    style={{ width: 'auto', padding: '0.2rem 0.5rem', fontSize: '0.8rem' }}
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value="ALL">All</option>
                  </select>
                </div>

                {pageSize !== 'ALL' && totalPages > 1 && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                    >
                      Prev
                    </button>
                    <span style={{ padding: '0.2rem 0.55rem', fontWeight: 600, color: '#1e293b' }}>
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {formModalOpen && (
        <GroupFormModal
          isOpen={formModalOpen}
          onClose={() => {
            setFormModalOpen(false);
            setEditingGroup(null);
            setInitialParentId('');
          }}
          companyId={selectedCompany._id}
          group={editingGroup}
          initialParentId={initialParentId}
          existingGroups={groups}
          onSuccess={handleFormSuccess}
        />
      )}

      {displayModalOpen && displayGroup && (
        <GroupDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setDisplayGroup(null);
          }}
          group={displayGroup}
          companyId={selectedCompany._id}
          onSwitchToAlter={(g) => handleAlterOpen(g)}
        />
      )}

      {multipleModalOpen && (
        <MultipleGroupModal
          isOpen={multipleModalOpen}
          onClose={() => setMultipleModalOpen(false)}
          companyId={selectedCompany._id}
          existingGroups={groups}
          onSuccess={handleMultipleSuccess}
        />
      )}

      {copySingleModalOpen && (
        <CopySingleGroupModal
          isOpen={copySingleModalOpen}
          onClose={() => setCopySingleModalOpen(false)}
          companies={companies}
          currentCompany={selectedCompany}
          currentCompanyId={selectedCompany?._id}
          onSuccess={(newGroup) => {
            showNotification(`Group "${newGroup?.name || 'Group'}" copied successfully.`);
            fetchGroups();
          }}
        />
      )}

      {copyMultipleModalOpen && (
        <CopyMultipleGroupsModal
          isOpen={copyMultipleModalOpen}
          onClose={() => setCopyMultipleModalOpen(false)}
          companies={companies}
          currentCompany={selectedCompany}
          currentCompanyId={selectedCompany?._id}
          onSuccess={(res) => {
            showNotification(res?.message || 'Groups copied successfully.');
            fetchGroups();
          }}
        />
      )}
    </div>
  );
}
