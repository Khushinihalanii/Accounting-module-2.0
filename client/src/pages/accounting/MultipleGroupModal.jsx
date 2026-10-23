import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { Plus, Trash2, AlertTriangle, Layers } from 'lucide-react';

export default function MultipleGroupModal({
  isOpen,
  onClose,
  companyId,
  existingGroups = [],
  onSuccess,
}) {
  const [parentGroupId, setParentGroupId] = useState('');
  const [rows, setRows] = useState([
    { name: '', alias: '', code: '', isSubLedger: false },
    { name: '', alias: '', code: '', isSubLedger: false },
    { name: '', alias: '', code: '', isSubLedger: false },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const parentOptions = [
    { label: '\u25A0 Primary (None - Top Level Groups)', value: '' },
    ...existingGroups.map((g) => ({
      label: `${g.name} (${g.nature}${g.isSystem ? ' \u2022 System' : ''})`,
      value: g._id,
    })),
  ];

  const handleRowChange = (index, field, value) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, { name: '', alias: '', code: '', isSubLedger: false }]);
  };

  const handleRemoveRow = (index) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validRows = rows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      setError('Please provide at least one group name.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        parentId: parentGroupId || null,
        groups: validRows,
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
    <Modal isOpen={isOpen} onClose={onClose} title="Create Multiple Groups (Bulk Entry)" maxWidth="760px">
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
              onChange={setParentGroupId}
              options={parentOptions}
              placeholder="Select Parent Group"
              searchPlaceholder="Search parent..."
            />
            <span className="form-hint">
              All groups entered below will be assigned under this parent group.
            </span>
          </div>

          {/* Dynamic Table of Rows */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 40, color: '#64748b' }}>#</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', color: '#1e293b' }}>Group Name *</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 140, color: '#1e293b' }}>Alias</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: 100, color: '#1e293b' }}>Code</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center', width: 110, color: '#1e293b' }}>Sub-Ledger?</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center', width: 45 }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px 10px', color: '#94a3b8', fontSize: '0.78rem' }}>{idx + 1}</td>
                    <td style={{ padding: '6px 10px' }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ padding: '0.35rem 0.55rem', fontSize: '0.825rem' }}
                        placeholder="e.g. West Coast Sales, Petty Cash Delhi"
                        value={row.name}
                        onChange={(e) => handleRowChange(idx, 'name', e.target.value)}
                      />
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
                        style={{ padding: '0.35rem 0.55rem', fontSize: '0.825rem' }}
                        placeholder="Code"
                        value={row.code}
                        onChange={(e) => handleRowChange(idx, 'code', e.target.value)}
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
                ))}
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
