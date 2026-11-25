import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listBranches } from '../../api/branches.js';
import {
  ArrowUpRight,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Calendar,
  Building2,
  FileText,
  IndianRupee,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  Download,
  Wallet,
  Users,
  Layers,
  ShieldCheck,
  CreditCard,
  Landmark,
  FileMinus,
} from 'lucide-react';

export default function AccountsPayablePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch: activeBranchContext, isConsolidated } = useBranch();
  const { hasPermission, isSuperAdmin } = useAuth();

  // Navigation tabs within Accounts Payable
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);

  // Financial Year string
  const fyString = useMemo(() => {
    if (!selectedCompany?.financialYearFrom) return 'FY: 2026-27';
    const startYear = new Date(selectedCompany.financialYearFrom).getFullYear();
    return `FY: ${startYear}-${(startYear + 1).toString().slice(-2)}`;
  }, [selectedCompany]);

  // Load operational branches for filter dropdown
  const loadBranches = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      const res = await listBranches(selectedCompany._id);
      const branchList = Array.isArray(res) ? res : res?.branches || res?.data || [];
      setBranches(branchList);
    } catch (err) {
      console.warn('Could not load branches for AP filter:', err.message);
    }
  }, [selectedCompany]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  // Overview metrics (Initial ready structure for Accounts Payable)
  const metrics = useMemo(() => [
    {
      title: 'Total Payables',
      value: '₹0.00',
      subtitle: 'Outstanding supplier liabilities',
      icon: IndianRupee,
      color: '#dc2626',
      bg: '#fef2f2',
      borderColor: '#fecaca',
    },
    {
      title: 'Current / Not Due',
      value: '₹0.00',
      subtitle: 'Within credit period',
      icon: Clock,
      color: '#059669',
      bg: '#ecfdf5',
      borderColor: '#a7f3d0',
    },
    {
      title: 'Overdue Payables',
      value: '₹0.00',
      subtitle: 'Past payment due dates',
      icon: TrendingUp,
      color: '#b45309',
      bg: '#fffbeb',
      borderColor: '#fde68a',
    },
    {
      title: 'Disbursements (MTD)',
      value: '₹0.00',
      subtitle: 'Paid to vendors this month',
      icon: CheckCircle2,
      color: '#2563eb',
      bg: '#eff6ff',
      borderColor: '#bfdbfe',
    },
  ], []);

  const tabs = [
    { id: 'ALL', label: 'All Bills & Liabilities', count: 0 },
    { id: 'PENDING', label: 'Pending Payment', count: 0 },
    { id: 'OVERDUE', label: 'Overdue Bills', count: 0 },
    { id: 'SETTLED', label: 'Settled & Cleared', count: 0 },
    { id: 'AGING', label: 'Aging Analysis', count: null },
  ];

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* 1. Module Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 4px 6px -1px rgba(220, 38, 38, 0.2)',
              }}
            >
              <ArrowUpRight size={22} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Accounts Payable
              </h1>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                Centralized vendor liabilities, bills payable tracking, aging analysis and supplier payment management
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadBranches}
            title="Refresh records"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
            title="Export AP summary"
          >
            <Download size={14} />
            <span>Export Statement</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#059669',
              borderColor: '#059669',
            }}
            onClick={() => navigate('/transaction/accounts-payable/cash-payment')}
            title="Create Cash Payment Voucher"
          >
            <Wallet size={15} />
            <span>Cash Payment</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#0284c7',
              borderColor: '#0284c7',
            }}
            onClick={() => navigate('/transaction/accounts-payable/bank-payment')}
            title="Create Bank Payment Voucher"
          >
            <Landmark size={15} />
            <span>Bank Payment</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#b91c1c',
              borderColor: '#b91c1c',
            }}
            onClick={() => navigate('/transaction/accounts-payable/debit-note')}
            title="Create Debit Note Voucher"
          >
            <FileMinus size={15} />
            <span>Debit Note</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#dc2626',
              borderColor: '#dc2626',
            }}
            onClick={() => alert('New Supplier Bill entry will be available in next phase.')}
          >
            <Plus size={15} />
            <span>New Vendor Bill</span>
          </button>
        </div>
      </div>

      {/* 2. Top Summary Metrics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
        }}
      >
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <div
              key={m.title}
              style={{
                background: '#ffffff',
                border: `1px solid ${m.borderColor}`,
                borderRadius: '8px',
                padding: '1rem 1.15rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '8px',
                  background: m.bg,
                  color: m.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={22} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                  {m.title}
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', margin: '0.15rem 0' }}>
                  {m.value}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{m.subtitle}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. Filter Bar & Search */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '0.85rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.04)',
        }}
      >
        {/* Search Input */}
        <div style={{ position: 'relative', minWidth: '280px', flex: '1 1 280px' }}>
          <Search size={16} style={{ position: 'absolute', left: '0.75rem', top: '0.65rem', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by vendor name, bill #, GSTIN, reference..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="form-control"
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem 0.5rem 2.25rem',
              fontSize: '0.85rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
            }}
          />
        </div>

        {/* Filter Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Branch Filter */}
          <div style={{ minWidth: '170px' }}>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.82rem', padding: '0.48rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            >
              <option value="ALL">All Branches (Consolidated)</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div style={{ minWidth: '140px' }}>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="form-control"
              style={{ width: '100%', fontSize: '0.82rem', padding: '0.48rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            >
              <option value="ALL">All Status</option>
              <option value="UNPAID">Unpaid / Open</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="PAID">Paid / Cleared</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          </div>

          {/* Date Pickers */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
              className="form-control"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              title="From date"
            />
            <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>to</span>
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
              className="form-control"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              title="To date"
            />
          </div>
        </div>
      </div>

      {/* 4. Tab Navigation Header */}
      <div style={{ borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '0.5rem' }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive ? '2px solid #dc2626' : '2px solid transparent',
                padding: '0.65rem 1rem',
                fontSize: '0.85rem',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#dc2626' : '#64748b',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '10px',
                    background: isActive ? '#fef2f2' : '#f1f5f9',
                    color: isActive ? '#dc2626' : '#64748b',
                    fontWeight: 600,
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 5. Main Content Area */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '2.5rem 1.5rem',
          textAlign: 'center',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '12px',
            background: '#fef2f2',
            color: '#dc2626',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.9rem',
          }}
        >
          <Wallet size={28} />
        </div>
        <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a', fontWeight: 600 }}>
          No Vendor Liabilities Recorded Yet
        </h3>
        <p style={{ margin: '0.45rem auto 1.5rem', maxWidth: '480px', fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
          Create cash payments to record outgoing vendor disbursements, or record supplier purchase invoices to manage payment schedules.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#059669',
              borderColor: '#059669',
            }}
            onClick={() => navigate('/transaction/accounts-payable/cash-payment')}
          >
            <Wallet size={15} />
            <span>Create Cash Payment</span>
          </button>
        </div>
      </div>
    </div>
  );
}
