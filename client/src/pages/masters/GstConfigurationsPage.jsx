import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgePercent,
  Plus,
  Search,
  RotateCcw,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Percent,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { gstConfigurationsApi } from '../../api/gstConfigurations.js';
import GstConfigurationModal from './GstConfigurationModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { extractGstConfigsFromResponse } from '../../utils/gstLedgerMapping.js';

export default function GstConfigurationsPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('companies.manage') || hasPermission('ledgers.create');
  const canUpdate = hasPermission('companies.manage') || hasPermission('ledgers.update');
  const canDelete = hasPermission('companies.manage') || hasPermission('ledgers.delete');

  const [configs, setConfigs] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'GST Configurations Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [applicableFilter, setApplicableFilter] = useState('All');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedConfig, setSelectedConfig] = useState(null);
  const [configToDelete, setConfigToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  const fetchConfigs = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.taxType = typeFilter;
      if (applicableFilter !== 'All') params.applicableFor = applicableFilter;
      params.limit = 100;

      const res = await gstConfigurationsApi.list(companyId, params);
      if (res?.success === false) {
        setError(res?.error?.message || 'Failed to load GST configurations.');
      } else {
        const list = extractGstConfigsFromResponse(res);
        setConfigs(list);
        if (res?.stats) {
          setStats(res.stats);
        } else {
          setStats({
            total: list.length,
            active: list.filter((c) => c.status === 'Active').length,
            inactive: list.filter((c) => c.status === 'Inactive').length,
          });
        }
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching GST configurations.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, applicableFilter]);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const handleToggleStatus = async (cfg) => {
    if (!canUpdate) return;
    const newStatus = cfg.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await gstConfigurationsApi.toggleStatus(companyId, cfg._id, newStatus);
      const updated = res?._id ? res : res?.data;
      if (updated?._id || res?.success) {
        setSuccessToast(`Tax Configuration "${cfg.taxName}" updated to ${newStatus}.`);
        fetchConfigs();
      } else {
        notify.error(res?.error?.message || 'Failed to update status.');
      }
    } catch (err) {
      notify.error(err?.message || 'Network error updating status.');
    }
  };

  const confirmDelete = async () => {
    if (!configToDelete || !canDelete) return;
    setDeleting(true);
    try {
      const res = await gstConfigurationsApi.delete(companyId, configToDelete._id);
      if (res?.success !== false) {
        setSuccessToast(`Configuration "${configToDelete.taxName}" was deleted.`);
        setConfigToDelete(null);
        fetchConfigs();
      } else {
        notify.error(res?.error?.message || 'Failed to delete configuration.');
      }
    } catch (err) {
      notify.error(err?.message || 'Network error deleting configuration.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    if (!configs.length) return;
    const headers = [
      'Tax Code',
      'Tax Name',
      'GST Rate %',
      'CGST %',
      'SGST %',
      'IGST %',
      'Cess %',
      'Applicable Territory',
      'HSN / SAC',
      'RCM Applicable',
      'Output CGST Ledger',
      'Output SGST Ledger',
      'Output IGST Ledger',
      'Status',
    ];

    const rows = configs.map((c) => [
      c.taxCode || '',
      `"${(c.taxName || '').replace(/"/g, '""')}"`,
      c.gstRate ?? 0,
      c.cgstRate ?? 0,
      c.sgstRate ?? 0,
      c.igstRate ?? 0,
      c.cessRate ?? 0,
      c.applicableFor || 'Both',
      c.hsnSacCode || '',
      c.isRcmApplicable ? 'Yes' : 'No',
      `"${(c.outputCgstLedgerId?.name || '').replace(/"/g, '""')}"`,
      `"${(c.outputSgstLedgerId?.name || '').replace(/"/g, '""')}"`,
      `"${(c.outputIgstLedgerId?.name || '').replace(/"/g, '""')}"`,
      c.status || 'Active',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `GST_Tax_Configurations_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="gst-configurations-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
      {successToast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: '#10b981',
            color: '#fff',
            padding: '0.75rem 1.25rem',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: '#64748b', marginBottom: '1rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Home</Link>
        <ChevronRight size={14} />
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
        <ChevronRight size={14} />
        <span style={{ color: '#1e293b', fontWeight: 600 }}>GST / Tax Configuration</span>
      </div>

      {/* Header Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: '1.15rem 1.35rem',
          marginBottom: '1.25rem',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            <BadgePercent size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', margin: 0, lineHeight: 1.25 }}>
              GST / Tax Configuration Master
            </h1>
            <p style={{ margin: '0.25rem 0 0 0', color: '#64748b', fontSize: '0.86rem' }}>
              Statutory GST rate classifications, CGST/SGST/IGST splits, HSN/SAC codes, and Duties &amp; Taxes ledger mappings.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!configs.length}
            className="gst-btn gst-btn-secondary"
          >
            <Download size={16} />
            <span>Export CSV</span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setSelectedConfig(null);
                setIsModalOpen(true);
              }}
              className="gst-btn gst-btn-primary"
              style={{ padding: '0.6rem 1.25rem' }}
            >
              <Plus size={17} />
              <span>Create GST Configuration</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.1rem 1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
            <span>Total Configurations</span>
            <Layers size={16} color="#64748b" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 700, color: '#0f172a', marginTop: '0.4rem' }}>
            {stats.total || configs.length}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
            {stats.inactive ?? configs.filter((c) => c.status !== 'Active').length} inactive slab(s)
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.1rem 1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
            <span>Active GST Slabs</span>
            <CheckCircle2 size={16} color="#059669" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 700, color: '#059669', marginTop: '0.4rem' }}>
            {stats.active || configs.filter((c) => c.status === 'Active').length}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
            Available in AR/AP invoicing
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.1rem 1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
            <span>Reverse Charge (RCM)</span>
            <ShieldCheck size={16} color="#b45309" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 700, color: '#b45309', marginTop: '0.4rem' }}>
            {configs.filter((c) => c.isRcmApplicable).length}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
            Self-assessed liability rules
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.1rem 1.25rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
            <span>Standard Statutory Slabs</span>
            <Percent size={16} color="#2563eb" />
          </div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#2563eb', marginTop: '0.5rem' }}>
            0%, 5%, 12%, 18%, 28%
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
            GST Council Rate Schedule
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <search
        style={{
          backgroundColor: '#fff',
          borderRadius: 12,
          padding: '0.9rem 1.1rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1.15rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flex: 1, minWidth: 250, position: 'relative' }}>
          <Search size={17} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="search"
            aria-label="Search GST configurations"
            placeholder="Search by Tax Name, Code, HSN/SAC..."
            value={search}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="gst-input"
            style={{ paddingLeft: '2.25rem' }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="gst-select"
            style={{ width: 'auto', minWidth: 145 }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          <select
            aria-label="Filter by territory"
            value={applicableFilter}
            onChange={(e) => setApplicableFilter(e.target.value)}
            className="gst-select"
            style={{ width: 'auto', minWidth: 165 }}
          >
            <option value="All">All Territories</option>
            <option value="Both">Both (Intra &amp; Inter)</option>
            <option value="Intrastate">Intrastate Only</option>
            <option value="Interstate">Interstate Only</option>
          </select>

          {(search || statusFilter !== 'All' || typeFilter !== 'All' || applicableFilter !== 'All') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('All');
                setTypeFilter('All');
                setApplicableFilter('All');
              }}
              className="gst-btn gst-btn-secondary"
              style={{ padding: '0.45rem 0.85rem' }}
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </search>

      {/* Table */}
      <div style={{ backgroundColor: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <p>Loading GST Configurations...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>Error Loading Data</p>
            <p style={{ fontSize: '0.875rem', color: '#64748b' }}>{error}</p>
          </div>
        ) : configs.length === 0 ? (
          <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
            <BadgePercent size={40} style={{ margin: '0 auto 1rem auto', color: '#94a3b8' }} />
            <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#1e293b', margin: '0 0 0.5rem 0' }}>
              No GST Tax Configurations Found
            </h3>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1.5rem' }}>
              Configure statutory GST rate slabs (0%, 5%, 12%, 18%, 28%) and associate with duties and taxes accounting ledgers.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedConfig(null);
                  setIsModalOpen(true);
                }}
                className="gst-btn gst-btn-primary"
                style={{ padding: '0.6rem 1.3rem' }}
              >
                <Plus size={17} />
                <span>Create GST Configuration</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '0.85rem 1rem' }}>Code</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Tax Name</th>
                  <th style={{ padding: '0.85rem 1rem' }}>GST Rate</th>
                  <th style={{ padding: '0.85rem 1rem' }}>CGST / SGST / IGST</th>
                  <th style={{ padding: '0.85rem 1rem' }}>HSN / SAC</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Ledgers</th>
                  <th style={{ padding: '0.85rem 1rem' }}>RCM</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Territory</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {configs.map((c) => {
                  const outputMapped = [c.outputCgstLedgerId, c.outputSgstLedgerId, c.outputIgstLedgerId].filter(Boolean).length;
                  const inputMapped = [c.inputCgstLedgerId, c.inputSgstLedgerId, c.inputIgstLedgerId].filter(Boolean).length;
                  return (
                  <tr
                    key={c._id}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <td style={{ padding: '0.9rem 1rem', fontWeight: 600 }}>
                      <span
                        style={{
                          padding: '0.2rem 0.5rem',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          borderRadius: 6,
                          fontFamily: 'monospace',
                          fontSize: '0.8125rem',
                        }}
                      >
                        {c.taxCode}
                      </span>
                    </td>
                    <td style={{ padding: '0.9rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.taxName}</div>
                      {c.description && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                          {c.description}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '0.9rem 1rem', fontWeight: 700, color: '#1e293b' }}>
                      <span style={{ fontSize: '1rem', color: '#2563eb' }}>{c.gstRate}%</span>
                      {c.cessRate > 0 && <span style={{ fontSize: '0.75rem', color: '#dc2626', marginLeft: 4 }}>+{c.cessRate}% Cess</span>}
                    </td>
                    <td style={{ padding: '0.9rem 1rem', fontSize: '0.8125rem', color: '#475569' }}>
                      <div>CGST: {c.cgstRate}% | SGST: {c.sgstRate}%</div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>IGST: {c.igstRate}%</div>
                    </td>
                    <td style={{ padding: '0.9rem 1rem', fontFamily: 'monospace', fontSize: '0.8125rem' }}>
                      {c.hsnSacCode || '—'}
                    </td>
                    <td style={{ padding: '0.9rem 1rem', fontSize: '0.75rem', color: '#475569' }}>
                      <div>Out: {outputMapped}/3</div>
                      <div style={{ color: '#64748b' }}>ITC: {inputMapped}/3</div>
                    </td>
                    <td style={{ padding: '0.9rem 1rem' }}>
                      {c.isRcmApplicable ? (
                        <span style={{ padding: '0.15rem 0.45rem', backgroundColor: '#fef3c7', color: '#b45309', borderRadius: 4, fontSize: '0.7rem', fontWeight: 700 }}>
                          RCM
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Standard</span>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#475569', fontSize: '0.8125rem' }}>
                      {c.applicableFor === 'Both' ? 'Intra & Inter' : c.applicableFor}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 12,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          backgroundColor: c.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                          color: c.status === 'Active' ? '#059669' : '#dc2626',
                          border: `1px solid ${c.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                        }}
                      >
                        {c.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {c.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        {canUpdate && (
                          <button
                            title="Edit Configuration"
                            onClick={() => {
                              setSelectedConfig(c);
                              setIsModalOpen(true);
                            }}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#2563eb',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
                        {canUpdate && (
                          <button
                            title={c.status === 'Active' ? 'Deactivate' : 'Activate'}
                            onClick={() => handleToggleStatus(c)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: c.status === 'Active' ? '#f59e0b' : '#059669',
                              cursor: 'pointer',
                            }}
                          >
                            {c.status === 'Active' ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            title="Delete Configuration"
                            onClick={() => setConfigToDelete(c)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#dc2626',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={15} />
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
      </div>

      {isModalOpen && (
        <GstConfigurationModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedConfig(null);
          }}
          companyId={companyId}
          config={selectedConfig}
          onSuccess={(saved) => {
            const label = saved?.taxCode || saved?.taxName || '';
            setIsModalOpen(false);
            setSelectedConfig(null);
            setSuccessToast(
              selectedConfig
                ? `Tax Config ${label ? `${label} ` : ''}updated.`
                : `Tax Config ${label ? `${label} ` : ''}created.`
            );
            fetchConfigs();
          }}
        />
      )}

      {configToDelete && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: 12,
              padding: '1.5rem',
              maxWidth: 420,
              width: '90%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', color: '#dc2626' }}>
              <AlertCircle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: '#0f172a' }}>
                Delete GST Configuration
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0 0 1.25rem 0' }}>
              Are you sure you want to delete tax configuration <strong>{configToDelete.taxName}</strong> ({configToDelete.taxCode})?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setConfigToDelete(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: 'none', backgroundColor: '#dc2626', color: '#fff' }}
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
