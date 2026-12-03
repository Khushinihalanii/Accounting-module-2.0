import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  Plus,
  Search,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Building,
  MapPin,
  FileText,
  Navigation,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { transportersApi } from '../../api/transporters.js';
import TransporterFormModal from './TransporterFormModal.jsx';
import TransporterDisplayModal from './TransporterDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function TransportersPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [transporters, setTransporters] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, roadCount: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Transporters Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [modeFilter, setModeFilter] = useState('All');
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedTransporter, setSelectedTransporter] = useState(null);
  const [transporterToDelete, setTransporterToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load Transporters
  const fetchTransporters = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.transporterType = typeFilter;
      if (modeFilter !== 'All') params.transportMode = modeFilter;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await transportersApi.list(companyId, params);
      const data = res.data || res;
      setTransporters(data.transporters || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.message || 'Failed to load transporters.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, modeFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchTransporters();
  }, [fetchTransporters]);

  // Status Toggle
  const handleToggleStatus = async (transporter) => {
    if (!canUpdate) return;
    try {
      await transportersApi.toggleStatus(companyId, transporter._id);
      setSuccessToast(
        `Transporter "${transporter.transporterName}" is now ${
          transporter.status === 'Active' ? 'Inactive' : 'Active'
        }.`
      );
      fetchTransporters();
    } catch (err) {
      setError(err.message || 'Failed to update status.');
    }
  };

  // Delete Action
  const handleDeleteTransporter = async () => {
    if (!transporterToDelete || !canDelete) return;
    setDeleting(true);
    try {
      await transportersApi.delete(companyId, transporterToDelete._id);
      setSuccessToast(`Transporter "${transporterToDelete.transporterName}" deleted successfully.`);
      setTransporterToDelete(null);
      fetchTransporters();
    } catch (err) {
      setError(err.message || 'Failed to delete transporter.');
    } finally {
      setDeleting(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!transporters.length) return;
    const headers = [
      'Transporter Code',
      'Transporter Name',
      'Entity Type',
      'Contact Person',
      'Mobile',
      'Email',
      'GSTIN',
      'PAN',
      'Transporter ID (TRANSIN)',
      'Transport Mode',
      'Default Vehicle',
      'City',
      'State',
      'Status',
    ];

    const rows = transporters.map((t) => [
      `"${t.transporterCode || ''}"`,
      `"${(t.transporterName || '').replace(/"/g, '""')}"`,
      `"${t.transporterType || ''}"`,
      `"${(t.contactPerson || '').replace(/"/g, '""')}"`,
      `"${t.mobile || ''}"`,
      `"${t.email || ''}"`,
      `"${t.gstin || ''}"`,
      `"${t.pan || ''}"`,
      `"${t.transporterId || ''}"`,
      `"${t.transportMode || 'Road'}"`,
      `"${t.defaultVehicleNumber || ''}"`,
      `"${t.city || ''}"`,
      `"${t.state || ''}"`,
      `"${t.status || 'Active'}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Transporters_${selectedCompany?.code || 'Export'}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="page-container" style={{ padding: '1.5rem 2rem' }}>
      {/* Breadcrumbs */}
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
        <span style={{ color: '#1e293b', fontWeight: 600 }}>Transporter Master</span>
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
              <Truck size={22} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>
                Transporter Master
              </h1>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                Logistics carriers, freight transporters, vehicle fleets, and E-Way Bill TRANSIN records for{' '}
                <strong>{selectedCompany?.name || 'Selected Company'}</strong>
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!transporters.length}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}
          >
            <Download size={15} /> Export CSV
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setSelectedTransporter(null);
                setIsFormModalOpen(true);
              }}
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}
            >
              <Plus size={16} /> Add Transporter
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
            <Truck size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>TOTAL TRANSPORTERS</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>{stats.total || 0}</div>
          </div>
        </div>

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
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>ACTIVE TRANSPORTERS</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#059669' }}>{stats.active || 0}</div>
          </div>
        </div>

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
              backgroundColor: '#f8fafc',
              color: '#475569',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Navigation size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>ROAD CARRIERS</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>{stats.roadCount || 0}</div>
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
              placeholder="Search by Transporter Name, Code, Mobile, GSTIN, TRANSIN, Vehicle, City..."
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
            style={{ fontSize: '0.82rem', width: 150 }}
          >
            <option value="All">All Entity Types</option>
            <option value="Company">Company</option>
            <option value="Fleet Owner">Fleet Owner</option>
            <option value="Individual">Individual</option>
            <option value="Logistics Partner">Logistics Partner</option>
            <option value="Other">Other</option>
          </select>

          {/* Mode Filter */}
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.82rem', width: 130 }}
          >
            <option value="All">All Modes</option>
            <option value="Road">Road</option>
            <option value="Rail">Rail</option>
            <option value="Air">Air</option>
            <option value="Ship">Ship</option>
          </select>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchTransporters}
            className="btn btn-secondary"
            title="Refresh List"
            style={{ padding: '0.45rem 0.65rem' }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {/* Transporters Table */}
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
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Transporter Name</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Contact & Hub</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>GSTIN / PAN</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Transporter ID (TRANSIN)</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Mode & Vehicle</th>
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
                      <span>Loading transporters...</span>
                    </div>
                  </td>
                </tr>
              ) : transporters.length === 0 ? (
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
                      <Truck size={36} color="#94a3b8" />
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#1e293b' }}>
                        No Transporters Found
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', maxWidth: 400 }}>
                        {search || statusFilter !== 'All' || typeFilter !== 'All'
                          ? 'No transporters matched your search criteria. Try clearing search filters.'
                          : 'Get started by creating your first carrier or logistics fleet partner.'}
                      </p>
                      {canCreate && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTransporter(null);
                            setIsFormModalOpen(true);
                          }}
                          className="btn btn-primary"
                          style={{ marginTop: '0.5rem', fontSize: '0.82rem' }}
                        >
                          <Plus size={15} /> Add First Transporter
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                transporters.map((t) => (
                  <tr
                    key={t._id}
                    style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.15s' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                  >
                    {/* Code */}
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
                        }}
                      >
                        {t.transporterCode}
                      </span>
                    </td>

                    {/* Name */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{t.transporterName}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{t.transporterType || 'Company'}</div>
                    </td>

                    {/* Contact & Hub */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div>{t.contactPerson || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {[t.mobile, t.city].filter(Boolean).join(' • ') || '-'}
                      </div>
                    </td>

                    {/* GSTIN / PAN */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{t.gstin || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'monospace' }}>
                        PAN: {t.pan || '-'}
                      </div>
                    </td>

                    {/* Transporter ID (TRANSIN) */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      {t.transporterId ? (
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            color: '#1e40af',
                            backgroundColor: '#eff6ff',
                            padding: '2px 6px',
                            borderRadius: 4,
                            border: '1px solid #dbeafe',
                            fontSize: '0.78rem',
                          }}
                        >
                          {t.transporterId}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>-</span>
                      )}
                    </td>

                    {/* Mode & Vehicle */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                      <span
                        style={{
                          backgroundColor: '#f1f5f9',
                          color: '#334155',
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: '0.72rem',
                          fontWeight: 600,
                        }}
                      >
                        {t.transportMode || 'Road'}
                      </span>
                      {t.defaultVehicleNumber && (
                        <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#059669', marginTop: 2 }}>
                          {t.defaultVehicleNumber}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(t)}
                        disabled={!canUpdate}
                        title={`Click to set ${t.status === 'Active' ? 'Inactive' : 'Active'}`}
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
                            backgroundColor: t.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                            color: t.status === 'Active' ? '#059669' : '#dc2626',
                            border: `1px solid ${t.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 12,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 3,
                          }}
                        >
                          {t.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {t.status}
                        </span>
                      </button>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTransporter(t);
                            setIsDisplayModalOpen(true);
                          }}
                          className="btn-icon"
                          title="View Details"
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

                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTransporter(t);
                              setIsFormModalOpen(true);
                            }}
                            className="btn-icon"
                            title="Edit Transporter"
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

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setTransporterToDelete(t)}
                            className="btn-icon"
                            title="Delete Transporter"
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
            Showing <strong>{transporters.length}</strong> transporter records
          </div>
          <div>E-Way Bill TRANSIN values are ready for carrier conveyance assignment.</div>
        </div>
      </div>

      {/* Add / Edit Form Modal */}
      {isFormModalOpen && (
        <TransporterFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setSelectedTransporter(null);
          }}
          companyId={companyId}
          selectedCompany={selectedCompany}
          initialTransporter={selectedTransporter}
          onSuccess={(msg) => {
            setSuccessToast(msg);
            fetchTransporters();
          }}
        />
      )}

      {/* Display Modal */}
      {isDisplayModalOpen && selectedTransporter && (
        <TransporterDisplayModal
          isOpen={isDisplayModalOpen}
          onClose={() => {
            setIsDisplayModalOpen(false);
            setSelectedTransporter(null);
          }}
          transporter={selectedTransporter}
        />
      )}

      {/* Delete Confirmation Modal */}
      {transporterToDelete && (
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
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Confirm Deletion</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 1.25rem 0' }}>
              Are you sure you want to delete transporter{' '}
              <strong>"{transporterToDelete.transporterName}"</strong> ({transporterToDelete.transporterCode})?
              <br />
              <br />
              <em>Note: The transporter code ({transporterToDelete.transporterCode}) will remain permanently retired and will never be reused.</em>
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setTransporterToDelete(null)}
                disabled={deleting}
                className="btn btn-secondary"
                style={{ fontSize: '0.85rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTransporter}
                disabled={deleting}
                className="btn btn-danger"
                style={{ fontSize: '0.85rem' }}
              >
                {deleting ? 'Deleting...' : 'Delete Transporter'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
