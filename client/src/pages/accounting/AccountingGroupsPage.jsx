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
  Building2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function AccountingGroupsPage() {
  const { selectedCompany, companies } = useCompany();
  const { isSuperAdmin, hasPermission } = useAuth();

  const [viewMode, setViewMode] = useState('tree'); // 'tree' | 'table'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNature, setSelectedNature] = useState('ALL');
  const [selectedType, setSelectedType] = useState('ALL'); // 'ALL' | 'SYSTEM' | 'CUSTOM'

  const [groups, setGroups] = useState([]);
  const [treeRoots, setTreeRoots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);

  // Modal states
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [initialParentId, setInitialParentId] = useState('');

  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [displayGroup, setDisplayGroup] = useState(null);

  const [multipleModalOpen, setMultipleModalOpen] = useState(false);
  const [copySingleModalOpen, setCopySingleModalOpen] = useState(false);
  const [copyMultipleModalOpen, setCopyMultipleModalOpen] = useState(false);

  const canManage = isSuperAdmin || hasPermission('accounting_groups.create') || hasPermission('accounting_groups.update');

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
    setFeedback({ message: msg, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleCreateOpen = (parentId = '') => {
    setEditingGroup(null);
    setInitialParentId(parentId);
    setFormModalOpen(true);
  };

  const handleAlterOpen = (group) => {
    setEditingGroup(group);
    setFormModalOpen(true);
  };

  const handleDisplayOpen = (group) => {
    setDisplayGroup(group);
    setDisplayModalOpen(true);
  };

  const handleFormSuccess = (savedGroup, metadata) => {
    if (metadata?.deletedId) {
      showNotification('Accounting group deleted successfully.');
    } else if (editingGroup) {
      showNotification(`Group "${savedGroup?.name || 'Group'}" altered successfully.`);
    } else {
      showNotification(`Group "${savedGroup?.name || 'Group'}" created successfully.`);
    }
    fetchGroups();
  };

  const handleMultipleSuccess = (createdList) => {
    showNotification(`${createdList.length} groups created successfully.`);
    fetchGroups();
  };

  // Filtered groups for table view
  const filteredTableGroups = useMemo(() => {
    return groups.filter((g) => {
      // Search filter
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesName = g.name.toLowerCase().includes(term);
        const matchesAlias = g.alias && g.alias.toLowerCase().includes(term);
        const matchesCode = g.code && g.code.toLowerCase().includes(term);
        const matchesParent = g.parent && g.parent.name.toLowerCase().includes(term);
        if (!matchesName && !matchesAlias && !matchesCode && !matchesParent) return false;
      }
      // Nature filter
      if (selectedNature !== 'ALL' && g.nature !== selectedNature) return false;
      // Type filter
      if (selectedType === 'SYSTEM' && !g.isSystem) return false;
      if (selectedType === 'CUSTOM' && g.isSystem) return false;

      return true;
    });
  }, [groups, searchTerm, selectedNature, selectedType]);

  // Tree filter
  const filteredTreeRoots = useMemo(() => {
    if (selectedNature === 'ALL') return treeRoots;
    return treeRoots.filter((r) => r.nature === selectedNature);
  }, [treeRoots, selectedNature]);

  // Stats summary counts
  const stats = useMemo(() => {
    const total = groups.length;
    const system = groups.filter((g) => g.isSystem).length;
    const custom = total - system;
    const assets = groups.filter((g) => g.nature === 'Assets').length;
    const liabilities = groups.filter((g) => g.nature === 'Liabilities').length;
    const income = groups.filter((g) => g.nature === 'Income').length;
    const expenses = groups.filter((g) => g.nature === 'Expenses').length;
    return { total, system, custom, assets, liabilities, income, expenses };
  }, [groups]);

  if (!selectedCompany) {
    return (
      <div className="page-container">
        <EmptyState
          icon={Building2}
          title="No Company Selected"
          description="Please choose an active company from the top selector bar to access and manage its Chart of Accounting Groups."
        />
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* Toast Notification */}
      {feedback && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: feedback.type === 'error' ? '#fef2f2' : '#ecfdf5',
            border: feedback.type === 'error' ? '1px solid #fecaca' : '1px solid #a7f3d0',
            color: feedback.type === 'error' ? '#b91c1c' : '#047857',
            padding: '0.65rem 1rem',
            borderRadius: 8,
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.85rem',
            fontWeight: 600,
          }}
        >
          {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{feedback.message}</span>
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
            Tally.ERP 9 28 Predefined Hierarchy & Custom Multi-Tier Groups for{' '}
            <strong>{selectedCompany.name}</strong>
          </p>
        </div>

        <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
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
                color: viewMode === 'tree' ? '#2563eb' : '#64748b',
                boxShadow: viewMode === 'tree' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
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
                color: viewMode === 'table' ? '#2563eb' : '#64748b',
                boxShadow: viewMode === 'table' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
              }}
            >
              <List size={14} /> Table View
            </button>
          </div>

          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCopySingleModalOpen(true)}
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: 5 }}
                title="Copy a single group from another company"
              >
                <Copy size={14} /> Copy Group
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCopyMultipleModalOpen(true)}
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: 5 }}
                title="Copy multiple groups from another company"
              >
                <Layers size={14} /> Copy Multiple
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setMultipleModalOpen(true)}
                style={{ padding: '0.45rem 0.8rem', fontSize: '0.825rem' }}
              >
                Multiple Groups
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleCreateOpen()}
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem' }}
              >
                <Plus size={15} /> Create Group
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Total Groups</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>{stats.total}</div>
          <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{stats.system} System • {stats.custom} Custom</div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600, textTransform: 'uppercase' }}>Assets</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1d4ed8' }}>{stats.assets}</div>
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Balance Sheet</div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #c7d2fe', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#4338ca', fontWeight: 600, textTransform: 'uppercase' }}>Liabilities</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#4338ca' }}>{stats.liabilities}</div>
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Balance Sheet & Capital</div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #a7f3d0', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>Income</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#047857' }}>{stats.income}</div>
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Trading & Profit/Loss</div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #fde68a', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 600, textTransform: 'uppercase' }}>Expenses</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b45309' }}>{stats.expenses}</div>
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Direct & Overhead Overheads</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          backgroundColor: '#ffffff',
          padding: '0.75rem 1rem',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, maxWidth: 360 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              padding: '0.35rem 0.65rem',
              width: '100%',
            }}
          >
            <Search size={15} style={{ color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search group name, alias, code..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '0.825rem',
                width: '100%',
                color: '#1e293b',
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: '0.75rem' }}
              >
                \u2715
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Nature filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Nature:</span>
            <select
              className="form-select"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={selectedNature}
              onChange={(e) => setSelectedNature(e.target.value)}
            >
              <option value="ALL">All Natures ({stats.total})</option>
              <option value="Assets">Assets ({stats.assets})</option>
              <option value="Liabilities">Liabilities ({stats.liabilities})</option>
              <option value="Income">Income ({stats.income})</option>
              <option value="Expenses">Expenses ({stats.expenses})</option>
            </select>
          </div>

          {/* Type filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Type:</span>
            <select
              className="form-select"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
            >
              <option value="ALL">All Types</option>
              <option value="SYSTEM">Tally Predefined ({stats.system})</option>
              <option value="CUSTOM">User Custom ({stats.custom})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main View Area */}
      {loading ? (
        <LoadingState message="Loading accounting groups & hierarchy..." />
      ) : error ? (
        <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', padding: '1rem', borderRadius: 8, color: '#b91c1c' }}>
          {error}
        </div>
      ) : viewMode === 'tree' ? (
        /* Hierarchy Tree View */
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <GroupHierarchyTree
            roots={filteredTreeRoots}
            searchTerm={searchTerm}
            onDisplay={handleDisplayOpen}
            onAlter={handleAlterOpen}
            onAddSubgroup={(node) => handleCreateOpen(node._id)}
          />
        </div>
      ) : (
        /* Table View */
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '28%' }}>Group Name</th>
                <th style={{ width: '12%' }}>Alias / Code</th>
                <th style={{ width: '22%' }}>Parent (Under)</th>
                <th style={{ width: '12%' }}>Nature</th>
                <th style={{ width: '14%' }}>Classification</th>
                <th style={{ textAlign: 'right', width: '12%' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTableGroups.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No accounting groups match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredTableGroups.map((g) => {
                  const color = NATURE_COLORS[g.nature] || NATURE_COLORS.Assets;
                  return (
                    <tr key={g._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{g.name}</span>
                          {g.isSystem && (
                            <span title="Predefined Tally Group">
                              <Shield size={12} style={{ color: '#2563eb' }} />
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ color: '#64748b', fontSize: '0.8rem' }}>
                        {g.code || g.alias ? `${g.code || ''} ${g.alias ? `(${g.alias})` : ''}` : '—'}
                      </td>
                      <td>
                        {g.parent ? (
                          <span style={{ color: '#334155', fontWeight: 500 }}>{g.parent.name}</span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.8rem' }}>
                            ■ Primary Group
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 12,
                            backgroundColor: color.bg,
                            color: color.text,
                            border: `1px solid ${color.border}`,
                          }}
                        >
                          {g.nature}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {g.affectsGrossProfit ? (
                            <span style={{ fontSize: '0.7rem', color: '#b91c1c', fontWeight: 600 }}>
                              Gross Profit (Trading)
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              {g.nature === 'Income' || g.nature === 'Expenses' ? 'Net Profit (P&L)' : 'Balance Sheet'}
                            </span>
                          )}
                          {g.isSubLedger && (
                            <span style={{ fontSize: '0.68rem', color: '#047857' }}>Sub-Ledger</span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                            title="Display Details"
                            onClick={() => handleDisplayOpen(g)}
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                            title="Alter Group"
                            onClick={() => handleAlterOpen(g)}
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: '#2563eb' }}
                            title="Add Subgroup under this group"
                            onClick={() => handleCreateOpen(g._id)}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <GroupFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        companyId={selectedCompany._id}
        group={editingGroup}
        initialParentId={initialParentId}
        existingGroups={groups}
        onSuccess={handleFormSuccess}
      />

      <GroupDisplayModal
        isOpen={displayModalOpen}
        onClose={() => setDisplayModalOpen(false)}
        group={displayGroup}
        companyId={selectedCompany._id}
        onSwitchToAlter={handleAlterOpen}
      />

      <MultipleGroupModal
        isOpen={multipleModalOpen}
        onClose={() => setMultipleModalOpen(false)}
        companyId={selectedCompany._id}
        existingGroups={groups}
        onSuccess={handleMultipleSuccess}
      />

      <CopySingleGroupModal
        isOpen={copySingleModalOpen}
        onClose={() => setCopySingleModalOpen(false)}
        companies={companies}
        currentCompany={selectedCompany}
        onSuccess={(newGroup) => {
          showNotification(`Group "${newGroup.name}" copied successfully.`);
          fetchGroups();
        }}
      />

      <CopyMultipleGroupsModal
        isOpen={copyMultipleModalOpen}
        onClose={() => setCopyMultipleModalOpen(false)}
        companies={companies}
        currentCompany={selectedCompany}
        onSuccess={() => {
          showNotification('Groups copied successfully.');
          fetchGroups();
        }}
      />
    </div>
  );
}
