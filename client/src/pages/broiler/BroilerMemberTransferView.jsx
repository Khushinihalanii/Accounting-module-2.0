import React from 'react';
import { X, AlertTriangle } from 'lucide-react';

export default function BroilerMemberTransferView({ isOpen, onClose, data }) {
  if (!isOpen || !data) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '720px', width: '95%', maxHeight: '90vh', overflowY: 'auto', padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0 }}>Member Transfer — {data.documentNumber}</h3>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Status: <strong>{data.transferStatus}</strong> | Approval: <strong>{data.approvalStatus}</strong>
            </span>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={18} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', fontSize: '0.85rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
          <div><strong>Document Date:</strong> {data.documentDate ? new Date(data.documentDate).toLocaleDateString('en-IN') : '—'}</div>
          <div><strong>Member:</strong> {data.memberNameSnapshot} ({data.memberCodeSnapshot})</div>
          <div><strong>From Branch:</strong> {data.fromBranchId?.name || '—'}</div>
          <div><strong>To Branch:</strong> {data.toBranchId?.name || '—'}</div>
          <div><strong>From Line:</strong> {data.fromLine || '—'}</div>
          <div><strong>To Line:</strong> {data.toLine || '—'}</div>
          <div><strong>Farm Status:</strong> {data.farmStatusSnapshot || '—'}</div>
          <div><strong>Farm Capacity:</strong> {data.farmCapacitySnapshot ?? 0} sq.ft</div>
          <div><strong>Sheds Snapshot:</strong> {data.numberOfShedsSnapshot ?? 0}</div>
          <div><strong>Prev. Supervisor:</strong> {data.previousSupervisorId?.fullName || '—'}</div>
          <div><strong>New Supervisor:</strong> {data.newSupervisorId?.fullName || '—'}</div>
          <div style={{ gridColumn: '1 / -1' }}><strong>Transfer Reason:</strong> {data.transferReason}</div>
          {data.rejectionReason && <div style={{ gridColumn: '1 / -1', color: '#991b1b' }}><strong>Rejection Reason:</strong> {data.rejectionReason}</div>}
        </div>

        <div style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.8rem', color: '#92400e', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            <div><strong>Last Batch Performance:</strong> {data.lastBatchPerformanceSnapshot?.message || 'No completed batch performance available.'}</div>
            <div style={{ marginTop: '3px' }}><strong>Ledger Balance:</strong> {data.ledgerBalanceSnapshot?.message || 'Member sub-ledger balance unavailable (Phase 5 integration pending).'}</div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '14px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
