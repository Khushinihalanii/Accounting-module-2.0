import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listLedgers, deleteLedger } from '../../api/ledgers.js';
import LedgerFormModal from './LedgerFormModal.jsx';
import LedgerDisplayModal from './LedgerDisplayModal.jsx';
import MultipleLedgerModal from './MultipleLedgerModal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  BookOpen,
  Plus,
  Layers,
  Search,
  Eye,
  Edit2,
  Trash2,
  Shield,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function LedgersPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();

  const [ledgers, setLedgers] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    system: 0,
    custom: 0,
    totalDr: 0,
    totalCr: 0,
    netDifference: 0,
    isBalanced: true,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNature, setSelectedNature] = useState('ALL');
  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [alterModalOpen, setAlterModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [multipleModalOpen, setMultipleModalOpen] = useState(false);
  const [selectedLedger, setSelectedLedger] = useState(null);

  const canManage = isSuperAdmin || hasPermission('ledgers.create') || hasPermission('ledgers.update');
  const canDelete = isSuperAdmin || hasPermission('ledgers.delete');

  const fetchLedgers = async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listLedgers(selectedCompany._id);
      const data = res.data || res;
      setLedgers(data.ledgers || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load ledgers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLedgers();
  }, [selectedCompany?._id]);

  const handleDelete = async (ledger) => {
    if (ledger.isSystem) {
      alert(`Cannot delete system-defined ledger "${ledger.name}".`);
      return;
    }

    const confirmMessage = `Are you sure you want to delete ledger "${ledger.name}"?\n\nThis action cannot be undone.`;
    if (!window.confirm(confirmMessage)) return;

    try {
      await deleteLedger(selectedCompany._id, ledger._id);
      await fetchLedgers();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message || 'Failed to delete ledger');
    }
  };

  const handleDisplayOpen = (l) => {
    setSelectedLedger(l);
    setDisplayModalOpen(true);
  };

  const handleAlterOpen = (l) => {
    setSelectedLedger(l);
    setAlterModalOpen(true);
  };

  const handleSwitchFromDisplayToAlter = (l) => {
    setDisplayModalOpen(false);
    setSelectedLedger(l);
    setAlterModalOpen(true);
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  // Client-side filtering
  const filteredLedgers = useMemo(() => {
    return ledgers.filter((l) => {
      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const nameMatch = l.name?.toLowerCase().includes(term);
        const aliasMatch = l.alias?.toLowerCase().includes(term);
        const codeMatch = l.code?.toLowerCase().includes(term);
        const groupMatch = l.group?.name?.toLowerCase().includes(term);
        const panMatch = l.taxDetails?.panNumber?.toLowerCase().includes(term);
        const gstinMatch = l.taxDetails?.gstin?.toLowerCase().includes(term);
        if (!nameMatch && !aliasMatch && !codeMatch && !groupMatch && !panMatch && !gstinMatch) {
          return false;
        }
      }

      // Nature filter
      if (selectedNature !== 'ALL') {
        if (l.group?.nature !== selectedNature) {
          return false;
        }
      }

      // Type filter
      if (selectedType === 'SYSTEM' && !l.isSystem) return false;
      if (selectedType === 'CUSTOM' && l.isSystem) return false;

      // Status filter
      if (selectedStatus === 'ACTIVE' && !l.isActive) return false;
      if (selectedStatus === 'INACTIVE' && l.isActive) return false;

      return true;
    });
  }, [ledgers, searchTerm, selectedNature, selectedType, selectedStatus]);

  if (!selectedCompany) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Please select or create an active company to manage accounting ledgers.
      </div>
    );
  }

  return (
    <div className="page-container" style={{ padding: '1.25rem' }}>
      {/* Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Ledgers
            </h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#dbeafe',
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Masters → General Ledger
            </span>
          </div>
          <p className="page-subtitle" style={{ marginTop: 2, fontSize: '0.85rem', color: '#64748b' }}>
            General Ledger Accounts & Opening Balances for <strong>{selectedCompany.name}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Link
            to="/reports/ledger"
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.8rem',
              fontSize: '0.825rem',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <FileSpreadsheet size={14} /> Ledger Reports
          </Link>
          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setMultipleModalOpen(true)}
                style={{ padding: '0.45rem 0.8rem', fontSize: '0.825rem' }}
              >
                <Layers size={14} /> Multiple Ledgers
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSelectedLedger(null);
                  setCreateModalOpen(true);
                }}
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem' }}
              >
                <Plus size={15} /> Create Ledger
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        {/* Total Ledgers */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Ledgers
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>{stats.total}</div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            {stats.system} Predefined • {stats.custom} Custom
          </div>
        </div>

        {/* Total Debit Opening */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '0.75rem 1rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Opening Debit (Dr)
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#1d4ed8' }}>
            {formatCurrency(stats.totalDr)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Assets & Expense Balances</div>
        </div>

        {/* Total Credit Opening */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #a7f3d0', borderRadius: 8, padding: '0.75rem 1rem' }}>
          <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Opening Credit (Cr)
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857' }}>
            {formatCurrency(stats.totalCr)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Liabilities & Equity Balances</div>
        </div>

        {/* Opening Difference / Balanced Indicator */}
        <div
          style={{
            backgroundColor: stats.isBalanced ? '#f0fdf4' : '#fffbeb',
            border: stats.isBalanced ? '1px solid #bbf7d0' : '1px solid #fde68a',
            borderRadius: 8,
            padding: '0.75rem 1rem',
          }}
        >
          <div style={{ fontSize: '0.72rem', color: stats.isBalanced ? '#15803d' : '#b45309', fontWeight: 600, textTransform: 'uppercase' }}>
            Opening Trial Balance
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: stats.isBalanced ? '#15803d' : '#b45309',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {stats.isBalanced ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={20} /> Balanced
              </span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <AlertTriangle size={20} /> {formatCurrency(Math.abs(stats.netDifference))} {stats.netDifference > 0 ? 'Dr' : 'Cr'}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: stats.isBalanced ? '#166534' : '#92400e' }}>
            {stats.isBalanced ? 'Total Dr equals Total Cr' : 'Diff. in Opening Trial Balance'}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.65rem 0.85rem',
          marginBottom: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: 260, maxWidth: 450 }}>
          <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Search by ledger name, alias, code, PAN, GSTIN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '2rem', fontSize: '0.825rem' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Nature filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Nature:</span>
            <select
              className="form-select"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={selectedNature}
              onChange={(e) => setSelectedNature(e.target.value)}
            >
              <option value="ALL">All Natures</option>
              <option value="Assets">Assets</option>
              <option value="Liabilities">Liabilities</option>
              <option value="Income">Income</option>
              <option value="Expenses">Expenses</option>
            </select>
          </div>

          {/* Type filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Type:</span>
            <select
              className="form-select"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
            >
              <option value="ALL">All Ledgers</option>
              <option value="SYSTEM">Predefined Ledgers ({stats.system})</option>
              <option value="CUSTOM">User Custom ({stats.custom})</option>
            </select>
          </div>

          {/* Status filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status:</span>
            <select
              className="form-select"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', width: 'auto' }}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Table Area */}
      {loading ? (
        <LoadingState message="Loading accounting ledgers..." />
      ) : error ? (
        <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', padding: '1rem', borderRadius: 8, color: '#b91c1c' }}>
          {error}
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '25%' }}>Ledger Name</th>
                <th style={{ width: '20%' }}>Under (Group)</th>
                <th style={{ width: '16%', textAlign: 'right' }}>Opening Balance</th>
                <th style={{ width: '16%', textAlign: 'right' }}>Closing Balance</th>
                <th style={{ width: '13%' }}>Accounting Details</th>
                <th style={{ width: '10%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLedgers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No accounting ledgers match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredLedgers.map((l) => {
                  const grp = l.group || {};
                  const grpNature = grp.nature || 'Assets';
                  const color = NATURE_COLORS[grpNature] || NATURE_COLORS.Assets;

                  return (
                    <tr key={l._id}>
                      {/* Name & Identifiers */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{l.name}</span>
                          {l.isSystem && (
                            <span title="Predefined System Ledger">
                              <Shield size={13} style={{ color: '#2563eb' }} />
                            </span>
                          )}
                        </div>
                        {(l.alias || l.code) && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {l.code && <span>Code: {l.code} </span>}
                            {l.alias && <span>({l.alias})</span>}
                          </div>
                        )}
                      </td>

                      {/* Group & Lineage */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 500, color: '#1e293b' }}>{grp.name || '—'}</span>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: 10,
                              backgroundColor: color.bg,
                              color: color.text,
                              border: `1px solid ${color.border}`,
                            }}
                          >
                            {grpNature}
                          </span>
                        </div>
                        {grp.parent && (
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            under {grp.parent.name}
                          </div>
                        )}
                      </td>

                      {/* Opening Balance */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 600, color: '#334155' }}>
                          {formatCurrency(l.openingBalance)}
                          <span
                            style={{
                              marginLeft: 6,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: 4,
                              backgroundColor: l.openingBalanceType === 'Dr' ? '#eff6ff' : '#ecfdf5',
                              color: l.openingBalanceType === 'Dr' ? '#1d4ed8' : '#047857',
                              border: `1px solid ${l.openingBalanceType === 'Dr' ? '#bfdbfe' : '#a7f3d0'}`,
                            }}
                          >
                            {l.openingBalanceType}
                          </span>
                        </div>
                      </td>

                      {/* Closing Balance */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>
                          {formatCurrency(l.closingBalance !== undefined ? l.closingBalance : l.openingBalance)}
                          <span
                            style={{
                              marginLeft: 6,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: 4,
                              backgroundColor: (l.closingBalanceType || l.openingBalanceType) === 'Dr' ? '#eff6ff' : '#ecfdf5',
                              color: (l.closingBalanceType || l.openingBalanceType) === 'Dr' ? '#1d4ed8' : '#047857',
                              border: `1px solid ${(l.closingBalanceType || l.openingBalanceType) === 'Dr' ? '#bfdbfe' : '#a7f3d0'}`,
                            }}
                          >
                            {l.closingBalanceType || l.openingBalanceType}
                          </span>
                        </div>
                        {(Number(l.totalDebit || 0) > 0 || Number(l.totalCredit || 0) > 0) && (
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2 }}>
                            {Number(l.totalDebit || 0) > 0 && (
                              <span style={{ color: '#1d4ed8', marginRight: 4 }}>
                                +Dr {formatCurrency(l.totalDebit)}
                              </span>
                            )}
                            {Number(l.totalCredit || 0) > 0 && (
                              <span style={{ color: '#047857' }}>
                                -Cr {formatCurrency(l.totalCredit)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Tax & Bill-by-Bill info */}
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: '0.75rem', color: '#475569' }}>
                          {l.taxDetails?.gstin ? (
                            <div>GSTIN: <strong>{l.taxDetails.gstin}</strong></div>
                          ) : l.taxDetails?.panNumber ? (
                            <div>PAN: <strong>{l.taxDetails.panNumber}</strong></div>
                          ) : null}

                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            {l.maintainBalancesBillByBill && (
                              <span style={{ color: '#0369a1', fontWeight: 600 }}>• Bill-Wise</span>
                            )}
                            {l.costCentresApplicable && (
                              <span
                                style={{
                                  color: '#4f46e5',
                                  backgroundColor: '#eef2ff',
                                  border: '1px solid #c7d2fe',
                                  borderRadius: '4px',
                                  padding: '1px 6px',
                                  fontWeight: 600,
                                  fontSize: '0.68rem',
                                }}
                                title="Cost Centres are Applicable"
                              >
                                Cost Centres
                              </span>
                            )}
                            {!l.isActive && (
                              <span style={{ color: '#b91c1c', fontWeight: 600 }}>• Inactive</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            title="Display Ledger Details"
                            onClick={() => handleDisplayOpen(l)}
                            style={{
                              border: 'none',
                              backgroundColor: 'transparent',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: 4,
                              borderRadius: 4,
                            }}
                          >
                            <Eye size={15} />
                          </button>
                          <Link
                            to={`/reports/ledger?ledgerId=${l._id}`}
                            title="View Ledger Statement"
                            style={{
                              color: '#059669',
                              padding: 4,
                              borderRadius: 4,
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            <FileSpreadsheet size={15} />
                          </Link>

                          {canManage && (
                            <button
                              type="button"
                              title="Alter Ledger"
                              onClick={() => handleAlterOpen(l)}
                              style={{
                                border: 'none',
                                backgroundColor: 'transparent',
                                color: '#2563eb',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                            >
                              <Edit2 size={15} />
                            </button>
                          )}

                          {canDelete && !l.isSystem && (
                            <button
                              type="button"
                              title="Delete Ledger"
                              onClick={() => handleDelete(l)}
                              style={{
                                border: 'none',
                                backgroundColor: 'transparent',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <LedgerFormModal
        isOpen={createModalOpen || alterModalOpen}
        onClose={() => {
          setCreateModalOpen(false);
          setAlterModalOpen(false);
          setSelectedLedger(null);
        }}
        companyId={selectedCompany._id}
        ledger={alterModalOpen ? selectedLedger : null}
        onSaved={() => fetchLedgers()}
      />

      <LedgerDisplayModal
        isOpen={displayModalOpen}
        onClose={() => {
          setDisplayModalOpen(false);
          setSelectedLedger(null);
        }}
        companyId={selectedCompany._id}
        ledger={selectedLedger}
        onSwitchToAlter={canManage ? handleSwitchFromDisplayToAlter : null}
      />

      <MultipleLedgerModal
        isOpen={multipleModalOpen}
        onClose={() => setMultipleModalOpen(false)}
        companyId={selectedCompany._id}
        onCreated={() => fetchLedgers()}
      />
    </div>
  );
}
