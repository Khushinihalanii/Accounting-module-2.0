import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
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
import { customersApi } from '../../api/customers.js';
import CustomerFormModal from './CustomerFormModal.jsx';
import CustomerDisplayModal from './CustomerDisplayModal.jsx';
import ConsolidatedBalanceModal from './ConsolidatedBalanceModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function CustomersPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [customers, setCustomers] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, totalOpeningBalance: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Customers Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [hierarchyFilter, setHierarchyFilter] = useState('All');
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [isConsolidatedModalOpen, setIsConsolidatedModalOpen] = useState(false);
  const [selectedMainBuyerForConsolidated, setSelectedMainBuyerForConsolidated] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerToDelete, setCustomerToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load Customers
  const fetchCustomers = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.customerType = typeFilter;
      if (hierarchyFilter !== 'All') params.hierarchyFilter = hierarchyFilter;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await customersApi.list(companyId, params);
      const data = res.data || res;
      setCustomers(data.customers || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, hierarchyFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  // Toggle customer status
  const handleToggleStatus = async (customer) => {
    if (!canUpdate) return;
    try {
      const res = await customersApi.toggleStatus(companyId, customer._id);
      const updated = res.data || res;
      setSuccessToast(`Customer "${customer.customerName}" is now marked as ${updated.status}.`);
      fetchCustomers();
    } catch (err) {
      setError(err.message || 'Failed to update customer status.');
    }
  };

  // Confirm delete customer
  const handleDeleteCustomer = async () => {
    if (!customerToDelete || !canDelete) return;
    setDeleting(true);
    try {
      await customersApi.delete(companyId, customerToDelete._id);
      setSuccessToast(`Customer "${customerToDelete.customerName}" deleted successfully.`);
      setCustomerToDelete(null);
      fetchCustomers();
    } catch (err) {
      setError(err.message || 'Failed to delete customer.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Toast Alert */}
      {successToast && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9999,
            padding: '0.85rem 1.25rem',
            backgroundColor: '#065f46',
            color: '#ffffff',
            borderRadius: 8,
            boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: '0.875rem',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Dashboard</Link>
        <ChevronRight size={14} />
        <span>Company Management</span>
        <ChevronRight size={14} />
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Records</Link>
        <ChevronRight size={14} />
        <span>Party Masters</span>
        <ChevronRight size={14} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Customer / Buyer Master</span>
      </div>

      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={22} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Customer / Buyer Master
              </h1>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                Centralized registry for trade buyers, client debtors, credit terms & tax profiles
              </p>
            </div>
          </div>
        </div>

        {/* Action Button */}
        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setSelectedCustomer(null);
              setIsFormModalOpen(true);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '0.55rem 1.1rem',
              fontWeight: 600,
            }}
          >
            <Plus size={16} />
            <span>Add Customer</span>
          </button>
        )}
      </div>

      {/* KPI Stats Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        {/* Card 1: Total Customers */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Total Customers</span>
            <div style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
              <Users size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
            {stats.total || customers.length}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>Registered trade accounts</div>
        </div>

        {/* Card 2: Active Accounts */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Active Clients</span>
            <div style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#059669', marginTop: 4 }}>
            {stats.active}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>Enabled for sales billing</div>
        </div>

        {/* Card 3: Inactive Accounts */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Inactive Clients</span>
            <div style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
              <XCircle size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
            {stats.inactive}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>Temporarily disabled</div>
        </div>

        {/* Card 4: Total Opening Receivables */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Total Receivables</span>
            <div style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: '#f5f3ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7c3aed' }}>
              <IndianRupee size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
            ₹{Number(stats.totalOpeningBalance || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>Cumulative opening balance</div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.85rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: '240px', flex: '1 1 240px' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, code, GSTIN, PAN, mobile..."
              className="form-input"
              style={{ paddingLeft: '2.25rem' }}
            />
            <Search
              size={16}
              color="#94a3b8"
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            />
          </div>

          {/* Status Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-select"
              style={{ width: '130px', padding: '0.4rem 0.6rem', fontSize: '0.82rem' }}
            >
              <option value="All">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {/* Type Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Type:</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="form-select"
              style={{ width: '150px', padding: '0.4rem 0.6rem', fontSize: '0.82rem' }}
            >
              <option value="All">All Types</option>
              <option value="Regular">Regular</option>
              <option value="Retail">Retail</option>
              <option value="Wholesale">Wholesale</option>
              <option value="Corporate">Corporate</option>
              <option value="Government">Government</option>
              <option value="SEZ / Export">SEZ / Export</option>
              <option value="Consumer">Consumer</option>
              <option value="Distributor">Distributor</option>
            </select>
          </div>

          {/* Hierarchy Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Hierarchy:</span>
            <select
              value={hierarchyFilter}
              onChange={(e) => setHierarchyFilter(e.target.value)}
              className="form-select"
              style={{ width: '160px', padding: '0.4rem 0.6rem', fontSize: '0.82rem' }}
            >
              <option value="All">All Buyers</option>
              <option value="main_only">Main Buyers Only</option>
              <option value="sub_only">Sub-Buyers Only</option>
              <option value="standalone_only">Standalone Only</option>
            </select>
          </div>

          {/* Reset Filters */}
          {(search || statusFilter !== 'All' || typeFilter !== 'All' || hierarchyFilter !== 'All') && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('All');
                setTypeFilter('All');
                setHierarchyFilter('All');
              }}
              style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 4 }}
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
          Showing <strong>{customers.length}</strong> customer{customers.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: '1rem',
            fontSize: '0.85rem',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>{error}</div>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Customers Data Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>Code</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>Customer Name</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>Type</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>Contact & City</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>GSTIN / PAN</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>Linked Ledger</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700, textAlign: 'right' }}>Opening Balance</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700, textAlign: 'center' }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 700, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <div className="spinner" style={{ width: 28, height: 28 }} />
                      <span>Loading customers from database...</span>
                    </div>
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <Users size={36} color="#cbd5e1" />
                      <div style={{ fontWeight: 600, color: '#334155' }}>No customers found</div>
                      <div style={{ fontSize: '0.78rem' }}>
                        {search || statusFilter !== 'All' || typeFilter !== 'All'
                          ? 'Try clearing the search or filter parameters.'
                          : 'Get started by creating your first trade customer / buyer profile.'}
                      </div>
                      {canCreate && !search && statusFilter === 'All' && typeFilter === 'All' && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setSelectedCustomer(null);
                            setIsFormModalOpen(true);
                          }}
                          style={{ marginTop: 8 }}
                        >
                          <Plus size={15} /> Add First Customer
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr
                    key={c._id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    {/* Code */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          backgroundColor: '#f1f5f9',
                          color: '#1e293b',
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: '0.78rem',
                        }}
                      >
                        {c.customerCode}
                      </span>
                    </td>

                    {/* Customer Name */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, color: '#0f172a' }}>{c.customerName}</span>
                        {c.isMainBuyer && (
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              padding: '1px 6px',
                              borderRadius: 4,
                            }}
                          >
                            Main Buyer
                          </span>
                        )}
                        {c.mainBuyerId && (
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              backgroundColor: '#fef3c7',
                              color: '#92400e',
                              border: '1px solid #fde68a',
                              padding: '1px 6px',
                              borderRadius: 4,
                            }}
                          >
                            Sub-Buyer ↳ {c.mainBuyerId?.customerName || 'Main'} ({c.subBuyerType || 'Sub'})
                          </span>
                        )}
                      </div>
                      {c.legalName && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{c.legalName}</div>
                      )}
                      {c.territory && (
                        <div style={{ fontSize: '0.7rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                          <MapPin size={11} /> {c.territory}
                        </div>
                      )}
                      {c.isMainBuyer && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMainBuyerForConsolidated(c);
                            setIsConsolidatedModalOpen(true);
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#2563eb',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: 0,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            marginTop: 3,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 2,
                          }}
                        >
                          <Building2 size={12} /> View Consolidated Balance
                        </button>
                      )}
                    </td>

                    {/* Customer Type */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: '#2563eb',
                          backgroundColor: '#eff6ff',
                          padding: '2px 6px',
                          borderRadius: 4,
                        }}
                      >
                        {c.customerType || 'Regular'}
                      </span>
                    </td>

                    {/* Contact & City */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ color: '#0f172a' }}>{c.contactPerson || c.mobile || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {[c.city, c.state].filter(Boolean).join(', ') || 'No city registered'}
                      </div>
                    </td>

                    {/* GSTIN / PAN */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ fontFamily: 'monospace', fontWeight: 600, color: c.gstin ? '#0f172a' : '#94a3b8' }}>
                        {c.gstin || 'Unregistered'}
                      </div>
                      {c.pan && (
                        <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: '#64748b' }}>
                          PAN: {c.pan}
                        </div>
                      )}
                    </td>

                    {/* Linked Ledger */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      {c.linkedLedgerId ? (
                        <div>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.linkedLedgerId.name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{c.linkedLedgerId.code || 'Sundry Debtor'}</div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.75rem' }}>
                          Not Linked
                        </span>
                      )}
                    </td>

                    {/* Opening Balance */}
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>
                        ₹{Number(c.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: c.openingBalanceType === 'Dr' ? '#2563eb' : '#059669', marginLeft: 4, fontWeight: 600 }}>
                        {c.openingBalanceType || 'Dr'}
                      </span>
                    </td>

                    {/* Status */}
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 9999,
                          backgroundColor: c.status === 'Active' ? '#dcfce7' : '#fee2e2',
                          color: c.status === 'Active' ? '#166534' : '#991b1b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {c.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {c.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                        {/* Consolidated Balance (For Main Buyers) */}
                        {c.isMainBuyer && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              setSelectedMainBuyerForConsolidated(c);
                              setIsConsolidatedModalOpen(true);
                            }}
                            title="View Consolidated Balance & Sub-Buyers"
                            style={{
                              padding: '0.35rem',
                              color: '#1d4ed8',
                              backgroundColor: '#eff6ff',
                              borderColor: '#bfdbfe',
                            }}
                          >
                            <Building2 size={15} />
                          </button>
                        )}

                        {/* View Profile */}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setSelectedCustomer(c);
                            setIsDisplayModalOpen(true);
                          }}
                          title="View Customer Profile"
                          style={{ padding: '0.35rem', color: '#475569' }}
                        >
                          <Eye size={15} />
                        </button>

                        {/* Edit Customer */}
                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              setSelectedCustomer(c);
                              setIsFormModalOpen(true);
                            }}
                            title="Edit Customer Details"
                            style={{ padding: '0.35rem', color: '#2563eb' }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}

                        {/* Toggle Status */}
                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleToggleStatus(c)}
                            title={c.status === 'Active' ? 'Deactivate Customer' : 'Activate Customer'}
                            style={{
                              padding: '0.35rem',
                              color: c.status === 'Active' ? '#d97706' : '#059669',
                            }}
                          >
                            <Power size={15} />
                          </button>
                        )}

                        {/* Delete Customer */}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setCustomerToDelete(c)}
                            title="Delete Customer"
                            style={{ padding: '0.35rem', color: '#dc2626' }}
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
      </div>

      {/* Add / Edit Customer Stepper Modal */}
      {isFormModalOpen && (
        <CustomerFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setSelectedCustomer(null);
          }}
          companyId={companyId}
          selectedCompany={selectedCompany}
          initialCustomer={selectedCustomer}
          onSuccess={() => {
            setSuccessToast(
              selectedCustomer
                ? `Customer "${selectedCustomer.customerName}" updated successfully.`
                : 'New Customer created successfully.'
            );
            fetchCustomers();
          }}
        />
      )}

      {/* Read-only Customer Profile Display Modal */}
      {isDisplayModalOpen && selectedCustomer && (
        <CustomerDisplayModal
          isOpen={isDisplayModalOpen}
          onClose={() => {
            setIsDisplayModalOpen(false);
            setSelectedCustomer(null);
          }}
          customer={selectedCustomer}
        />
      )}

      {/* Main Buyer Consolidated Balance Modal */}
      {isConsolidatedModalOpen && selectedMainBuyerForConsolidated && (
        <ConsolidatedBalanceModal
          isOpen={isConsolidatedModalOpen}
          onClose={() => {
            setIsConsolidatedModalOpen(false);
            setSelectedMainBuyerForConsolidated(null);
          }}
          companyId={companyId}
          mainBuyer={selectedMainBuyerForConsolidated}
        />
      )}

      {/* Delete Confirmation Modal */}
      {customerToDelete && (
        <div className="modal-overlay" onClick={() => !deleting && setCustomerToDelete(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: '440px', padding: '1.5rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1rem', color: '#dc2626' }}>
              <AlertCircle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                Confirm Customer Deletion
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#475569', marginBottom: '1.5rem', lineHeight: 1.5 }}>
              Are you sure you want to permanently delete customer <strong>{customerToDelete.customerName}</strong> ({customerToDelete.customerCode})?
              This action cannot be undone. Associated historical vouchers will remain intact.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCustomerToDelete(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleDeleteCustomer}
                disabled={deleting}
                style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}
              >
                {deleting ? 'Deleting...' : 'Delete Customer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
