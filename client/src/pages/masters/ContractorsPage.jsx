import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Plus,
  Search,
  Filter,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  IndianRupee,
  Layers,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Building2,
  Clock,
  Check,
  Power,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { contractorsApi } from '../../api/contractors.js';
import ContractorFormModal from './ContractorFormModal.jsx';
import ContractorDisplayModal from './ContractorDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function ContractorsPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [contractors, setContractors] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, totalOpeningBalance: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Contractors Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [tdsFilter, setTdsFilter] = useState('All');
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedContractor, setSelectedContractor] = useState(null);
  const [contractorToDelete, setContractorToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load Contractors
  const fetchContractors = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.contractorType = typeFilter;
      if (tdsFilter === 'TDS') params.tdsApplicable = true;
      if (tdsFilter === 'NoTDS') params.tdsApplicable = false;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await contractorsApi.list(companyId, params);
      const data = res.data || res;
      setContractors(data.contractors || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.message || 'Failed to load contractors.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, tdsFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchContractors();
  }, [fetchContractors]);

  // Status Toggle
  const handleToggleStatus = async (contractor) => {
    if (!canUpdate) return;
    try {
      await contractorsApi.toggleStatus(companyId, contractor._id);
      setSuccessToast(
        `Contractor "${contractor.contractorName}" is now ${
          contractor.status === 'Active' ? 'Inactive' : 'Active'
        }.`
      );
      fetchContractors();
    } catch (err) {
      setError(err.message || 'Failed to update status.');
    }
  };

  // Delete Action
  const handleDeleteContractor = async () => {
    if (!contractorToDelete || !canDelete) return;
    setDeleting(true);
    try {
      await contractorsApi.delete(companyId, contractorToDelete._id);
      setSuccessToast(`Contractor "${contractorToDelete.contractorName}" deleted successfully.`);
      setContractorToDelete(null);
      fetchContractors();
    } catch (err) {
      setError(err.message || 'Failed to delete contractor.');
    } finally {
      setDeleting(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!contractors.length) return;
    const headers = [
      'Contractor Code',
      'Contractor Name',
      'Entity Type',
      'Contact Person',
      'Mobile',
      'Email',
      'GSTIN',
      'PAN',
      'TDS Applicable',
      'TDS Section',
      'TDS Rate (%)',
      'Opening Balance',
      'Opening Balance Type',
      'Status',
    ];

    const rows = contractors.map((c) => [
      `"${c.contractorCode || ''}"`,
      `"${(c.contractorName || '').replace(/"/g, '""')}"`,
      `"${c.contractorType || ''}"`,
      `"${(c.contactPerson || '').replace(/"/g, '""')}"`,
      `"${c.mobile || ''}"`,
      `"${c.email || ''}"`,
      `"${c.gstin || ''}"`,
      `"${c.pan || ''}"`,
      `"${c.tdsApplicable ? 'Yes' : 'No'}"`,
      `"${c.tdsSection || ''}"`,
      `"${c.tdsRate || 0}"`,
      `"${c.openingBalance || 0}"`,
      `"${c.openingBalanceType || 'Cr'}"`,
      `"${c.status || 'Active'}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Contractors_${selectedCompany?.code || 'Export'}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="page-container" style={{ padding: '1.5rem 2rem' }}>
      {/* Breadcrumb Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: '0.8rem',
          color: '#64748b',
          marginBottom: '1rem',
        }}
      >
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>
          Home
        </Link>
        <ChevronRight size={13} />
        <span>Company Management</span>
        <ChevronRight size={13} />
        <span>Master Records</span>
        <ChevronRight size={13} />
        <span>Party Masters</span>
        <ChevronRight size={13} />
        <span style={{ color: '#1e293b', fontWeight: 600 }}>Contractor Master</span>
      </div>

      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Briefcase size={22} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>
                Contractor Master
              </h1>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                Labour contractors, work contract partners, and Section 194C TDS compliance for{' '}
                <strong>{selectedCompany?.name || 'Selected Company'}</strong>
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!contractors.length}
            className="btn btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.85rem',
            }}
          >
            <Download size={15} /> Export CSV
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setSelectedContractor(null);
                setIsFormModalOpen(true);
              }}
              className="btn btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.85rem',
              }}
            >
              <Plus size={16} /> Add Contractor
            </button>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {successToast && (
        <div
          style={{
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 6,
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#166534',
            fontSize: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={18} />
            <span>{successToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#166534' }}
          >
            ×
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 6,
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#991b1b',
            fontSize: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b' }}
          >
            ×
          </button>
        </div>
      )}

      {/* KPI Stats Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Card 1: Total Contractors */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Briefcase size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>TOTAL CONTRACTORS</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>{stats.total || 0}</div>
          </div>
        </div>

        {/* Card 2: Active */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>ACTIVE CONTRACTORS</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#059669' }}>{stats.active || 0}</div>
          </div>
        </div>

        {/* Card 3: Inactive */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>INACTIVE</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#dc2626' }}>{stats.inactive || 0}</div>
          </div>
        </div>

        {/* Card 4: Total Opening Balance */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#fdf4ff',
              color: '#a855f7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IndianRupee size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>OPENING PAYABLES (CR)</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#0f172a' }}>
              ₹{Number(stats.totalOpeningBalance || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1rem',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: 260 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Contractor Name, Code, Contact Person, GSTIN, PAN, City..."
              className="form-input"
              style={{ paddingLeft: '2rem', fontSize: '0.85rem' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.82rem', width: 130 }}
          >
            <option value="All">All Status</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.82rem', width: 145 }}
          >
            <option value="All">All Entity Types</option>
            <option value="Individual">Individual</option>
            <option value="Company">Company</option>
            <option value="Partnership">Partnership</option>
            <option value="LLP">LLP</option>
            <option value="Other">Other</option>
          </select>

          {/* TDS Filter */}
          <select
            value={tdsFilter}
            onChange={(e) => setTdsFilter(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.82rem', width: 140 }}
          >
            <option value="All">All TDS Rules</option>
            <option value="TDS">TDS Applicable</option>
            <option value="NoTDS">Exempt / No TDS</option>
          </select>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchContractors}
            className="btn btn-secondary"
            title="Refresh List"
            style={{ padding: '0.45rem 0.65rem' }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {/* Contractors Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Code</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Contractor Name</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Contact & City</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>GSTIN / PAN</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>TDS Compliance</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Opening Bal</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                      <RotateCcw size={20} className="spin" />
                      <span>Loading contractors...</span>
                    </div>
                  </td>
                </tr>
              ) : contractors.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.75rem',
                        color: '#64748b',
                      }}
                    >
                      <Briefcase size={36} color="#94a3b8" />
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#1e293b' }}>
                        No Contractors Found
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', maxWidth: 400 }}>
                        {search || statusFilter !== 'All' || typeFilter !== 'All'
                          ? 'No contractors matched your search and filter criteria. Try resetting filters.'
                          : 'Get started by creating your first labour contractor or work contracts partner.'}
                      </p>
                      {canCreate && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedContractor(null);
                            setIsFormModalOpen(true);
                          }}
                          className="btn btn-primary"
                          style={{ marginTop: '0.5rem', fontSize: '0.82rem' }}
                        >
                          <Plus size={15} /> Add First Contractor
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                contractors.map((c) => (
                  <tr
                    key={c._id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background-color 0.15s',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                  >
                    {/* Contractor Code */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <span
                        style={{
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          padding: '3px 8px',
                          borderRadius: 4,
                          border: '1px solid #bfdbfe',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        {c.contractorCode}
                      </span>
                    </td>

                    {/* Contractor Name */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{c.contractorName}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        Type: {c.contractorType || 'Individual'}
                        {c.legalName && c.legalName !== c.contractorName ? ` • ${c.legalName}` : ''}
                      </div>
                    </td>

                    {/* Contact & City */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div>{c.contactPerson || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {[c.mobile, c.city].filter(Boolean).join(' • ') || '-'}
                      </div>
                    </td>

                    {/* GSTIN / PAN */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{c.gstin || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'monospace' }}>
                        PAN: {c.pan || '-'}
                      </div>
                    </td>

                    {/* TDS Compliance */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      {c.tdsApplicable ? (
                        <div>
                          <span
                            style={{
                              backgroundColor: '#ecfdf5',
                              color: '#059669',
                              border: '1px solid #a7f3d0',
                              padding: '2px 6px',
                              borderRadius: 4,
                              fontSize: '0.72rem',
                              fontWeight: 600,
                            }}
                          >
                            Sec {c.tdsSection || '194C'} @ {c.tdsRate || 1}%
                          </span>
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2 }}>
                            {c.contractorClassification === 'Individual_HUF' ? 'Indiv/HUF' : 'Company/Other'}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Exempt</span>
                      )}
                    </td>

                    {/* Opening Balance */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>
                        ₹{Number(c.openingBalance || 0).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        {c.openingBalanceType || 'Cr'}
                      </div>
                    </td>

                    {/* Status */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(c)}
                        disabled={!canUpdate}
                        title={`Click to set ${c.status === 'Active' ? 'Inactive' : 'Active'}`}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: canUpdate ? 'pointer' : 'default',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span
                          style={{
                            backgroundColor: c.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                            color: c.status === 'Active' ? '#059669' : '#dc2626',
                            border: `1px solid ${c.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 12,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 3,
                          }}
                        >
                          {c.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {c.status}
                        </span>
                      </button>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {/* View Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedContractor(c);
                            setIsDisplayModalOpen(true);
                          }}
                          className="btn-icon"
                          title="View Contractor Details"
                          style={{
                            padding: '0.35rem',
                            color: '#2563eb',
                            backgroundColor: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: 4,
                            cursor: 'pointer',
                          }}
                        >
                          <Eye size={15} />
                        </button>

                        {/* Edit Button */}
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedContractor(c);
                              setIsFormModalOpen(true);
                            }}
                            className="btn-icon"
                            title="Edit Contractor"
                            style={{
                              padding: '0.35rem',
                              color: '#059669',
                              backgroundColor: '#ecfdf5',
                              border: '1px solid #a7f3d0',
                              borderRadius: 4,
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}

                        {/* Delete Button */}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setContractorToDelete(c)}
                            className="btn-icon"
                            title="Delete Contractor"
                            style={{
                              padding: '0.35rem',
                              color: '#dc2626',
                              backgroundColor: '#fef2f2',
                              border: '1px solid #fecaca',
                              borderRadius: 4,
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.78rem',
            color: '#64748b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            Showing <strong>{contractors.length}</strong> contractor records
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Sensitive bank details are masked for security.</span>
          </div>
        </div>
      </div>

      {/* Contractor Add/Edit Stepper Modal */}
      {isFormModalOpen && (
        <ContractorFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setSelectedContractor(null);
          }}
          companyId={companyId}
          selectedCompany={selectedCompany}
          initialContractor={selectedContractor}
          onSuccess={(msg) => {
            setSuccessToast(msg);
            fetchContractors();
          }}
        />
      )}

      {/* Contractor Profile Display Modal */}
      {isDisplayModalOpen && selectedContractor && (
        <ContractorDisplayModal
          isOpen={isDisplayModalOpen}
          onClose={() => {
            setIsDisplayModalOpen(false);
            setSelectedContractor(null);
          }}
          contractor={selectedContractor}
        />
      )}

      {/* Delete Confirmation Modal */}
      {contractorToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: '1.5rem',
              maxWidth: 440,
              width: '90%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626', marginBottom: '0.75rem' }}>
              <AlertCircle size={22} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Confirm Contractor Deletion</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 1.25rem 0' }}>
              Are you sure you want to delete contractor{' '}
              <strong>"{contractorToDelete.contractorName}"</strong> (
              {contractorToDelete.contractorCode})?
              <br />
              <br />
              <em>Note: The contractor code ({contractorToDelete.contractorCode}) will remain permanently retired and will never be reused.</em>
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setContractorToDelete(null)}
                disabled={deleting}
                className="btn btn-secondary"
                style={{ fontSize: '0.85rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteContractor}
                disabled={deleting}
                className="btn btn-danger"
                style={{ fontSize: '0.85rem' }}
              >
                {deleting ? 'Deleting...' : 'Delete Contractor'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
