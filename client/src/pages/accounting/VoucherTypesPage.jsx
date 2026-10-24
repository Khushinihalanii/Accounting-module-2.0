import React, { useEffect, useState, useMemo } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  listVoucherTypes,
  deleteVoucherType,
  initializePredefinedVoucherTypes,
} from '../../api/voucherTypes.js';
import VoucherTypeFormModal from './VoucherTypeFormModal.jsx';
import VoucherTypeDisplayModal from './VoucherTypeDisplayModal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  FileText,
  Plus,
  Search,
  Eye,
  Edit2,
  Trash2,
  Shield,
  CheckCircle2,
  XCircle,
  Hash,
  Layers,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

const CATEGORY_COLORS = {
  Contra: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Payment: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
  Receipt: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Journal: { bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  Sales: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  Purchase: { bg: '#f0fdfa', text: '#0f766e', border: '#99f6e4' },
  'Credit Note': { bg: '#fdf2f8', text: '#be185d', border: '#fbcfe8' },
  'Debit Note': { bg: '#fff1f2', text: '#e11d48', border: '#fecdd3' },
};

const NATURE_COLORS = {
  Accounting: { bg: '#eff6ff', text: '#1d4ed8' },
  Inventory: { bg: '#ecfdf5', text: '#047857' },
  'Non-Accounting': { bg: '#f5f3ff', text: '#6d28d9' },
};

export default function VoucherTypesPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();

  const [voucherTypes, setVoucherTypes] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    systemCount: 0,
    customCount: 0,
    activeCount: 0,
    inactiveCount: 0,
    natureBreakdown: {
      accounting: 0,
      inventory: 0,
      nonAccounting: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedNature, setSelectedNature] = useState('ALL');
  const [selectedOrigin, setSelectedOrigin] = useState('ALL'); // 'ALL' | 'SYSTEM' | 'CUSTOM'
  const [selectedStatus, setSelectedStatus] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'

  // Modals state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedVoucherType, setSelectedVoucherType] = useState(null);

  const canCreate = isSuperAdmin || hasPermission('voucher_types.create');
  const canUpdate = isSuperAdmin || hasPermission('voucher_types.update');
  const canDelete = isSuperAdmin || hasPermission('voucher_types.delete');

  const fetchVoucherTypes = async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listVoucherTypes(selectedCompany._id);
      const data = res.data || res;
      setVoucherTypes(data.voucherTypes || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load voucher types');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVoucherTypes();
  }, [selectedCompany?._id]);

  const handleDelete = async (vt) => {
    if (vt.isSystem) {
      alert(`Cannot delete system-defined voucher type "${vt.name}". Standard Tally voucher types are protected.`);
      return;
    }

    const confirmMessage = `Are you sure you want to delete custom voucher type "${vt.name}"?\n\nThis action cannot be undone.`;
    if (!window.confirm(confirmMessage)) return;

    try {
      await deleteVoucherType(selectedCompany._id, vt._id);
      await fetchVoucherTypes();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message || 'Failed to delete voucher type');
    }
  };

  const handleReinitialize = async () => {
    if (!window.confirm('Re-verify and initialize all standard Tally predefined voucher types for this company?')) {
      return;
    }
    try {
      await initializePredefinedVoucherTypes(selectedCompany._id);
      await fetchVoucherTypes();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message || 'Failed to initialize voucher types');
    }
  };

  // Filtered voucher types
  const filteredVoucherTypes = useMemo(() => {
    return voucherTypes.filter((vt) => {
      // Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = vt.name?.toLowerCase().includes(q);
        const matchesAlias = vt.alias?.toLowerCase().includes(q);
        const matchesCategory = vt.category?.toLowerCase().includes(q);
        const matchesDesc = vt.description?.toLowerCase().includes(q);
        const matchesPrefix = vt.prefix?.toLowerCase().includes(q);
        if (!matchesName && !matchesAlias && !matchesCategory && !matchesDesc && !matchesPrefix) {
          return false;
        }
      }

      // Category
      if (selectedCategory !== 'ALL' && vt.category !== selectedCategory) {
        return false;
      }

      // Nature
      if (selectedNature !== 'ALL' && vt.nature !== selectedNature) {
        return false;
      }

      // Origin (System vs Custom)
      if (selectedOrigin === 'SYSTEM' && !vt.isSystem) return false;
      if (selectedOrigin === 'CUSTOM' && vt.isSystem) return false;

      // Status
      if (selectedStatus === 'ACTIVE' && !vt.isActive) return false;
      if (selectedStatus === 'INACTIVE' && vt.isActive) return false;

      return true;
    });
  }, [voucherTypes, searchTerm, selectedCategory, selectedNature, selectedOrigin, selectedStatus]);

  // Preview helper
  const computeSampleVoucherNumber = (vt) => {
    if (vt.numberingMethod === 'None') return '—';
    if (vt.numberingMethod === 'Manual') return 'Manual Entry';

    const num = vt.startingNumber || 1;
    const width = vt.widthOfNumericalPart || 0;
    let numStr = String(num);

    if (vt.prefillWithZero && width > numStr.length) {
      numStr = numStr.padStart(width, '0');
    }

    return `${vt.prefix || ''}${numStr}${vt.suffix || ''}`;
  };

  if (!selectedCompany) {
    return (
      <div className="empty-state">
        <FileText size={48} className="empty-icon" />
        <h3>No Company Selected</h3>
        <p>Please select an active company from the top navigation to manage voucher types.</p>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* Header & Actions */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', color: '#64748b', marginBottom: 4 }}>
            <span>Masters</span>
            <span>/</span>
            <span style={{ color: '#1e293b', fontWeight: 600 }}>Voucher Types</span>
          </div>
          <h1 className="page-title" style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>
            Voucher Types Management
          </h1>
          <p className="page-subtitle" style={{ margin: '4px 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Tally.ERP 9 Standard Voucher Types, Custom Types, and Concurrency-Safe Numbering Policies for <strong>{selectedCompany.name}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {canCreate && (
            <button
              className="btn btn-secondary"
              onClick={handleReinitialize}
              title="Ensure all 16 standard Tally predefined voucher types exist"
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <RotateCcw size={15} /> Verify Defaults
            </button>
          )}

          {canCreate && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setSelectedVoucherType(null);
                setFormModalOpen(true);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Plus size={16} /> Create Voucher Type
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Total Voucher Types</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#1e293b', marginTop: 4 }}>{stats.total}</div>
          <div style={{ fontSize: '0.75rem', color: '#10b981', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Sparkles size={12} /> {stats.systemCount} Predefined • {stats.customCount} Custom
          </div>
        </div>

        <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Core Accounting Types</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#1d4ed8', marginTop: 4 }}>
            {stats.natureBreakdown?.accounting || 0}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
            Contra, Payment, Receipt, Journal, Sales, Purchase...
          </div>
        </div>

        <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Inventory & Other Types</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f766e', marginTop: 4 }}>
            {(stats.natureBreakdown?.inventory || 0) + (stats.natureBreakdown?.nonAccounting || 0)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
            {stats.natureBreakdown?.inventory || 0} Inventory • {stats.natureBreakdown?.nonAccounting || 0} Memo/Rev
          </div>
        </div>

        <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Active Status</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#047857', marginTop: 4 }}>{stats.activeCount}</div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
            {stats.inactiveCount > 0 ? `${stats.inactiveCount} inactive / archived` : 'All types operational'}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          flexWrap: 'wrap',
          alignItems: 'center',
          backgroundColor: '#ffffff',
          padding: '1rem',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by name, alias, category, prefix..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '2rem', height: '38px' }}
          />
        </div>

        <select
          className="form-select"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          style={{ width: 'auto', minWidth: '150px', height: '38px' }}
        >
          <option value="ALL">All Categories</option>
          <option value="Contra">Contra</option>
          <option value="Payment">Payment</option>
          <option value="Receipt">Receipt</option>
          <option value="Journal">Journal</option>
          <option value="Sales">Sales</option>
          <option value="Purchase">Purchase</option>
          <option value="Credit Note">Credit Note</option>
          <option value="Debit Note">Debit Note</option>
          <option value="Receipt Note">Receipt Note</option>
          <option value="Delivery Note">Delivery Note</option>
          <option value="Stock Journal">Stock Journal</option>
          <option value="Physical Stock">Physical Stock</option>
          <option value="Memorandum">Memorandum</option>
          <option value="Reversing Journal">Reversing Journal</option>
        </select>

        <select
          className="form-select"
          value={selectedNature}
          onChange={(e) => setSelectedNature(e.target.value)}
          style={{ width: 'auto', minWidth: '150px', height: '38px' }}
        >
          <option value="ALL">All Natures</option>
          <option value="Accounting">Accounting Nature</option>
          <option value="Inventory">Inventory Nature</option>
          <option value="Non-Accounting">Non-Accounting</option>
        </select>

        <select
          className="form-select"
          value={selectedOrigin}
          onChange={(e) => setSelectedOrigin(e.target.value)}
          style={{ width: 'auto', minWidth: '130px', height: '38px' }}
        >
          <option value="ALL">All Origins</option>
          <option value="SYSTEM">Predefined Only</option>
          <option value="CUSTOM">Custom Only</option>
        </select>

        <select
          className="form-select"
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          style={{ width: 'auto', minWidth: '120px', height: '38px' }}
        >
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {/* Main Table */}
      {loading ? (
        <LoadingState message="Loading voucher types..." />
      ) : error ? (
        <div className="alert alert-danger" style={{ padding: '1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c' }}>
          {error}
        </div>
      ) : filteredVoucherTypes.length === 0 ? (
        <div className="empty-state" style={{ padding: '3rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <FileText size={40} style={{ color: '#94a3b8', margin: '0 auto 1rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#1e293b' }}>No Voucher Types Found</h3>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
            No voucher types match your search or filter criteria.
          </p>
        </div>
      ) : (
        <div style={{ backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                <th style={{ padding: '0.75rem 1rem' }}>Voucher Type Name</th>
                <th style={{ padding: '0.75rem 1rem' }}>Category</th>
                <th style={{ padding: '0.75rem 1rem' }}>Nature</th>
                <th style={{ padding: '0.75rem 1rem' }}>Numbering Method</th>
                <th style={{ padding: '0.75rem 1rem' }}>Sample Format</th>
                <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVoucherTypes.map((vt, idx) => {
                const catColor = CATEGORY_COLORS[vt.category] || { bg: '#f1f5f9', text: '#334155', border: '#cbd5e1' };
                const natColor = NATURE_COLORS[vt.nature] || { bg: '#f1f5f9', text: '#334155' };

                return (
                  <tr
                    key={vt._id}
                    style={{
                      borderBottom: idx === filteredVoucherTypes.length - 1 ? 'none' : '1px solid #f1f5f9',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                      transition: 'background-color 0.1s ease',
                    }}
                  >
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 600, color: '#0f172a' }}>{vt.name}</span>
                        {vt.alias && (
                          <span style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic' }}>
                            ({vt.alias})
                          </span>
                        )}
                        {vt.isSystem ? (
                          <span
                            title="Tally Predefined Voucher Type"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              padding: '1px 6px',
                              borderRadius: 10,
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #dbeafe',
                            }}
                          >
                            <Shield size={10} /> System
                          </span>
                        ) : (
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: 10,
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              backgroundColor: '#fdf4ff',
                              color: '#a21caf',
                              border: '1px solid #f5d0fe',
                            }}
                          >
                            Custom
                          </span>
                        )}
                      </div>
                      {vt.description && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2, maxWidth: 380, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {vt.description}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          backgroundColor: catColor.bg,
                          color: catColor.text,
                          border: `1px solid ${catColor.border}`,
                        }}
                      >
                        {vt.category}
                      </span>
                    </td>

                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 500,
                          color: natColor.text,
                        }}
                      >
                        {vt.nature}
                      </span>
                    </td>

                    <td style={{ padding: '0.85rem 1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontWeight: 500, color: '#1e293b' }}>{vt.numberingMethod}</span>
                      </div>
                      {vt.restartPeriodicity && vt.numberingMethod === 'Automatic' && (
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          Resets: {vt.restartPeriodicity}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontWeight: 600, color: '#1e3a8a' }}>
                      {computeSampleVoucherNumber(vt)}
                    </td>

                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: vt.isActive ? '#059669' : '#dc2626',
                        }}
                      >
                        {vt.isActive ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        {vt.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setSelectedVoucherType(vt);
                            setDisplayModalOpen(true);
                          }}
                          title="Display voucher type details"
                          style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
                        >
                          <Eye size={13} /> View
                        </button>

                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              setSelectedVoucherType(vt);
                              setFormModalOpen(true);
                            }}
                            title="Alter voucher type settings"
                            style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
                          >
                            <Edit2 size={13} /> Alter
                          </button>
                        )}

                        {canDelete && !vt.isSystem && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleDelete(vt)}
                            title="Delete custom voucher type"
                            style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', color: '#dc2626', display: 'flex', alignItems: 'center', gap: 4 }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Form Modal (Create & Alter) */}
      <VoucherTypeFormModal
        isOpen={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setSelectedVoucherType(null);
        }}
        companyId={selectedCompany._id}
        voucherType={selectedVoucherType}
        onSaved={() => fetchVoucherTypes()}
      />

      {/* Display Modal (View / Inspect) */}
      <VoucherTypeDisplayModal
        isOpen={displayModalOpen}
        onClose={() => {
          setDisplayModalOpen(false);
          setSelectedVoucherType(null);
        }}
        voucherType={selectedVoucherType}
        canEdit={canUpdate}
        onEdit={(vt) => {
          setSelectedVoucherType(vt);
          setFormModalOpen(true);
        }}
      />
    </div>
  );
}
