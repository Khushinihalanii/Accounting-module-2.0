import React, { useMemo, useEffect, useState } from 'react';
import SearchableSelect from './SearchableSelect.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { listLedgers } from '../../api/ledgers.js';
import { buildHierarchicalGroupOptions } from '../../utils/voucherLedgerFiltering.js';

/**
 * Recursively collects groupId and all its descendant subgroup IDs.
 */
export function getDescendantGroupIds(groupId, groups = []) {
  if (!groupId) return new Set();
  const strId = String(groupId);
  const result = new Set([strId]);
  const queue = [strId];

  while (queue.length > 0) {
    const current = queue.shift();
    groups.forEach((g) => {
      const pId = typeof g.parent === 'object' ? g.parent?._id : g.parent;
      if (pId && String(pId) === current && !result.has(String(g._id))) {
        result.add(String(g._id));
        queue.push(String(g._id));
      }
    });
  }
  return result;
}

/**
 * Checks whether a ledger's group matches targetGroupId directly or as a descendant.
 */
export function isLedgerInGroupOrSubgroup(ledgerGroupId, targetGroupId, groups = []) {
  if (!ledgerGroupId || !targetGroupId) return false;
  if (String(ledgerGroupId) === String(targetGroupId)) return true;
  const descendantIds = getDescendantGroupIds(targetGroupId, groups);
  return descendantIds.has(String(ledgerGroupId));
}

/**
 * Helper to resolve the groupId of a given ledger.
 */
export function findLedgerGroupId(ledgerId, ledgers = []) {
  if (!ledgerId || !Array.isArray(ledgers)) return '';
  const match = ledgers.find((l) => String(l._id) === String(ledgerId));
  if (!match) return '';
  return typeof match.group === 'object' ? match.group?._id || '' : match.group || '';
}

/**
 * Account Group Select Component
 */
export function AccountGroupSelect({
  id,
  name = 'accountGroup',
  groups = [],
  ledgers = [],
  groupOptionsOverride = null,
  value = '',
  onChange,
  disabled = false,
  placeholder = 'Search & Select Account Group...',
  searchPlaceholder = 'Type group or parent group name...',
  noResultsText = 'No matching groups found',
  className = '',
  filterGroupFn = null,
  hideEmptyGroups = false,
  minMenuWidth = null,
}) {
  const options = useMemo(() => {
    if (Array.isArray(groupOptionsOverride)) {
      return groupOptionsOverride;
    }
    return buildHierarchicalGroupOptions(groups, ledgers, {
      currentGroupId: value,
      filterGroupFn,
      hideEmptyGroups,
    });
  }, [groupOptionsOverride, groups, ledgers, value, filterGroupFn, hideEmptyGroups]);

  return (
    <SearchableSelect
      id={id}
      name={name}
      options={options}
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      noResultsText={noResultsText}
      className={className}
      minMenuWidth={minMenuWidth}
    />
  );
}

/**
 * Ledger Select Component (Cascading, dependent on selected groupId)
 */
