import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileSpreadsheet,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  AlertCircle,
  Percent,
  Layers,
  Building2,
  GitBranch,
  ShieldAlert,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import serviceChargesOthersApi from '../../api/serviceChargesOthers.js';
import { branchesApi } from '../../api/branches.js';
import ServiceChargeOtherModal, { SERVICE_TYPE_PRESETS } from './ServiceChargeOtherModal.jsx';
import ServiceChargeOtherDisplayModal from './ServiceChargeOtherDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function ServiceChargesOthersPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('service_charges_others.create') || hasPermission('ledgers.create');
  const canEdit = hasPermission('service_charges_others.update') || hasPermission('ledgers.update');
  const canDelete = hasPermission('service_charges_others.delete') || hasPermission('ledgers.delete');

  // Data state
  const [items, setItems] = useState([]);
  const [branches, setBranches] = useState([]);
  const [stats, setStats] = useState({
    totalServices: 0,
    activeServices: 0,
    inactiveServices: 0,
    tdsApplicableServices: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useSyncNotification(error, 'error', 'Service Charges Error');

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedTdsApplicable, setSelectedTdsApplicable] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });
  const [sortBy, setSortBy] = useState('serviceCode');
  const [sortOrder, setSortOrder] = useState('asc');

  // Modals state
  const [isCreateEditOpen, setIsCreateEditOpen] = useState(false);
  const [editingCharge, setEditingCharge] = useState(null);
  const [displayCharge, setDisplayCharge] = useState(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [chargeToDelete, setChargeToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const showSuccessBanner = useCallback((msg) => {
    setSuccessMessage(msg);
    if (msg) notify.success(msg);
  }, []);

  useEffect(() => {
    if (!successMessage) return undefined;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  useEffect(() => {
    setPage(1);
  }, [companyId]);

  // Load branches for filter dropdown
  useEffect(() => {
    if (!companyId) return;
    branchesApi
      .listByCompany(companyId)
      .then((res) => {
        const bList = Array.isArray(res) ? res : res?.branches || [];
        setBranches(bList);
      })
      .catch(() => setBranches([]));
  }, [companyId]);

  // Fetch Service Charges from API
  const fetchCharges = useCallback(async () => {
    if (!companyId) return;

    setLoading(true);
    setError('');

    try {
      const res = await serviceChargesOthersApi.listCharges(companyId, {
        search: searchTerm,
        serviceType: selectedType,
        branchId: selectedBranch,
        status: selectedStatus,
        tdsApplicable: selectedTdsApplicable,
        page,
        limit,
        sortBy,
        sortOrder,
      });

      if (res) {
        const list = Array.isArray(res.items)
          ? res.items
          : Array.isArray(res.services)
            ? res.services
            : Array.isArray(res)
              ? res
              : [];
        setItems(list);
        if (res.stats) setStats(res.stats);
        if (res.pagination) setPagination(res.pagination);
      }
    } catch (err) {
      setError(err.message || 'Failed to load service charges.');
    } finally {
      setLoading(false);
    }
  }, [
    companyId,
    searchTerm,
    selectedType,
    selectedBranch,
    selectedStatus,
    selectedTdsApplicable,
    page,
    limit,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    fetchCharges();
  }, [fetchCharges]);

  // Handle Delete
  const handleConfirmDelete = async () => {
    if (!chargeToDelete || !companyId) return;

    setDeleting(true);
    try {
      await serviceChargesOthersApi.deleteCharge(companyId, chargeToDelete._id);
      setIsDeleteModalOpen(false);
      setChargeToDelete(null);
      showSuccessBanner('Service charge master deleted successfully.');
      fetchCharges();
    } catch (err) {
      setError(err.message || 'Failed to delete service charge master.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedType('');
    setSelectedBranch('');
    setSelectedStatus('');
    setSelectedTdsApplicable('');
    setPage(1);
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Financial Accounting</span>
            <span style={{ color: '#cbd5e1' }}>/</span>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Master Records</span>
            <span style={{ color: '#cbd5e1' }}>/</span>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#2563eb' }}>
              Service Charges – Others
            </span>
          </div>
          <h1
            style={{
              margin: '4px 0 0 0',
              fontSize: '1.6rem',
              fontWeight: 700,
              color: '#0f172a',
              letterSpacing: '-0.02em',
            }}
          >
            Service Charges – Others
          </h1>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', color: '#64748b' }}>
            Configure and maintain reusable service charge masters with expense accounts, branches, and TDS mappings.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={fetchCharges}
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#475569',
              fontSize: '0.875rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingCharge(null);
                setIsCreateEditOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(37, 99, 235, 0.2)',
              }}
            >
              <Plus size={16} />
              <span>Create New Service Charge</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Dashboard Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Card 1: Total */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Service Masters
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
              {stats.totalServices || 0}
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FileSpreadsheet size={22} />
          </div>
        </div>

        {/* Card 2: Active */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#059669', textTransform: 'uppercase' }}>
              Active Masters
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#059669', marginTop: '4px' }}>
              {stats.activeServices || 0}
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle size={22} />
          </div>
        </div>

        {/* Card 3: Inactive */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#dc2626', textTransform: 'uppercase' }}>
              Inactive Masters
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#dc2626', marginTop: '4px' }}>
              {stats.inactiveServices || 0}
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <XCircle size={22} />
          </div>
        </div>

        {/* Card 4: TDS Applicable */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0891b2', textTransform: 'uppercase' }}>
              TDS Applicable
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#0891b2', marginTop: '4px' }}>
              {stats.tdsApplicableServices || 0}
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#ecfeff',
              color: '#0891b2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Percent size={22} />
          </div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          padding: '1rem 1.25rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          marginBottom: '1.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', flex: 1, minWidth: '320px' }}>
          {/* Search */}
          <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '200px' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              placeholder="Search by code, service name, remarks..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.875rem',
              }}
            />
          </div>

          {/* Service Type Filter */}
          <select
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              setPage(1);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#ffffff',
              color: '#334155',
            }}
          >
            <option value="">All Service Types</option>
            {SERVICE_TYPE_PRESETS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} - {p.label}
              </option>
            ))}
          </select>

          {/* Branch Filter */}
          <select
            value={selectedBranch}
            onChange={(e) => {
              setSelectedBranch(e.target.value);
              setPage(1);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#ffffff',
              color: '#334155',
            }}
          >
            <option value="">All Branches</option>
            <option value="global">All Branches / Global Masters</option>
            {branches.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name} {b.code ? `(${b.code})` : ''}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setPage(1);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#ffffff',
              color: '#334155',
            }}
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          {/* TDS Applicable Filter */}
          <select
            value={selectedTdsApplicable}
            onChange={(e) => {
              setSelectedTdsApplicable(e.target.value);
              setPage(1);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              backgroundColor: '#ffffff',
              color: '#334155',
            }}
          >
            <option value="">All TDS Settings</option>
            <option value="true">TDS Applicable</option>
            <option value="false">Non-TDS</option>
          </select>
        </div>

        {(searchTerm || selectedType || selectedBranch || selectedStatus || selectedTdsApplicable) && (
          <button
            type="button"
            onClick={handleResetFilters}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              color: '#64748b',
              fontSize: '0.8rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Success feedback alert */}
      {successMessage && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '8px',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle size={18} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            style={{ background: 'transparent', border: 'none', color: '#065f46', cursor: 'pointer', fontWeight: 600 }}
          >
            ×
          </button>
        </div>
      )}

      {/* Error alert */}
      {error && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '8px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <ShieldAlert size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Table Card */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          overflow: 'hidden',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th
                  onClick={() => handleSort('serviceCode')}
                  style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', cursor: 'pointer', userSelect: 'none' }}
                >
                  Service Code {sortBy === 'serviceCode' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th
                  onClick={() => handleSort('serviceName')}
                  style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', cursor: 'pointer', userSelect: 'none' }}
                >
                  Service Name {sortBy === 'serviceName' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th
                  onClick={() => handleSort('serviceType')}
                  style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', cursor: 'pointer', userSelect: 'none' }}
                >
                  Service Type {sortBy === 'serviceType' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569' }}>Expense Account</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569' }}>TDS Applicable</th>
                <th
                  onClick={() => handleSort('tdsPercentage')}
                  style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', cursor: 'pointer', userSelect: 'none' }}
                >
                  TDS Nature / % {sortBy === 'tdsPercentage' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569' }}>Branch</th>
                <th
                  onClick={() => handleSort('status')}
                  style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', cursor: 'pointer', userSelect: 'none' }}
                >
                  Status {sortBy === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                      <RefreshCw size={18} className="animate-spin" />
                      <span>Loading service charge master records...</span>
                    </div>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <FileSpreadsheet size={36} style={{ color: '#94a3b8' }} />
                      <div style={{ fontSize: '1rem', fontWeight: 600, color: '#334155' }}>
                        No service charge masters found
                      </div>
                      <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                        {searchTerm || selectedType || selectedBranch
                          ? 'Try adjusting your filters or search terms.'
                          : 'Click "Create New Service Charge" to define your first service charge master.'}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((c) => {
                  const isActive = c.status === 'active';
                  return (
                    <tr
                      key={c._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* 1. Service Code */}
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            backgroundColor: '#eff6ff',
                            color: '#2563eb',
                            padding: '3px 7px',
                            borderRadius: '4px',
                            border: '1px solid #bfdbfe',
                          }}
                        >
                          {c.serviceCode}
                        </span>
                      </td>

                      {/* 2. Service Name */}
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                        {c.serviceName}
                        {c.subscriptionType && c.subscriptionType !== 'NONE' && (
                          <span
                            style={{
                              marginLeft: '6px',
                              fontSize: '0.7rem',
                              color: '#7c3aed',
                              backgroundColor: '#f3e8ff',
                              padding: '1px 6px',
                              borderRadius: '4px',
                            }}
                          >
                            {c.subscriptionType}
                          </span>
                        )}
                      </td>

                      {/* 3. Service Type */}
                      <td style={{ padding: '12px 16px', color: '#475569' }}>
                        <span style={{ fontWeight: 500 }}>
                          {c.serviceTypeCode ? `[${c.serviceTypeCode}] ` : ''}
                          {c.serviceType}
                        </span>
                      </td>

                      {/* 4. Expense Account */}
                      <td style={{ padding: '12px 16px', color: '#2563eb', fontWeight: 500 }}>
                        {c.expenseAccount?.name || '—'}
                      </td>

                      {/* 5. TDS Applicable */}
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: c.tdsApplicable ? '#ecfeff' : '#f1f5f9',
                            color: c.tdsApplicable ? '#0891b2' : '#64748b',
                            border: `1px solid ${c.tdsApplicable ? '#a5f3fc' : '#e2e8f0'}`,
                          }}
                        >
                          {c.tdsApplicable ? 'YES' : 'NO'}
                        </span>
                      </td>

                      {/* 6. TDS Nature / % */}
                      <td style={{ padding: '12px 16px', color: '#475569' }}>
                        {c.tdsApplicable ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontWeight: 600, color: '#0f766e' }}>{c.serviceNature || '194C'}</span>
                            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>({c.tdsPercentage}%)</span>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>N/A</span>
                        )}
                      </td>

                      {/* 7. Branch */}
                      <td style={{ padding: '12px 16px', color: '#475569' }}>
                        {c.branch?.name ? (
                          <span>
                            {c.branch.code ? `[${c.branch.code}] ` : ''}
                            {c.branch.name}
                          </span>
                        ) : (
                          <span style={{ color: '#64748b', fontStyle: 'italic' }}>All Branches (Global)</span>
                        )}
                      </td>

                      {/* 8. Status */}
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: isActive ? '#ecfdf5' : '#fef2f2',
                            color: isActive ? '#059669' : '#dc2626',
                            border: `1px solid ${isActive ? '#a7f3d0' : '#fecaca'}`,
                          }}
                        >
                          {isActive ? <CheckCircle size={12} /> : <XCircle size={12} />}
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      {/* 9. Actions */}
                      <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            title="View Details"
                            onClick={() => setDisplayCharge(c)}
                            style={{
                              padding: '5px',
                              borderRadius: '6px',
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#ffffff',
                              color: '#475569',
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={15} />
                          </button>

                          {canEdit && (
                            <button
                              type="button"
                              title="Edit Service Charge"
                              onClick={() => {
                                setEditingCharge(c);
                                setIsCreateEditOpen(true);
                              }}
                              style={{
                                padding: '5px',
                                borderRadius: '6px',
                                border: '1px solid #bfdbfe',
                                backgroundColor: '#eff6ff',
                                color: '#2563eb',
                                cursor: 'pointer',
                              }}
                            >
                              <Edit2 size={15} />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              title="Delete Service Charge"
                              onClick={() => {
                                setChargeToDelete(c);
                                setIsDeleteModalOpen(true);
                              }}
                              style={{
                                padding: '5px',
                                borderRadius: '6px',
                                border: '1px solid #fecaca',
                                backgroundColor: '#fef2f2',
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
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        {pagination.total > 0 && (
          <div
            style={{
              padding: '0.9rem 1.25rem',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc',
              fontSize: '0.85rem',
              color: '#64748b',
            }}
          >
            <div>
              Showing {Math.min((page - 1) * limit + 1, pagination.total)} to{' '}
              {Math.min(page * limit, pagination.total)} of {pagination.total} masters
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{
                  padding: '4px 10px',
                  borderRadius: '5px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  cursor: page <= 1 ? 'not-allowed' : 'pointer',
                  opacity: page <= 1 ? 0.5 : 1,
                }}
              >
                Previous
              </button>
              <span style={{ padding: '0 6px', fontWeight: 600, color: '#1e293b' }}>
                Page {page} of {pagination.totalPages || 1}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                style={{
                  padding: '4px 10px',
                  borderRadius: '5px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer',
                  opacity: page >= pagination.totalPages ? 0.5 : 1,
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <ServiceChargeOtherModal
        isOpen={isCreateEditOpen}
        onClose={() => {
          setIsCreateEditOpen(false);
          setEditingCharge(null);
        }}
        companyId={companyId}
        serviceCharge={editingCharge}
        onSaved={(message) => {
          showSuccessBanner(message || 'Service charge master saved successfully.');
          fetchCharges();
        }}
      />

      {/* View Display Modal */}
      <ServiceChargeOtherDisplayModal
        isOpen={Boolean(displayCharge)}
        onClose={() => setDisplayCharge(null)}
        charge={displayCharge}
        onEdit={
          canEdit
            ? (item) => {
                setEditingCharge(item);
                setIsCreateEditOpen(true);
              }
            : undefined
        }
      />

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && chargeToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
          }}
          onClick={() => setIsDeleteModalOpen(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '460px',
              padding: '1.5rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  backgroundColor: '#fee2e2',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Trash2 size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>
                  Delete Service Charge Master
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Are you sure you want to remove this master record?
                </p>
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#f8fafc',
                padding: '0.85rem 1rem',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                marginBottom: '1.25rem',
                fontSize: '0.875rem',
              }}
            >
              <div>
                <strong>Code:</strong> {chargeToDelete.serviceCode}
              </div>
              <div style={{ marginTop: '4px' }}>
                <strong>Name:</strong> {chargeToDelete.serviceName}
              </div>
              <div style={{ marginTop: '4px' }}>
                <strong>Expense Account:</strong> {chargeToDelete.expenseAccount?.name || '—'}
              </div>
            </div>

            <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.8rem', color: '#dc2626' }}>
              Note: Historical transactions referencing this service charge will retain their ledger postings.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={deleting}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: deleting ? 'not-allowed' : 'pointer',
                  opacity: deleting ? 0.7 : 1,
                }}
              >
                {deleting ? 'Deleting...' : 'Delete Master'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

