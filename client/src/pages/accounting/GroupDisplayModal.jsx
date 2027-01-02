import React, { useEffect, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { Shield, FolderTree, Edit2, CheckCircle2, XCircle, FileText, Settings2 } from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function GroupDisplayModal({ isOpen, onClose, group, companyId, onSwitchToAlter }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !group || !companyId) {
      setDetails(null);
      return;
    }

    setLoading(true);
    accountingGroupsApi
      .getById(companyId, group._id)
      .then((res) => {
        setDetails(res.group || group);
      })
      .catch(() => {
        setDetails(group);
      })
      .finally(() => setLoading(false));
  }, [isOpen, group, companyId]);

  if (!isOpen || !group) return null;

  const activeGroup = details || group;
  const color = NATURE_COLORS[activeGroup.nature] || NATURE_COLORS.Assets;
  const isActive = activeGroup.status !== 'inactive';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Group Details — ${activeGroup.name}`} maxWidth="640px">
      <div className="modal-body" style={{ padding: '1.25rem' }}>
        {/* Header Summary Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem',
            backgroundColor: '#f8fafc',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
            marginBottom: '1.25rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a', fontWeight: 700 }}>
                {activeGroup.name}
              </h3>
              {activeGroup.isSystem && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    backgroundColor: '#dbeafe',
                    color: '#1e40af',
                  }}
                >
                  <Shield size={12} /> System Group
                </span>
              )}
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: isActive ? '#ecfdf5' : '#fef2f2',
                  color: isActive ? '#047857' : '#b91c1c',
                  border: `1px solid ${isActive ? '#a7f3d0' : '#fecaca'}`,
                }}
              >
                {isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            {activeGroup.code && (
              <p style={{ margin: '3px 0 0', fontSize: '0.825rem', color: '#475569' }}>
                Group Code: <strong>{activeGroup.code}</strong>
              </p>
            )}
            {activeGroup.alias && (
              <p style={{ margin: '2px 0 0', fontSize: '0.825rem', color: '#64748b' }}>
                Alias / Short Name: <strong>{activeGroup.alias}</strong>
              </p>
            )}
          </div>

          <div style={{ textAlign: 'right' }}>
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                padding: '4px 12px',
                borderRadius: 20,
                backgroundColor: color.bg,
                color: color.text,
                border: `1px solid ${color.border}`,
              }}
            >
              {activeGroup.nature}
            </span>
          </div>
        </div>

        {/* Hierarchy Path */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Hierarchy Path
          </label>
          <div
            style={{
              padding: '0.65rem 0.85rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#1e293b',
              marginTop: 4,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <FolderTree size={16} style={{ color: '#2563eb' }} />
            <span>{activeGroup.path || (activeGroup.parent ? `${activeGroup.parent.name} → ${activeGroup.name}` : `Primary (≡ ${activeGroup.name})`)}</span>
          </div>
        </div>

        {/* Detailed Properties Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <tbody>
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b', width: '45%' }}>Parent Group (Under)</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>
                {activeGroup.parent ? (typeof activeGroup.parent === 'object' ? activeGroup.parent.name : activeGroup.parent) : 'Primary (Top-level)'}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b' }}>Nature of Group</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: color.text }}>
                {activeGroup.nature === 'Expenses'
                  ? activeGroup.affectsGrossProfit
                    ? 'Direct Expenses (Trading Account)'
                    : 'Indirect Expenses (Profit & Loss Account)'
                  : activeGroup.nature === 'Income'
                  ? activeGroup.affectsGrossProfit
                    ? 'Direct Income (Trading Account)'
                    : 'Indirect Income (Profit & Loss Account)'
                  : `${activeGroup.nature} (Balance Sheet)`}
              </td>
            </tr>
            {[['Main Group', activeGroup.mainGroup], ['Sub-Group Code', activeGroup.subGroupCode]].map(([label, value]) => (
              <tr key={label} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '8px 4px', color: '#64748b' }}>{label}</td>
                <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>{value || '-'}</td>
              </tr>
            ))}
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b' }}>Schedule No.</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>
                {activeGroup.scheduleNumber ? (
                  <span style={{ color: '#0284c7', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={14} /> {activeGroup.scheduleNumber}
                  </span>
                ) : activeGroup.scheduleRequired ? (
                  <span style={{ color: '#0284c7' }}>Schedule Applicable</span>
                ) : (
                  <span style={{ color: '#64748b' }}>—</span>
                )}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b' }}>Group behaves like Sub-Ledger?</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>
                {activeGroup.isSubLedger ? (
                  <span style={{ color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={14} /> Yes (Consolidated balance presentation)
                  </span>
                ) : (
                  <span style={{ color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <XCircle size={14} /> No
                  </span>
                )}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b' }}>Affects Gross Profit?</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>
                {activeGroup.affectsGrossProfit ? (
                  <span style={{ color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={14} /> Yes (Trading Account direct items)
                  </span>
                ) : (
                  <span style={{ color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <XCircle size={14} /> No (Balance Sheet / P&L Indirect)
                  </span>
                )}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '8px 4px', color: '#64748b' }}>Nett Debit / Credit Balance?</td>
              <td style={{ padding: '8px 4px', fontWeight: 600, color: '#0f172a' }}>
                {activeGroup.nettBalance ? (
                  <span style={{ color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={14} /> Yes (Net presentation in reports)
                  </span>
                ) : (
                  <span style={{ color: '#64748b' }}>No</span>
                )}
              </td>
            </tr>
            {activeGroup.description && (
              <tr>
                <td style={{ padding: '8px 4px', color: '#64748b' }}>Description / Notes</td>
                <td style={{ padding: '8px 4px', color: '#334155' }}>{activeGroup.description}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
        <div>
          {onSwitchToAlter && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onClose();
                onSwitchToAlter(activeGroup);
              }}
            >
              <Edit2 size={14} /> Edit Group
            </button>
          )}
        </div>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