export function LedgerSelect({
  id,
  name = 'ledger',
  ledgers = [],
  groups = [],
  selectedGroupId = '',
  value = '',
  onChange,
  disabled = false,
  filterLedgerFn = null,
  placeholder = 'Search & Select Ledger...',
  disabledPlaceholder = 'Select Account Group first',
  noLedgersText = 'No ledgers available under this group',
  searchPlaceholder = 'Type ledger name, code or group...',
  className = '',
  minMenuWidth = null,
}) {
  // Collect group and all descendant subgroups
  const validGroupIds = useMemo(() => {
    return getDescendantGroupIds(selectedGroupId, groups);
  }, [selectedGroupId, groups]);

  const groupNameById = useMemo(() => {
    const map = new Map();
    (Array.isArray(groups) ? groups : []).forEach((g) => {
      if (g?._id) map.set(String(g._id), g.name || '');
    });
    return map;
  }, [groups]);

  // Filter ledgers by selected group (and optional custom filter like cash/bank)
  const filteredLedgers = useMemo(() => {
    if (!selectedGroupId) return [];
    return [...ledgers]
      .filter((l) => {
        if (l.isActive === false) return false;
        const ledgerGroupId = typeof l.group === 'object' ? l.group?._id : l.group;
        if (!ledgerGroupId || !validGroupIds.has(String(ledgerGroupId))) {
          return false;
        }
        if (typeof filterLedgerFn === 'function') {
          return filterLedgerFn(l);
        }
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [selectedGroupId, validGroupIds, ledgers, filterLedgerFn]);

  const options = useMemo(() => {
    return filteredLedgers.map((l) => {
      const ledgerGroupId = typeof l.group === 'object' ? l.group?._id : l.group;
      const groupName = l.group?.name || groupNameById.get(String(ledgerGroupId)) || '';
      const codeStr = l.code ? ` [${l.code}]` : '';
      return {
        value: String(l._id),
        label: groupName ? `${l.name}${codeStr} (${groupName})` : `${l.name}${codeStr}`,
        searchText: `${l.name || ''} ${l.code || ''} ${l.alias || ''} ${groupName}`,
        ledgerName: l.name,
        code: l.code,
        groupName,
        raw: l,
      };
    });
  }, [filteredLedgers, groupNameById]);

  const isDropdownDisabled = disabled || !selectedGroupId;
  const selectedGroupName = selectedGroupId ? groupNameById.get(String(selectedGroupId)) : '';

  const emptyMessage = useMemo(() => {
    if (!selectedGroupId) return disabledPlaceholder;
    if (filteredLedgers.length === 0) {
      return selectedGroupName
        ? `No eligible ledgers available in "${selectedGroupName}"`
        : noLedgersText;
    }
    return placeholder;
  }, [selectedGroupId, filteredLedgers.length, selectedGroupName, disabledPlaceholder, noLedgersText, placeholder]);

  return (
    <SearchableSelect
      id={id}
      name={name}
      options={options}
      value={value}
      onChange={onChange}
      disabled={isDropdownDisabled}
      placeholder={emptyMessage}
      disabledPlaceholder={disabledPlaceholder}
      searchPlaceholder={searchPlaceholder}
      noResultsText={selectedGroupName && filteredLedgers.length === 0 ? emptyMessage : noLedgersText}
      className={className}
      minMenuWidth={minMenuWidth}
    />
  );
}

/**
 * Reusable Category-Based Cascading Dropdown System (Account Group -> Ledger)
 */
export default function GroupLedgerCascadingSelect({
  companyId,
  groups: propGroups,
  ledgers: propLedgers,
  selectedGroupId = '',
  selectedLedgerId = '',
  onGroupChange,
  onLedgerChange,
  filterLedgerFn = null,
  filterGroupFn = null,
  disabled = false,
  showLabels = true,
  groupLabel = 'Account Group',
  ledgerLabel = 'Ledger Account',
  required = false,
  layout = 'row', // 'row' | 'stack'
  groupPlaceholder = 'Search & Select Account Group...',
  ledgerPlaceholder = 'Search & Select Ledger...',
  disabledPlaceholder = 'Select Account Group first',
  noLedgersText = 'No ledgers available under this group',
  className = '',
  groupClassName = '',
  ledgerClassName = '',
}) {
  const [internalGroups, setInternalGroups] = useState([]);
  const [internalLedgers, setInternalLedgers] = useState([]);
  const [loading, setLoading] = useState(false);

  // Load groups if not passed
  useEffect(() => {
    if (propGroups && propGroups.length > 0) {
      setInternalGroups(propGroups);
    } else if (companyId) {
      accountingGroupsApi
        .list(companyId, { limit: 500 })
        .then((res) => {
          const list = res.data?.groups || res.groups || [];
          setInternalGroups(list);
        })
        .catch((err) => console.warn('CascadingSelect: Failed to fetch groups:', err.message));
    }
  }, [companyId, propGroups]);

  // Load ledgers if not passed
  useEffect(() => {
    if (propLedgers && propLedgers.length > 0) {
      setInternalLedgers(propLedgers);
    } else if (companyId) {
      setLoading(true);
      listLedgers(companyId, { limit: 1000, isActive: true })
        .then((res) => {
          const list = res.data?.ledgers || res.ledgers || [];
          setInternalLedgers(list);
        })
        .catch((err) => console.warn('CascadingSelect: Failed to fetch ledgers:', err.message))
        .finally(() => setLoading(false));
    }
  }, [companyId, propLedgers]);

  const activeGroups = propGroups && propGroups.length > 0 ? propGroups : internalGroups;
  const activeLedgers = propLedgers && propLedgers.length > 0 ? propLedgers : internalLedgers;

  // Handle Edit/Pre-fill Mode: If selectedLedgerId is present but selectedGroupId is empty, auto-resolve group
  useEffect(() => {
    if (selectedLedgerId && !selectedGroupId && activeLedgers.length > 0) {
      const resolvedGroupId = findLedgerGroupId(selectedLedgerId, activeLedgers);
      if (resolvedGroupId && onGroupChange) {
        onGroupChange(resolvedGroupId);
      }
    }
  }, [selectedLedgerId, selectedGroupId, activeLedgers, onGroupChange]);

  const handleGroupSelect = (newGroupId) => {
    if (onGroupChange) {
      const groupObj = activeGroups.find((g) => String(g._id) === String(newGroupId)) || null;
      onGroupChange(newGroupId, groupObj);
    }
    // When Account Group changes, automatically clear the previously selected ledger
    if (onLedgerChange && selectedLedgerId) {
      onLedgerChange('', null);
    }
  };

  const handleLedgerSelect = (newLedgerId) => {
    if (onLedgerChange) {
      const ledgerObj = activeLedgers.find((l) => String(l._id) === String(newLedgerId)) || null;
      onLedgerChange(newLedgerId, ledgerObj);
    }
  };

  const isStacked = layout === 'stack';

  return (
    <div
      className={`group-ledger-cascading-select ${className}`}
      style={{
        display: 'grid',
        gridTemplateColumns: isStacked ? '1fr' : '1fr 1fr',
        gap: '0.75rem',
        alignItems: 'start',
        width: '100%',
      }}
    >
      {/* 1. Account Group Dropdown */}
      <div className="cascading-group-column">
        {showLabels && (
          <label
            style={{
              display: 'block',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#334155',
              marginBottom: '0.35rem',
            }}
          >
            {groupLabel} {required && <span style={{ color: '#ef4444' }}>*</span>}
          </label>
        )}
        <AccountGroupSelect
          groups={activeGroups}
          ledgers={typeof filterLedgerFn === 'function' ? activeLedgers.filter(filterLedgerFn) : activeLedgers}
          value={selectedGroupId}
          onChange={handleGroupSelect}
          disabled={disabled || loading}
          placeholder={groupPlaceholder}
          filterGroupFn={filterGroupFn}
          className={groupClassName}
        />
      </div>

      {/* 2. Dependent Ledger Dropdown */}
      <div className="cascading-ledger-column">
        {showLabels && (
          <label
            style={{
              display: 'block',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#334155',
              marginBottom: '0.35rem',
            }}
          >
            {ledgerLabel} {required && <span style={{ color: '#ef4444' }}>*</span>}
          </label>
        )}
        <LedgerSelect
          ledgers={activeLedgers}
          groups={activeGroups}
          selectedGroupId={selectedGroupId}
          value={selectedLedgerId}
          onChange={handleLedgerSelect}
          disabled={disabled || loading}
          filterLedgerFn={filterLedgerFn}
          placeholder={ledgerPlaceholder}
          disabledPlaceholder={disabledPlaceholder}
          noLedgersText={noLedgersText}
          className={ledgerClassName}
        />
      </div>
    </div>
  );
}
