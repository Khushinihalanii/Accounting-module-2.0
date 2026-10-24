import React, { useState, useEffect } from 'react';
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
  onSuccess,
}) {
  const [sourceCompanyId, setSourceCompanyId] = useState('');
  const [destinationCompanyId, setDestinationCompanyId] = useState('');

  const [sourceGroups, setSourceGroups] = useState([]);
  const [destGroups, setDestGroups] = useState([]);
  const [loadingSourceGroups, setLoadingSourceGroups] = useState(false);

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [overrideName, setOverrideName] = useState('');
  const [destinationParentId, setDestinationParentId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [parentStatus, setParentStatus] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    setError('');
    setDuplicateWarning('');
    setParentStatus(null);
    setSelectedGroupId('');
    setOverrideName('');
    setDestinationParentId('');

    // Default destination to currently active company
    if (currentCompany?._id) {
      setDestinationCompanyId(currentCompany._id);
    }

    // Default source company to another available company if possible
    const otherComp = companies.find((c) => c._id !== currentCompany?._id);
    if (otherComp) {
      setSourceCompanyId(otherComp._id);
    } else {
      setSourceCompanyId('');
    }
  }, [isOpen, currentCompany, companies]);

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

  // Whenever selected source group or destination changes, evaluate duplicate and parent matching
  useEffect(() => {
    if (!selectedSourceGroup || !destinationCompanyId) {
      setDuplicateWarning('');
      setParentStatus(null);
      setOverrideName('');
      setDestinationParentId('');
      return;
    }

    const targetName = overrideName.trim() || selectedSourceGroup.name;

    // 1. Check duplicate name in destination
    const duplicate = destGroups.find(
      (g) => g.name.toLowerCase() === targetName.toLowerCase()
    );
    if (duplicate) {
      setDuplicateWarning(`A group named "${targetName}" already exists in the destination company.`);
    } else {
      setDuplicateWarning('');
    }

    // 2. Check parent resolution
    if (selectedSourceGroup.parent) {
      const parentName =
        selectedSourceGroup.parent.name ||
        sourceGroups.find((g) => g._id === selectedSourceGroup.parent)?.name;

      if (parentName) {
        const destMatchingParent = destGroups.find(
          (g) => g.name.toLowerCase() === parentName.toLowerCase()
        );

        if (destMatchingParent) {
          setParentStatus({
            matched: true,
            sourceParentName: parentName,
            destParent: destMatchingParent,
          });
          setDestinationParentId(destMatchingParent._id);
        } else {
          setParentStatus({
            matched: false,
            sourceParentName: parentName,
          });
          setDestinationParentId('');
        }
      }
    } else {
      setParentStatus({
        isPrimary: true,
      });
      setDestinationParentId('');
    }
  }, [selectedSourceGroup, destGroups, overrideName, destinationCompanyId, sourceGroups]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!sourceCompanyId || !destinationCompanyId) {
      setError('Please select both a source company and a destination company.');
      return;
    }

    if (sourceCompanyId === destinationCompanyId) {
      setError('Source and destination companies must be different.');
      return;
    }

    if (!selectedGroupId) {
      setError('Please select an accounting group to copy.');
      return;
    }

    if (selectedSourceGroup?.parent && parentStatus && !parentStatus.matched && !destinationParentId) {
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
        overrideName: overrideName.trim() || undefined,
      };

      const res = await accountingGroupsApi.copySingle(destinationCompanyId, payload);
      onSuccess(res.group);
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
    <Modal isOpen={isOpen} onClose={onClose} title="Copy Single Accounting Group" maxWidth="680px">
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

          {/* Source & Destination Company Selection Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              gap: '0.75rem',
              alignItems: 'center',
              backgroundColor: '#f8fafc',
              padding: '1rem',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              marginBottom: '1.25rem',
            }}
          >
            <div>
              <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b' }}>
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

            <div style={{ color: '#94a3b8', paddingTop: '1.25rem' }}>
              <ArrowRight size={20} />
            </div>

            <div>
              <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b' }}>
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

          {/* Group to Copy */}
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

          {/* Selected Group Inspection Card */}
          {selectedSourceGroup && (
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '1rem',
                marginBottom: '1.25rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                  Group Definition Preview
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

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', fontSize: '0.84rem' }}>
                <div>
                  <span style={{ color: '#64748b' }}>Group Name: </span>
                  <strong>{selectedSourceGroup.name}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Parent in Source: </span>
                  <strong>{selectedSourceGroup.parent?.name || 'Primary (Top Level)'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Sub-Ledger Behavior: </span>
                  <span>{selectedSourceGroup.isSubLedger ? 'Yes' : 'No'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Affects Gross Profit: </span>
                  <span>{selectedSourceGroup.affectsGrossProfit ? 'Yes' : 'No'}</span>
                </div>
              </div>
            </div>
          )}

          {/* Parent Mapping & Resolution */}
          {parentStatus && !parentStatus.isPrimary && (
            <div style={{ marginBottom: '1.25rem' }}>
              {parentStatus.matched ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '0.65rem 0.85rem',
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    borderRadius: 6,
                    fontSize: '0.82rem',
                    color: '#047857',
                  }}
                >
                  <CheckCircle2 size={16} />
                  <span>
                    Matching parent <strong>"{parentStatus.destParent.name}"</strong> found in destination company.
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    padding: '0.85rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b45309', fontWeight: 600, fontSize: '0.84rem' }}>
                    <AlertTriangle size={16} />
                    <span>Parent "{parentStatus.sourceParentName}" does not exist in destination company</span>
                  </div>
                  <p style={{ margin: '4px 0 8px', fontSize: '0.78rem', color: '#78350f' }}>
                    Select an appropriate parent group in the destination company, or make it a Primary group:
                  </p>
                  <SearchableSelect
                    name="destinationParentId"
                    value={destinationParentId}
                    onChange={setDestinationParentId}
                    options={destParentOptions}
                    placeholder="Select alternate destination parent..."
                  />
                </div>
              )}
            </div>
          )}

          {/* Duplicate Name Handling */}
          {duplicateWarning && (
            <div
              style={{
                padding: '0.85rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                marginBottom: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b91c1c', fontWeight: 600, fontSize: '0.84rem' }}>
                <AlertTriangle size={16} />
                <span>{duplicateWarning}</span>
              </div>
              <p style={{ margin: '4px 0 8px', fontSize: '0.78rem', color: '#991b1b' }}>
                Provide a new name for the copied group in the destination company to resolve the duplicate:
              </p>
              <input
                type="text"
                className="form-input"
                placeholder={`e.g. ${selectedSourceGroup?.name} (New)`}
                value={overrideName}
                onChange={(e) => setOverrideName(e.target.value)}
                style={{ height: '36px', fontSize: '0.84rem' }}
              />
            </div>
          )}

          <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Info size={14} />
            <span>Only group structure and settings are copied. No transactions, ledgers, or balances are transferred.</span>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || !selectedGroupId || (duplicateWarning && !overrideName.trim())}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Copy size={15} /> {loading ? 'Copying...' : 'Copy Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
