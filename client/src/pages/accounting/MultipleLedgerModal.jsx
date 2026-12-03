import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { createMultipleLedgers } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { Plus, Trash2, AlertCircle, Layers } from 'lucide-react';

export default function MultipleLedgerModal({ isOpen, onClose, companyId, onCreated }) {
  const [commonGroupId, setCommonGroupId] = useState('');
  const [groups, setGroups] = useState([]);
  const [rows, setRows] = useState([
    { name: '', group: '', openingBalance: '0', openingBalanceType: 'Dr', maintainBalancesBillByBill: false },
    { name: '', group: '', openingBalance: '0', openingBalanceType: 'Dr', maintainBalancesBillByBill: false },
    { name: '', group: '', openingBalance: '0', openingBalanceType: 'Dr', maintainBalancesBillByBill: false },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Bulk Ledger Validation');

  useEffect(() => {
    if (!isOpen || !companyId) return;

    setError(null);
    accountingGroupsApi
      .list(companyId)
      .then((res) => {
        setGroups(res.groups || []);
      })
      .catch((err) => {
        setError('Failed to load accounting groups: ' + err.message);
      });
  }, [isOpen, companyId]);

  const handleCommonGroupChange = (e) => {
    const selected = e.target.value;
    setCommonGroupId(selected);
    if (selected) {
      const gDoc = groups.find((g) => g._id === selected);
      const defaultType = gDoc && (gDoc.nature === 'Liabilities' || gDoc.nature === 'Income') ? 'Cr' : 'Dr';
      const defaultBillByBill = gDoc && (gDoc.name === 'Sundry Debtors' || gDoc.name === 'Sundry Creditors');

      setRows((prev) =>
        prev.map((r) => ({
          ...r,
          group: r.group || selected,
          openingBalanceType: r.openingBalanceType || defaultType,
          maintainBalancesBillByBill: r.maintainBalancesBillByBill || defaultBillByBill,
        }))
      );
    }
  };

  const handleRowChange = (index, field, value) => {
    setRows((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };

      // Auto-suggest Dr/Cr if group changed on row
      if (field === 'group' && value) {
        const gDoc = groups.find((g) => g._id === value);
        if (gDoc) {
          copy[index].openingBalanceType = (gDoc.nature === 'Liabilities' || gDoc.nature === 'Income') ? 'Cr' : 'Dr';
          if (gDoc.name === 'Sundry Debtors' || gDoc.name === 'Sundry Creditors') {
            copy[index].maintainBalancesBillByBill = true;
          }
        }
      }

      return copy;
    });
  };

  const addRow = () => {
    const gDoc = groups.find((g) => g._id === commonGroupId);
    const defaultType = gDoc && (gDoc.nature === 'Liabilities' || gDoc.nature === 'Income') ? 'Cr' : 'Dr';
    const defaultBillByBill = gDoc && (gDoc.name === 'Sundry Debtors' || gDoc.name === 'Sundry Creditors');

    setRows((prev) => [
      ...prev,
      {
        name: '',
        group: commonGroupId || '',
        openingBalance: '0',
        openingBalanceType: defaultType,
        maintainBalancesBillByBill: Boolean(defaultBillByBill),
      },
    ]);
  };

  const removeRow = (index) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const validRows = rows.filter((r) => r.name.trim());
    if (validRows.length === 0) {
      setError('Please enter at least one ledger with a name.');
      return;
    }

    for (const r of validRows) {
      if (!r.group) {
        setError(`Please select an Accounting Group for ledger "${r.name}".`);
        return;
      }
    }

    const payload = {
      ledgers: validRows.map((r) => ({
        name: r.name.trim(),
        group: r.group,
        openingBalance: Math.max(0, parseFloat(r.openingBalance) || 0),
        openingBalanceType: r.openingBalanceType || 'Dr',
        maintainBalancesBillByBill: Boolean(r.maintainBalancesBillByBill),
      })),
    };

    setLoading(true);
    try {
      const res = await createMultipleLedgers(companyId, payload);
      if (onCreated) onCreated(res.data?.ledgers || res.ledgers);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Bulk creation failed');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Multiple Ledgers Creation (Fast Data Entry)" maxWidth="900px">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', maxHeight: '85vh' }}>
        <div className="modal-body" style={{ padding: '1.25rem', overflowY: 'auto' }}>
          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* Optional Common Parent Group */}
          <div
            style={{
              padding: '0.85rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
            }}
          >
            <div style={{ flex: 1 }}>
              <label className="form-label" style={{ fontWeight: 600, marginBottom: 4 }}>
                Common Accounting Group (Optional Autofill)
              </label>
              <select className="form-select" value={commonGroupId} onChange={handleCommonGroupChange}>
                <option value="">— Select Common Group for All Rows —</option>
                {groups.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name} ({g.nature}{g.parent ? ` — under ${g.parent.name}` : ''})
                  </option>
                ))}
              </select>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', maxWidth: 320 }}>
              Selecting a common group automatically sets the parent group and suggested Dr/Cr nature for newly added rows.
            </div>
          </div>

          {/* Grid Table */}
          <div className="table-container" style={{ marginBottom: '1rem' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Ledger Name *</th>
                  <th style={{ width: '32%' }}>Under (Group) *</th>
                  <th style={{ width: '18%' }}>Opening Bal (₹)</th>
                  <th style={{ width: '12%' }}>Dr / Cr</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="form-control"
                        placeholder={`Ledger ${idx + 1}`}
                        value={row.name}
                        onChange={(e) => handleRowChange(idx, 'name', e.target.value)}
                        style={{ padding: '0.35rem 0.6rem', fontSize: '0.825rem' }}
                        required={idx === 0}
                      />
                    </td>
                    <td>
                      <select
                        className="form-select"
                        value={row.group}
                        onChange={(e) => handleRowChange(idx, 'group', e.target.value)}
                        style={{ padding: '0.35rem 0.6rem', fontSize: '0.825rem' }}
                        required={Boolean(row.name.trim())}
                      >
                        <option value="">— Select Group —</option>
                        {groups.map((g) => (
                          <option key={g._id} value={g._id}>
                            {g.name} ({g.nature})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="form-control"
                        placeholder="0.00"
                        value={row.openingBalance}
                        onChange={(e) => handleRowChange(idx, 'openingBalance', e.target.value)}
                        style={{ padding: '0.35rem 0.6rem', fontSize: '0.825rem' }}
                      />
                    </td>
                    <td>
                      <select
                        className="form-select"
                        value={row.openingBalanceType}
                        onChange={(e) => handleRowChange(idx, 'openingBalanceType', e.target.value)}
                        style={{
                          padding: '0.35rem 0.6rem',
                          fontSize: '0.825rem',
                          fontWeight: 600,
                          color: row.openingBalanceType === 'Dr' ? '#1d4ed8' : '#047857',
                        }}
                      >
                        <option value="Dr">Dr</option>
                        <option value="Cr">Cr</option>
                      </select>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        disabled={rows.length <= 1}
                        style={{
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: rows.length <= 1 ? '#cbd5e1' : '#ef4444',
                          cursor: rows.length <= 1 ? 'not-allowed' : 'pointer',
                          padding: 4,
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={addRow}
            style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}
          >
            <Plus size={14} /> Add Another Ledger Row
          </button>
        </div>

        <div className="modal-footer" style={{ padding: '0.75rem 1.25rem', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Creating...' : `Create ${rows.filter((r) => r.name.trim()).length || ''} Ledgers`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
