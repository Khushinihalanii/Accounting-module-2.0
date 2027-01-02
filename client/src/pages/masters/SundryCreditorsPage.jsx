import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Power } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import sundryCreditorsApi from '../../api/sundryCreditors.js';
import SundryCreditorFormModal from './SundryCreditorFormModal.jsx';
import SundryCreditorDisplayModal from './SundryCreditorDisplayModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import DeleteRecordButton from '../../components/common/DeleteRecordButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { SUNDRY_CREDITOR_COLUMNS } from '../../config/masterExportColumns.js';
import { billAllocationLabel } from '../../utils/billAllocation.js';

export default function SundryCreditorsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('sundry_creditors.create');
  const canUpdate = hasPermission('sundry_creditors.update');
  const canDisable = hasPermission('sundry_creditors.disable');

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const loadData = useCallback(async (page = 1) => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const res = await sundryCreditorsApi.list(companyId, {
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      });
      const payload = res?.data || res || {};
      setItems(Array.isArray(payload.items) ? payload.items : []);
      setStats(payload.stats || { total: 0, active: 0, inactive: 0 });
      setPagination(payload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load Sundry Creditor profiles.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter]);

  useEffect(() => {
    loadData(1);
  }, [loadData]);

  const handleToggleStatus = async (row) => {
    const nextLabel = row.status === 'Active' ? 'Inactive' : 'Active';
    if (!window.confirm(`Mark Sundry Creditor ${row.accountCode} as ${nextLabel}?`)) return;
    try {
      await sundryCreditorsApi.toggleStatus(companyId, row._id);
      loadData(pagination.page);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to update status.');
    }
  };

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Sundry Creditor Profile</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Manage Sundry Creditor accounts with GST/MSME, Bank IFSC, TDS Configuration, General Ledger mapping, and Bill Allocation.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Sundry_Creditor_Master_Export.csv"
            columns={SUNDRY_CREDITOR_COLUMNS}
            recordLabel="sundry creditors"
            companyId={companyId || ''}
            load={() => fetchAllPages(
              (paging) => sundryCreditorsApi.list(companyId, { search: search.trim(), status: statusFilter, ...paging }),
              (res) => res?.items
            )}
          />
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus size={16} /> New Sundry Creditor
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
        {[
          { label: 'Total Sundry Creditors', value: stats.total, color: '#0f172a' },
          { label: 'Active Profiles', value: stats.active, color: '#16a34a' },
          { label: 'Inactive Profiles', value: stats.inactive, color: '#dc2626' },
        ].map((card) => (
          <div key={card.label} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{card.label}</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: card.color, marginTop: '4px' }}>{card.value}</div>
          </div>
        ))}
      </div>

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px 14px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              className="form-input"
              style={{ paddingLeft: '32px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Account Code, Account Name, Mobile, PAN, GSTIN, District..."
            />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {error && (
          <div style={{ margin: '12px 14px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>
            {error}
          </div>
        )}

        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>Account Code</th>
                <th>Account Name</th>
                <th>Party Type</th>
                <th>Mobile</th>
                <th>General Ledger</th>
                <th>Bill Allocation</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>Loading Sundry Creditors...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>No Sundry Creditor profiles found.</td></tr>
              ) : (
                items.map((row) => (
                  <tr key={row._id}>
                    <td><strong>{row.accountCode}</strong></td>
                    <td>{row.accountName}</td>
                    <td>{row.partyType || '—'}</td>
                    <td>{row.mobile || '—'}</td>
                    <td>{row.generalLedgerId?.name || '—'}</td>
                    <td>{billAllocationLabel(row.billAllocationMethod) || '—'}</td>
                    <td>
                      <span style={{
                        fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px',
                        background: row.status === 'Active' ? '#dcfce7' : '#fee2e2',
                        color: row.status === 'Active' ? '#166534' : '#991b1b',
                      }}>
                        {row.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View Details" onClick={() => setViewing(row)}><Eye size={15} /></button>
                      {canUpdate && (
                        <button type="button" className="btn btn-icon" title="Edit Profile" onClick={() => { setEditing(row); setFormOpen(true); }}><Pencil size={15} /></button>
                      )}
                      {canDisable && (
                        <button type="button" className="btn btn-icon" title={row.status === 'Active' ? 'Deactivate' : 'Activate'} onClick={() => handleToggleStatus(row)}><Power size={15} /></button>
                      )}
                      {canDisable && (
                        <DeleteRecordButton
                          label="Sundry Creditor"
                          name={`${row.accountName} (${row.accountCode})`}
                          className="btn btn-icon"
                          iconSize={15}
                          onDelete={() => sundryCreditorsApi.remove(companyId, row._id)}
                          onDeleted={() => loadData(items.length === 1 && pagination.page > 1 ? pagination.page - 1 : pagination.page)}
                        />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.pages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#64748b' }}>
            <span>Page {pagination.page} of {pagination.pages} ({pagination.total} records)</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button type="button" className="btn btn-secondary" disabled={pagination.page <= 1} onClick={() => loadData(pagination.page - 1)}>Prev</button>
              <button type="button" className="btn btn-secondary" disabled={pagination.page >= pagination.pages} onClick={() => loadData(pagination.page + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>

      <SundryCreditorFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        companyId={companyId}
        initialData={editing}
        onSaved={() => loadData(pagination.page)}
      />

      <SundryCreditorDisplayModal
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        data={viewing}
      />
    </div>
  );
}
