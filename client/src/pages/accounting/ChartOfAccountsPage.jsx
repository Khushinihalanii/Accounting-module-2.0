import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getChartOfAccounts, listLedgers } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import LedgerFormModal from './LedgerFormModal.jsx';
import LedgerDisplayModal from './LedgerDisplayModal.jsx';
import GroupFormModal from './GroupFormModal.jsx';
import GroupDisplayModal from './GroupDisplayModal.jsx';
import ImportAccountsModal from './ImportAccountsModal.jsx';
import { LoadingState, EmptyState } from '../../components/common/Feedback.jsx';
import {
  FolderTree,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Plus,
  Upload,
  Search,
  Eye,
  Edit2,
  Shield,
  Layers,
  FileText,
  Filter,
  CheckCircle2,
  Folder,
  ArrowUpDown,
  ChevronsDown,
  ChevronsUp,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function ChartOfAccountsPage() {
  const { selectedCompany } = useCompany();
  const { isSuperAdmin, hasPermission } = useAuth();

  const [activeTab, setActiveTab] = useState('tree'); // 'tree' | 'groups' | 'ledgers'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNature, setSelectedNature] = useState('ALL');

  // Tree data
  const [hierarchyData, setHierarchyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Expanded nodes map: Set of group IDs
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // Modals state
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [createLedgerModalOpen, setCreateLedgerModalOpen] = useState(false);
  const [alterLedgerModalOpen, setAlterLedgerModalOpen] = useState(false);
  const [displayLedgerModalOpen, setDisplayLedgerModalOpen] = useState(false);
  const [selectedLedger, setSelectedLedger] = useState(null);
  const [selectedParentGroupIdForLedger, setSelectedParentGroupIdForLedger] = useState(null);

  const [createGroupModalOpen, setCreateGroupModalOpen] = useState(false);
  const [alterGroupModalOpen, setAlterGroupModalOpen] = useState(false);
  const [displayGroupModalOpen, setDisplayGroupModalOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [initialParentGroupId, setInitialParentGroupId] = useState('');

  const canManageLedgers = isSuperAdmin || hasPermission('ledgers.create') || hasPermission('ledgers.update');
  const canManageGroups = isSuperAdmin || hasPermission('accounting_groups.create') || hasPermission('accounting_groups.update');

  const fetchChartOfAccounts = useCallback(async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError(null);

    try {
      const res = await getChartOfAccounts(selectedCompany._id);
      const data = res.data || res;
      setHierarchyData(data);

      // Default: Expand primary root nodes
      const initialExpanded = new Set();
      (data.roots || []).forEach((r) => {
        initialExpanded.add(r._id.toString());
      });
      setExpandedNodes(initialExpanded);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load Chart of Accounts.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id]);

  useEffect(() => {
    fetchChartOfAccounts();
  }, [fetchChartOfAccounts]);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  // Expand / Collapse Node
  const toggleNode = (nodeId) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  // Expand All / Collapse All
  const handleExpandAll = () => {
    if (!hierarchyData?.roots) return;
    const allIds = new Set();
    const collectIds = (nodes) => {
      for (const n of nodes) {
        allIds.add(n._id.toString());
        if (n.subgroups && n.subgroups.length > 0) {
          collectIds(n.subgroups);
        }
      }
    };
    collectIds(hierarchyData.roots);
    setExpandedNodes(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedNodes(new Set());
  };

  // Quick action helpers
  const handleCreateLedgerUnderGroup = (groupId) => {
    setSelectedLedger(null);
    setSelectedParentGroupIdForLedger(groupId);
    setCreateLedgerModalOpen(true);
  };

  const handleDisplayLedger = (l) => {
    setSelectedLedger(l);
    setDisplayLedgerModalOpen(true);
  };

  const handleAlterLedger = (l) => {
    setSelectedLedger(l);
    setAlterLedgerModalOpen(true);
  };

  const handleSwitchFromDisplayToAlterLedger = (l) => {
    setDisplayLedgerModalOpen(false);
    setSelectedLedger(l);
    setAlterLedgerModalOpen(true);
  };

  const handleDisplayGroup = (g) => {
    setSelectedGroup(g);
    setDisplayGroupModalOpen(true);
  };

  const handleAlterGroup = (g) => {
    setSelectedGroup(g);
    setAlterGroupModalOpen(true);
  };

  const handleCreateSubgroup = (parentId) => {
    setSelectedGroup(null);
    setInitialParentGroupId(parentId);
    setCreateGroupModalOpen(true);
  };

  // Filter hierarchy by search term and selected nature
  const filteredRoots = useMemo(() => {
    if (!hierarchyData?.roots) return [];

    const matchesSearch = (str) => {
      if (!searchTerm) return true;
      return str && str.toLowerCase().includes(searchTerm.toLowerCase());
    };

    const filterNode = (node) => {
      // Nature filter
      if (selectedNature !== 'ALL' && node.nature !== selectedNature) {
        return null;
      }

      // Filter ledgers
      const matchingLedgers = (node.ledgers || []).filter((l) => {
        return (
          matchesSearch(l.name) ||
          matchesSearch(l.alias) ||
          matchesSearch(l.code) ||
          matchesSearch(node.name)
        );
      });

      // Recursively filter subgroups
      const matchingSubgroups = (node.subgroups || [])
        .map(filterNode)
        .filter(Boolean);

      const isNodeMatch =
        matchesSearch(node.name) ||
        matchesSearch(node.alias) ||
        matchesSearch(node.code);

      if (isNodeMatch || matchingLedgers.length > 0 || matchingSubgroups.length > 0) {
        return {
          ...node,
          subgroups: matchingSubgroups,
          ledgers: searchTerm ? matchingLedgers : node.ledgers,
        };
      }

      return null;
    };

    return hierarchyData.roots.map(filterNode).filter(Boolean);
  }, [hierarchyData, searchTerm, selectedNature]);

  // Auto-expand nodes when searching
  useEffect(() => {
    if (searchTerm.trim() && hierarchyData?.roots) {
      const matchingIds = new Set();
      const traverse = (nodes) => {
        for (const n of nodes) {
          matchingIds.add(n._id.toString());
          if (n.subgroups && n.subgroups.length > 0) {
            traverse(n.subgroups);
          }
        }
      };
      traverse(filteredRoots);
      setExpandedNodes(matchingIds);
    }
  }, [searchTerm, filteredRoots]);

  if (!selectedCompany) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Please select an active company to view its Chart of Accounts.
      </div>
    );
  }

  return (
    <div className="page-container" style={{ padding: '1.25rem' }}>
      {/* Top Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Chart of Accounts
            </h1>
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
              List of Ledgers (Tally-Style)
            </span>
          </div>
          <p className="page-subtitle" style={{ marginTop: 2, fontSize: '0.85rem', color: '#64748b' }}>
            Complete accounting hierarchy of groups & ledgers for <strong>{selectedCompany.name}</strong>
          </p>
        </div>

        {/* Header Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {canManageLedgers && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setImportModalOpen(true)}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                color: '#1e293b',
                fontWeight: 600,
              }}
            >
              <Upload size={14} style={{ color: '#2563eb' }} /> Import Accounts
            </button>
          )}

          {canManageGroups && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSelectedGroup(null);
                setInitialParentGroupId('');
                setCreateGroupModalOpen(true);
              }}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FolderTree size={14} /> Create Group
            </button>
          )}

          {canManageLedgers && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setSelectedLedger(null);
                setSelectedParentGroupIdForLedger(null);
                setCreateLedgerModalOpen(true);
              }}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Plus size={15} /> Create Ledger
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Header */}
      {hierarchyData?.stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Groups
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
              {hierarchyData.totalGroups}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>28 Predefined + Custom</div>
          </div>

          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Ledgers
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
              {hierarchyData.totalLedgers}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              {hierarchyData.stats.system} System • {hierarchyData.stats.custom} Custom
            </div>
          </div>

          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Opening Debit (Dr)
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#1d4ed8' }}>
              {formatCurrency(hierarchyData.stats.totalDr)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Total Debit Balances</div>
          </div>

          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Opening Credit (Cr)
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857' }}>
              {formatCurrency(hierarchyData.stats.totalCr)}
            </div>
            <div style={{ fontSize: '0.72rem', color: hierarchyData.stats.isBalanced ? '#047857' : '#b91c1c' }}>
              {hierarchyData.stats.isBalanced ? '✓ Balanced Books' : `Diff: ${formatCurrency(hierarchyData.stats.netDifference)}`}
            </div>
          </div>
        </div>
      )}

      {/* Control Bar: Search, Nature Filters, View Tabs, Expand/Collapse */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.65rem 1rem',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        {/* Left: View Tabs */}
        <div style={{ display: 'flex', gap: 4, backgroundColor: '#f1f5f9', padding: 3, borderRadius: 6 }}>
          <button
            type="button"
            onClick={() => setActiveTab('tree')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0.35rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: activeTab === 'tree' ? 700 : 500,
              backgroundColor: activeTab === 'tree' ? '#ffffff' : 'transparent',
              color: activeTab === 'tree' ? '#2563eb' : '#64748b',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              boxShadow: activeTab === 'tree' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
            }}
          >
            <FolderTree size={14} /> Hierarchical Tree (Tally List)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0.35rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: activeTab === 'groups' ? 700 : 500,
              backgroundColor: activeTab === 'groups' ? '#ffffff' : 'transparent',
              color: activeTab === 'groups' ? '#2563eb' : '#64748b',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              boxShadow: activeTab === 'groups' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
            }}
          >
            <Layers size={14} /> Groups View
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledgers')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0.35rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: activeTab === 'ledgers' ? 700 : 500,
              backgroundColor: activeTab === 'ledgers' ? '#ffffff' : 'transparent',
              color: activeTab === 'ledgers' ? '#2563eb' : '#64748b',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              boxShadow: activeTab === 'ledgers' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
            }}
          >
            <BookOpen size={14} /> Ledgers View
          </button>
        </div>

        {/* Right: Search, Filter & Expand/Collapse */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {/* Search Bar */}
          <div style={{ position: 'relative', width: 240 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search group or ledger..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-input"
              style={{ height: '34px', paddingLeft: '2rem', fontSize: '0.8rem', width: '100%' }}
            />
          </div>

          {/* Nature Filter */}
          <select
            className="form-select"
            value={selectedNature}
            onChange={(e) => setSelectedNature(e.target.value)}
            style={{ height: '34px', fontSize: '0.8rem', width: 140 }}
          >
            <option value="ALL">All Natures</option>
            <option value="Assets">Assets</option>
            <option value="Liabilities">Liabilities</option>
            <option value="Income">Income</option>
            <option value="Expenses">Expenses</option>
          </select>

          {/* Tree view expand / collapse buttons */}
          {activeTab === 'tree' && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExpandAll}
                title="Expand All Groups"
                style={{ height: '34px', padding: '0 0.5rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <ChevronsDown size={14} /> Expand All
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCollapseAll}
                title="Collapse All Groups"
                style={{ height: '34px', padding: '0 0.5rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <ChevronsUp size={14} /> Collapse
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <LoadingState message="Loading hierarchical Chart of Accounts..." />
      ) : error ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: '#ef4444', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #fee2e2' }}>
          <AlertCircle size={24} style={{ margin: '0 auto 0.5rem' }} />
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={fetchChartOfAccounts} style={{ marginTop: '0.5rem' }}>
            Retry Loading
          </button>
        </div>
      ) : (
        <>
          {/* TAB 1: COMPLETE HIERARCHICAL TREE VIEW (TALLY LIST OF LEDGERS) */}
          {activeTab === 'tree' && (
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '1rem',
                minHeight: '400px',
              }}
            >
              {filteredRoots.length === 0 ? (
                <EmptyState
                  title="No Matching Accounts Found"
                  description={searchTerm ? `No groups or ledgers match "${searchTerm}".` : 'No accounts available in this company.'}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filteredRoots.map((rootNode) => (
                    <AccountTreeNode
                      key={rootNode._id}
                      node={rootNode}
                      level={0}
                      expandedNodes={expandedNodes}
                      toggleNode={toggleNode}
                      searchTerm={searchTerm}
                      formatCurrency={formatCurrency}
                      canManageLedgers={canManageLedgers}
                      canManageGroups={canManageGroups}
                      onDisplayLedger={handleDisplayLedger}
                      onAlterLedger={handleAlterLedger}
                      onCreateLedgerUnderGroup={handleCreateLedgerUnderGroup}
                      onDisplayGroup={handleDisplayGroup}
                      onAlterGroup={handleAlterGroup}
                      onCreateSubgroup={handleCreateSubgroup}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: GROUPS VIEW */}
          {activeTab === 'groups' && (
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
              <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Group Name</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Parent Group</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Nature</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Classification</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Ledger Count</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoots.map((root) => (
                    <FlatGroupRow
                      key={root._id}
                      group={root}
                      canManage={canManageGroups}
                      canManageLedgers={canManageLedgers}
                      onDisplay={handleDisplayGroup}
                      onAlter={handleAlterGroup}
                      onCreateSubgroup={handleCreateSubgroup}
                      onCreateLedger={handleCreateLedgerUnderGroup}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: LEDGERS VIEW */}
          {activeTab === 'ledgers' && (
            <FlatLedgersTable
              companyId={selectedCompany._id}
              searchTerm={searchTerm}
              selectedNature={selectedNature}
              canManage={canManageLedgers}
              onDisplay={handleDisplayLedger}
              onAlter={handleAlterLedger}
              onCreate={() => {
                setSelectedLedger(null);
                setCreateLedgerModalOpen(true);
              }}
              formatCurrency={formatCurrency}
            />
          )}
        </>
      )}

      {/* MODALS */}
      <ImportAccountsModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        companyId={selectedCompany._id}
        onImportSuccess={() => {
          fetchChartOfAccounts();
        }}
      />

      <LedgerFormModal
        isOpen={createLedgerModalOpen || alterLedgerModalOpen}
        onClose={() => {
          setCreateLedgerModalOpen(false);
          setAlterLedgerModalOpen(false);
          setSelectedLedger(null);
          setSelectedParentGroupIdForLedger(null);
        }}
        companyId={selectedCompany._id}
        ledger={alterLedgerModalOpen ? selectedLedger : null}
        initialGroupId={selectedParentGroupIdForLedger}
        onSaved={() => fetchChartOfAccounts()}
      />

      <LedgerDisplayModal
        isOpen={displayLedgerModalOpen}
        onClose={() => {
          setDisplayLedgerModalOpen(false);
          setSelectedLedger(null);
        }}
        companyId={selectedCompany._id}
        ledger={selectedLedger}
        onSwitchToAlter={canManageLedgers ? handleSwitchFromDisplayToAlterLedger : null}
      />

      <GroupFormModal
        isOpen={createGroupModalOpen || alterGroupModalOpen}
        onClose={() => {
          setCreateGroupModalOpen(false);
          setAlterGroupModalOpen(false);
          setSelectedGroup(null);
          setInitialParentGroupId('');
        }}
        companyId={selectedCompany._id}
        group={alterGroupModalOpen ? selectedGroup : null}
        initialParentId={initialParentGroupId}
        onSuccess={() => fetchChartOfAccounts()}
      />

      <GroupDisplayModal
        isOpen={displayGroupModalOpen}
        onClose={() => {
          setDisplayGroupModalOpen(false);
          setSelectedGroup(null);
        }}
        companyId={selectedCompany._id}
        group={selectedGroup}
        onSwitchToAlter={canManageGroups ? handleAlterGroup : null}
      />
    </div>
  );
}

/**
 * Account Tree Node (Renders group with its subgroups and nested ledgers)
 */
function AccountTreeNode({
  node,
  level = 0,
  expandedNodes,
  toggleNode,
  searchTerm,
  formatCurrency,
  canManageLedgers,
  canManageGroups,
  onDisplayLedger,
  onAlterLedger,
  onCreateLedgerUnderGroup,
  onDisplayGroup,
  onAlterGroup,
  onCreateSubgroup,
}) {
  const isExpanded = expandedNodes.has(node._id.toString());
  const hasSubgroups = node.subgroups && node.subgroups.length > 0;
  const hasLedgers = node.ledgers && node.ledgers.length > 0;
  const hasChildren = hasSubgroups || hasLedgers;
  const color = NATURE_COLORS[node.nature] || NATURE_COLORS.Assets;

  return (
    <div style={{ marginLeft: level > 0 ? 22 : 0, marginTop: 3 }}>
      {/* Group Node Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.45rem 0.75rem',
          borderRadius: 6,
          backgroundColor: level === 0 ? '#f8fafc' : '#ffffff',
          border: '1px solid #e2e8f0',
          transition: 'background-color 0.15s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = '#f1f5f9';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = level === 0 ? '#f8fafc' : '#ffffff';
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          {/* Expand / Collapse Chevron */}
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleNode(node._id.toString())}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
                alignItems: 'center',
                color: '#64748b',
              }}
              title={isExpanded ? 'Collapse' : 'Expand'}
            >
              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          ) : (
            <div style={{ width: 20 }} />
          )}

          {/* Group Folder Icon */}
          <span style={{ color: node.isSystem ? '#2563eb' : '#059669', display: 'flex', alignItems: 'center' }}>
            {hasChildren ? <FolderTree size={16} /> : <Folder size={15} />}
          </span>

          {/* Group Name */}
          <span
            style={{
              fontWeight: level === 0 ? 700 : 600,
              fontSize: level === 0 ? '0.9rem' : '0.85rem',
              color: '#0f172a',
              cursor: 'pointer',
            }}
            onClick={() => onDisplayGroup(node)}
            title="Click to view group details"
          >
            {node.name}
          </span>

          {node.alias && (
            <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic' }}>
              ({node.alias})
            </span>
          )}

          {/* Nature Badge */}
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              padding: '1px 7px',
              borderRadius: 10,
              backgroundColor: color.bg,
              color: color.text,
              border: `1px solid ${color.border}`,
            }}
          >
            {node.nature}
          </span>

          {/* Count Badge */}
          <span
            style={{
              fontSize: '0.68rem',
              color: '#64748b',
              backgroundColor: '#f1f5f9',
              padding: '1px 6px',
              borderRadius: 8,
            }}
          >
            {node.totalLedgersCount} ledger{node.totalLedgersCount === 1 ? '' : 's'}
          </span>
        </div>

        {/* Right side: Balances & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          {/* Subgroup/Direct Rollup Balances */}
          {((node.totalClosingDr !== undefined ? node.totalClosingDr : node.totalDr) > 0 ||
            (node.totalClosingCr !== undefined ? node.totalClosingCr : node.totalCr) > 0) && (
            <div style={{ fontSize: '0.75rem', fontWeight: 600, display: 'flex', gap: 8 }}>
              {(node.totalClosingDr !== undefined ? node.totalClosingDr : node.totalDr) > 0 && (
                <span style={{ color: '#1d4ed8' }}>
                  Dr: {formatCurrency(node.totalClosingDr !== undefined ? node.totalClosingDr : node.totalDr)}
                </span>
              )}
              {(node.totalClosingCr !== undefined ? node.totalClosingCr : node.totalCr) > 0 && (
                <span style={{ color: '#047857' }}>
                  Cr: {formatCurrency(node.totalClosingCr !== undefined ? node.totalClosingCr : node.totalCr)}
                </span>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {canManageLedgers && (
              <button
                type="button"
                onClick={() => onCreateLedgerUnderGroup(node._id.toString())}
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#2563eb',
                  cursor: 'pointer',
                  padding: '2px 5px',
                  borderRadius: 4,
                  fontSize: '0.72rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
                title={`Create Ledger under ${node.name}`}
              >
                <Plus size={13} /> Ledger
              </button>
            )}

            {canManageGroups && (
              <button
                type="button"
                onClick={() => onCreateSubgroup(node._id.toString())}
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#475569',
                  cursor: 'pointer',
                  padding: '2px 5px',
                  borderRadius: 4,
                  fontSize: '0.72rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
                title={`Create Subgroup under ${node.name}`}
              >
                <Plus size={13} /> Subgroup
              </button>
            )}

            <button
              type="button"
              onClick={() => onDisplayGroup(node)}
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: '#64748b',
                cursor: 'pointer',
                padding: 4,
                borderRadius: 4,
              }}
              title="Display Group Details"
            >
              <Eye size={14} />
            </button>

            {canManageGroups && !node.isSystem && (
              <button
                type="button"
                onClick={() => onAlterGroup(node)}
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#2563eb',
                  cursor: 'pointer',
                  padding: 4,
                  borderRadius: 4,
                }}
                title="Alter Group"
              >
                <Edit2 size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Expanded Content: Subgroups and Child Ledgers */}
      {isExpanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {/* 1. Direct Ledgers under this Group */}
          {hasLedgers && (
            <div style={{ marginLeft: 24, marginTop: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {node.ledgers.map((ledger) => (
                <div
                  key={ledger._id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.35rem 0.65rem',
                    backgroundColor: '#ffffff',
                    border: '1px solid #f1f5f9',
                    borderRadius: 4,
                    fontSize: '0.8rem',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#f8fafc';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#ffffff';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <BookOpen size={14} style={{ color: '#64748b' }} />
                    <span
                      style={{ fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}
                      onClick={() => onDisplayLedger(ledger)}
                      title="Click to view ledger details"
                    >
                      {ledger.name}
                    </span>

                    {ledger.alias && (
                      <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                        ({ledger.alias})
                      </span>
                    )}

                    {ledger.isSystem && (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          backgroundColor: '#dbeafe',
                          color: '#1e40af',
                          padding: '1px 6px',
                          borderRadius: 8,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                        }}
                      >
                        <Shield size={10} /> Predefined
                      </span>
                    )}

                    {!ledger.isActive && (
                      <span style={{ fontSize: '0.65rem', color: '#b91c1c', fontWeight: 600 }}>
                        • Inactive
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{ fontWeight: 600, color: (ledger.closingBalanceType || ledger.openingBalanceType) === 'Dr' ? '#1d4ed8' : '#047857' }}>
                      {formatCurrency(ledger.closingBalance !== undefined ? ledger.closingBalance : ledger.openingBalance)}{' '}
                      <span style={{ fontSize: '0.7rem' }}>{ledger.closingBalanceType || ledger.openingBalanceType}</span>
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        onClick={() => onDisplayLedger(ledger)}
                        style={{
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: '#64748b',
                          cursor: 'pointer',
                          padding: 3,
                          borderRadius: 3,
                        }}
                        title="Display Ledger"
                      >
                        <Eye size={13} />
                      </button>

                      {canManageLedgers && (
                        <button
                          type="button"
                          onClick={() => onAlterLedger(ledger)}
                          style={{
                            border: 'none',
                            backgroundColor: 'transparent',
                            color: '#2563eb',
                            cursor: 'pointer',
                            padding: 3,
                            borderRadius: 3,
                          }}
                          title="Alter Ledger"
                        >
                          <Edit2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. Nested Subgroups */}
          {hasSubgroups &&
            node.subgroups.map((subNode) => (
              <AccountTreeNode
                key={subNode._id}
                node={subNode}
                level={level + 1}
                expandedNodes={expandedNodes}
                toggleNode={toggleNode}
                searchTerm={searchTerm}
                formatCurrency={formatCurrency}
                canManageLedgers={canManageLedgers}
                canManageGroups={canManageGroups}
                onDisplayLedger={onDisplayLedger}
                onAlterLedger={onAlterLedger}
                onCreateLedgerUnderGroup={onCreateLedgerUnderGroup}
                onDisplayGroup={onDisplayGroup}
                onAlterGroup={onAlterGroup}
                onCreateSubgroup={onCreateSubgroup}
              />
            ))}
        </div>
      )}
    </div>
  );
}

/**
 * Flat row for Groups view
 */
function FlatGroupRow({
  group,
  canManage,
  canManageLedgers,
  onDisplay,
  onAlter,
  onCreateSubgroup,
  onCreateLedger,
}) {
  const color = NATURE_COLORS[group.nature] || NATURE_COLORS.Assets;

  return (
    <React.Fragment>
      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
        <td style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Folder size={15} style={{ color: group.isSystem ? '#2563eb' : '#059669' }} />
            <span>{group.name}</span>
            {group.isSystem && (
              <span
                style={{
                  fontSize: '0.65rem',
                  backgroundColor: '#dbeafe',
                  color: '#1e40af',
                  padding: '1px 5px',
                  borderRadius: 6,
                  fontWeight: 600,
                }}
              >
                Predefined
              </span>
            )}
          </div>
        </td>
        <td style={{ padding: '0.65rem 1rem', color: '#64748b' }}>
          {group.parent ? group.parent.name : '— Primary (Top-level)'}
        </td>
        <td style={{ padding: '0.65rem 1rem' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              padding: '2px 7px',
              borderRadius: 10,
              backgroundColor: color.bg,
              color: color.text,
              border: `1px solid ${color.border}`,
            }}
          >
            {group.nature}
          </span>
        </td>
        <td style={{ padding: '0.65rem 1rem', textAlign: 'center', fontSize: '0.75rem', color: '#64748b' }}>
          {group.affectsGrossProfit ? 'Affects Gross Profit' : 'Normal / Net Profit'}
        </td>
        <td style={{ padding: '0.65rem 1rem', textAlign: 'center', fontWeight: 600, color: '#334155' }}>
          {group.totalLedgersCount || 0}
        </td>
        <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {canManageLedgers && (
              <button
                type="button"
                onClick={() => onCreateLedger(group._id.toString())}
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#2563eb',
                  cursor: 'pointer',
                  padding: 3,
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                }}
                title="Create Ledger"
              >
                <Plus size={13} /> Ledger
              </button>
            )}
            <button
              type="button"
              onClick={() => onDisplay(group)}
              style={{ border: 'none', backgroundColor: 'transparent', color: '#64748b', cursor: 'pointer', padding: 3 }}
              title="Display Group"
            >
              <Eye size={14} />
            </button>
            {canManage && !group.isSystem && (
              <button
                type="button"
                onClick={() => onAlter(group)}
                style={{ border: 'none', backgroundColor: 'transparent', color: '#2563eb', cursor: 'pointer', padding: 3 }}
                title="Alter Group"
              >
                <Edit2 size={14} />
              </button>
            )}
          </div>
        </td>
      </tr>
      {group.subgroups &&
        group.subgroups.map((sub) => (
          <FlatGroupRow
            key={sub._id}
            group={sub}
            canManage={canManage}
            canManageLedgers={canManageLedgers}
            onDisplay={onDisplay}
            onAlter={onAlter}
            onCreateSubgroup={onCreateSubgroup}
            onCreateLedger={onCreateLedger}
          />
        ))}
    </React.Fragment>
  );
}

/**
 * Flat Ledgers Table for Ledgers Tab in Chart of Accounts
 */
function FlatLedgersTable({
  companyId,
  searchTerm,
  selectedNature,
  canManage,
  onDisplay,
  onAlter,
  onCreate,
  formatCurrency,
}) {
  const [ledgers, setLedgers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    listLedgers(companyId)
      .then((res) => {
        const data = res.data || res;
        setLedgers(data.ledgers || []);
      })
      .finally(() => setLoading(false));
  }, [companyId]);

  const filtered = useMemo(() => {
    return ledgers.filter((l) => {
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesName = l.name.toLowerCase().includes(term);
        const matchesAlias = l.alias && l.alias.toLowerCase().includes(term);
        const matchesGroup = l.group && l.group.name.toLowerCase().includes(term);
        if (!matchesName && !matchesAlias && !matchesGroup) return false;
      }

      if (selectedNature !== 'ALL') {
        const groupNature = l.group?.nature;
        if (groupNature !== selectedNature) return false;
      }

      return true;
    });
  }, [ledgers, searchTerm, selectedNature]);

  if (loading) {
    return <LoadingState message="Loading ledgers..." />;
  }

  return (
    <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
      <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
        <thead>
          <tr style={{ backgroundColor: '#f8fafc' }}>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Ledger Name</th>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Under (Group)</th>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Nature</th>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Closing Balance</th>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Status</th>
            <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                No ledgers match the selected criteria.
              </td>
            </tr>
          ) : (
            filtered.map((l) => {
              const nature = l.group?.nature || 'Assets';
              const color = NATURE_COLORS[nature] || NATURE_COLORS.Assets;

              return (
                <tr key={l._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <BookOpen size={14} style={{ color: '#2563eb' }} />
                      <span>{l.name}</span>
                      {l.isSystem && (
                        <span
                          style={{
                            fontSize: '0.65rem',
                            backgroundColor: '#dbeafe',
                            color: '#1e40af',
                            padding: '1px 6px',
                            borderRadius: 6,
                            fontWeight: 600,
                          }}
                        >
                          Predefined
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '0.65rem 1rem', color: '#475569' }}>
                    {l.group?.name || '—'}
                  </td>
                  <td style={{ padding: '0.65rem 1rem' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 10,
                        backgroundColor: color.bg,
                        color: color.text,
                        border: `1px solid ${color.border}`,
                      }}
                    >
                      {nature}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                    <span style={{ color: (l.closingBalanceType || l.openingBalanceType) === 'Dr' ? '#1d4ed8' : '#047857' }}>
                      {formatCurrency(l.closingBalance !== undefined ? l.closingBalance : l.openingBalance)}{' '}
                      <span style={{ fontSize: '0.7rem' }}>{l.closingBalanceType || l.openingBalanceType}</span>
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 12,
                        backgroundColor: l.isActive ? '#ecfdf5' : '#fef2f2',
                        color: l.isActive ? '#047857' : '#b91c1c',
                      }}
                    >
                      {l.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => onDisplay(l)}
                        style={{ border: 'none', backgroundColor: 'transparent', color: '#64748b', cursor: 'pointer', padding: 3 }}
                        title="Display Details"
                      >
                        <Eye size={14} />
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onAlter(l)}
                          style={{ border: 'none', backgroundColor: 'transparent', color: '#2563eb', cursor: 'pointer', padding: 3 }}
                          title="Alter Ledger"
                        >
                          <Edit2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
