import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Send, CheckCircle2, XCircle, Ban, History } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerMemberTransfersApi from '../../api/broilerMemberTransfers.js';
import BroilerMemberTransferForm from './BroilerMemberTransferForm.jsx';
import BroilerMemberTransferView from './BroilerMemberTransferView.jsx';
import BroilerMemberTransferHistory from './BroilerMemberTransferHistory.jsx';

export default function BroilerMemberTransferPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('broiler_member_transfers.create');
  const canUpdate = hasPermission('broiler_member_transfers.update');
  const canSubmit = hasPermission('broiler_member_transfers.submit');
  const canApprove = hasPermission('broiler_member_transfers.approve');
  const canReject = hasPermission('broiler_member_transfers.reject');
  const canCancel = hasPermission('broiler_member_transfers.cancel');

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [historyData, setHistoryData] = useState(null);

  const loadRows = useCallback(async (page = 1) => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const r = await broilerMemberTransfersApi.list(companyId, { page, limit: 20, search: search.trim(), transferStatus: statusFilter });
      setItems(r?.items || []);
      setPagination(r?.pagination || { page: 1, pages: 1, total: 0 });
    } catch (e) { setError(e?.message || 'Failed to load Member Transfers.'); }
    finally { setLoading(false); }
  }, [companyId, search, statusFilter]);

  useEffect(() => { loadRows(1); }, [loadRows]);

  const act = async (fn, confirmMsg) => {
    if (!window.confirm(confirmMsg)) return;
    try { await fn(); loadRows(pagination.page); }
    catch (e) { setError(e?.message || 'Action failed.'); }
  };

  const handleReject = async (row) => {
    const reason = window.prompt(`Enter rejection reason for ${row.documentNumber}:`);
    if (!reason || !reason.trim()) return;
    try { await broilerMemberTransfersApi.reject(companyId, row._id, reason.trim()); loadRows(pagination.page); }
    catch (e) { setError(e?.message || 'Reject failed.'); }
  };

  const openHistory = async (row) => {
    try {
      const r = await broilerMemberTransfersApi.getHistory(companyId, row._id);
      setHistoryData(r || null);
    } catch (e) { setError(e?.message || 'Failed to load history.'); }
  };

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Member Transfer</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Administrative branch/FPO/village/supervisor transfer workflow with approvals and immutable audit history.
          </p>
        </div>
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus size={15} /> Add Member Transfer
          </button>
        )}
      </div>

      {error && <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px 14px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input className="form-input" style={{ paddingLeft: '32px' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search doc no., member code or name..." />
          </div>
          <select className="form-input" style={{ width: '180px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {['Draft', 'Pending Approval', 'Executed', 'Rejected', 'Cancelled'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>Doc No.</th><th>Date</th><th>Member</th><th>From → To Branch</th><th>Line</th><th>Reason</th><th>Status</th><th>Approval</th><th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading transfers...</td></tr>
                : items.length === 0 ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No Member Transfer records found.</td></tr>
                : items.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.documentNumber}</strong></td>
                    <td>{r.documentDate ? new Date(r.documentDate).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{r.memberNameSnapshot} <span style={{ color: '#64748b', fontSize: '0.76rem' }}>({r.memberCodeSnapshot})</span></td>
                    <td>{r.fromBranchId?.name || '—'} → {r.toBranchId?.name || '—'}</td>
                    <td>{r.fromLine || '—'} → {r.toLine || '—'}</td>
                    <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.transferReason}</td>
                    <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#0f172a' }}>{r.transferStatus}</span></td>
                    <td>{r.approvalStatus}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={14} /></button>
                      <button type="button" className="btn btn-icon" title="History" onClick={() => openHistory(r)}><History size={14} /></button>
                      {canUpdate && r.transferStatus === 'Draft' && <button type="button" className="btn btn-icon" title="Edit Draft" onClick={() => { setEditing(r); setFormOpen(true); }}><Pencil size={14} /></button>}
                      {canSubmit && r.transferStatus === 'Draft' && <button type="button" className="btn btn-icon" title="Submit" onClick={() => act(() => broilerMemberTransfersApi.submit(companyId, r._id), `Submit ${r.documentNumber} for approval?`)}><Send size={14} color="#2563eb" /></button>}
                      {canApprove && ['Submitted', 'Pending Approval'].includes(r.transferStatus) && <button type="button" className="btn btn-icon" title="Approve & Execute" onClick={() => act(() => broilerMemberTransfersApi.approve(companyId, r._id), `Approve and execute ${r.documentNumber}?`)}><CheckCircle2 size={14} color="#16a34a" /></button>}
                      {canReject && ['Submitted', 'Pending Approval'].includes(r.transferStatus) && <button type="button" className="btn btn-icon" title="Reject" onClick={() => handleReject(r)}><XCircle size={14} color="#dc2626" /></button>}
                      {canCancel && ['Draft', 'Submitted', 'Pending Approval'].includes(r.transferStatus) && <button type="button" className="btn btn-icon" title="Cancel" onClick={() => act(() => broilerMemberTransfersApi.cancel(companyId, r._id), `Cancel ${r.documentNumber}?`)}><Ban size={14} color="#b45309" /></button>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <BroilerMemberTransferForm isOpen={formOpen} onClose={() => setFormOpen(false)} companyId={companyId} initialData={editing} onSaved={() => loadRows(pagination.page)} />
      <BroilerMemberTransferView isOpen={Boolean(viewing)} onClose={() => setViewing(null)} data={viewing} />
      <BroilerMemberTransferHistory isOpen={Boolean(historyData)} onClose={() => setHistoryData(null)} data={historyData} />
    </div>
  );
}
