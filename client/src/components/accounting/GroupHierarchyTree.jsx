import React, { useState, useMemo } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FolderTree,
  Folder,
  Eye,
  Edit2,
  Plus,
  Shield,
  Layers,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

function TreeNode({
  node,
  searchTerm,
  expandedIds,
  toggleExpand,
  onDisplay,
  onAlter,
  onAddSubgroup,
}) {
  const hasChildren = node.children && node.children.length > 0;
  const isExpanded = expandedIds.has(node._id);
  const color = NATURE_COLORS[node.nature] || NATURE_COLORS.Assets;

  const matchesSearch =
    searchTerm &&
    (node.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (node.alias && node.alias.toLowerCase().includes(searchTerm.toLowerCase())));

  return (
    <div style={{ marginLeft: node.level > 0 ? 22 : 0, marginTop: 4 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.45rem 0.75rem',
          borderRadius: 6,
          backgroundColor: matchesSearch ? '#fef3c7' : '#ffffff',
          border: matchesSearch ? '1px solid #f59e0b' : '1px solid #f1f5f9',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
          transition: 'background-color 0.15s ease',
        }}
        onMouseEnter={(e) => {
          if (!matchesSearch) e.currentTarget.style.backgroundColor = '#f8fafc';
        }}
        onMouseLeave={(e) => {
          if (!matchesSearch) e.currentTarget.style.backgroundColor = '#ffffff';
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          {/* Collapse/Expand Toggle */}
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node._id)}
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

          {/* Folder Icon */}
          <span style={{ color: node.isSystem ? '#2563eb' : '#059669', display: 'flex', alignItems: 'center' }}>
            {hasChildren ? <FolderTree size={16} /> : <Folder size={15} />}
          </span>

          {/* Group Name & Badges */}
          <span
            style={{
              fontWeight: node.level === 0 ? 700 : 600,
              fontSize: node.level === 0 ? '0.9rem' : '0.85rem',
              color: '#0f172a',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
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
              fontSize: '0.7rem',
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 12,
              backgroundColor: color.bg,
              color: color.text,
              border: `1px solid ${color.border}`,
            }}
          >
            {node.nature}
          </span>

          {/* Gross Profit Badge */}
          {node.affectsGrossProfit && (
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 600,
                padding: '2px 6px',
                borderRadius: 4,
                backgroundColor: '#fef2f2',
                color: '#b91c1c',
                border: '1px solid #fecaca',
              }}
              title="Affects Gross Profit (Trading Account item)"
            >
              Gross Profit
            </span>
          )}

          {/* Sub-ledger Badge */}
          {node.isSubLedger && (
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 600,
                padding: '2px 6px',
                borderRadius: 4,
                backgroundColor: '#f0fdf4',
                color: '#15803d',
                border: '1px solid #bbf7d0',
              }}
              title="Group behaves like sub-ledger"
            >
              Sub-Ledger
            </span>
          )}

          {/* Predefined System Badge */}
          {node.isSystem && (
            <span
              style={{
                fontSize: '0.68rem',
                color: '#64748b',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                marginLeft: 4,
              }}
              title="Predefined System Group"
            >
              <Shield size={11} style={{ color: '#3b82f6' }} />
              System
            </span>
          )}

          {/* Subgroup Count */}
          {hasChildren && (
            <span
              style={{
                fontSize: '0.7rem',
                color: '#64748b',
                backgroundColor: '#f1f5f9',
                padding: '1px 6px',
                borderRadius: 10,
              }}
            >
              {node.children.length} {node.children.length === 1 ? 'subgroup' : 'subgroups'}
            </span>
          )}
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {onDisplay && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }}
              title="Display Group Details"
              onClick={(e) => {
                e.stopPropagation();
                onDisplay(node);
              }}
            >
              <Eye size={13} />
            </button>
          )}

          {onAlter && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }}
              title="Alter Group"
              onClick={(e) => {
                e.stopPropagation();
                onAlter(node);
              }}
            >
              <Edit2 size={13} />
            </button>
          )}

          {onAddSubgroup && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem', color: '#2563eb' }}
              title={`Add Subgroup under ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onAddSubgroup(node);
              }}
            >
              <Plus size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Child Nodes */}
      {hasChildren && isExpanded && (
        <div style={{ borderLeft: '1px dashed #cbd5e1', marginLeft: 10 }}>
          {node.children.map((child) => (
            <TreeNode
              key={child._id}
              node={child}
              searchTerm={searchTerm}
              expandedIds={expandedIds}
              toggleExpand={toggleExpand}
              onDisplay={onDisplay}
              onAlter={onAlter}
              onAddSubgroup={onAddSubgroup}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function GroupHierarchyTree({
  roots = [],
  searchTerm = '',
  onDisplay,
  onAlter,
  onAddSubgroup,
}) {
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  // Expand all by default or when roots change initially
  React.useEffect(() => {
    const allIds = new Set();
    const collect = (nodes) => {
      for (const n of nodes) {
        allIds.add(n._id);
        if (n.children) collect(n.children);
      }
    };
    collect(roots);
    setExpandedIds(allIds);
  }, [roots]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => {
    const allIds = new Set();
    const collect = (nodes) => {
      for (const n of nodes) {
        allIds.add(n._id);
        if (n.children) collect(n.children);
      }
    };
    collect(roots);
    setExpandedIds(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  return (
    <div>
      {/* Controls Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '0.75rem',
          padding: '0.5rem 0.75rem',
          backgroundColor: '#f8fafc',
          borderRadius: 6,
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#64748b' }}>
          <Layers size={15} style={{ color: '#2563eb' }} />
          <span>Showing <strong>{roots.length} Primary Groups</strong> with nested subgroups</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
            onClick={handleExpandAll}
          >
            Expand All
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
            onClick={handleCollapseAll}
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Tree Content */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {roots.map((root) => (
          <TreeNode
            key={root._id}
            node={root}
            searchTerm={searchTerm}
            expandedIds={expandedIds}
            toggleExpand={toggleExpand}
            onDisplay={onDisplay}
            onAlter={onAlter}
            onAddSubgroup={onAddSubgroup}
          />
        ))}
      </div>
    </div>
  );
}
