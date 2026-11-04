import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import {
  Copy,
  AlertTriangle,
  CheckCircle2,
  Building2,
  FolderTree,
  ArrowRight,
  Shield,
  Info,
  Tag,
  Hash,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function CopySingleGroupModal({
  isOpen,
  onClose,
  companies = [],
  currentCompany,
  currentCompanyId,
  onSuccess,
}) {
  const activeCompanyId = currentCompany?._id || currentCompanyId || '';

  const [sourceCompanyId, setSourceCompanyId] = useState('');
  const [destinationCompanyId, setDestinationCompanyId] = useState('');

  const [sourceGroups, setSourceGroups] = useState([]);
  const [destGroups, setDestGroups] = useState([]);
  const [loadingSourceGroups, setLoadingSourceGroups] = useState(false);

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [copiedName, setCopiedName] = useState('');
  const [copiedAlias, setCopiedAlias] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [copiedDescription, setCopiedDescription] = useState('');
  const [destinationParentId, setDestinationParentId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [parentStatus, setParentStatus] = useState(null);

  // Initialize companies on open
  useEffect(() => {
    if (!isOpen) return;

    setError('');
    setSelectedGroupId('');
    setCopiedName('');
    setCopiedAlias('');
    setCopiedCode('');
    setCopiedDescription('');
    setDestinationParentId('');
    setParentStatus(null);

    // Default destination to active company
    if (activeCompanyId) {
      setDestinationCompanyId(activeCompanyId);
      // Default source to active company as well (supports copying within the same company)
      setSourceCompanyId(activeCompanyId);
    } else if (companies.length > 0) {
      setDestinationCompanyId(companies[0]._id);
      setSourceCompanyId(companies[0]._id);
    }
  }, [isOpen, activeCompanyId, companies]);

  // Load destination groups
  useEffect(() => {
    if (!destinationCompanyId) {
      setDestGroups([]);
      return;
    }
    accountingGroupsApi
      .list(destinationCompanyId)
      .then((res) => setDestGroups(res.groups || []))
      .catch((err) => console.warn('Failed to load destination groups:', err.message));
  }, [destinationCompanyId]);

  // Load source groups when sourceCompanyId changes
  useEffect(() => {
    if (!sourceCompanyId) {
      setSourceGroups([]);
      setSelectedGroupId('');
      return;
    }

    setLoadingSourceGroups(true);
    setSelectedGroupId('');
    accountingGroupsApi
      .list(sourceCompanyId)
      .then((res) => {
        setSourceGroups(res.groups || []);
      })
      .catch((err) => {
        setError(`Failed to load groups from source company: ${err.message}`);
      })
      .finally(() => setLoadingSourceGroups(false));
  }, [sourceCompanyId]);

  // Selected source group object
  const selectedSourceGroup = sourceGroups.find((g) => g._id === selectedGroupId) || null;

  // Whenever a group is selected, pre-fill editable fields and fetch next code
  useEffect(() => {
    if (!selectedSourceGroup || !destinationCompanyId) {
      setCopiedName('');
      setCopiedAlias('');
      setCopiedCode('');
      setCopiedDescription('');
      setDestinationParentId('');
      setParentStatus(null);
      return;
    }

    const isSame = sourceCompanyId === destinationCompanyId;
    setCopiedName(isSame ? `${selectedSourceGroup.name} (Copy)` : selectedSourceGroup.name);
    setCopiedAlias(selectedSourceGroup.alias || '');
    setCopiedDescription(selectedSourceGroup.description || '');

    // Fetch next sequential code for destination company
    accountingGroupsApi
      .getNextCode(destinationCompanyId)
      .then((res) => {
        if (res?.nextCode) {
          setCopiedCode(res.nextCode);
        } else if (!isSame && selectedSourceGroup.code) {
          setCopiedCode(selectedSourceGroup.code);
        }
      })
      .catch(() => {
        if (!isSame && selectedSourceGroup.code) {
          setCopiedCode(selectedSourceGroup.code);
        }
      });

    // Parent resolution
    if (selectedSourceGroup.parent) {
      const sourceParentId = selectedSourceGroup.parent._id || selectedSourceGroup.parent;
      const sourceParentName =
        selectedSourceGroup.parent.name ||
        sourceGroups.find((g) => g._id === sourceParentId)?.name;

      if (isSame) {
        setDestinationParentId(sourceParentId);
        setParentStatus({ matched: true, sourceParentName, isSameCompany: true });
      } else if (sourceParentName) {
        const destMatch = destGroups.find(
          (g) => g.name.toLowerCase() === sourceParentName.toLowerCase()
        );
        if (destMatch) {
          setParentStatus({ matched: true, sourceParentName, destParent: destMatch });
          setDestinationParentId(destMatch._id);
        } else {
          setParentStatus({ matched: false, sourceParentName });
          setDestinationParentId('');
        }
      }
    } else {
      setParentStatus({ isPrimary: true });
      setDestinationParentId('');
    }
  }, [selectedGroupId, sourceCompanyId, destinationCompanyId, destGroups, sourceGroups]);

  // Live duplicate detection
  const duplicateWarning = useMemo(() => {
    if (!copiedName.trim() || !destGroups.length) return '';
    const exists = destGroups.some(
      (g) => g.name.toLowerCase() === copiedName.trim().toLowerCase()
    );
    if (exists) {
      return `An accounting group named "${copiedName.trim()}" already exists in the destination company.`;
    }
    return '';
  }, [copiedName, destGroups]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!sourceCompanyId || !destinationCompanyId) {
      setError('Please select both a source company and a destination company.');
      return;
    }

    if (!selectedGroupId) {
      setError('Please select an accounting group to copy.');
      return;
    }

    if (!copiedName.trim()) {
      setError('Group name is required.');
      return;
    }

    if (duplicateWarning) {
      setError('A group with this name already exists in the destination company. Please choose a different name.');
      return;
    }

    if (selectedSourceGroup?.parent && parentStatus && !parentStatus.matched && !parentStatus.isPrimary && !destinationParentId) {
      setError(
        `Parent group "${parentStatus.sourceParentName}" does not exist in destination company. Please select a suitable destination parent below.`
      );
      return;
    }

    setLoading(true);

    try {
      const payload = {
        sourceCompanyId,
        sourceGroupId: selectedGroupId,
        destinationParentId: destinationParentId || null,
        name: copiedName.trim(),
        overrideName: copiedName.trim(),
        alias: copiedAlias.trim(),
        code: copiedCode.trim(),
        description: copiedDescription.trim(),
      };

      const res = await accountingGroupsApi.copySingle(destinationCompanyId, payload);
      if (onSuccess) {
        onSuccess(res.group);
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to copy group.');
    } finally {
      setLoading(false);
    }
  };

  const sourceCompanyOptions = companies.map((c) => ({
    label: c.name,
    value: c._id,
  }));

  const destCompanyOptions = companies.map((c) => ({
    label: c.name,
    value: c._id,
  }));

  const groupOptions = sourceGroups.map((g) => ({
    label: `${g.name} (${g.nature}${g.parent ? ` — under ${g.parent.name || 'parent'}` : ' — Primary'}${g.isSystem ? ' • System' : ''})`,
    value: g._id,
  }));

  const destParentOptions = [
    { label: '■ Primary (None - Make Top Level)', value: '' },
    ...destGroups.map((g) => ({
      label: `${g.name} (${g.nature})`,
      value: g._id,
    })),
  ];

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Copy Accounting Group" maxWidth="720px">
      <form onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem' }}>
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
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* Source & Destination Company Selection */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              gap: '0.75rem',
              alignItems: 'center',
              backgroundColor: '#f8fafc',
              padding: '0.9rem',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              marginBottom: '1.25rem',
            }}
          >
            <div>
              <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: 4 }}>
                Source Company (From)
              </label>
              <select
                className="form-select"
                value={sourceCompanyId}
                onChange={(e) => setSourceCompanyId(e.target.value)}
                style={{ height: '38px', fontSize: '0.84rem' }}
              >
                <option value="">Select Source Company</option>
                {sourceCompanyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ color: '#94a3b8', paddingTop: '1.1rem' }}>
              <ArrowRight size={20} />
            </div>

            <div>
              <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: 4 }}>
                Destination Company (To)
              </label>
              <select
                className="form-select"
                value={destinationCompanyId}
                onChange={(e) => setDestinationCompanyId(e.target.value)}
                style={{ height: '38px', fontSize: '0.84rem' }}
              >
                <option value="">Select Destination Company</option>
                {destCompanyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Group to Copy Selection */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label className="form-label required">Select Accounting Group to Copy</label>
            <SearchableSelect
              name="sourceGroupId"
              value={selectedGroupId}
              onChange={setSelectedGroupId}
              options={groupOptions}
              placeholder={loadingSourceGroups ? 'Loading groups from source company...' : 'Select group to copy...'}
              searchPlaceholder="Search group by name..."
              disabled={loadingSourceGroups || !sourceCompanyId}
            />
          </div>

          {/* Selected Group Inspection & Edit Details */}
          {selectedSourceGroup && (
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '1.1rem',
                marginBottom: '1.25rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Copied Group Configuration & Details
                </span>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    backgroundColor: NATURE_COLORS[selectedSourceGroup.nature]?.bg,
                    color: NATURE_COLORS[selectedSourceGroup.nature]?.text,
                    border: `1px solid ${NATURE_COLORS[selectedSourceGroup.nature]?.border}`,
                  }}
                >
                  {selectedSourceGroup.nature}
                </span>
              </div>

              {/* Editable Name & Alias Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div>
                  <label className="form-label required" style={{ fontSize: '0.8rem' }}>
                    New Group Name
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={copiedName}
                    onChange={(e) => setCopiedName(e.target.value)}
                    placeholder="Enter unique group name"
                    style={{ height: '36px', fontSize: '0.84rem' }}
                    required
                  />
                  {duplicateWarning && (
                    <div style={{ fontSize: '0.75rem', color: '#b91c1c', marginTop: 3 }}>
                      {duplicateWarning}
                    </div>
                  )}
                </div>

                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>
                    Alias (Short Name)
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={copiedAlias}
                    onChange={(e) => setCopiedAlias(e.target.value)}
                    placeholder="e.g. EXP-OP"
                    style={{ height: '36px', fontSize: '0.84rem' }}
                  />
                </div>
              </div>

              {/* Group Code & Parent Selection Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>
                    Group Code (Auto/Unique)
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={copiedCode}
                    onChange={(e) => setCopiedCode(e.target.value)}
                    placeholder="Auto-generated if empty"
                    style={{ height: '36px', fontSize: '0.84rem' }}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>
                    Under (Destination Parent Group)
                  </label>
                  <SearchableSelect
                    name="destinationParentId"
                    value={destinationParentId}
                    onChange={setDestinationParentId}
                    options={destParentOptions}
                    placeholder="Select destination parent..."
                  />
                </div>
              </div>

              {/* Description */}
              <div style={{ marginBottom: '0.5rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>
                  Description / Remarks
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={copiedDescription}
                  onChange={(e) => setCopiedDescription(e.target.value)}
                  placeholder="Optional group description"
                  style={{ height: '36px', fontSize: '0.84rem' }}
                />
              </div>

              {/* Inherited Settings Info Pills */}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
                <span style={{ fontSize: '0.73rem', padding: '2px 8px', borderRadius: 4, backgroundColor: '#f1f5f9', color: '#475569' }}>
                  Sub-Ledger: <strong>{selectedSourceGroup.isSubLedger ? 'Yes' : 'No'}</strong>
                </span>
                <span style={{ fontSize: '0.73rem', padding: '2px 8px', borderRadius: 4, backgroundColor: '#f1f5f9', color: '#475569' }}>
                  Affects Gross Profit: <strong>{selectedSourceGroup.affectsGrossProfit ? 'Yes (Trading)' : 'No (P&L)'}</strong>
                </span>
                {selectedSourceGroup.scheduleNumber && (
                  <span style={{ fontSize: '0.73rem', padding: '2px 8px', borderRadius: 4, backgroundColor: '#f1f5f9', color: '#475569' }}>
                    Schedule: <strong>{selectedSourceGroup.scheduleNumber}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: 6, marginTop: '0.5rem' }}>
            <Info size={14} />
            <span>Copies group structure and attributes. The original group remains untouched. Never copies ledgers or balances.</span>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || !selectedGroupId || !copiedName.trim() || Boolean(duplicateWarning)}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Copy size={15} /> {loading ? 'Copying Group...' : 'Copy Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
