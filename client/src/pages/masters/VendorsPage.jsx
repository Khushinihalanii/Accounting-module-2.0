import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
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
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { vendorsApi } from '../../api/vendors.js';
import VendorFormModal from './VendorFormModal.jsx';
import VendorDisplayModal from './VendorDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function VendorsPage({ initialRoleFilter = 'All' }) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [vendors, setVendors] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, totalOpeningBalance: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Vendors Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState(initialRoleFilter);
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [vendorToDelete, setVendorToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    setRoleFilter(initialRoleFilter);
  }, [initialRoleFilter]);

  // Load Vendors
  const fetchVendors = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.vendorType = typeFilter;
      if (roleFilter !== 'All') params.partyRole = roleFilter;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await vendorsApi.list(companyId, params);
      const data = res.data || res;
      setVendors(data.vendors || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.message || 'Failed to load vendors.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, roleFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  // Handle Sort
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Toggle Status
  const handleToggleStatus = async (vendor) => {
    if (!canUpdate) return;
    try {
      const res = await vendorsApi.toggleStatus(companyId, vendor._id);
      const updated = res.data || res;
      setSuccessToast(`Vendor "${vendor.vendorName}" status changed to ${updated.status}.`);
      fetchVendors();
    } catch (err) {
      setError(err.message || 'Failed to update status.');
    }
  };

  // Confirm Delete
  const handleDeleteConfirm = async () => {
    if (!vendorToDelete || deleting) return;
    setDeleting(true);
    try {
      await vendorsApi.delete(companyId, vendorToDelete._id);
      setSuccessToast(`Vendor "${vendorToDelete.vendorName}" successfully deleted.`);
      setVendorToDelete(null);
      fetchVendors();
    } catch (err) {
      setError(err.message || 'Failed to delete vendor.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* Toast Notification */}
      {successToast && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            backgroundColor: '#065f46',
            color: '#ffffff',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 9999,
            fontSize: '0.85rem',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumb Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          fontSize: '0.8rem',
          color: '#64748b',
          marginBottom: '0.85rem',
        }}
      >
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>
          Dashboard
        </Link>
        <ChevronRight size={13} />
        <Link to="/companies" style={{ color: '#64748b', textDecoration: 'none' }}>
          Company Management
        </Link>
        <ChevronRight size={13} />
        <span style={{ color: '#64748b' }}>Master Records</span>
        <ChevronRight size={13} />
        <span style={{ color: '#475569', fontWeight: 500 }}>Party Masters</span>
        <ChevronRight size={13} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Vendor / Supplier Master</span>
      </div>

      {/* Page Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Truck size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
                Vendor / Supplier Master
              </h1>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: '#dbeafe',
                  color: '#1e40af',
                  border: '1px solid #bfdbfe',
                }}
              >
                Party Master
              </span>
            </div>
            <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              Manage procurement suppliers, trade creditors, statutory GST/TDS credentials, and commercial terms.{' '}
              {selectedCompany && (
                <span style={{ color: '#0f172a', fontWeight: 600 }}>— {selectedCompany.name}</span>
              )}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchVendors}
            title="Refresh vendors list"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
          >
            <RotateCcw size={14} />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setSelectedVendor(null);
                setIsFormModalOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.82rem',
                backgroundColor: '#2563eb',
                borderColor: '#2563eb',
                fontWeight: 600,
              }}
            >
              <Plus size={15} />
              <span>Add Vendor</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Truck size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Vendors
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{stats.total || 0}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#059669',
            }}
          >
            <CheckCircle2 size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Active Vendors
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669' }}>{stats.active || 0}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#fef2f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#dc2626',
            }}
          >
            <XCircle size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Inactive Vendors
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626' }}>{stats.inactive || 0}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#f5f3ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#7c3aed',
            }}
          >
            <CreditCard size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Opening Balance
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#7c3aed', fontFamily: 'monospace' }}>
              ₹{Number(stats.totalOpeningBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
          padding: '0.85rem 1rem',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: 1, minWidth: 260, position: 'relative' }}>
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
            placeholder="Search vendors by name, code (VND-XXXX), GSTIN, PAN, city, contact..."
            className="form-input"
            style={{ paddingLeft: '2.1rem', fontSize: '0.84rem', height: 36 }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="form-select"
            style={{ height: 36, fontSize: '0.82rem', padding: '0.25rem 2rem 0.25rem 0.65rem' }}
          >
            <option value="All">All Status</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="form-select"
            style={{ height: 36, fontSize: '0.82rem', padding: '0.25rem 2rem 0.25rem 0.65rem' }}
          >
            <option value="All">All Types</option>
            <option value="Regular">Regular Supplier</option>
            <option value="Composition">Composition</option>
            <option value="Registered">Registered</option>
            <option value="Unregistered">Unregistered</option>
            <option value="Import/Overseas">Import / Overseas</option>
            <option value="Service Provider">Service Provider</option>
            <option value="Contractor">Contractor</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="form-select"
            style={{ width: 170, height: 36, fontSize: '0.82rem' }}
          >
            <option value="All">All Roles</option>
            <option value="Supplier">Supplier / Vendor</option>
            <option value="Customer">Customer / Buyer</option>
            <option value="Both">Both Roles</option>
          </select>
        </div>
      </div>

      {/* Main Vendor Data Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        {loading && vendors.length === 0 ? (
          <div style={{ padding: '3.5rem 0', textAlign: 'center', color: '#64748b' }}>
            <RotateCcw size={24} style={{ animation: 'spin 1s linear infinite', margin: '0 auto 10px', display: 'block', color: '#2563eb' }} />
            <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#334155' }}>Loading vendor master directory...</div>
            <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 4 }}>Retrieving party credentials and ledger linkages</div>
          </div>
        ) : vendors.length === 0 ? (
          <div style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
              }}
            >
              <Truck size={28} />
            </div>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
              {search ? 'No Matching Vendors Found' : 'No Vendors Registered Yet'}
            </h3>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.84rem', color: '#64748b', maxWidth: 460, marginInline: 'auto' }}>
              {search
                ? `No vendors matched the query "${search}". Try searching with a different name, code, or GSTIN.`
                : 'Start by creating your first vendor / supplier master record for procurement tracking and creditor ledgers.'}
            </p>
            {canCreate && !search && (
              <button
                type="button"
                onClick={() => {
                  setSelectedVendor(null);
                  setIsFormModalOpen(true);
                }}
                className="btn btn-primary"
                style={{ fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Plus size={15} /> <span>Add First Vendor</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ width: 48, textAlign: 'center', padding: '0.75rem 0.5rem' }}>#</th>
                  <th
                    style={{ textAlign: 'left', padding: '0.75rem 1rem', cursor: 'pointer' }}
                    onClick={() => handleSort('vendorName')}
                  >
                    Vendor Code & Name {sortField === 'vendorName' && (sortOrder === 'asc' ? '↑' : '↓')}
                  </th>
                  <th style={{ textAlign: 'left', padding: '0.75rem 1rem' }}>Category & Status</th>
                  <th style={{ textAlign: 'left', padding: '0.75rem 1rem' }}>GSTIN & PAN</th>
                  <th style={{ textAlign: 'left', padding: '0.75rem 1rem' }}>Contact & City</th>
                  <th style={{ textAlign: 'left', padding: '0.75rem 1rem' }}>Linked Control Ledger</th>
                  <th
                    style={{ textAlign: 'right', padding: '0.75rem 1rem', cursor: 'pointer' }}
                    onClick={() => handleSort('openingBalance')}
                  >
                    Opening Balance {sortField === 'openingBalance' && (sortOrder === 'asc' ? '↑' : '↓')}
                  </th>
                  <th style={{ textAlign: 'center', padding: '0.75rem 1rem', width: 130 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((v, idx) => {
                  const isActive = v.status === 'Active';
                  return (
                    <tr
                      key={v._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* # Index */}
                      <td style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.75rem' }}>{idx + 1}</td>

                      {/* Code & Name */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                fontFamily: 'monospace',
                                fontWeight: 700,
                                fontSize: '0.75rem',
                                color: '#1e40af',
                                backgroundColor: '#eff6ff',
                                padding: '1px 6px',
                                borderRadius: 4,
                                border: '1px solid #dbeafe',
                              }}
                            >
                              {v.vendorCode}
                            </span>
                            <strong style={{ color: '#0f172a', fontSize: '0.85rem' }}>{v.vendorName}</strong>
                          </div>
                          {v.legalName && v.legalName !== v.vendorName && (
                            <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              Legal: {v.legalName}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Category & Status */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 12,
                              backgroundColor: isActive ? '#ecfdf5' : '#fef2f2',
                              color: isActive ? '#059669' : '#dc2626',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                            }}
                          >
                            {isActive ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                            <span>{v.status}</span>
                          </span>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              padding: '2px 6px',
                              borderRadius: 4,
                              backgroundColor: '#f1f5f9',
                              color: '#475569',
                            }}
                          >
                            {v.vendorType}
                          </span>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '2px 6px',
                              borderRadius: 4,
                              backgroundColor: v.partyRole === 'Both' ? '#ede9fe' : '#eff6ff',
                              color: v.partyRole === 'Both' ? '#6d28d9' : '#1d4ed8',
                            }}
                          >
                            {v.partyRole || 'Supplier'}
                          </span>
                        </div>
                        {v.branchId && (
                          <div style={{ fontSize: '0.71rem', color: '#64748b', marginTop: 3 }}>
                            Unit: {v.branchId.name} ({v.branchId.code})
                          </div>
                        )}
                      </td>

                      {/* GSTIN & PAN */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontSize: '0.78rem', fontFamily: 'monospace' }}>
                          <div style={{ color: v.gstin ? '#0f172a' : '#94a3b8', fontWeight: 600 }}>
                            {v.gstin || 'No GSTIN'}
                          </div>
                          {v.pan && <div style={{ color: '#64748b', fontSize: '0.72rem' }}>PAN: {v.pan}</div>}
                        </div>
                      </td>

                      {/* Contact & City */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontSize: '0.78rem' }}>
                          <div style={{ color: '#0f172a', fontWeight: 500 }}>{v.contactPerson || v.mobile || '—'}</div>
                          <div style={{ color: '#64748b', fontSize: '0.72rem' }}>
                            {[v.city, v.state].filter(Boolean).join(', ') || 'Location N/A'}
                          </div>
                        </div>
                      </td>

                      {/* Linked Ledger */}
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontSize: '0.78rem' }}>
                          {v.linkedLedgerId?.name ? (
                            <span style={{ color: '#1e40af', fontWeight: 600 }}>
                              {v.linkedLedgerId.name}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                              Auto-resolve (Sundry Creditors)
                            </span>
                          )}
                          {v.creditPeriod > 0 && (
                            <div style={{ color: '#64748b', fontSize: '0.7rem' }}>
                              Credit: {v.creditPeriod} Days
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Opening Balance */}
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>
                          ₹{Number(v.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          <span
                            style={{
                              marginLeft: 4,
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: v.openingBalanceType === 'Cr' ? '#059669' : '#d97706',
                            }}
                          >
                            {v.openingBalanceType || 'Cr'}
                          </span>
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          {/* View details */}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVendor(v);
                              setIsDisplayModalOpen(true);
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: 4,
                              borderRadius: 4,
                            }}
                            title="View Full Vendor Profile"
                          >
                            <Eye size={15} />
                          </button>

                          {/* Edit */}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedVendor(v);
                                setIsFormModalOpen(true);
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#2563eb',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              title="Edit Vendor"
                            >
                              <Edit2 size={15} />
                            </button>
                          )}

                          {/* Toggle status */}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: isActive ? '#059669' : '#d97706',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              title={isActive ? 'Deactivate Vendor' : 'Activate Vendor'}
                            >
                              <Power size={15} />
                            </button>
                          )}

                          {/* Delete */}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setVendorToDelete(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#dc2626',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              title="Delete Vendor"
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

      {/* Form Modal (Add / Edit) */}
      <VendorFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        companyId={companyId}
        selectedCompany={selectedCompany}
        initialVendor={selectedVendor}
        onSuccess={() => {
          setSuccessToast(selectedVendor ? 'Vendor updated successfully.' : 'Vendor created successfully.');
          fetchVendors();
        }}
      />

      {/* Display Modal (View Profile) */}
      <VendorDisplayModal
        isOpen={isDisplayModalOpen}
        onClose={() => setIsDisplayModalOpen(false)}
        vendor={selectedVendor}
      />

      {/* Delete Confirmation Modal */}
      {vendorToDelete && (
        <div className="modal-overlay" onClick={() => setVendorToDelete(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: 440, padding: '1.5rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626', marginBottom: '0.75rem' }}>
              <AlertCircle size={22} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Confirm Delete</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', lineHeight: 1.5, margin: '0 0 1.25rem 0' }}>
              Are you sure you want to permanently delete vendor{' '}
              <strong>"{vendorToDelete.vendorName}"</strong> ({vendorToDelete.vendorCode})?
              This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setVendorToDelete(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleDeleteConfirm}
                disabled={deleting}
                style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}
              >
                {deleting ? 'Deleting...' : 'Delete Vendor'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
