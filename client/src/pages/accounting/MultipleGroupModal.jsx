import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { inferAccountingNature } from '../../utils/accountingNature.js';
import { Plus, Trash2, AlertTriangle, Layers, Info, CheckCircle2 } from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function MultipleGroupModal({
  isOpen,
  onClose,
  companyId,
  existingGroups = [],
  onSuccess,
}) {
  const [parentGroupId, setParentGroupId] = useState('');
  const [rows, setRows] = useState([
    { name: '', alias: '', code: '', isSubLedger: false, explicitNature: '' },
    { name: '', alias: '', code: '', isSubLedger: false, explicitNature: '' },
    { name: '', alias: '', code: '', isSubLedger: false, explicitNature: '' },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const parentOptions = [
    { label: '■ Primary (None - Top Level Groups)', value: '' },
    ...existingGroups.map((g) => ({
      label: `${g.name} (${g.nature}${g.isSystem ? ' • System' : ''})`,
      value: g._id,
    })),
  ];

  const selectedParent = parentGroupId
    ? existingGroups.find((g) => g._id === parentGroupId)
    : null;

  const handleRowChange = (index, field, value) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, { name: '', alias: '', code: '', isSubLedger: false, explicitNature: '' }]);
  };

  const handleRemoveRow = (index) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Helper to determine nature for a row
  const getRowNatureInfo = (row) => {
    if (selectedParent) {
      return {
        nature: selectedParent.nature,
        source: 'inherited',
        label: `${selectedParent.nature} (Inherited from "${selectedParent.name}")`,
        isAmbiguous: false,
      };
    }

    if (row.explicitNature) {
      return {
        nature: row.explicitNature,
        source: 'explicit',
        label: `${row.explicitNature} (User Selected)`,
        isAmbiguous: false,
      };
    }

    if (row.name.trim()) {
      const inferred = inferAccountingNature(row.name);
      if (inferred) {
        return {
          nature: inferred,
          source: 'inferred',
          label: `${inferred} (Auto-Inferred)`,
          isAmbiguous: false,
        };
      }
      return {
        nature: null,
        source: 'ambiguous',
        label: 'Ambiguous — Nature Required',
        isAmbiguous: true,
      };
    }

    return {
      nature: null,
      source: 'empty',
      label: '—',
      isAmbiguous: false,
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validRows = rows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      setError('Please provide at least one group name.');
      return;
    }

    // Validate that no row is left with an ambiguous/missing nature
    const preparedGroups = [];
    for (let i = 0; i < validRows.length; i++) {
      const row = validRows[i];
      const natureInfo = getRowNatureInfo(row);

      if (!natureInfo.nature) {
        setError(
          `Cannot determine accounting nature for "${row.name}". Please select an explicit nature (Assets, Liabilities, Income, Expenses) or select an existing parent group.`
        );
        return;
      }

      preparedGroups.push({
        name: row.name.trim(),
        alias: row.alias.trim(),
        autoGenerateCode: true,
        isSubLedger: row.isSubLedger,
        nature: natureInfo.nature,
      });
    }

    setLoading(true);

    try {
      const payload = {
        parentId: parentGroupId || null,
        groups: preparedGroups,
      };

      const res = await accountingGroupsApi.createBulk(companyId, payload);
      if (res.errors && res.errors.length > 0 && res.createdCount === 0) {
        setError(`Failed to create groups: ${res.errors.map((e) => e.error).join(', ')}`);
        return;
      }

      onSuccess(res.created);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create multiple groups.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Multiple Groups (Bulk Entry)" maxWidth="820px">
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

          {/* Under (Parent Group) */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label className="form-label required">Under (Common Parent Group)</label>
            <SearchableSelect
              name="parentGroupId"
              value={parentGroupId}
              onChange={(val) => {
                setParentGroupId(val);
                setError('');
              }}
              options={parentOptions}
              placeholder="Select Parent Group"
              searchPlaceholder="Search parent group by name..."
            />
            {selectedParent ? (
              <div
                style={{
                  marginTop: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: '#047857',
                  backgroundColor: '#ecfdf5',
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: '1px solid #a7f3d0',
                }}
              >
                <CheckCircle2 size={14} />
                <span>
                  All groups below will automatically inherit nature <strong>{selectedParent.nature}</strong> from parent "
                  {selectedParent.name}".
                </span>
              </div>
            ) : (
              <div
                style={{
                  marginTop: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: '#1e40af',
                  backgroundColor: '#eff6ff',
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: '1px solid #bfdbfe',
                }}
              >
                <Info size={14} />
                <span>
                  Creating Top-Level (Primary) groups. Nature is auto-inferred from accounting keywords. For ambiguous names,
                  select a nature below.
                </span>
              </div>
            )}
          </div>

          {/* Dynamic Table of Rows */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 35, color: '#64748b' }}>#</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', color: '#1e293b' }}>Group Name *</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 180, color: '#1e293b' }}>
                    Accounting Nature
                  </th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 110, color: '#1e293b' }}>Alias</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 90, color: '#1e293b' }}>Code</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center', width: 90, color: '#1e293b' }}>Sub-Ledger</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center', width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const natureInfo = getRowNatureInfo(row);
                  const tagColor = natureInfo.nature
                    ? NATURE_COLORS[natureInfo.nature]
                    : { bg: '#fffbeb', text: '#b45309', border: '#fde68a' };

                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '6px 10px', color: '#94a3b8', fontSize: '0.78rem' }}>{idx + 1}</td>
                      <td style={{ padding: '6px 10px' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ padding: '0.35rem 0.55rem', fontSize: '0.825rem' }}
                          placeholder="e.g. Bank of Baroda, Travel Expenses"
                          value={row.name}
                          onChange={(e) => handleRowChange(idx, 'name', e.target.value)}
                        />
                      </td>

                      {/* Nature Column (Inherited vs Inferred vs Ambiguous Dropdown) */}
                      <td style={{ padding: '6px 10px' }}>
                        {selectedParent ? (
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 4,
                              backgroundColor: tagColor.bg,
                              color: tagColor.text,
                              border: `1px solid ${tagColor.border}`,
                            }}
                          >
                            {selectedParent.nature}
                          </span>
                        ) : natureInfo.isAmbiguous ? (
                          <select
                            className="form-select"
                            value={row.explicitNature || ''}
                            onChange={(e) => handleRowChange(idx, 'explicitNature', e.target.value)}
                            style={{
                              padding: '0.25rem 0.45rem',
                              fontSize: '0.78rem',
                              height: '30px',
                              borderColor: '#f59e0b',
                              backgroundColor: '#fffbeb',
                              fontWeight: 600,
                            }}
                          >
                            <option value="">Select Nature *</option>
                            <option value="Assets">Assets</option>
                            <option value="Liabilities">Liabilities</option>
                            <option value="Income">Income</option>
                            <option value="Expenses">Expenses</option>
                          </select>
                        ) : natureInfo.nature ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: 4,
                                backgroundColor: tagColor.bg,
                                color: tagColor.text,
                                border: `1px solid ${tagColor.border}`,
                              }}
                            >
                              {natureInfo.nature}
                            </span>
                            <span style={{ fontSize: '0.68rem', color: '#64748b' }}>
                              ({natureInfo.source === 'inferred' ? 'Auto' : 'User'})
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>—</span>
                        )}
                      </td>

                      <td style={{ padding: '6px 10px' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ padding: '0.35rem 0.55rem', fontSize: '0.825rem' }}
                          placeholder="Optional"
                          value={row.alias}
                          onChange={(e) => handleRowChange(idx, 'alias', e.target.value)}
                        />
                      </td>

                      <td style={{ padding: '6px 10px' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{
                            padding: '0.35rem 0.55rem',
                            fontSize: '0.78rem',
                            backgroundColor: '#f1f5f9',
                            color: '#475569',
                            fontFamily: 'monospace',
                            cursor: 'not-allowed',
                          }}
                          value="Auto (GRP-XXX)"
                          readOnly
                          disabled
                          title="Code is auto-generated sequentially when saved"
                        />
                      </td>

                      <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={row.isSubLedger}
                          onChange={(e) => handleRowChange(idx, 'isSubLedger', e.target.checked)}
                          style={{ width: 15, height: 15, cursor: 'pointer' }}
                        />
                      </td>

                      <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(idx)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94a3b8',
                              cursor: 'pointer',
                              padding: 2,
                            }}
                            title="Remove row"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '0.65rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
              onClick={handleAddRow}
            >
              <Plus size={13} /> Add Another Row
            </button>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="loading-spinner" /> : 'Create Groups'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
